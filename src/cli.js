#!/usr/bin/env node

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const os = require("node:os");
const { pathToFileURL } = require("node:url");
const { spawnSync } = require("node:child_process");
const { buildHtmlDocument, getMermaidBundlePath } = require("./render");

function printHelp() {
  console.log(`mdv - Markdown viewer with built-in Mermaid support

Usage:
  mdv view <file.md> [--title "My Doc"] [-o output.html] [--stdout] [--open] [--terminal] [--terminal-browser "cmd"]
  mdv serve <file.md> [--host 127.0.0.1] [--port 4173] [--title "My Doc"] [--open]
  mdv build <file.md> [-o output.html] [--title "My Doc"]
  mdv --help

Examples:
  mdv view README.md --open
  mdv view README.md --terminal
  mdv view README.md --terminal --terminal-browser browsh
  mdv serve README.md --port 5001 --open
  mdv build docs/guide.md -o guide.html
`);
}

function fail(message, code = 1) {
  console.error(`Error: ${message}`);
  process.exit(code);
}

function parseArgs(argv) {
  const args = [...argv];
  const command = args.shift();
  const positionals = [];
  const options = {};

  while (args.length > 0) {
    const value = args.shift();

    if (!value) {
      break;
    }

    if (value === "-o" || value === "--output") {
      options.output = args.shift();
      continue;
    }

    if (value === "--host") {
      options.host = args.shift();
      continue;
    }

    if (value === "--port") {
      options.port = args.shift();
      continue;
    }

    if (value === "--title") {
      options.title = args.shift();
      continue;
    }

    if (value === "--open") {
      options.open = true;
      continue;
    }

    if (value === "--stdout") {
      options.stdout = true;
      continue;
    }

    if (value === "--terminal") {
      options.terminal = true;
      continue;
    }

    if (value === "--terminal-browser") {
      options.terminalBrowser = args.shift();
      continue;
    }

    if (value.startsWith("-")) {
      fail(`Unknown option: ${value}`);
    }

    positionals.push(value);
  }

  return { command, positionals, options };
}

function ensureMarkdownFile(filePath) {
  if (!filePath) {
    fail("Missing markdown file path.");
  }

  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    fail(`File not found: ${resolved}`);
  }

  const stats = fs.statSync(resolved);
  if (!stats.isFile()) {
    fail(`Not a file: ${resolved}`);
  }

  return resolved;
}

function createHtmlFromFile(markdownPath, { title, inlineMermaidBundle, terminalOptimized = false }) {
  const markdownText = fs.readFileSync(markdownPath, "utf8");
  const derivedTitle = title || path.basename(markdownPath);
  return buildHtmlDocument({
    markdownText,
    title: derivedTitle,
    inlineMermaidBundle,
    terminalOptimized,
  });
}

function openBrowser(url) {
  const platform = process.platform;
  const attempts = [];
  let candidates = [];

  if (platform === "darwin") {
    candidates = [{ cmd: "open", args: [url] }];
  } else if (platform === "win32") {
    candidates = [{ cmd: "cmd", args: ["/c", "start", "", url] }];
  } else {
    const hasDesktopSession = Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
    const isWsl = Boolean(process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP);

    if (!hasDesktopSession && !isWsl) {
      return { ok: false, reason: "no desktop session detected" };
    }

    if (isWsl) {
      candidates.push({ cmd: "wslview", args: [url] });
    }

    candidates.push({ cmd: "xdg-open", args: [url] });
    candidates.push({ cmd: "gio", args: ["open", url] });
    candidates.push({ cmd: "sensible-browser", args: [url] });
  }

  for (const candidate of candidates) {
    let result;

    try {
      result = spawnSync(candidate.cmd, candidate.args, {
        stdio: "ignore",
      });
    } catch (error) {
      const reason = error && error.code ? error.code : "spawn-failed";
      attempts.push(`${candidate.cmd}:${reason}`);
      continue;
    }

    if (!result.error && result.status === 0) {
      return { ok: true, command: candidate.cmd };
    }

    if (result.error && result.error.code === "ENOENT") {
      attempts.push(`${candidate.cmd}:not-found`);
      continue;
    }

    const statusLabel = typeof result.status === "number" ? String(result.status) : "unknown";
    attempts.push(`${candidate.cmd}:exit-${statusLabel}`);
  }

  if (attempts.length === 0) {
    return { ok: false, reason: "no opener command available" };
  }

  return { ok: false, reason: attempts.join(", ") };
}

