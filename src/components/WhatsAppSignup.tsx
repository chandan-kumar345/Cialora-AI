"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

type Config = {
  appId: string;
  configId: string;
  solutionId?: string;
  version: string;
};
type Facebook = {
  init(options: { appId: string; version: string; cookie: boolean; xfbml: boolean }): void;
  login(
    callback: (response: { authResponse?: { code?: string } }) => void,
    options: object
  ): void;
};
type Attempt = {
  code?: string;
  wabaId?: string;
  phoneNumberId?: string;
  timer?: number;
};
type SignupSessionMessage = {
  type?: string;
  event?: string;
  data?: {
    business_id?: string;
    waba_id?: string;
    messaging_account_ids?: string[];
    primary_waac_ids?: string[];
    phone_number_id?: string;
    is_on_biz_app?: boolean;
    current_step?: string;
    error_code?: string | number;
    error_message?: string;
    session_id?: string;
    timestamp?: string | number;
  };
};

const SESSION_EVENTS = [
  "FINISH",
  "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
  "FINISH_ONLY_WABA",
  "FINISH_GRANT_ONLY_API_ACCESS",
  "CANCEL",
  "ERROR",
] as const;

export default function WhatsAppSignup({
  onConnected,
  onNeedsSelection,
}: {
  onConnected: () => void;
  onNeedsSelection?: () => void;
}) {
  const [config, setConfig] = useState<Config>();
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"signup" | "saving">("signup");
  const [error, setError] = useState("");
  const [originInfo, setOriginInfo] = useState<{
    isHttps: boolean;
    origin: string;
    host: string;
    httpsUrl: string;
  }>({ isHttps: true, origin: "", host: "localhost:3000", httpsUrl: "" });
  const sdk = useRef<Facebook | undefined>(undefined);
  const active = useRef<Attempt | undefined>(undefined);
  const connected = useRef(onConnected);
  connected.current = onConnected;
  const needsSelectionRef = useRef(onNeedsSelection);
  needsSelectionRef.current = onNeedsSelection;

  const loadConfig = useCallback(async (signal?: AbortSignal) => {
    setLoadingConfig(true);
    setReady(false);
    setConfig(undefined);
    setError("");
    try {
      const response = await fetch("/api/integrations/whatsapp/signup", {
        signal,
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to load Meta signup settings.");
      }
      setConfig(data);
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load Meta signup settings."
        );
      }
    } finally {
      if (!signal?.aborted) setLoadingConfig(false);
    }
  }, []);

  function recordSessionEvent(message: SignupSessionMessage) {
    if (
      !message.event ||
      !SESSION_EVENTS.includes(message.event as (typeof SESSION_EVENTS)[number])
    ) {
      return;
    }

    const data = message.data ?? {};
    void fetch("/api/integrations/whatsapp/signup/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: message.event,
        data: {
          businessId: data.business_id,
          wabaId: data.waba_id ?? data.messaging_account_ids?.[0],
          messagingAccountIds: data.messaging_account_ids,
          phoneNumberId: data.phone_number_id,
          isOnBusinessApp: data.is_on_biz_app,
          currentStep: data.current_step,
          errorCode:
            data.error_code === undefined ? undefined : String(data.error_code),
          sessionId: data.session_id,
          timestamp:
            data.timestamp === undefined ? undefined : String(data.timestamp),
        },
      }),
      keepalive: true,
    }).catch(() => undefined);
  }

  useEffect(() => {
    const isHttps = window.location.protocol === "https:";
    setOriginInfo({
      isHttps,
      origin: window.location.origin,
      host: window.location.host,
      httpsUrl: `https://${window.location.host}${window.location.pathname}${window.location.search}`,
    });

    const controller = new AbortController();
    void loadConfig(controller.signal);

    function receive(event: MessageEvent) {
      const attempt = active.current;
      const trustedOrigins = [
        "https://www.facebook.com",
        "https://web.facebook.com",
        "https://business.facebook.com",
      ];
      if (!attempt || !trustedOrigins.includes(event.origin)) return;
      let message: SignupSessionMessage;
      try {
        message =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (message?.type !== "WA_EMBEDDED_SIGNUP") return;
      recordSessionEvent(message);
      if (
        message.event === "FINISH" ||
        message.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" ||
        message.event === "FINISH_ONLY_WABA" ||
        message.event === "FINISH_GRANT_ONLY_API_ACCESS"
      ) {
        attempt.wabaId =
          message.data?.waba_id ??
          message.data?.messaging_account_ids?.[0] ??
          message.data?.primary_waac_ids?.[0];
        attempt.phoneNumberId = message.data?.phone_number_id;
        if (!attempt.wabaId) {
          fail("Complete signup with a WhatsApp Business account.");
        } else {
          void finish(attempt);
        }
      } else if (message.event === "CANCEL") {
        const step = message.data?.current_step
          ? ` (stopped at: ${message.data.current_step})`
          : "";
        fail(`Facebook signup was cancelled before completing${step}. You can try again.`);
      } else if (message.event === "ERROR") {
        const detail = [
          message.data?.error_code !== undefined ? `code ${message.data.error_code}` : "",
          message.data?.error_message || "",
        ]
          .filter(Boolean)
          .join(": ");
        fail(
          `Facebook signup returned an error${detail ? ` (${detail})` : ""}. Please verify your Meta App setup and try again.`
        );
      }
    }
    window.addEventListener("message", receive);
    return () => {
      controller.abort();
      window.removeEventListener("message", receive);
      clearTimeout(active.current?.timer);
      active.current = undefined;
    };
  }, [loadConfig]);

  function fail(message: string) {
    clearTimeout(active.current?.timer);
    active.current = undefined;
    setBusy(false);
    setPhase("signup");
    setError(message);
  }

  async function finish(attempt: Attempt, allowMissingWaba = false) {
    if (active.current !== attempt || !attempt.code) return;
    if (!attempt.wabaId && !allowMissingWaba) return;
    clearTimeout(attempt.timer);
    active.current = undefined;
    setPhase("saving");
    try {
      const { code, wabaId, phoneNumberId } = attempt;
      const res = await fetch("/api/integrations/whatsapp/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          ...(wabaId ? { wabaId } : {}),
          ...(phoneNumberId ? { phoneNumberId } : {}),
        }),
        signal: AbortSignal.timeout(30000),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(result.error ?? "Unable to save the WhatsApp connection.");
      }
      setBusy(false);
      setPhase("signup");
      setError("");
      if (result.needsSelection) {
        if (needsSelectionRef.current) {
          needsSelectionRef.current();
        } else {
          window.location.href = "/integrations?wa_oauth=select";
        }
        return;
      }
      connected.current();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Unable to save the connection.");
    }
  }

  function launch() {
    if (typeof window !== "undefined" && window.location.protocol !== "https:") {
      setError(
        `Meta requires HTTPS to launch Facebook Login. Open this page at https://${window.location.host} (run npm run dev:https) and ensure https://${window.location.host}/ is added to Allowed Domains for the JavaScript SDK in your Meta App.`
      );
      return;
    }
    if (!config || !sdk.current || busy) return;
    const attempt: Attempt = {};
    active.current = attempt;
    setBusy(true);
    setError("");
    attempt.timer = window.setTimeout(
      () => fail("Meta did not finish signup. Check the Meta app configuration and try again."),
      10 * 60_000
    );
    try {
      sdk.current.login(
        (response) => {
          if (active.current !== attempt) return;
          attempt.code = response?.authResponse?.code;
          if (!attempt.code) {
            return fail(
              "Facebook login closed without returning an authorization code. If using Brave or a popup blocker, turn off Shields / allow pop-ups for this site and check that Login with the JavaScript SDK is enabled in Meta."
            );
          }
          clearTimeout(attempt.timer);
          if (attempt.wabaId) {
            void finish(attempt);
          } else {
            // Wait briefly for postMessage; if the popup dropped postMessage, auto-discover via server
            attempt.timer = window.setTimeout(() => {
              void finish(attempt, true);
            }, 3500);
          }
        },
        {
          config_id: config.configId,
          response_type: "code",
          override_default_response_type: true,
          extras: {
            version: "v5",
            ...(config.solutionId
              ? { setup: { solutionID: config.solutionId } }
              : {}),
          },
        }
      );
    } catch {
      fail("Unable to open Facebook login. Allow pop-ups and try again.");
    }
  }

  return (
    <div className="mt-4 space-y-2">
      {config && (
        <Script
          src="https://connect.facebook.net/en_US/sdk.js"
          onReady={() => {
            sdk.current = (window as Window & { FB?: Facebook }).FB;
            sdk.current?.init({
              appId: config.appId,
              version: config.version,
              cookie: true,
              xfbml: false,
            });
            setReady(Boolean(sdk.current));
          }}
          onError={() =>
            setError(
              "Facebook login could not load. Check your browser settings and reopen this dialog."
            )
          }
        />
      )}
      {!originInfo.isHttps && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs text-amber-950 space-y-2"
        >
          <div className="font-bold text-amber-900">
            HTTPS required for Meta Facebook Login
          </div>
          <p className="leading-relaxed text-amber-900/90">
            Meta blocks <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">FB.login</code> on
            plain HTTP pages (<code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">{originInfo.origin}</code>)
            with &ldquo;isn&apos;t using a secure connection to transfer information.&rdquo;
          </p>
          <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-amber-900/90">
            <li>
              Start local HTTPS with{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">npm run dev:https</code>{" "}
              (or an HTTPS tunnel like ngrok/Cloudflare) and set{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                APP_ORIGIN=&quot;https://{originInfo.host}&quot;
              </code>{" "}
              in <code className="font-mono">.env</code>.
            </li>
            <li>
              In <strong>Meta for Developers → Facebook Login for Business → Settings</strong>, enable{" "}
              <strong>Login with the JavaScript SDK</strong> and add{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                https://{originInfo.host}/
              </code>{" "}
              to <strong>Allowed Domains for the JavaScript SDK</strong> and <strong>Valid OAuth Redirect URIs</strong>.
            </li>
          </ol>
          {originInfo.httpsUrl && (
            <div className="pt-0.5">
              <a
                href={originInfo.httpsUrl}
                className="inline-flex items-center rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 shadow-2xs transition hover:bg-amber-100/70"
              >
                Open HTTPS URL (https://{originInfo.host})
              </a>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {originInfo.isHttps ? (
          <a
            href="/api/integrations/meta/oauth/start?flow=whatsapp"
            className="inline-flex flex-1 items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
          >
            Continue with Facebook
          </a>
        ) : (
          <button
            type="button"
            disabled
            className="inline-flex flex-1 items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
          >
            HTTPS required for Facebook Login
          </button>
        )}
        {originInfo.isHttps && config && (
          <button
            type="button"
            disabled={!ready || busy || loadingConfig}
            onClick={launch}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {busy
              ? phase === "saving"
                ? "Saving…"
                : "Waiting…"
              : loadingConfig
                ? "Loading popup…"
                : "Try Popup Instead"}
          </button>
        )}
      </div>
      {originInfo.isHttps && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {config ? (
            <>
              App ID <span className="font-mono font-semibold text-slate-700">{config.appId}</span> ·{" "}
            </>
          ) : null}
          <strong>Continue with Facebook</strong> uses a full-page redirect back to your callback URL (no pop-ups required). Use <em>Try Popup Instead</em> only if you need the Coexistence popup window.
        </p>
      )}
      {loadingConfig && (
        <span className="ml-2 text-[11px] text-slate-500">Checking signup configuration</span>
      )}
      {!loadingConfig && !config && !busy && (
        <button
          type="button"
          onClick={() => void loadConfig()}
          className="ml-2 text-xs font-semibold text-violet-700 underline underline-offset-2"
        >
          Retry setup check
        </button>
      )}
      {busy && phase === "signup" && (
        <button
          type="button"
          onClick={() => fail("Signup was stopped. You can try connecting again.")}
          className="ml-2 text-xs font-semibold text-violet-700 underline underline-offset-2"
        >
          Reset wait
        </button>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
