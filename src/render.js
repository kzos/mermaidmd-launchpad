const fs = require("node:fs");
const path = require("node:path");

const MERMAID_BUNDLE_PATH = path.resolve(__dirname, "..", "assets", "mermaid.min.js");

function escapeHtml(input) {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(input) {
  return escapeHtml(input).replaceAll("\n", " ").replaceAll("\r", " ");
}

function formatInline(text) {
  let output = escapeHtml(text);
  output = output.replace(/`([^`]+)`/g, "<code>$1</code>");
  output = output.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  output = output.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  output = output.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return output;
}

function flushParagraph(chunks, htmlParts) {
  if (chunks.length === 0) {
    return;
  }
  htmlParts.push(`<p>${formatInline(chunks.join(" "))}</p>`);
  chunks.length = 0;
}

function flushList(listState, htmlParts) {
  if (!listState.type) {
    return;
  }
  htmlParts.push(`</${listState.type}>`);
  listState.type = null;
}

function flushQuote(lines, htmlParts) {
  if (lines.length === 0) {
    return;
  }
  htmlParts.push(`<blockquote><p>${formatInline(lines.join(" "))}</p></blockquote>`);
  lines.length = 0;
}

function flushCodeBlock(codeState, htmlParts) {
  if (!codeState.inCode) {
    return;
  }

  const content = codeState.lines.join("\n");
  const language = codeState.language.toLowerCase();

  if (language === "mermaid") {
    htmlParts.push(`<div class="mermaid">${escapeHtml(content)}</div>`);
  } else {
    const languageClass = language ? ` class="language-${escapeAttribute(language)}"` : "";
    htmlParts.push(`<pre><code${languageClass}>${escapeHtml(content)}</code></pre>`);
  }

  codeState.inCode = false;
  codeState.language = "";
  codeState.lines = [];
}

function renderMarkdown(markdownText) {
  const normalized = markdownText.replaceAll("\r\n", "\n");
  const lines = normalized.split("\n");

  const htmlParts = [];
  const paragraphChunks = [];
  const quoteLines = [];
  const listState = { type: null };
  const codeState = { inCode: false, language: "", lines: [] };

  for (const rawLine of lines) {
    const line = rawLine;
    const trimmed = line.trim();

    if (codeState.inCode) {
      if (trimmed.startsWith("```")) {
        flushCodeBlock(codeState, htmlParts);
      } else {
        codeState.lines.push(line);
      }
      continue;
    }

    if (trimmed.startsWith("```")) {
      flushParagraph(paragraphChunks, htmlParts);
      flushList(listState, htmlParts);
      flushQuote(quoteLines, htmlParts);

      const language = trimmed.slice(3).trim().split(/\s+/)[0] || "";
      codeState.inCode = true;
      codeState.language = language;
      codeState.lines = [];
      continue;
    }

    if (trimmed.length === 0) {
      flushParagraph(paragraphChunks, htmlParts);
      flushList(listState, htmlParts);
      flushQuote(quoteLines, htmlParts);
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph(paragraphChunks, htmlParts);
      flushList(listState, htmlParts);
      flushQuote(quoteLines, htmlParts);
      const level = headingMatch[1].length;
      htmlParts.push(`<h${level}>${formatInline(headingMatch[2])}</h${level}>`);
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph(paragraphChunks, htmlParts);
      flushList(listState, htmlParts);
      flushQuote(quoteLines, htmlParts);
      htmlParts.push("<hr />");
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph(paragraphChunks, htmlParts);
      flushList(listState, htmlParts);
      quoteLines.push(quoteMatch[1]);
      continue;
    }

    const unorderedMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (unorderedMatch) {
      flushParagraph(paragraphChunks, htmlParts);
      flushQuote(quoteLines, htmlParts);
      if (listState.type !== "ul") {
        flushList(listState, htmlParts);
        listState.type = "ul";
        htmlParts.push("<ul>");
      }
      htmlParts.push(`<li>${formatInline(unorderedMatch[1])}</li>`);
      continue;
    }

    const orderedMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (orderedMatch) {
      flushParagraph(paragraphChunks, htmlParts);
      flushQuote(quoteLines, htmlParts);
      if (listState.type !== "ol") {
        flushList(listState, htmlParts);
        listState.type = "ol";
        htmlParts.push("<ol>");
      }
      htmlParts.push(`<li>${formatInline(orderedMatch[1])}</li>`);
      continue;
    }

    flushQuote(quoteLines, htmlParts);
    flushList(listState, htmlParts);
    paragraphChunks.push(trimmed);
  }

  flushCodeBlock(codeState, htmlParts);
  flushParagraph(paragraphChunks, htmlParts);
  flushList(listState, htmlParts);
  flushQuote(quoteLines, htmlParts);

  return htmlParts.join("\n");
}

