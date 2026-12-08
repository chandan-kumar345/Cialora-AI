# AI Reply Automation

**Status:** Feature implementation and product/technical specification  
**Owner:** Cielora AI Automation  
**UI entry point:** Automation → AI Replies

## Product requirements

### Problem

Small teams receive repeated WhatsApp questions and need a safe way to answer quickly without losing their preferred tone or handing account credentials to an unofficial WhatsApp Web session.

### Goal

Connect an eligible WhatsApp Business number through Meta’s official signup flow, answer known questions with approved replies, draft new answers using workspace guidance, and route uncertain or sensitive questions to a teammate.

### Users

- A workspace owner connects the business number, defines reply rules, writes business guidance, and chooses review or automatic sending.
- A support teammate reviews AI drafts, edits the response, sends it, or dismisses it.

### In scope

- Official WhatsApp Business Platform onboarding using Embedded Signup v5, with Business App onboarding enabled by default.
- FAQ rules with trigger phrases, priority, active toggle, and a fixed approved reply.
- AI guidance covering business facts, tone, constraints, handoff phrases, and approved customer/answer examples.
- Reply preview, confidence-aware auto-send mode, review queue, and signed webhook processing.
- Workspace-scoped settings, rule, example, and reply event storage.
- Python FastAPI inference service using Gemini when configured.

### Out of scope for this increment

- Unofficial WhatsApp Web session scraping or QR-login libraries.
- Bulk outbound messaging, campaign templates, voice transcription, contact/history synchronization, and multi-agent conversation assignment.
- Fine-tuning a model. Training examples are retrieval-time style examples, not weight updates.

### User stories and acceptance criteria

1. As an owner, I can connect WhatsApp Business through Meta and see the connected state only after the server exchanges the signup code and verifies the phone number against the WABA.
2. As an owner, I can define a question topic, trigger phrases, and approved answer. Active rules run in ascending priority order before generative AI.
3. As an owner, I can describe the business, choose a tone, specify response boundaries, add approved examples, and define phrases that require human review.
4. As an owner, I can preview a response to a sample question before activating the workflow.
5. As an owner, I can choose review mode or automatic mode. Review mode never sends a generated reply without teammate approval.
6. In automatic mode, a matching FAQ may send immediately. An AI answer is sent only when its confidence reaches the configured threshold and no handoff rule applies. Other messages enter the review queue.
7. As a teammate, I can edit and send or dismiss a pending reply. A reply cannot be sent through Cloud API after its customer-service window expires.
8. Duplicate Meta webhook message IDs cannot produce duplicate reply events or automatic sends.
9. Every API read/write is scoped to the authenticated workspace. Meta webhook requests are accepted only after signature validation.

## Product design

### Main screen

The Automation tab row gains **AI Replies**. The feature uses the existing Cielora lavender, violet, and white card system.

The AI Replies screen contains four sections:

| Section | Main controls | Purpose |
| --- | --- | --- |
| Overview | WhatsApp connection, review/auto mode, enable switch, confidence slider, reply preview, flow summary | Set up the number and choose how messages are handled |
| Predefined replies | Topic, comma-separated trigger phrases, approved reply, priority order, active toggle | Respond consistently to common questions |
| Train your AI | Business facts, tone, instructions, handoff phrases, handoff text, approved examples | Ground generated replies in the workspace’s real policies and writing style |
| Review queue | Customer message, draft, confidence, source, editable reply, approve/send, dismiss | Keep a person in control when confidence or policy requires it |

### Connection state

The screen launches Meta Embedded Signup v5. Business App onboarding is enabled by default; when the owner chooses an existing WhatsApp Business app number, Meta asks them to confirm access in WhatsApp Business and enter a verification code. This flow does not create a local QR for linking devices. Meta unlinks existing companion devices during onboarding, and the owner can link supported devices again after setup. The screen explains these steps before opening Meta.