function parseCommandSpec(commandSpec) {
  if (!commandSpec) {
    return null;
  }

  const parts = String(commandSpec)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return null;
  }

  const [cmd, ...baseArgs] = parts;
  return { cmd, baseArgs };
}

function getTerminalBrowserCandidates(explicitCommandSpec) {
  const candidates = [];
  const seen = new Set();

  function addCandidate(spec) {
    const parsed = parseCommandSpec(spec);
    if (!parsed) {
      return;
    }

    const key = `${parsed.cmd}\u0000${parsed.baseArgs.join("\u0000")}`;
    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    candidates.push(parsed);
  }

  addCandidate(explicitCommandSpec);
  addCandidate(process.env.MDV_TERMINAL_BROWSER);
  addCandidate("carbonyl");
  addCandidate("browsh");
  return candidates;
}

function openTerminalBrowser(url, explicitCommandSpec) {
  const attempts = [];
  const candidates = getTerminalBrowserCandidates(explicitCommandSpec);

  if (candidates.length === 0) {
    return { ok: false, reason: "no terminal browser candidate configured" };
  }

  for (const candidate of candidates) {
    const args = [...candidate.baseArgs, url];
    let result;

    try {
      result = spawnSync(candidate.cmd, args, {
        stdio: "inherit",
      });
    } catch (error) {
      const reason = error && error.code ? error.code : "spawn-failed";
      attempts.push(`${candidate.cmd}:${reason}`);
      continue;
    }

    if (!result.error && result.status === 0) {
      return { ok: true, command: candidate.cmd };
    }

    if (result.error && result.error.code === "ENOENT") {
      attempts.push(`${candidate.cmd}:not-found`);
      continue;
    }

    if (result.error && result.error.code) {
      attempts.push(`${candidate.cmd}:${result.error.code}`);
      continue;
    }

    const statusLabel = typeof result.status === "number" ? String(result.status) : "unknown";
    attempts.push(`${candidate.cmd}:exit-${statusLabel}`);
  }

  return {
    ok: false,
    reason: attempts.join(", "),
  };
}

function commandBuild(positionals, options) {
  if (options.open || options.stdout || options.terminal || options.terminalBrowser) {
    fail("`build` does not support --open, --stdout, --terminal, or --terminal-browser.");
  }

  const markdownPath = ensureMarkdownFile(positionals[0]);
  const outputPath =
    options.output ||
    path.join(path.dirname(markdownPath), `${path.basename(markdownPath, path.extname(markdownPath))}.html`);

  const html = createHtmlFromFile(markdownPath, {
    title: options.title,
    inlineMermaidBundle: true,
    terminalOptimized: false,
  });
  fs.writeFileSync(outputPath, html, "utf8");

  console.log(`Built ${outputPath}`);
}