function getMermaidBundlePath() {
  return MERMAID_BUNDLE_PATH;
}

function readMermaidBundle() {
  const bundlePath = getMermaidBundlePath();
  if (!fs.existsSync(bundlePath)) {
    throw new Error(
      `Missing Mermaid bundle: ${bundlePath}. Run scripts/setup-mermaid-asset.sh to copy a local bundle.`,
    );
  }
  return fs.readFileSync(bundlePath, "utf8");
}

function mermaidInitScript({ terminalOptimized = false } = {}) {
  const theme = terminalOptimized ? "neutral" : "default";
  const fontFamily = terminalOptimized ? "monospace" : "Trebuchet MS, sans-serif";
  const htmlLabels = terminalOptimized ? "false" : "true";

  return `<script>
    (async () => {
      const diagramNodeList = document.querySelectorAll(".mermaid");
      const diagrams = Array.from(diagramNodeList);
      if (diagrams.length === 0) {
        return;
      }

      const showRenderError = (message) => {
        console.error("Mermaid rendering failed:", message);

        for (const node of diagrams) {
          if (node.querySelector("svg")) {
            continue;
          }

          const text = node.textContent || "";
          node.innerHTML =
            '<pre style="margin:0; color:#991b1b; white-space:pre-wrap;">' +
            "Mermaid render error: " +
            String(message).replace(/[<>&]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[ch])) +
            "\\n\\n" +
            text.replace(/[<>&]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[ch])) +
            "</pre>";
        }
      };

      const hasRenderedSvg = () => diagrams.some((node) => node.querySelector("svg"));

      const waitForNextTick = () =>
        new Promise((resolve) => {
          setTimeout(resolve, 0);
        });

      const mermaidLib = (typeof mermaid !== "undefined" && mermaid) || window.mermaid || globalThis.mermaid;
      if (!mermaidLib) {
        showRenderError("Mermaid failed to load (global mermaid object is missing).");
        return;
      }

      for (const node of diagrams) {
        node.textContent = (node.textContent || "").replace(/\\r\\n/g, "\\n").trim();
      }

      let initialized = false;
      let firstError = null;

      try {
        mermaidLib.initialize({
          startOnLoad: false,
          securityLevel: "loose",
          theme: ${JSON.stringify(theme)},
          fontFamily: ${JSON.stringify(fontFamily)},
          flowchart: {
            htmlLabels: ${htmlLabels},
            useMaxWidth: true
          }
        });
        initialized = true;
      } catch (error) {
        firstError = error;
      }

      if (!initialized) {
        const message = firstError && firstError.message ? firstError.message : String(firstError);
        showRenderError(message || "mermaid.initialize failed");
        return;
      }

      try {
        if (typeof mermaidLib.run === "function") {
          try {
            await mermaidLib.run({ nodes: diagramNodeList, suppressErrors: false });
            if (hasRenderedSvg()) {
              return;
            }
            firstError = firstError || new Error("mermaid.run completed without rendering any SVG.");
          } catch (runError) {
            firstError = firstError || runError;
          }
        }

        if (typeof mermaidLib.init === "function") {
          try {
            const initResult = mermaidLib.init(undefined, diagramNodeList);
            if (initResult && typeof initResult.then === "function") {
              await initResult;
            }
            await waitForNextTick();
            if (hasRenderedSvg()) {
              return;
            }
            firstError = firstError || new Error("mermaid.init completed without rendering any SVG.");
          } catch (initError) {
            firstError = firstError || initError;
          }
        }

        if (mermaidLib.mermaidAPI && typeof mermaidLib.mermaidAPI.render === "function") {
          let anyRendered = false;

          for (let index = 0; index < diagrams.length; index += 1) {
            const node = diagrams[index];
            const definition = node.textContent || "";
            const id = "mdv-mermaid-" + index + "-" + Date.now();

            try {
              const renderOutput = mermaidLib.mermaidAPI.render(id, definition);

              if (renderOutput && typeof renderOutput.then === "function") {
                const resolved = await renderOutput;
                if (resolved && resolved.svg) {
                  node.innerHTML = resolved.svg;
                  if (typeof resolved.bindFunctions === "function") {
                    resolved.bindFunctions(node);
                  }
                  anyRendered = true;
                }
                continue;
              }

              if (renderOutput && renderOutput.svg) {
                node.innerHTML = renderOutput.svg;
                if (typeof renderOutput.bindFunctions === "function") {
                  renderOutput.bindFunctions(node);
                }
                anyRendered = true;
              }
            } catch (apiError) {
              firstError = firstError || apiError;
            }
          }

          if (anyRendered) {
            return;
          }
        }

        const fallbackMessage =
          firstError && firstError.message ? firstError.message : "Mermaid API did not render any diagrams";
        showRenderError(fallbackMessage);
      } catch (error) {
        const message = error && error.message ? error.message : String(error);
        showRenderError(message);
      }
    })();
  </script>`;
}

