# Mermaid Complex Rendering Test

This file is intentionally heavy. It contains multiple complex Mermaid diagrams to validate rendering fidelity and performance.

## 1) Distributed Platform Architecture

```mermaid
flowchart LR
  classDef user fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e,stroke-width:1px;
  classDef edge fill:#fef3c7,stroke:#f59e0b,color:#78350f,stroke-width:1px;
  classDef app fill:#dcfce7,stroke:#16a34a,color:#14532d,stroke-width:1px;
  classDef data fill:#ede9fe,stroke:#7c3aed,color:#4c1d95,stroke-width:1px;
  classDef ops fill:#fee2e2,stroke:#ef4444,color:#7f1d1d,stroke-width:1px;

  subgraph A["User Channels"]
    WEB["Web App"]:::user
    IOS["iOS App"]:::user
    AND["Android App"]:::user
    EXT["Partner API Clients"]:::user
  end

  subgraph B["Edge + Security"]
    DNS["Geo DNS"]:::edge
    CDN["CDN"]:::edge
    WAF["WAF + Rate Limiter"]:::edge
    API_GW["API Gateway"]:::edge
  end

  subgraph C["Application Services (Kubernetes)"]
    AUTH["Auth Service"]:::app
    USER["User Service"]:::app
    ORD["Order Service"]:::app
    INV["Inventory Service"]:::app
    PAY["Payment Service"]:::app
    SHIP["Shipping Service"]:::app
    REC["Recommendation Service"]:::app
    NOTIF["Notification Service"]:::app
    SEARCH["Search Service"]:::app
  end

  subgraph D["Data + Messaging"]
    KAFKA["Kafka Cluster"]:::data
    REDIS["Redis Cache"]:::data
    PG["PostgreSQL (Primary/Replica)"]:::data
    ES["Elasticsearch"]:::data
    S3["Object Storage"]:::data
    FEAT["Feature Store"]:::data
    ML["ML Inference API"]:::data
  end

  subgraph E["Operations + Delivery"]
    PROM["Prometheus"]:::ops
    GRAF["Grafana"]:::ops
    LOKI["Loki Logs"]:::ops
    OTEL["OpenTelemetry Collector"]:::ops
    ARGO["Argo CD"]:::ops
    CI["CI Pipeline"]:::ops
    VAULT["Secrets Vault"]:::ops
  end

  WEB --> DNS
  IOS --> DNS
  AND --> DNS
  EXT --> DNS

  DNS --> CDN --> WAF --> API_GW

  API_GW --> AUTH
  API_GW --> USER
  API_GW --> ORD
  API_GW --> SEARCH

  AUTH --> REDIS
  USER --> PG
  USER --> REDIS
  ORD --> INV
  ORD --> PAY
  ORD --> SHIP
  ORD --> KAFKA
  INV --> PG
  INV --> REDIS
  PAY --> KAFKA
  PAY --> PG
  SHIP --> KAFKA
  SEARCH --> ES
  SEARCH --> REDIS
  REC --> FEAT
  REC --> ML
  NOTIF --> KAFKA
  NOTIF --> S3

  KAFKA --> NOTIF
  KAFKA --> REC
  KAFKA --> SEARCH

  OTEL --> PROM
  OTEL --> LOKI
  PROM --> GRAF

  CI --> ARGO
  ARGO --> AUTH
  ARGO --> USER
  ARGO --> ORD
  ARGO --> INV
  ARGO --> PAY
  ARGO --> SHIP
  ARGO --> SEARCH
  ARGO --> REC
  ARGO --> NOTIF

  VAULT -. secrets .-> AUTH
  VAULT -. secrets .-> USER
  VAULT -. secrets .-> ORD
  VAULT -. secrets .-> PAY
```

## 2) Order Lifecycle Sequence (with retries and async events)