function commandView(positionals, options) {
  const markdownPath = ensureMarkdownFile(positionals[0]);

  if (options.stdout && options.open) {
    fail("Cannot use --stdout and --open together.");
  }

  if (options.stdout && options.terminal) {
    fail("Cannot use --stdout and --terminal together.");
  }

  if (options.open && options.terminal) {
    fail("Cannot use --open and --terminal together.");
  }

  if (options.terminal && options.terminalBrowser && !String(options.terminalBrowser).trim()) {
    fail("Missing value for --terminal-browser.");
  }

  const html = createHtmlFromFile(markdownPath, {
    title: options.title,
    inlineMermaidBundle: true,
    terminalOptimized: Boolean(options.terminal || process.env.MDV_TERMINAL_MODE === "1"),
  });

  if (options.stdout) {
    process.stdout.write(html);
    return;
  }

  let outputPath = options.output;
  if (!outputPath) {
    const base = path.basename(markdownPath, path.extname(markdownPath));
    outputPath = path.join(os.tmpdir(), `${base}-${Date.now()}.html`);
  }

  fs.writeFileSync(outputPath, html, "utf8");
  console.log(`Viewer HTML: ${outputPath}`);

  if (options.open) {
    const openResult = openBrowser(pathToFileURL(path.resolve(outputPath)).toString());
    if (!openResult.ok) {
      console.error(
        `Could not open browser automatically (${openResult.reason}). Open this file manually: ${outputPath}`,
      );
    }
  }

  if (options.terminal) {
    const fileUrl = pathToFileURL(path.resolve(outputPath)).toString();
    const terminalOpenResult = openTerminalBrowser(fileUrl, options.terminalBrowser);
    if (!terminalOpenResult.ok) {
      console.error(
        `Could not open terminal browser (${terminalOpenResult.reason}). ` +
          "Install `carbonyl` or `browsh`, or set `--terminal-browser` / `MDV_TERMINAL_BROWSER`.",
      );
    }
  }
}

function commandServe(positionals, options) {
  if (options.stdout || options.terminal || options.terminalBrowser) {
    fail("`serve` does not support --stdout, --terminal, or --terminal-browser.");
  }

  const markdownPath = ensureMarkdownFile(positionals[0]);
  const host = options.host || "127.0.0.1";
  const port = Number.parseInt(options.port || "4173", 10);
  const title = options.title;
  const mermaidBundlePath = getMermaidBundlePath();
  const terminalOptimized = process.env.MDV_TERMINAL_MODE === "1";

  if (Number.isNaN(port) || port <= 0 || port > 65535) {
    fail(`Invalid port: ${options.port}`);
  }

  if (!fs.existsSync(mermaidBundlePath)) {
    fail(`Missing Mermaid bundle at ${mermaidBundlePath}. Run scripts/setup-mermaid-asset.sh.`);
  }

  const server = http.createServer((req, res) => {
    const route = (req.url || "/").split("?")[0];

    if (route === "/") {
      try {
        const html = createHtmlFromFile(markdownPath, {
          title,
          inlineMermaidBundle: false,
          terminalOptimized,
        });
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(html);
      } catch (error) {
        res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
        res.end(`Rendering failed: ${error.message}`);
      }
      return;
    }

    if (route === "/__mdv/mermaid.min.js") {
      res.writeHead(200, {
        "content-type": "application/javascript; charset=utf-8",
        "cache-control": "no-store",
      });
      fs.createReadStream(mermaidBundlePath).pipe(res);
      return;
    }

    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  });

  server.listen(port, host, () => {
    const url = `http://${host}:${port}`;
    console.log(`Serving ${markdownPath} at ${url}`);
    console.log("Press Ctrl+C to stop.");

    if (options.open) {
      const openResult = openBrowser(url);
      if (!openResult.ok) {
        console.error(
          `Could not open browser automatically (${openResult.reason}). Open this URL manually: ${url}`,
        );
      }
    }
  });

  server.on("error", (error) => {
    fail(
      `Could not start server on ${host}:${port} (${error.code || "unknown"}). ` +
        "Use `mdv view <file.md>` if socket binding is blocked in this environment.",
    );
  });
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    printHelp();
    process.exit(0);
  }

  const { command, positionals, options } = parseArgs(argv);

  if (command === "view") {
    commandView(positionals, options);
    return;
  }

  if (command === "build") {
    commandBuild(positionals, options);
    return;
  }

  if (command === "serve") {
    commandServe(positionals, options);
    return;
  }

  fail(`Unknown command: ${command}`);
}

main();