The connection is marked ready after the server exchanges the one-time signup code, verifies the selected phone number belongs to the returned WABA, and stores the access token encrypted. The signup message listener forwards Meta's completion, cancellation, and error events to the workspace audit log without storing the exchangeable code. Users can configure FAQs and AI guidance before connecting, but cannot enable live replies until the connection and webhook signing settings are configured.

Meta's current Coexistence requirements include a WhatsApp Business app version of 2.24.17 or newer, an approved Tech Provider or Solution Partner, HTTPS, and Embedded Signup session logging. The v5 session returns Messaging account IDs rather than the single v4 `waba_id`; the signup handler accepts either payload shape. Verify the partner configuration and requested permissions in Meta before offering signup to customers.

### Interaction states

- **Disconnected:** show the Meta connect action and explain partner/eligibility requirements.
- **Connected, replies off:** show the linked Business account and setup status.
- **Review mode:** drafts remain in the queue until a teammate approves them.
- **Automatic mode:** FAQ rules can send, while AI drafts require the configured confidence threshold and no handoff signal.
- **Service unavailable:** known FAQ rules remain usable; unmatched questions are queued with a reason and no fabricated reply.
- **Expired reply window:** show the expired-window reason and require an approved message template for later outbound contact.

## System design

```mermaid
flowchart LR
  Owner[Workspace owner / teammate] --> UI[Next.js Automation UI]
  UI --> API[Protected Next.js API routes]
  API --> DB[(Prisma database)]
  UI --> ES[Meta Embedded Signup]
  ES --> API
  Meta[WhatsApp Business Platform] -->|Signed inbound webhook| WH[Webhook route]
  WH --> DB
  WH --> DECIDE[Reply decision engine]
  DECIDE -->|FAQ match| WH
  DECIDE -->|No FAQ match| PY[Private Python FastAPI service]
  PY --> GEM[Gemini API]
  WH -->|Cloud API text reply| Meta
  Teammate -->|approve/edit/dismiss| API
```

### Responsibilities

- **Next.js / TypeScript control plane:** authentication, tenant-scoped persistence, signup code exchange, webhook verification, deterministic FAQ matching, Cloud API send, review workflow, and UI.
- **Python / FastAPI inference service:** bounded prompt construction, Gemini request, structured-output parsing, confidence and handoff result. It has no direct database access and accepts only internal service-authenticated requests.
- **Prisma / SQLite or PostgreSQL:** stores workspace settings, FAQ rules, approved examples, integration reference, and reply events.
- **Meta Cloud API:** owns WhatsApp account linking, inbound delivery, outbound message enforcement, and customer-service window policy.

### Data model

| Model | Important fields | Isolation / integrity |
| --- | --- | --- |
| `IntegrationConnection` | `providerAccountId`, encrypted config, provider, status | Unique per user/provider and provider/account ID; webhook routing cannot select an ambiguous tenant |
| `AiReplySettings` | `enabled`, `mode`, `confidenceThreshold`, business description, tone, instructions, handoff terms/message | One row per user |
| `AiReplyRule` | title, trigger terms JSON, reply text, priority, active | Indexed by user and active/priority |
| `AiReplyExample` | customer message, approved reply, active | Indexed by user and active |
| `AiReplyEvent` | unique Meta message ID, phone number ID, customer WhatsApp ID, inbound text, suggestion, sent text, source, status, confidence | Every query is workspace-scoped; unique Meta ID provides webhook deduplication |

Credentials remain encrypted with the existing AES-256-GCM vault. Reply events store text needed for support review, so production retention and deletion should follow the workspace’s privacy policy.

## Technical design

