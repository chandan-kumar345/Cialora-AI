# Cielora AI — Automation Studio Architecture & System Design

**Module:** `/automation` (`Post Scheduler`, `WhatsApp Linked Devices QR`, `AI Reply Engine`, `AI Training`, `Workflows`)  
**Stack:** Next.js 15 App Router · Prisma (SQLite dev / MongoDB Atlas prod) · Vercel Daemon (`whatsapp_bridge`) · FastAPI Gemini Service (`cielora-ai-reply`) · Meta Graph API (`v27.0`)

---

## 1. End-to-End System Architecture

```mermaid
flowchart TB
    Browser["Browser Client\n/automation Studio"] -->|HTTPS + Session Cookie + CSRF| NextAPI["Next.js App Router APIs\n/api/social · /api/social/dispatch\n/api/whatsapp-link/* · /api/ai-replies/* · /api/automation/*"]
    NextAPI --> DB[("MongoDB Atlas / SQLite\nSocialPost · WhatsAppLinkSession\nWhatsAppBridgeCommand · WhatsAppBridgeAuth\nAiReplySettings · AiReplyRule · AiReplyExample\nAiReplyEvent · AutomationWorkflow")]

    subgraph Publishing["1. Social Post Publishing Pipeline"]
        NextAPI --> Scheduler["src/lib/social-scheduler.ts"]
        Scheduler -->|AES-256-GCM decrypted token| MetaGraph["Meta Graph API v27.0\nInstagram & Facebook Pages"]
    end

    subgraph WhatsApp["2. WhatsApp Linked Devices Pipeline (Vercel Daemon)"]
        NextAPI -->|enqueue START_QR / DISCONNECT / SEND_TEXT| DB
        Daemon["Vercel Daemon: daemon.mjs\n(1Gi · iad1 · Baileys v7)"] -->|polls WhatsAppBridgeCommand| DB
        Daemon -->|encrypted Signal creds| DB
        Daemon <-->|Persistent WebSocket| WA["WhatsApp Multi-Device Servers"]
    end

    subgraph AIBrain["3. AI Reply Decision Engine"]
        Daemon -->|inbound text / caption| Decision["Handoff -> Priority FAQ -> Gemini AI -> Confidence Gate"]
        NextAPI -->|preview / Cloud webhook| Decision
        Decision -->|POST /v1/reply| PyAI["FastAPI Gemini Service\ncielora-ai-reply"]
    end
```

---

## 2. Core User Journey (4-Step Unified Studio)

1. **Overview** — Live readiness strip across all four pillars from real workspace database state (zero dummy data):
   - Instagram & Facebook connections + scheduled queue count
   - WhatsApp status (`CONNECTED` / `PAIRING` / `QR_READY` / `DISCONNECTED`, device name, active method)
   - AI Reply Engine live toggle (`On` / `Off`, `AUTO` vs `REVIEW`, confidence threshold)
   - Training readiness (active FAQ rules + approved few-shot examples + pending human reviews)
2. **Post Scheduler (`Instagram` & `Facebook`)** — Cross-platform composer supporting single or simultaneous **Instagram + Facebook** scheduling, live platform previews, media URL rendering, timezone-aware schedule timestamps, Queue + Calendar grouping, duplicate/reschedule/delete, and honest **Dispatch Due Queue** execution via Meta Graph API (never marks posts published to Meta unless Meta confirms a post ID, or the user explicitly marks a manual post published).
3. **WhatsApp & AI Studio** — Single unified workflow:
   - **Step 1 — Connect WhatsApp**: Live **Linked Devices QR** pairing powered by the persistent `whatsapp_bridge` Vercel Daemon (`MongoDB`-backed encrypted auth state) or optional **Official Cloud API** embedded signup.
   - **Step 2 — Enable & Configure AI Reply**: Atomic On/Off switch (`409 Conflict` if WhatsApp is disconnected), `REVIEW` (human approval) vs `AUTO` (instant send), confidence threshold slider, tone, handoff keywords, and handoff message.
   - **Step 3 — Train Your AI**: Business profile, instructions, prioritized **FAQ rules** (deterministic exact-phrase match at `0.98` confidence), **Approved Examples** (few-shot prompts for Gemini), and an inline **Live AI Simulator** (`POST /api/ai-replies/preview`).
   - **Step 4 — Conversation Logs & Review Queue**: Inspect inbound messages, edit suggested drafts, **Approve & Send** (routes through daemon / HTTP bridge / Cloud API), or **Dismiss**.
4. **Workflows & Architecture** — Manage `If → Then` workspace automation rules (`/api/automation`) and view live integration health.

---

## 3. Data Flow & State Machines

### 3.1 WhatsApp Linked Devices QR Lifecycle

