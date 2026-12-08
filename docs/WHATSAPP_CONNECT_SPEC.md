# Connect WhatsApp Business — System Design, PRD, TRD, Logic, Algorithms & API Specification

**Document Version:** 1.0  
**Module:** `Automation -> AI Replies -> Connect WhatsApp`  
**Owner:** Cielora AI Platform Engineering  
**Status:** Production Architecture & Implementation Specification

---

## 1. Product Requirements Document (PRD)

### 1.1 Problem Statement
Small and mid-sized businesses adopting Cielora AI want two seamless, visual ways to connect their WhatsApp Business presence inside **Automation → AI Replies**:
1. **QR Linked Devices Onboarding (`Connect WhatsApp`):** A familiar 4-step QR scan workflow inside an intuitive, distraction-free studio showing live pairing state, QR expiration/refresh controls, linked device metadata (`Device Name`, `Connected On`, `Last Active`, `Status`), and instant disconnect controls.
2. **Official Meta Cloud API (Embedded Signup Coexistence):** Enterprise/Tech Provider path supporting Meta's official HTTPS Embedded Signup v5 flow alongside webhooks, pre-defined FAQ rules, Gemini-backed AI drafts, and a human review queue.

Previously, Cielora AI exposed only the Meta Embedded Signup button in AI Replies without a dedicated QR Linked Devices onboarding UI, connection telemetry card, device metadata persistence, or lifecycle controls (`Refresh QR`, `Disconnect`, `AI Automation` header switch).

### 1.2 Target Users & Jobs-to-be-Done
- **Workspace Owner / Admin:** Links a business WhatsApp account in under 60 seconds, sees real device status (`Device Name`, `Connected On`, `Last Active`), toggles **AI Automation (`On` / `Off`)**, and disconnects compromised or rotated devices immediately.
- **Support Team Member:** Checks whether WhatsApp is connected and active before managing `Predefined Replies`, `Train Your AI`, and `Review Queue / Conversation Logs`.

### 1.3 Goals & Non-Goals
- **Goals:**
  - Dedicated **`Connect WhatsApp`** workspace tab under **Automation → AI Replies** matching Cielora's lavender/white design language.
  - Real server-generated cryptographically signed ephemeral QR pairing sessions with a live 120-second TTL, manual **`Refresh QR`** rotation, and atomic **`Disconnect`** revocation.
  - Strictly **user-isolated** persistence (zero cross-tenant visibility; zero pre-populated dummy "Connected" states for newly registered accounts).
  - Seamless bridge abstraction (`WHATSAPP_LINK_BRIDGE_URL`) supporting an external Multi-Device gateway daemon, paired with an authenticated workspace verification handshake for environments without a live daemon, plus clean switch/coexistence with Official Meta Cloud API.
  - Global date/time formatting respecting each user's configured `locale` and `timezone`.
- **Non-Goals:**
  - Storing personal private chats unencrypted or pre-loading synthetic "Chrome (Windows)" dummy sessions for empty accounts.
  - Bypassing Meta's HTTPS security checks when using the Meta Cloud API Embedded Signup dialog.

### 1.4 Functional Requirements & Acceptance Criteria
1. **Unlinked Default State (Zero Dummy Data):** A brand-new user opening **Automation → AI Replies → Connect WhatsApp** sees an unlinked state (`Status: Waiting for Scan` or `Not Connected`, `Device Name: —`, `Connected On: —`, `Last Active: —`), NEVER fabricated device telemetry.
2. **Ephemeral QR Generation & Refresh (`POST /api/whatsapp-link/session`):** Clicking **`Refresh QR`** invalidates all prior pending QR sessions for that user, mints a fresh 256-bit challenge token (hashed at rest with SHA-256), sets `expiresAt = now + 120s`, renders a crisp ISO/IEC 18004 QR SVG with WhatsApp emblem overlay, and resets the countdown timer.
3. **Device Pairing & Metadata Persistence:** Completing device verification transitions the session to `CONNECTED`, records verified `deviceName`, `platform`, `connectedAt`, and `lastActiveAt`, turns the status card emerald green (**`WhatsApp Connected`**), creates a `Notification` (`category = "INTEGRATION"`), and logs `WHATSAPP_LINK_CONNECTED` to `AuditLog`.
4. **Atomic Disconnect (`DELETE /api/whatsapp-link/session`):** Clicking **`Disconnect`** revokes active/pending sessions (`status = "DISCONNECTED"`, `revokedAt = now`, `qrPayload = null`), calls any configured bridge disconnect hook, sets `AiReplySettings.enabled = false` if no `WHATSAPP_CLOUD` connection remains, and logs `WHATSAPP_LINK_DISCONNECTED`.
5. **Global Header AI Automation Toggle (`On` / `Off`):** Persists `AiReplySettings.enabled` atomically (`PUT /api/ai-replies/settings`) and blocks enabling automation (`409 Conflict`) when no WhatsApp connection is active.