### API surface

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/ai-replies/settings` | Return workspace settings, rules, examples, recent events, connection readiness, and configured service flags |
| `PUT` | `/api/ai-replies/settings` | Atomically save settings, FAQ rules, and approved examples |
| `POST` | `/api/ai-replies/preview` | Generate a non-sending preview from the current workspace guidance |
| `PATCH` | `/api/ai-replies/events/{id}` | Approve/edit/send or dismiss a pending event |
| `POST` | `/api/integrations/whatsapp/signup/session` | Record allowlisted Embedded Signup lifecycle details in the audit log |
| `GET` | `/api/webhooks/whatsapp` | Meta webhook challenge verification |
| `POST` | `/api/webhooks/whatsapp` | Validate signature, deduplicate inbound message, decide, review, or reply |
| `GET` | `http://ai-reply:8000/health` | Private service health probe |
| `POST` | `http://ai-reply:8000/v1/reply` | Internal Gemini-backed reply draft |

Mutating application APIs use the existing authenticated route guard, CSRF validation, payload validation, and rate limiting. The Meta webhook is public by design and relies on HMAC signature verification. Session event logging stores allowlisted IDs and error metadata only; it never stores the short-lived authorization code.

### Message decision algorithm

```text
receive signed Meta webhook
for each text message:
    resolve integration by provider + phone_number_id
    load only that workspace's enabled settings, rules, and examples
    if no enabled settings: acknowledge without sending
    if Meta message ID already exists: acknowledge duplicate
    normalize text using Unicode NFKC, lowercase, punctuation/space normalization
    if any human handoff phrase matches:
        create PENDING_REVIEW event with handoff message and reason
    else:
        scan active FAQ rules ordered by ascending priority
        if any trigger phrase matches as a whole normalized phrase:
            use its exact approved reply with high deterministic confidence
        else:
            call private Python service with business facts, tone,
            constraints, and a bounded set of approved examples
            if service fails or result is malformed:
                create PENDING_REVIEW event without inventing an answer
            else if model recommends handoff or confidence is below threshold:
                create PENDING_REVIEW event
            else:
                create SENDING event before attempting Cloud API send
                send a text response using the encrypted access token
                mark SENT or SEND_FAILED; never auto-retry an uncertain send
```

Each incoming message creates at most one event through a unique Meta message ID. Creating the event before an outbound call prevents webhook retries from silently sending the same reply twice. A `SEND_FAILED` result is visible to the team; the webhook does not retry a send whose provider outcome may be ambiguous.

### Python inference logic

The FastAPI service requires a shared bearer token and `GEMINI_API_KEY`. It calls the Google GenAI Interactions API with a response schema and `store=false`, so each draft is stateless. The model receives:

1. Business description, selected tone, and explicit response instructions.
2. Up to twelve active approved examples.
3. The customer message clearly marked as untrusted data.
4. A strict JSON response shape with reply text, confidence from zero to one, handoff flag, and short reason.

The service rejects invalid or empty model output and caps reply length. TypeScript applies the workspace confidence threshold. The model name is configurable and defaults to Gemini 3.8 Flash. The Python service has no database credentials.

### WhatsApp connection and webhook setup

1. Create/configure a Meta app as an approved Tech Provider or Solution Partner. Create an Embedded Signup v5 Facebook Login for Business configuration and select WhatsApp Cloud API. Enable **Login with the JavaScript SDK** and **Enforce HTTPS**, and add your HTTPS app origin (for local dev: run `npm run dev:https` and add `https://localhost:3000/`) to **Allowed Domains for the JavaScript SDK**.
2. Set `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, and `META_GRAPH_VERSION`. Set `META_PARTNER_SOLUTION_ID` only when using an approved Solution Partner integration; independent Tech Providers can omit it.
3. Set the public callback to `https://<app-host>/api/webhooks/whatsapp`, configure a high-entropy `META_WEBHOOK_VERIFY_TOKEN`, verify the GET challenge, and enable the `messages` webhook field in the Meta App Dashboard. After signup resolves the WABA and phone number, the server subscribes the WABA to the app through `/{waba-id}/subscribed_apps`.
4. Configure app signing so the POST body can be verified with `X-Hub-Signature-256` and `META_APP_SECRET`.
5. Complete the official Embedded Signup from **Automation → AI Replies**. The owner confirms access in WhatsApp Business and enters the verification code when Meta prompts. Existing linked devices will be unlinked during setup and can be linked again afterward.
6. Configure the private AI service with a strong shared service token and `GEMINI_API_KEY`. With Docker Compose, start it using `docker compose --profile ai-replies up --build`.
7. Add business facts, FAQ rules, and approved examples. Test preview, choose Review mode, enable the workflow, and move to Auto mode only when the replies are approved.