```mermaid
sequenceDiagram
    actor Owner
    participant UI as WhatsApp & AI Studio
    participant API as POST /api/whatsapp-link/session
    participant DB as MongoDB
    participant Daemon as Vercel Daemon (daemon.mjs)
    participant WA as WhatsApp Servers

    Owner->>UI: Click "Generate QR"
    UI->>API: POST /api/whatsapp-link/session
    API->>DB: Expire stale QRs, create WhatsAppLinkSession (QR_READY)
    API->>DB: Insert WhatsAppBridgeCommand (START_QR, PENDING)
    Daemon->>DB: Atomic findOneAndUpdate (PENDING -> PROCESSING)
    Daemon->>WA: makeWASocket() + fresh Noise keys
    WA-->>Daemon: Live QR challenge ref
    Daemon->>DB: Save qrPayload + expiresAt, mark command DONE
    API-->>UI: 201 { session, ttlSeconds }
    Owner->>WA: Scan QR in WhatsApp -> Linked Devices
    WA-->>Daemon: isNewLogin -> connection: open
    Daemon->>DB: Store AES-256-GCM creds in WhatsAppBridgeAuth
    Daemon->>DB: Update session CONNECTED + Notification + AuditLog
    UI->>API: Poll GET /api/whatsapp-link/session (2.5s)
    API-->>UI: { status: "CONNECTED", deviceName, platform }
```

### 3.2 Inbound AI Reply Decision Pipeline

```mermaid
flowchart LR
    Msg["Inbound WhatsApp Text"] --> Active{"AI Settings Enabled?"}
    Active -->|No| Ignore["Ignore"]
    Active -->|Yes| Handoff{"Matches Handoff Keyword?"}
    Handoff -->|Yes| QueueH["source: HANDOFF\nstatus: PENDING_REVIEW"]
    Handoff -->|No| FAQ{"Matches Active FAQ Rule\n(sorted by priority asc)?"}
    FAQ -->|Yes| UseFAQ["source: FAQ\nconfidence: 0.98"]
    FAQ -->|No| AI["POST /v1/reply\n(FastAPI Gemini + few-shot examples)"]
    AI --> Gate{"mode === AUTO\n&& !needsReview\n&& confidence >= threshold?"}
    UseFAQ --> Gate
    Gate -->|Yes| Send["Send via live Baileys socket\nstatus: SENT / SEND_FAILED"]
    Gate -->|No| QueueA["Queue for human approval\nstatus: PENDING_REVIEW"]
```

### 3.3 Social Post Scheduler Dispatch Flow

```mermaid
flowchart LR
    Compose["Compose Post\nIG / FB / Both"] --> Store["POST /api/social\nCreates SocialPost per platform"]
    Store --> Queue["status: SCHEDULED\nscheduledAt (UTC ISO)"]
    Queue --> Dispatch["POST /api/social/dispatch\n(Manual or future cron trigger)"]
    Dispatch --> Conn{"IntegrationConnection\nCONNECTED + token?"}
    Conn -->|No| Skip["Keep SCHEDULED\nReport skippedNoConnection"]
    Conn -->|Yes| Graph["Meta Graph API v27.0\nFB /feed|/photos · IG /media+/media_publish"]
    Graph -->|200 + post id| Pub["status: PUBLISHED\npublishedAt = now + AuditLog"]
    Graph -->|Error| Keep["Keep SCHEDULED\nReturn actionable error"]
```

---

## 4. Security, Multi-Tenancy & Reliability Invariants

- **Strict Tenant Isolation**: Every query, update, delete, command, and event filters by `userId` (`session.user.id`).
- **Encrypted Secrets at Rest**: Integration tokens and Baileys Signal keys (`WhatsAppBridgeAuth`) use **AES-256-GCM** with `ENCRYPTION_SECRET`.
- **Idempotency**: Inbound messages use unique `metaMessageId` keys (`wa_link:${userId}:${messageId}`), ignoring duplicate MongoDB `11000` / Prisma `P2002` errors.
- **No Fabricated Delivery**: Social posts never claim Meta publication without a confirmed Graph API ID; AI replies never enable (`409`) without a live WhatsApp connection; empty accounts start with zero dummy data.
- **Runtime Portability**: `services/whatsapp_bridge/` ships both `daemon.mjs` (Vercel Daemon MongoDB-poll mode) and `server.mjs` (Render/Railway/VPS HTTP bridge mode).

---

## 5. API Contract Summary

| Method & Route | Purpose | Auth |
| --- | --- | --- |
| `GET /api/social?status=` | List workspace social posts | Session |
| `POST /api/social` | Create draft / scheduled / published post (`platform` or `platforms[]`) | Session + CSRF |
| `PATCH /api/social/[id]` | Edit, reschedule, or update status | Session + CSRF |
| `DELETE /api/social/[id]` | Delete post | Session + CSRF |
| `POST /api/social/dispatch` | Publish due `SCHEDULED` IG/FB posts (or one `postId`) via Meta Graph API | Session + CSRF |
| `GET / POST / DELETE /api/whatsapp-link/session` | Poll status, start live QR via daemon/bridge/local Baileys, disconnect | Session + CSRF |
| `POST /api/whatsapp-link/bridge/events` | External HTTP bridge callback receiver | Bearer Token |
| `GET / PUT /api/ai-replies/settings` | Load workspace AI state / persist settings, FAQ rules & examples | Session + CSRF |
| `POST /api/ai-replies/preview` | Dry-run AI Reply simulator against unsaved drafts | Session + CSRF |
| `PATCH /api/ai-replies/events/[id]` | Approve & send or dismiss queued WhatsApp replies | Session + CSRF |
| `GET / POST /api/automation` | List / create workflow rules | Session + CSRF |
| `PATCH / DELETE /api/automation/[id]` | Update / pause / delete workflow rule | Session + CSRF |
| `POST /api/automation/[id]/trigger` | Execute active workflow rule and record notification | Session + CSRF |