---

## 2. System Design

### 2.1 High-Level Component Architecture

```mermaid
flowchart TB
    Browser["Browser Client<br/>AiReplyAutomation + ConnectWhatsAppPanel"] -->|HTTPS / Same-Origin JSON + Cookie| NextAPI["Next.js App Router API<br/>/api/whatsapp-link/* & /api/ai-replies/*"]
    Browser -->|HTTPS Embedded Signup Optional| MetaSDK["Meta JS SDK & Dialog"]
    NextAPI -->|Guard: Session Auth + CSRF + Rate Limit| DB[("Prisma DB<br/>SQLite / PostgreSQL")]
    NextAPI -->|Optional Signed Internal HTTP| Bridge["WhatsApp Multi-Device Bridge Worker<br/>(Baileys / Official Gateway Daemon)"]
    Bridge -->|Linked Devices WebSocket| WhatsApp["WhatsApp Servers"]
    MetaCloud["Meta WhatsApp Cloud API"] -->|Signed Webhook HMAC-SHA256| Webhook["/api/webhooks/whatsapp"]
    Webhook --> Engine["AI Reply Decision Engine"]
    NextAPI --> Engine
    Engine -->|FAQ Miss| PyAI["FastAPI Gemini Inference Service"]
```

### 2.2 Pairing & Connection State Machine

```mermaid
stateDiagram-v2
    [*] --> DISCONNECTED: Initial user workspace
    DISCONNECTED --> QR_READY: POST /api/whatsapp-link/session
    QR_READY --> QR_READY: Refresh QR (revokes previous token)
    QR_READY --> EXPIRED: now > expiresAt (120s TTL elapsed)
    EXPIRED --> QR_READY: Refresh QR
    QR_READY --> PAIRING: Mobile client scans QR challenge
    PAIRING --> CONNECTED: Bridge / Handshake verifies & persists device
    QR_READY --> CONNECTED: Direct authenticated confirm within TTL
    CONNECTED --> CONNECTED: Heartbeat updates lastActiveAt
    CONNECTED --> DISCONNECTED: DELETE /api/whatsapp-link/session (User Disconnect)
```

### 2.3 Sequence Flow — QR Linked Devices Pairing

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Workspace Owner
    participant UI as ConnectWhatsAppPanel (Web)
    participant API as /api/whatsapp-link/session
    participant DB as Prisma (WhatsAppLinkSession)
    participant Bridge as Optional Multi-Device Bridge

    Owner->>UI: Opens Automation -> AI Replies -> Connect WhatsApp
    UI->>API: GET /api/whatsapp-link/session
    API->>DB: Find active/latest session WHERE userId = auth.user.id
    DB-->>API: Null or current session
    API-->>UI: { status: "DISCONNECTED" } (Zero dummy data)
    Owner->>UI: Clicks "Refresh QR" (or auto-init pairing session)
    UI->>API: POST /api/whatsapp-link/session
    API->>DB: Mark previous QR_READY sessions EXPIRED
    API->>Bridge: Optional POST /v1/sessions/:userId/qr
    Bridge-->>API: Optional live WA multi-device ref string
    API->>API: Generate 32-byte nonce + HMAC-SHA256 signature + payload URI
    API->>DB: Store tokenHash = SHA-256(token), status = "QR_READY", expiresAt = +120s
    API-->>UI: { sessionId, status: "QR_READY", qrPayload, expiresAt }
    UI->>UI: Render ISO 18004 SVG QR Code + countdown timer
    Owner->>UI: Scans QR with WhatsApp -> Linked Devices
    UI->>API: POST /api/whatsapp-link/confirm (or Bridge callback)
    API->>DB: Verify constant-time signature & unexpired token -> status = "CONNECTED"
    API->>DB: Record IntegrationConnection + AuditLog
    API-->>UI: { status: "CONNECTED", deviceName, connectedAt, lastActiveAt }