### WhatsApp policy and operational behavior

- Inbound customer messages start/open the Cloud API customer-service window. Free-form replies are sent only in response to inbound messages. The review endpoint refuses free-form replies after 24 hours and directs the operator to an approved template.
- No message is sent on unknown facts, model outage, low confidence, handoff keywords, or explicit human escalation.
- The implementation only processes inbound text messages in this increment. Non-text messages are ignored until media/transcription handling is added.
- In Coexistence, WhatsApp Business App and Cloud API behavior have Meta-defined limits. The app never attempts to control personal WhatsApp linked-device sessions.
- AI confidence is model-estimated rather than calibrated. Review mode is the default; owners should inspect drafts before enabling automatic AI sends.
- This increment handles inbound text messages and does not synchronize historical chats or mirror messages sent from the WhatsApp Business app.

## Environment and deployment

Copy these optional keys into the deployment environment:

```dotenv
META_APP_ID=
META_APP_SECRET=
META_LOGIN_CONFIG_ID=
# Optional: only for onboarding through a Solution Partner
META_PARTNER_SOLUTION_ID=
META_GRAPH_VERSION=v27.0
META_WEBHOOK_VERIFY_TOKEN=<high-entropy-random-value>
AI_REPLY_SERVICE_URL=http://ai-reply:8000
AI_REPLY_SERVICE_TOKEN=<separate-high-entropy-random-value>
AI_REPLY_MODEL=gemini-3.8-flash
GEMINI_API_KEY=
```

The private FastAPI container is optional for the main app to start. When it is unavailable, configured FAQ replies still work and unmatched messages go to review without a generated answer.

The webhook currently processes message events synchronously. Add a durable queue and worker before using this for sustained high-volume traffic.

The Docker app does not run schema changes automatically. Back up the database, then apply the additive schema before deploying:

    # Local SQLite
    npx prisma db push --schema prisma/schema.prisma

    # Production PostgreSQL
    npx prisma db push --schema prisma/schema.postgres.prisma

## Failure handling and safeguards

- Invalid Meta signatures return `401`; failed webhook verification returns `403`.
- Unknown phone numbers or disabled workspace automation do not trigger a send.
- Duplicate webhook IDs are acknowledged without creating a second event.
- Meta and Gemini requests use timeouts. Provider/model failures result in a review item or a visible failed-send state.
- Access tokens stay in the existing encrypted integration field and never appear in UI/API responses.
- User-generated customer text is treated as untrusted model input. Model suggestions are capped and schema-validated before use.
- Existing database isolation rules apply to all settings, rules, examples, and events.

## Implementation status and production dependencies

The repository now includes the Automation → AI Replies UI, workspace persistence, FAQ-first reply engine, review queue APIs, signed WhatsApp webhook, Meta Coexistence signup flag, and a private Python FastAPI/Gemini service. Actual live replies require Meta partner approval, public webhook configuration, valid credentials, and the Python/Gemini service for model-generated answers. FAQ rules do not require Gemini.

## References

- [Meta Embedded Signup v5](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/version-5)
- [Meta Embedded Signup implementation and session logging](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/implementation)
- [Meta onboarding for WhatsApp Business app users and Coexistence](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)
- [Meta WABA subscribed apps](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps)
- [Meta customer service windows](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages#customer-service-windows)
- [Meta WhatsApp Business Platform overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
- [Google GenAI Python SDK and Interactions API](https://github.com/googleapis/python-genai)
- [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output)