function buildHtmlDocument({
  markdownText,
  title = "Markdown Viewer",
  inlineMermaidBundle = true,
  terminalOptimized = false,
}) {
  const bodyHtml = renderMarkdown(markdownText);
  const bundleScript = inlineMermaidBundle
    ? `<script>\n${readMermaidBundle()}\n  </script>`
    : `<script src="/__mdv/mermaid.min.js"></script>`;
  const gradientBackground = terminalOptimized
    ? "var(--bg)"
    : "linear-gradient(180deg, #e0f2fe 0%, var(--bg) 35%)";
  const bodyFontFamily = terminalOptimized
    ? '"JetBrains Mono", "Fira Code", monospace'
    : '"Iowan Old Style", "Palatino Linotype", Palatino, serif';
  const headingFontFamily = terminalOptimized
    ? '"JetBrains Mono", "Fira Code", monospace'
    : '"Avenir Next", "Trebuchet MS", sans-serif';
  const docRadius = terminalOptimized ? "6px" : "14px";
  const docShadow = terminalOptimized ? "none" : "0 15px 45px rgba(3, 105, 161, 0.12)";
  const wrapMaxWidth = terminalOptimized ? "1200px" : "980px";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #0f172a;
      --muted: #475569;
      --accent: #0369a1;
      --border: #dbeafe;
      --code-bg: #f1f5f9;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: ${gradientBackground};
      color: var(--text);
      font-family: ${bodyFontFamily};
      line-height: 1.6;
    }
    .wrap {
      max-width: ${wrapMaxWidth};
      margin: 0 auto;
      padding: 2rem 1rem 3rem;
    }
    .doc {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: ${docRadius};
      padding: 2rem;
      box-shadow: ${docShadow};
    }
    h1, h2, h3, h4, h5, h6 {
      font-family: ${headingFontFamily};
      line-height: 1.2;
      margin-top: 1.2em;
      margin-bottom: 0.5em;
    }
    a {
      color: var(--accent);
      text-decoration-thickness: 2px;
      text-underline-offset: 2px;
    }
    code {
      background: var(--code-bg);
      border-radius: 6px;
      padding: 0.15rem 0.35rem;
      font-family: "JetBrains Mono", "Fira Code", monospace;
    }
    pre {
      background: var(--code-bg);
      border-radius: 10px;
      padding: 1rem;
      overflow-x: auto;
      border: 1px solid #e2e8f0;
      white-space: pre-wrap;
      word-break: break-word;
    }
    pre code {
      background: transparent;
      padding: 0;
    }
    .mermaid {
      background: #ffffff;
      border: 1px dashed #cbd5e1;
      border-radius: 10px;
      padding: 0.6rem;
      overflow-x: auto;
    }
    ul, ol {
      padding-left: 1.35rem;
    }
    blockquote {
      border-left: 4px solid #93c5fd;
      margin: 0;
      padding: 0.2rem 0 0.2rem 0.9rem;
      color: var(--muted);
    }
    @media (max-width: 700px) {
      .doc {
        padding: 1rem;
      }
    }
  </style>
</head>
<body>
  <main class="wrap">
    <article class="doc">
${bodyHtml}
    </article>
  </main>
  ${bundleScript}
  ${mermaidInitScript({ terminalOptimized })}
</body>
</html>`;
}

module.exports = {
  buildHtmlDocument,
  getMermaidBundlePath,
};