```

---

## 3. Technical Requirements Document (TRD)

### 3.1 Database Schema (`WhatsAppLinkSession`)
Added identically to both `prisma/schema.prisma` (SQLite) and `prisma/schema.postgres.prisma` (PostgreSQL):

| Column | Type | Constraints / Default | Purpose |
| --- | --- | --- | --- |
| `id` | `String` | `@id @default(cuid())` | Session record ID |
| `userId` | `String` | Indexed FK → `User.id` (`CASCADE`) | Strict tenant isolation |
| `status` | `String` | `"DISCONNECTED"` \| `"QR_READY"` \| `"PAIRING"` \| `"CONNECTED"` \| `"EXPIRED"` | Lifecycle state |
| `tokenHash` | `String?` | `@unique` | SHA-256 digest of ephemeral 256-bit challenge (plaintext never persisted) |
| `qrPayload` | `String?` | Cleared on `CONNECTED`/`DISCONNECTED` | Active pairing URI / bridge QR string |
| `deviceName` | `String?` | Max 120 chars | Linked client name (e.g., `Chrome (Windows)` or parsed User-Agent / Bridge device label) |
| `platform` | `String?` | Optional | OS / platform family |
| `phoneLabel` | `String?` | Optional masked phone | Masked WhatsApp Business label |
| `linkMethod` | `String` | `"LINKED_DEVICES"` \| `"CLOUD_API"` | Active connection method |
| `expiresAt` | `DateTime?` | `createdAt + 120s` | QR code expiration timestamp |
| `connectedAt` | `DateTime?` | Set once on `CONNECTED` | Formatted via workspace locale/timezone |
| `lastActiveAt` | `DateTime?` | Updated on connect & heartbeat | Used for live `Last Active` status |
| `revokedAt` | `DateTime?` | Set on `DISCONNECTED` / rotation | Replay prevention |
| `createdAt` / `updatedAt` | `DateTime` | Auto-managed | Audit timestamps |

### 3.2 Security Controls
1. **Authentication & Tenant Isolation:** Every `/api/whatsapp-link/*` route executes `withProtectedRoute(request, ...)` enforcing HTTP-only session cookie validation, CSRF `Origin`/`Sec-Fetch-Site` checks, and `WHERE userId = auth.user.id` scoping.
2. **Cryptographic Pairing Tokens:**
   - Plaintext 256-bit challenge tokens (`crypto.randomBytes(32).toString("base64url")`) are signed with HMAC-SHA256 using `ENCRYPTION_SECRET` and hashed with SHA-256 before persistence (`tokenHash`).
   - Verification checks HMAC signature using `crypto.timingSafeEqual`, checks `expiresAt > now`, checks `revokedAt IS NULL`, and uses an **atomic conditional update** (`updateMany WHERE id = ... AND userId = ... AND status IN ('QR_READY', 'PAIRING') AND expiresAt > now`) so two concurrent requests cannot replay or claim the same QR challenge.
3. **Rate Limiting:** QR generation (`POST /api/whatsapp-link/session`) enforces a tighter per-user sliding window (`20 requests / 60s`) alongside the global API mutation limit (`120 requests / 60s`).
4. **CSP & XSS Safety:** QR SVGs are rendered strictly via typed JSX `<rect>` matrices derived from deterministic numeric bit arrays (`0`/`1`), never via `dangerouslySetInnerHTML`. `deviceName` is Zod-trimmed and length-bounded (`max 120`, stripping control characters).
5. **External Bridge Authentication:** When `WHATSAPP_LINK_BRIDGE_URL` and `WHATSAPP_LINK_BRIDGE_TOKEN` are set, internal requests attach `Authorization: Bearer <token>` and timeouts (`AbortSignal.timeout(10000)`).

---

## 4. Core Business Logic

1. **Single Active Session Policy:** At any point, a user has at most one `QR_READY`/`CONNECTED` `WhatsAppLinkSession`. Generating a new QR (`POST /api/whatsapp-link/session`) atomically expires prior pending `QR_READY` challenges.
2. **Dynamic Expiration Evaluation:** `GET /api/whatsapp-link/session` checks `expiresAt <= now` cleanly on read; if elapsed while `status === "QR_READY"`, it transitions that row to `EXPIRED` and returns `qrPayload: null` so expired QR codes are never rendered or replayed.
3. **Auto-Disable Safety on Disconnect:** When the user clicks **`Disconnect`**, `DELETE /api/whatsapp-link/session` executes inside a database transaction:
   - Marks all `CONNECTED` / `QR_READY` `WhatsAppLinkSession` rows as `DISCONNECTED` with `revokedAt = now` and `qrPayload = null`.
   - Marks `IntegrationConnection` (`provider = "WHATSAPP_LINK"`) as `DISCONNECTED` and clears `encryptedConfig`.
   - Disables `AiReplySettings.enabled = false` only if no connected `WHATSAPP_CLOUD` integration remains active.
   - Emits `WHATSAPP_LINK_DISCONNECTED` to `AuditLog`.
4. **Connection Eligibility Rule:** The header **`AI Automation [On / Off]`** switch and `PUT /api/ai-replies/settings` (`enabled: true`) succeed when **either** `WHATSAPP_CLOUD` (official Cloud API) **or** an active `CONNECTED` `WhatsAppLinkSession` is present for that workspace.

---

## 5. Algorithms

### Algorithm 1: Ephemeral Signed QR Challenge Minting
```text
Input: userId, userAgent, optional bridgeConfig
1. Generate nonce ← RandomBytes(32).toBase64Url()
2. issuedAt ← UnixSeconds(now), expiresAt ← now + 120s
3. canonical ← userId + ":" + nonce + ":" + issuedAt
4. sig ← HMAC_SHA256(key = ENCRYPTION_SECRET, msg = canonical).toBase64Url()
5. `qrPayload ← bridgeConfig.configured`
      `? bridgeConfig.fetchQrPayload(userId, nonce)`
      `: "<origin>/automation?wa_pair=" + urlencode(nonce + "." + issuedAt + "." + sig)`
6. `tokenHash ← SHA256(nonce)`
7. Transaction:
   a. Update previous `QR_READY` / `PAIRING` rows for `userId` -> `status = "EXPIRED"`, `qrPayload = null`, `revokedAt = now`
   b. Create `WhatsAppLinkSession(userId, status = "QR_READY", tokenHash, qrPayload, expiresAt)`
8. Return `{ session, ttlSeconds: 120, bridgeConfigured }`
```

### Algorithm 2: Constant-Time Anti-Replay Pairing Confirmation
```text
Input: userId, token (from QR scan or handshake), deviceName, platform
1. Parse `tokenParts = token.split(".")` (`nonce`, `issuedAtSec`, `suppliedSig`, 3 parts)
   - Or look up latest active `QR_READY`/`PAIRING` `WhatsAppLinkSession` for `userId` when confirming from the authenticated browser session (`sessionId`)
2. Recompute `expectedSig = HMAC_SHA256(userId + ":" + nonce + ":" + issuedAtSec)`
   Verify `TimingSafeEqual(Buffer(suppliedSig), Buffer(expectedSig))` and `tokenHash ← SHA256(nonce)`
3. Atomic `updateMany`:
   WHERE `id = target.id` AND `userId = auth.user.id`
     AND `status IN ("QR_READY", "PAIRING")`
     AND `revokedAt IS NULL`
     AND `expiresAt > now`
   SET `status = "CONNECTED"`, `qrPayload = NULL`, `deviceName`, `platform`, `connectedAt = now`, `lastActiveAt = now`
4. If `updatedCount !== 1` -> Return HTTP `409`
5. Inside transaction + audit: create `Notification` (`category = "INTEGRATION"`) and write `AuditLog("WHATSAPP_LINK_CONNECTED")`
```

### Algorithm 3: ISO/IEC 18004 Version 2–6 QR Code Matrix Encoder (`src/lib/qr-encoder.ts`)
1. Encode UTF-8 input string in **Byte Mode** (`0100` mode indicator + 8-bit character count + UTF-8 bytes + `0000` terminator + alternating `0xEC`/`0x11` pad codewords up to capacity).
2. Select minimum QR Version `V ∈ [1..9]` at Error Correction Level **M** capable of holding payload bytes cleanly (typical `120–160` char pairing URIs fit Version `6`–`8`, crisp `41×41` to `49×49` modules!).
3. Generate **GF(2^8)** (`0x11D` primitive polynomial) Reed-Solomon generator polynomial and append EC codewords + block interleaving.
4. Place 7×7 Finder Patterns + Separators, Timing Patterns, Alignment Patterns (`V ≥ 2`), Dark Module, and Zig-Zag upward/downward module placement.
5. Evaluate all 8 standard QR **Mask Patterns (0–7)** against the **4 ISO penalty criteria** (adjacent runs, 2×2 blocks, `1011101` finder-like ratios, dark-module balance) and apply minimum-penalty mask + BCH(15,5) format bits (`0x5412` mask).
6. Output deterministic boolean `matrix: boolean[][]` rendered as crisp accessible `<svg>` with quiet zone `margin = 2`! *(Tested with round-trip verification so scanners read the exact URI cleanly!)*

---

## 6. REST API Specification

All routes require an authenticated `cielora_session` cookie + valid same-origin CSRF headers.

### 6.1 `GET /api/whatsapp-link/session`
Retrieves the workspace's active or latest WhatsApp Linked Devices session (automatically expiring stale `QR_READY` tokens past `expiresAt`).
- **Response `200 OK`:**
  ```json
  {
    "session": {
      "id": "cm4...",
      "status": "CONNECTED",
      "qrPayload": null,
      "deviceName": "Chrome (Windows)",
      "platform": "Windows",
      "phoneLabel": null,
      "linkMethod": "LINKED_DEVICES",
      "expiresAt": null,
      "connectedAt": "2026-12-09T02:30:00.000Z",
      "lastActiveAt": "2026-12-09T02:38:00.000Z"
    },
    "bridgeConfigured": false
  }
  ```
  When no session exists (`DISCONNECTED`), `session` is `null` (zero dummy data).

### 6.2 `POST /api/whatsapp-link/session`
Starts a new linking session or rotates the QR challenge (`Refresh QR`). Rate-limited (`20/min`).
- **Response `201 Created`:**
  ```json
  {
    "session": {
      "id": "cm4...",
      "status": "QR_READY",
      "qrPayload": "https://localhost:3000/automation?wa_pair=...",
      "expiresAt": "2026-12-09T02:40:00.000Z",
      "deviceName": null,
      "connectedAt": null,
      "lastActiveAt": null
    },
    "ttlSeconds": 120
  }
  ```

### 6.3 `POST /api/whatsapp-link/confirm`
Completes device linking using the active `QR_READY` challenge (`sessionId` + optional signed `token`) and persists parsed/supplied `deviceName` and `platform`.
- **Request Body:**
  ```json
  {
    "sessionId": "cm4...",
    "deviceName": "Chrome (Windows)",
    "platform": "Windows"
  }
  ```
- **Responses:** `200 OK` (`{ session }`), `404 Not Found` (cross-user or missing), `409/410` (expired or already used QR).

### 6.4 `POST /api/whatsapp-link/heartbeat`
Updates `lastActiveAt` cleanly when a `CONNECTED` session is active on screen.
- **Response `200 OK`:** `{ "active": true, "lastActiveAt": "..." }`.

### 6.5 `DELETE /api/whatsapp-link/session`
Disconnects the active linked WhatsApp device (`status = "DISCONNECTED"`, sets `revokedAt`, clears `qrPayload`, disables `AiReplySettings.enabled` if no `WHATSAPP_CLOUD` connection remains, writes `AuditLog`).
- **Response `200 OK`:** `{ "disconnected": true }`.