```mermaid
sequenceDiagram
  autonumber
  actor C as Customer
  participant UI as Web UI
  participant GW as API Gateway
  participant AUTH as Auth Service
  participant ORD as Order Service
  participant INV as Inventory Service
  participant PAY as Payment Service
  participant BUS as Event Bus
  participant SHIP as Shipping Service
  participant NOTIF as Notification Service

  C->>UI: Checkout
  UI->>GW: POST /orders
  GW->>AUTH: Validate JWT
  AUTH-->>GW: OK
  GW->>ORD: createOrder(cart)

  ORD->>INV: reserve(items)
  alt Inventory available
    INV-->>ORD: reservationId
  else One or more items unavailable
    INV-->>ORD: reserve_failed
    ORD-->>GW: 409 Out of stock
    GW-->>UI: Show unavailable items
  end

  ORD->>PAY: authorize(amount, method)
  alt Payment authorized
    PAY-->>ORD: authId
    ORD->>BUS: publish(OrderPlaced)
    par Async processing
      BUS->>SHIP: OrderPlaced
      SHIP-->>BUS: ShipmentCreated
    and Notifications
      BUS->>NOTIF: OrderPlaced
      NOTIF-->>C: Email + Push confirmation
    end
    ORD-->>GW: 201 Created
    GW-->>UI: Order confirmation
  else Payment soft failure
    loop up to 2 retries
      ORD->>PAY: re-authorize()
      PAY-->>ORD: timeout/decline
    end
    ORD->>INV: release(reservationId)
    ORD-->>GW: 402 Payment required
    GW-->>UI: Ask for new method
  end
```

## 3) Deployment State Machine

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> InReview: PR opened
  InReview --> Build: PR approved
  InReview --> Draft: changes requested

  Build --> Test: build passed
  Build --> Failed: build failed

  Test --> SecurityScan: tests passed
  Test --> Failed: tests failed

  SecurityScan --> Staging: scan clean
  SecurityScan --> Failed: vulnerabilities found

  Staging --> Canary: smoke checks passed
  Staging --> Failed: smoke checks failed

  Canary --> Production: metrics healthy
  Canary --> Rollback: error budget exceeded
  Rollback --> Staging: auto rollback complete

  Production --> [*]
  Failed --> Draft: fix + recommit
```

## 4) Release Gantt

```mermaid
gantt
  title Platform Release Train (Q1)
  dateFormat  YYYY-MM-DD
  excludes    weekends

  section Foundation
  Architecture hardening       :done, a1, 2026-01-02, 10d
  Security baseline            :done, a2, after a1, 7d

  section Core Services
  Auth refactor                :active, b1, 2026-01-20, 12d
  Order service split          :b2, after b1, 10d
  Inventory optimization       :b3, after b2, 8d

  section Data & Search
  Kafka topic redesign         :c1, 2026-02-10, 7d
  Search index migration       :c2, after c1, 9d
  Read replica rollout         :c3, after c2, 6d

  section Launch
  Staging soak                 :d1, 2026-03-05, 6d
  Canary 10%                   :d2, after d1, 3d
  Canary 50%                   :d3, after d2, 3d
  Full rollout                 :d4, after d3, 2d
```

## 5) Data Model (ER)

```mermaid
erDiagram
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : referenced_by
  ORDER ||--o{ PAYMENT : has
  ORDER ||--o{ SHIPMENT : generates
  WAREHOUSE ||--o{ STOCK : stores
  PRODUCT ||--o{ STOCK : tracked_in
  USER {
    uuid id PK
    string email
    string status
    datetime created_at
  }
  ORDER {
    uuid id PK
    uuid user_id FK
    string state
    decimal total_amount
    datetime created_at
  }
  ORDER_ITEM {
    uuid id PK
    uuid order_id FK
    uuid product_id FK
    int quantity
    decimal unit_price
  }
  PAYMENT {
    uuid id PK
    uuid order_id FK
    string provider
    string status
    decimal amount
  }
  SHIPMENT {
    uuid id PK
    uuid order_id FK
    string carrier
    string tracking_number
    string status
  }
  PRODUCT {
    uuid id PK
    string sku
    string name
    decimal price
  }
  WAREHOUSE {
    uuid id PK
    string code
    string region
  }
  STOCK {
    uuid id PK
    uuid warehouse_id FK
    uuid product_id FK
    int on_hand
    int reserved
  }
```
