"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  HelpCircle,
  KeyRound,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  Mail,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Webhook,
  X,
  Zap,
} from "lucide-react";
import {
  FacebookBrandBadge,
  InstagramBrandBadge,
  LinkedInBrandBadge,
  MetaBrandEmblem,
} from "@/components/SocialBrandIcons";
import WhatsAppSignup from "@/components/WhatsAppSignup";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate } from "@/lib/format";

interface IntegrationItem {
  provider: string;
  name: string;
  description: string;
  category: string;
  status: string;
  displayName: string;
  configPreview: string | null;
  lastSyncedAt: string | null;
  whatsappMeta?: {
    phoneNumberId: string | null;
    wabaId: string | null;
    registeredAt: string | null;
    subscribedAt: string | null;
    webhookOverrideUrl?: string | null;
  } | null;
}

type FilterKey = "all" | "connected" | "social" | "messaging" | "ads" | "dev";

interface MetaOAuthPageOption {
  id: string;
  name: string;
  category: string | null;
  instagram: {
    id: string;
    username: string | null;
    name: string | null;
    profilePictureUrl: string | null;
  } | null;
}

interface MetaOAuthAdAccountOption {
  id: string;
  accountId: string;
  name: string;
  currency: string;
  accountStatus: number;
  amountSpent: string | null;
  spendCap: string | null;
}

interface MetaOAuthWhatsAppOption {
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  displayLabel: string;
}

interface ProviderMeta {
  group: "social" | "messaging" | "ads" | "dev";
  methodLabel: string;
  methodTone: "oauth" | "key" | "webhook";
  highlights: string[];
  setupHint: string;
  labelPlaceholder: string;
  keyLabel: string;
  keyPlaceholder: string;
  accountLabel: string;
  accountPlaceholder: string;
  accountOptional: boolean;
  ctaLabel: string;
}

const PROVIDER_META: Record<string, ProviderMeta> = {
  INSTAGRAM: {
    group: "social",
    methodLabel: "Meta OAuth",
    methodTone: "oauth",
    highlights: ["Schedule Posts, Reels & Stories", "Track reach, likes & engagement"],
    setupHint: "Requires an Instagram Business or Creator account linked to a Facebook Page.",
    labelPlaceholder: "@your_business",
    keyLabel: "Page Access Token",
    keyPlaceholder: "Paste long-lived Meta Page Access Token",
    accountLabel: "Instagram Business Account ID",
    accountPlaceholder: "17841400000000000",
    accountOptional: false,
    ctaLabel: "Connect Instagram",
  },
  FACEBOOK: {
    group: "social",
    methodLabel: "Meta OAuth",
    methodTone: "oauth",
    highlights: ["Auto-publish feed posts & Reels", "Sync page comments & insights"],
    setupHint: "Sign in with a Facebook account that manages your business Page.",
    labelPlaceholder: "Your Business Page",
    keyLabel: "Page Access Token",
    keyPlaceholder: "Paste long-lived Meta Page Access Token",
    accountLabel: "Facebook Page ID",
    accountPlaceholder: "100000000000000",
    accountOptional: false,
    ctaLabel: "Connect Facebook",
  },
  LINKEDIN: {
    group: "social",
    methodLabel: "LinkedIn OAuth",
    methodTone: "oauth",
    highlights: ["Publish B2B posts, articles & images", "1-click OpenID + w_member_social OAuth"],
    setupHint: "Click Continue with LinkedIn to authorize publishing and connect your account automatically.",
    labelPlaceholder: "LinkedIn Profile",
    keyLabel: "LinkedIn OAuth Access Token",
    keyPlaceholder: "AQV...",
    accountLabel: "Author URN or Page ID (optional)",
    accountPlaceholder: "urn:li:organization:12345678",
    accountOptional: true,
    ctaLabel: "Connect LinkedIn",
  },
  WHATSAPP_CLOUD: {
    group: "messaging",
    methodLabel: "Meta OAuth / Token",
    methodTone: "oauth",
    highlights: ["Official Cloud API & AI auto-replies", "Automatic webhook subscription"],
    setupHint: "Prefer QR login instead of Meta Cloud API? Link your phone under Automation → Connect.",
    labelPlaceholder: "Main Business Number",
    keyLabel: "Permanent System User Token",
    keyPlaceholder: "EAAG...",
    accountLabel: "WhatsApp Phone Number ID",
    accountPlaceholder: "105000000000000",
    accountOptional: false,
    ctaLabel: "Connect WhatsApp",
  },
  TWILIO_SMS: {
    group: "messaging",
    methodLabel: "API Key",
    methodTone: "key",
    highlights: ["Send SMS campaigns in 180+ countries", "Track delivery statuses globally"],
    setupHint: "Find your Auth Token and Account SID in the Twilio Console dashboard.",
    labelPlaceholder: "Twilio Production",
    keyLabel: "Auth Token / API Key",
    keyPlaceholder: "Enter Twilio Auth Token",
    accountLabel: "Account SID",
    accountPlaceholder: "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    accountOptional: true,
    ctaLabel: "Connect Twilio",
  },
  META_MARKETING: {
    group: "ads",
    methodLabel: "Meta OAuth / Token",
    methodTone: "oauth",
    highlights: ["Sync live ad spend & conversions", "Manage FB & IG paid campaigns"],
    setupHint: "Use Facebook OAuth to pick your Ad Account automatically, or paste a Marketing API token.",
    labelPlaceholder: "Main Meta Ad Account",
    keyLabel: "Marketing API Access Token",
    keyPlaceholder: "Paste long-lived Meta user/system token",
    accountLabel: "Meta Ad Account ID",
    accountPlaceholder: "act_1234567890",
    accountOptional: false,
    ctaLabel: "Connect Meta Ads",
  },
  GOOGLE_ADS: {
    group: "ads",
    methodLabel: "OAuth / Token",
    methodTone: "oauth",
    highlights: ["Search, Display & PMax reporting", "Live API insights + UTM attribution"],
    setupHint: "Connect via Google OAuth to grant adwords scope automatically, or enter Developer Token + Customer ID (123-456-7890) manually.",
    labelPlaceholder: "Google Ads Production",
    keyLabel: "Developer Token (or ya29... OAuth token)",
    keyPlaceholder: "Enter Google Ads developer token",
    accountLabel: "Customer ID (10 digits)",
    accountPlaceholder: "123-456-7890",
    accountOptional: true,
    ctaLabel: "Connect Google Ads",
  },
  SENDGRID_SMTP: {
    group: "dev",
    methodLabel: "Email ID / SMTP / API",
    methodTone: "key",
    highlights: ["Send from your Gmail, Outlook, Zoho or domain email", "Also supports SendGrid, Resend & Brevo"],
    setupHint: "Connect your own email ID with SMTP + App Password, or use a SendGrid / Resend / Brevo API key.",
    labelPlaceholder: "My Business Email",
    keyLabel: "Provider API Key / App Password",
    keyPlaceholder: "App Password or API Key",
    accountLabel: "Your Email ID (From)",
    accountPlaceholder: "you@gmail.com or hello@yourbrand.com",
    accountOptional: false,
    ctaLabel: "Connect Email",
  },
  WEBHOOK: {
    group: "dev",
    methodLabel: "HTTPS Webhook",
    methodTone: "webhook",
    highlights: ["Stream real-time lead & campaign events", "HMAC-signed HTTPS payloads"],
    setupHint: "Provide a signing secret and the public HTTPS endpoint that receives Cielora events.",
    labelPlaceholder: "CRM Event Webhook",
    keyLabel: "Signing Secret",
    keyPlaceholder: "whsec_xxxxxxxx",
    accountLabel: "Endpoint Label / Account ID (optional)",
    accountPlaceholder: "prod-crm-hook",
    accountOptional: true,
    ctaLabel: "Add Webhook",
  },
};

const GROUPS: Array<{
  id: "social" | "messaging" | "ads" | "dev";
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  {
    id: "social",
    title: "Social Media Publishing",
    subtitle: "Connect Instagram & Facebook via 1-click Meta OAuth to schedule Posts, Reels & Stories.",
    icon: Sparkles,
    accent: "bg-violet-100 text-violet-700",
  },
  {
    id: "messaging",
    title: "Messaging & Customer Chat",
    subtitle: "Reply to customers via Official WhatsApp Cloud API or global SMS delivery.",
    icon: MessageCircle,
    accent: "bg-emerald-100 text-emerald-700",
  },
  {
    id: "ads",
    title: "Paid Advertising",
    subtitle: "Sync spend, impressions, clicks & conversions from your ad accounts.",
    icon: Megaphone,
    accent: "bg-sky-100 text-sky-700",
  },
  {
    id: "dev",
    title: "Email & Developer Tools",
    subtitle: "Send outbound emails and forward real-time workspace events to external systems.",
    icon: Webhook,
    accent: "bg-slate-200/80 text-slate-700",
  },
];

const FILTER_OPTIONS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "connected", label: "Connected" },
  { key: "social", label: "Social" },
  { key: "messaging", label: "Messaging" },
  { key: "ads", label: "Paid Ads" },
  { key: "dev", label: "Email & Dev" },
];

const META_OAUTH_ERROR_MESSAGES: Record<string, string> = {
  meta_not_configured:
    "Meta OAuth is not configured on the server yet (META_APP_ID / META_APP_SECRET missing).",
  whatsapp_config_missing:
    "META_LOGIN_CONFIG_ID is missing on the server. Add your Facebook Login for Business Configuration ID in Vercel env vars.",
  invalid_oauth_state:
    "Meta login security check expired. Please click Continue with Facebook again.",
  token_exchange_failed:
    "Meta rejected the login code. Confirm your exact callback URL is saved under Valid OAuth Redirect URIs in your Meta App.",
  pages_fetch_failed:
    "Could not load your Facebook Pages. Make sure you granted pages_show_list and pages_read_engagement permissions.",
  no_facebook_pages_found:
    "No Facebook Pages were returned. You must be an Admin of a Facebook Page (with an Instagram Business/Creator account linked for IG posting).",
  no_whatsapp_account_found:
    "No WhatsApp Business phone number was found on this Meta login. Ensure your Meta App has whatsapp_business_management & whatsapp_business_messaging access and a WABA with a phone number selected.",
  webhook_subscribe_failed:
    "Meta authenticated your WhatsApp account, but could not subscribe it to webhooks. Verify webhook settings and permissions in Meta.",
  number_claimed_by_other_workspace:
    "This WhatsApp phone number is already connected to another workspace.",
  meta_unreachable:
    "Could not reach Meta Graph API right now. Please try again in a moment.",
  access_denied:
    "Facebook login was cancelled before granting permissions.",
};

function ProviderIcon({ provider, size = "md" }: { provider: string; size?: "sm" | "md" | "lg" }) {
  if (provider === "INSTAGRAM") return <InstagramBrandBadge size={size} />;
  if (provider === "FACEBOOK") return <FacebookBrandBadge size={size} />;
  if (provider === "LINKEDIN") return <LinkedInBrandBadge size={size} />;

  const box =
    size === "sm"
      ? "h-8 w-8 rounded-xl"
      : size === "lg"
        ? "h-12 w-12 rounded-2xl"
        : "h-10 w-10 rounded-xl";
  const ico = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-6 w-6" : "h-5 w-5";

  switch (provider) {
    case "WHATSAPP_CLOUD":
      return (
        <span className={`inline-flex shrink-0 items-center justify-center bg-emerald-600 text-white shadow-xs ${box}`}>
          <MessageCircle className={ico} />
        </span>
      );
    case "META_MARKETING":
      return (
        <span className={`inline-flex shrink-0 items-center justify-center bg-sky-50 text-sky-700 ring-1 ring-sky-200 ${box}`}>
          <BarChart2 className={ico} />
        </span>
      );
    case "GOOGLE_ADS":
      return (
        <span className={`inline-flex shrink-0 items-center justify-center bg-amber-50 text-amber-700 ring-1 ring-amber-200 ${box}`}>
          <Megaphone className={ico} />
        </span>
      );
    case "SENDGRID_SMTP":
      return (
        <span className={`inline-flex shrink-0 items-center justify-center bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 ${box}`}>
          <Mail className={ico} />
        </span>
      );
    case "TWILIO_SMS":
      return (
        <span className={`inline-flex shrink-0 items-center justify-center bg-rose-50 text-rose-700 ring-1 ring-rose-200 ${box}`}>
          <Smartphone className={ico} />
        </span>
      );
    default:
      return (
        <span className={`inline-flex shrink-0 items-center justify-center bg-slate-100 text-slate-700 ring-1 ring-slate-200 ${box}`}>
          <Webhook className={ico} />
        </span>
      );
  }
}

function MethodBadge({ meta }: { meta?: ProviderMeta }) {
  if (!meta) return null;
  const styles =
    meta.methodTone === "oauth"
      ? "bg-violet-50 text-violet-700 ring-violet-200/80"
      : meta.methodTone === "webhook"
        ? "bg-slate-100 text-slate-700 ring-slate-200"
        : "bg-amber-50 text-amber-800 ring-amber-200/80";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ring-1 ${styles}`}>
      {meta.methodTone === "oauth" ? (
        <ShieldCheck className="h-3 w-3" />
      ) : meta.methodTone === "webhook" ? (
        <Link2 className="h-3 w-3" />
      ) : (
        <KeyRound className="h-3 w-3" />
      )}
      <span>{meta.methodLabel}</span>
    </span>
  );
}

export default function IntegrationsPage() {
  const { user } = useWorkspace();
  const [items, setItems] = useState<IntegrationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");
  const [origin, setOrigin] = useState("https://cielora-ai.vercel.app");
  const [copiedCallback, setCopiedCallback] = useState(false);

  // Social Meta OAuth Connect View (Instagram / Facebook)
  const [metaFlowOpen, setMetaFlowOpen] = useState(false);
  const [metaEntryFocus, setMetaEntryFocus] = useState<"INSTAGRAM" | "FACEBOOK">("INSTAGRAM");
  const [metaDetailOpen, setMetaDetailOpen] = useState(false);

  const defaultSlug = useMemo(
    () =>
      (user.workspaceName || "cielora")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "") || "brand_account",
    [user.workspaceName]
  );
  const [connectFb, setConnectFb] = useState(true);
  const [fbPageName, setFbPageName] = useState("");
  const [fbPageId, setFbPageId] = useState("");
  const [connectIg, setConnectIg] = useState(true);
  const [igHandle, setIgHandle] = useState("");
  const [igAccountId, setIgAccountId] = useState("");
  const [metaAccessToken, setMetaAccessToken] = useState("");
  const [metaSaving, setMetaSaving] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);

  // Real Meta OAuth Account Picker (after callback redirect)
  const [oauthPickerOpen, setOauthPickerOpen] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [oauthSessionId, setOauthSessionId] = useState<string | null>(null);
  const [oauthPages, setOauthPages] = useState<MetaOAuthPageOption[]>([]);
  const [oauthAdAccounts, setOauthAdAccounts] = useState<MetaOAuthAdAccountOption[]>([]);
  const [oauthWhatsAppNumbers, setOauthWhatsAppNumbers] = useState<MetaOAuthWhatsAppOption[]>([]);
  const [selectedFbPageId, setSelectedFbPageId] = useState<string>("");
  const [selectedIgPageId, setSelectedIgPageId] = useState<string>("");
  const [selectedAdAccountId, setSelectedAdAccountId] = useState<string>("");
  const [selectedWhatsAppPhoneId, setSelectedWhatsAppPhoneId] = useState<string>("");
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthSubmitting, setOauthSubmitting] = useState(false);

  // Sync / row menu / help modal / credential modal
  const [syncingProvider, setSyncingProvider] = useState<string | null>(null);
  const [menuProvider, setMenuProvider] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [selected, setSelected] = useState<IntegrationItem | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [accountId, setAccountId] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [loginCustomerId, setLoginCustomerId] = useState("");
  const [oauthAccessTokenInput, setOauthAccessTokenInput] = useState("");
  const [emailProviderType, setEmailProviderType] = useState<"SMTP" | "SENDGRID" | "RESEND" | "BREVO">("SMTP");
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState("465");
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState("");
  const [emailFromName, setEmailFromName] = useState("");
  const [emailReplyTo, setEmailReplyTo] = useState("");
  const [testEmailTo, setTestEmailTo] = useState("");
  const [testEmailSubject, setTestEmailSubject] = useState("");
  const [testEmailBody, setTestEmailBody] = useState("");
  const [testEmailBusy, setTestEmailBusy] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // WhatsApp Cloud API: Register Phone Number (6-digit PIN) & Subscribe Webhook modal
  const [waManageOpen, setWaManageOpen] = useState(false);
  const [waPin, setWaPin] = useState("");
  const [waWabaIdInput, setWaWabaIdInput] = useState("");
  const [waManageBusy, setWaManageBusy] = useState<
    null | "register" | "subscribe" | "register_and_subscribe"
  >(null);
  const [waManageError, setWaManageError] = useState<string | null>(null);
  const [waManageResults, setWaManageResults] = useState<{
    register?: { ok: boolean; message: string };
    subscribe?: { ok: boolean; message: string };
    override?: { ok: boolean; message: string };
  } | null>(null);
  const [waManageMeta, setWaManageMeta] = useState<{
    displayName: string;
    phoneNumberId: string | null;
    wabaId: string | null;
    registeredAt: string | null;
    subscribedAt: string | null;
    webhookOverrideUrl?: string | null;
  } | null>(null);

  const callbackUrl = `${origin}/api/integrations/meta/oauth/callback`;

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 4500);
  }, []);

  const copyCallbackUrl = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedCallback(true);
      showToast("Meta OAuth Callback URL copied.");
      window.setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      showToast("Copy failed — please select and copy the URL manually.");
    }
  };

  const loadIntegrations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setItems((d.integrations ?? []) as IntegrationItem[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
    void loadIntegrations();
  }, [loadIntegrations]);

  useEffect(() => {
    if (!fbPageName) {
      setFbPageName(`${user.workspaceName || "Workspace"} Page`);
    }
    if (!igHandle) {
      setIgHandle(`@${defaultSlug}`);
    }
  }, [user.workspaceName, defaultSlug, fbPageName, igHandle]);

  const openOAuthPicker = useCallback(() => {
    setOauthPickerOpen(true);
    setOauthLoading(true);
    setOauthError(null);
    fetch("/api/integrations/meta/oauth/accounts", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sessionId) {
          throw new Error(
            "Your Meta login session expired. Click Continue with Facebook again."
          );
        }
        const pages = (data.pages ?? []) as MetaOAuthPageOption[];
        const adAccounts = (data.adAccounts ?? []) as MetaOAuthAdAccountOption[];
        const waNums = (data.whatsappNumbers ?? []) as MetaOAuthWhatsAppOption[];
        setOauthSessionId(data.sessionId);
        setOauthPages(pages);
        setOauthAdAccounts(adAccounts);
        setOauthWhatsAppNumbers(waNums);
        setSelectedFbPageId(pages[0]?.id || "");
        const firstWithIg = pages.find((p) => Boolean(p.instagram?.id));
        setSelectedIgPageId(firstWithIg?.id || "");
        const activeAdAcc = adAccounts.find((a) => a.accountStatus === 1);
        setSelectedAdAccountId(activeAdAcc?.id || adAccounts[0]?.id || "");
        setSelectedWhatsAppPhoneId(waNums[0]?.phoneNumberId || "");
      })
      .catch((err) => {
        setOauthError(
          err instanceof Error
            ? err.message
            : "Could not load accounts from Meta."
        );
      })
      .finally(() => setOauthLoading(false));
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const metaOauth = params.get("meta_oauth");
    const waOauth = params.get("wa_oauth");
    const errCode = params.get("meta_error");
    const waErrCode = params.get("wa_error");
    const errDetail = params.get("detail");

    if (errCode) {
      const base =
        META_OAUTH_ERROR_MESSAGES[errCode] ||
        `Meta login did not finish (${errCode}).`;
      setMetaError(errDetail ? `${base} (${errDetail})` : base);
      setMetaFlowOpen(true);
      window.history.replaceState({}, "", "/integrations");
      return;
    }

    if (waErrCode) {
      const base =
        META_OAUTH_ERROR_MESSAGES[waErrCode] ||
        `WhatsApp signup did not finish (${waErrCode}).`;
      setError(errDetail ? `${base} (${errDetail})` : base);
      const waItem = items.find((i) => i.provider === "WHATSAPP_CLOUD");
      if (waItem) {
        setSelected(waItem);
        setDisplayName(waItem.displayName || waItem.name);
        window.history.replaceState({}, "", "/integrations");
      } else if (!loading) {
        setMetaError(errDetail ? `${base} (${errDetail})` : base);
        setMetaFlowOpen(true);
        window.history.replaceState({}, "", "/integrations");
      }
      return;
    }

    if (waOauth === "connected") {
      showToast("WhatsApp Cloud API connected successfully via Meta callback.");
      window.history.replaceState({}, "", "/integrations");
      void loadIntegrations();
      return;
    }

    if (metaOauth === "select" || waOauth === "select") {
      window.history.replaceState({}, "", "/integrations");
      openOAuthPicker();
      return;
    }

    if (params.get("linkedin") === "connected") {
      showToast("LinkedIn connected via OAuth — ready to publish B2B posts!");
      window.history.replaceState({}, "", "/integrations");
      void loadIntegrations();
      return;
    }
    const liErr = params.get("linkedin_error");
    if (liErr) {
      showToast(
        liErr === "not_configured"
          ? "Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in env to enable LinkedIn OAuth."
          : `LinkedIn OAuth did not complete (${liErr}).`
      );
      window.history.replaceState({}, "", "/integrations");
      return;
    }

    if (params.get("google_ads") === "connected") {
      showToast("Google Ads connected via OAuth!");
      window.history.replaceState({}, "", "/integrations");
      void loadIntegrations();
      return;
    }
    const gaErr = params.get("google_ads_error");
    if (gaErr) {
      showToast(
        gaErr === "not_configured"
          ? "Set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (or GOOGLE_ADS_CLIENT_ID/SECRET) to enable Google Ads OAuth."
          : `Google Ads OAuth did not complete (${gaErr}).`
      );
      window.history.replaceState({}, "", "/integrations");
    }
  }, [items, loading, loadIntegrations, openOAuthPicker, showToast]);

  const handleCompleteMetaOAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oauthSessionId) return;
    if (
      !selectedFbPageId &&
      !selectedIgPageId &&
      !selectedAdAccountId &&
      !selectedWhatsAppPhoneId
    ) {
      setOauthError(
        "Select at least one Facebook Page, Instagram account, Meta Ad Account, or WhatsApp number."
      );
      return;
    }
    setOauthError(null);
    setOauthSubmitting(true);
    try {
      const res = await fetch("/api/integrations/meta/oauth/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: oauthSessionId,
          facebookPageId: selectedFbPageId || null,
          instagramPageId: selectedIgPageId || null,
          metaAdAccountId: selectedAdAccountId || null,
          whatsappPhoneNumberId: selectedWhatsAppPhoneId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOauthError(data.error ?? "Unable to finish connecting Meta accounts.");
        return;
      }
      const connectedWa = Boolean(selectedWhatsAppPhoneId);
      setOauthPickerOpen(false);
      setOauthSessionId(null);
      setOauthPages([]);
      setOauthAdAccounts([]);
      setOauthWhatsAppNumbers([]);
      setSelectedAdAccountId("");
      setSelectedWhatsAppPhoneId("");
      setMetaDetailOpen(!connectedWa);
      await loadIntegrations();
      showToast(
        connectedWa
          ? "WhatsApp Cloud API connected with encrypted credentials."
          : selectedAdAccountId
            ? "Meta Page, Instagram & Ad Account connected with encrypted tokens."
            : "Facebook & Instagram accounts connected with encrypted long-lived tokens."
      );
    } finally {
      setOauthSubmitting(false);
    }
  };

  const connectedItems = useMemo(
    () => items.filter((i) => i.status === "CONNECTED"),
    [items]
  );
  const instagramItem = items.find((i) => i.provider === "INSTAGRAM");
  const facebookItem = items.find((i) => i.provider === "FACEBOOK");
  const metaConnectedCount = [instagramItem, facebookItem].filter(
    (i) => i?.status === "CONNECTED"
  ).length;

  const totalCount = items.length || 8;
  const progressPct = Math.round((connectedItems.length / Math.max(totalCount, 1)) * 100);

  const capabilitiesReady = useMemo(() => {
    const connectedSet = new Set(connectedItems.map((i) => i.provider));
    return [
      {
        label: "Social",
        active:
          connectedSet.has("INSTAGRAM") ||
          connectedSet.has("FACEBOOK") ||
          connectedSet.has("LINKEDIN"),
      },
      {
        label: "WhatsApp",
        active: connectedSet.has("WHATSAPP_CLOUD"),
      },
      {
        label: "Ads",
        active: connectedSet.has("META_MARKETING") || connectedSet.has("GOOGLE_ADS"),
      },
      {
        label: "Email",
        active: connectedSet.has("SENDGRID_SMTP"),
      },
    ];
  }, [connectedItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const meta = PROVIDER_META[item.provider];
      const matchesFilter =
        filter === "all"
          ? true
          : filter === "connected"
            ? item.status === "CONNECTED"
            : meta?.group === filter;
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.displayName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [items, filter, search]);

  const startMetaFlow = (focus: "INSTAGRAM" | "FACEBOOK") => {
    setMetaEntryFocus(focus);
    setConnectIg(focus === "INSTAGRAM" || instagramItem?.status !== "CONNECTED");
    setConnectFb(focus === "FACEBOOK" || facebookItem?.status !== "CONNECTED");
    setMetaError(null);
    setMetaDetailOpen(false);
    setMetaFlowOpen(true);
  };

  const handleCompleteMetaConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectFb && !connectIg) {
      setMetaError("Select at least one Facebook Page or Instagram account.");
      return;
    }
    const tokenToStore = metaAccessToken.trim();
    if (tokenToStore.length < 20) {
      setMetaError(
        "Paste a valid Meta Page Access Token, or click Continue with Facebook above."
      );
      return;
    }
    if (connectFb && !fbPageId.trim()) {
      setMetaError("Enter your numeric Facebook Page ID.");
      return;
    }
    if (connectIg && !igAccountId.trim()) {
      setMetaError("Enter your numeric Instagram Business Account ID.");
      return;
    }
    setMetaError(null);
    setMetaSaving(true);
    try {
      const requests: Array<Promise<Response>> = [];
      if (connectFb) {
        requests.push(
          fetch("/api/integrations/FACEBOOK", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              displayName: fbPageName.trim() || `${user.workspaceName} Page`,
              apiKey: tokenToStore,
              accountId: fbPageId.trim(),
            }),
          })
        );
      }
      if (connectIg) {
        const cleanHandle = igHandle.trim().startsWith("@")
          ? igHandle.trim()
          : `@${igHandle.trim() || defaultSlug}`;
        requests.push(
          fetch("/api/integrations/INSTAGRAM", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              displayName: cleanHandle,
              apiKey: tokenToStore,
              accountId: igAccountId.trim(),
            }),
          })
        );
      }

      const responses = await Promise.all(requests);
      const failed = responses.find((r) => !r.ok);
      if (failed) {
        const errData = await failed.json().catch(() => ({}));
        setMetaError(errData.error ?? "Unable to save Meta account connection.");
        return;
      }

      setMetaAccessToken("");
      setMetaFlowOpen(false);
      setMetaDetailOpen(true);
      await loadIntegrations();
      showToast("Meta accounts connected and encrypted in your workspace vault.");
    } finally {
      setMetaSaving(false);
    }
  };

  const handleSyncNow = async (provider: string) => {
    setSyncingProvider(provider);
    setMenuProvider(null);
    try {
      const res = await fetch(`/api/integrations/${provider}`, {
        method: "PATCH",
      });
      if (res.ok) {
        await loadIntegrations();
        showToast("Account synced just now.");
      }
    } finally {
      setSyncingProvider(null);
    }
  };

  const handleDisconnect = async (provider: string) => {
    setMenuProvider(null);
    await fetch(`/api/integrations/${provider}`, { method: "DELETE" });
    await loadIntegrations();
    showToast("Integration disconnected from workspace.");
  };

  const handleDisconnectMetaAll = async () => {
    const targets = [facebookItem, instagramItem].filter(
      (i): i is IntegrationItem => Boolean(i && i.status === "CONNECTED")
    );
    await Promise.all(
      targets.map((t) =>
        fetch(`/api/integrations/${t.provider}`, { method: "DELETE" })
      )
    );
    setMetaDetailOpen(false);
    await loadIntegrations();
    showToast("Facebook & Instagram connections removed.");
  };

  const openModal = (item: IntegrationItem) => {
    setMenuProvider(null);
    setSelected(item);
    setDisplayName(item.displayName || item.name);
    setApiKey("");
    setAccountId("");
    setWebhookUrl("");
    setLoginCustomerId("");
    setOauthAccessTokenInput("");
    setEmailProviderType("SMTP");
    setSmtpHost("smtp.gmail.com");
    setSmtpPort("465");
    setSmtpSecure(true);
    setSmtpUser(user.email || "");
    if (item.provider === "SENDGRID_SMTP") {
      setAccountId(user.email || "");
      setDisplayName(item.status === "CONNECTED" ? item.displayName : user.email || "My Email ID");
    }
    setEmailFromName(user.fullName || user.workspaceName || "");
    setEmailReplyTo("");
    setTestEmailTo("");
    setTestEmailSubject("");
    setTestEmailBody("");
    setTestEmailStatus(null);
    setError(null);
  };

  const openWaManageModal = (item: IntegrationItem) => {
    setMenuProvider(null);
    setWaManageOpen(true);
    setWaPin("");
    setWaManageError(null);
    setWaManageResults(null);
    setWaWabaIdInput(item.whatsappMeta?.wabaId || "");
    setWaManageMeta({
      displayName: item.displayName,
      phoneNumberId: item.whatsappMeta?.phoneNumberId || null,
      wabaId: item.whatsappMeta?.wabaId || null,
      registeredAt: item.whatsappMeta?.registeredAt || null,
      subscribedAt: item.whatsappMeta?.subscribedAt || null,
      webhookOverrideUrl: item.whatsappMeta?.webhookOverrideUrl || null,
    });
  };

  const handleWaManageAction = async (
    action: "register" | "subscribe" | "register_and_subscribe"
  ) => {
    setWaManageError(null);
    setWaManageResults(null);
    const cleanPin = waPin.trim();
    if (
      (action === "register" || action === "register_and_subscribe") &&
      !/^\d{6}$/.test(cleanPin)
    ) {
      setWaManageError("Enter a 6-digit numeric PIN (e.g. 123456) to register your number.");
      return;
    }
    const cleanWaba = waWabaIdInput.trim();
    if (cleanWaba && !/^\d{1,32}$/.test(cleanWaba)) {
      setWaManageError("WABA ID must contain digits only.");
      return;
    }

    setWaManageBusy(action);
    try {
      const res = await fetch("/api/integrations/whatsapp/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(action === "register" || action === "register_and_subscribe"
            ? { pin: cleanPin }
            : {}),
          ...(cleanWaba ? { wabaId: cleanWaba } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.details) {
        setWaManageResults(data.details);
      }
      if (data.phoneNumberId !== undefined || data.wabaId !== undefined) {
        setWaManageMeta((prev) => ({
          displayName: prev?.displayName || "WhatsApp Cloud API",
          phoneNumberId: data.phoneNumberId ?? prev?.phoneNumberId ?? null,
          wabaId: data.wabaId ?? prev?.wabaId ?? null,
          registeredAt: data.registeredAt ?? prev?.registeredAt ?? null,
          subscribedAt: data.subscribedAt ?? prev?.subscribedAt ?? null,
          webhookOverrideUrl:
            data.webhookOverrideUrl ?? prev?.webhookOverrideUrl ?? null,
        }));
        if (data.wabaId && !cleanWaba) {
          setWaWabaIdInput(String(data.wabaId));
        }
      }

      if (!res.ok || data.ok === false) {
        setWaManageError(
          data.error || "Meta could not complete this request. Check the details below."
        );
        if (data.details?.register?.ok || data.details?.subscribe?.ok) {
          await loadIntegrations();
        }
        return;
      }

      if (action === "register" || action === "register_and_subscribe") {
        setWaPin("");
      }
      await loadIntegrations();
      showToast(
        action === "register_and_subscribe"
          ? "WhatsApp number registered & subscribed to webhooks on Meta!"
          : action === "register"
            ? "WhatsApp number registered with your 6-digit PIN."
            : "WhatsApp Business Account subscribed to webhooks."
      );
    } catch {
      setWaManageError("Network error while contacting Meta Cloud API.");
    } finally {
      setWaManageBusy(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/integrations/${selected.provider}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          apiKey,
          accountId: accountId || undefined,
          webhookUrl: webhookUrl || undefined,
          ...(selected.provider === "GOOGLE_ADS"
            ? {
                loginCustomerId: loginCustomerId.trim() || undefined,
                oauthAccessToken: oauthAccessTokenInput.trim() || undefined,
              }
            : {}),
          ...(selected.provider === "SENDGRID_SMTP"
            ? {
                providerType: emailProviderType,
                fromEmail: accountId.trim() || undefined,
                fromName: emailFromName.trim() || undefined,
                replyTo: emailReplyTo.trim() || undefined,
                ...(emailProviderType === "SMTP"
                  ? {
                      smtpHost: smtpHost.trim().toLowerCase(),
                      smtpPort: Number(smtpPort) || 465,
                      smtpSecure,
                      smtpUser: (smtpUser.trim() || accountId.trim()) || undefined,
                    }
                  : {}),
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to save integration.");
        return;
      }
      setSelected(null);
      await loadIntegrations();
      showToast(`${selected.name} connected successfully.`);
    } finally {
      setSaving(false);
    }
  };

  const handleCardAction = (item: IntegrationItem) => {
    const isMetaSocial = item.provider === "INSTAGRAM" || item.provider === "FACEBOOK";
    if (isMetaSocial) {
      if (item.status === "CONNECTED") {
        setMetaDetailOpen(true);
      } else {
        startMetaFlow(item.provider as "INSTAGRAM" | "FACEBOOK");
      }
      return;
    }
    openModal(item);
  };

  // ============================================================================
  // VIEW 0: ACCOUNT PICKER (AFTER META OAUTH CALLBACK REDIRECT)
  // ============================================================================
  if (oauthPickerOpen) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <button
          type="button"
          onClick={() => setOauthPickerOpen(false)}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-800 hover:text-violet-700"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Integrations</span>
        </button>

        <div className="rounded-[26px] border border-violet-100 bg-white p-6 shadow-[0_14px_40px_-14px_rgba(91,33,182,0.16)] sm:p-8">
          <div className="text-center">
            <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200/70">
              <CheckCircle2 className="h-4 w-4" />
              <span>Meta Login Verified</span>
            </div>
            <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900">
              Select the Accounts to Connect
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Pick the exact accounts this workspace should manage. Tokens are encrypted with AES-256-GCM.
            </p>
          </div>

          {oauthLoading ? (
            <div className="mt-6 flex items-center justify-center gap-2 py-8 text-xs font-semibold text-violet-700">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>Loading your accounts from Meta…</span>
            </div>
          ) : (
            <form onSubmit={handleCompleteMetaOAuth} className="mt-5 space-y-4">
              {oauthError && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{oauthError}</span>
                </div>
              )}

              {oauthPages.length === 0 &&
              oauthAdAccounts.length === 0 &&
              oauthWhatsAppNumbers.length === 0 ? (
                <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center text-xs text-amber-900">
                  <p className="font-semibold">No Pages, Ad Accounts, or WhatsApp numbers were returned.</p>
                  <a
                    href="/api/integrations/meta/oauth/start?include_ads=1"
                    className="cielora-ai-btn inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-xs font-bold text-white"
                  >
                    Try Facebook Login Again
                  </a>
                </div>
              ) : (
                <>
                  {oauthPages.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                      <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-slate-900">
                        <FacebookBrandBadge size="xs" />
                        <span>1. Facebook Page</span>
                      </div>
                      <div className="space-y-2">
                        {oauthPages.map((p) => (
                          <label
                            key={p.id}
                            className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                              selectedFbPageId === p.id
                                ? "border-violet-400 bg-white ring-1 ring-violet-200"
                                : "border-slate-200 bg-white/80 hover:border-slate-300"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <input
                                type="radio"
                                name="fbPage"
                                checked={selectedFbPageId === p.id}
                                onChange={() => setSelectedFbPageId(p.id)}
                                className="accent-[#7C3AED]"
                              />
                              <span>
                                <span className="block font-bold text-slate-900">{p.name}</span>
                                <span className="block text-[11px] text-slate-500">
                                  ID: {p.id}
                                  {p.category ? ` · ${p.category}` : ""}
                                </span>
                              </span>
                            </span>
                          </label>
                        ))}
                        <label className="flex cursor-pointer items-center gap-2 px-2 pt-1 text-[11px] font-medium text-slate-500">
                          <input
                            type="radio"
                            name="fbPage"
                            checked={selectedFbPageId === ""}
                            onChange={() => setSelectedFbPageId("")}
                            className="accent-[#7C3AED]"
                          />
                          <span>Skip Facebook Page</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {oauthPages.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                      <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-slate-900">
                        <InstagramBrandBadge size="xs" />
                        <span>2. Instagram Business Account</span>
                      </div>
                      {oauthPages.some((p) => p.instagram?.id) ? (
                        <div className="space-y-2">
                          {oauthPages
                            .filter((p) => p.instagram?.id)
                            .map((p) => (
                              <label
                                key={`ig-${p.id}`}
                                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                                  selectedIgPageId === p.id
                                    ? "border-fuchsia-400 bg-white ring-1 ring-fuchsia-200"
                                    : "border-slate-200 bg-white/80 hover:border-slate-300"
                                }`}
                              >
                                <span className="flex items-center gap-2.5">
                                  <input
                                    type="radio"
                                    name="igPage"
                                    checked={selectedIgPageId === p.id}
                                    onChange={() => setSelectedIgPageId(p.id)}
                                    className="accent-[#7C3AED]"
                                  />
                                  <span>
                                    <span className="block font-bold text-slate-900">
                                      @{p.instagram!.username?.replace(/^@/, "") || p.instagram!.name || p.instagram!.id}
                                    </span>
                                    <span className="block text-[11px] text-slate-500">
                                      Linked to {p.name} · IG ID: {p.instagram!.id}
                                    </span>
                                  </span>
                                </span>
                              </label>
                            ))}
                          <label className="flex cursor-pointer items-center gap-2 px-2 pt-1 text-[11px] font-medium text-slate-500">
                            <input
                              type="radio"
                              name="igPage"
                              checked={selectedIgPageId === ""}
                              onChange={() => setSelectedIgPageId("")}
                              className="accent-[#7C3AED]"
                            />
                            <span>Skip Instagram</span>
                          </label>
                        </div>
                      ) : (
                        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
                          No linked Instagram Business/Creator accounts were found on these Pages. Link Instagram under Facebook Page Settings → Linked Accounts, then reconnect.
                        </p>
                      )}
                    </div>
                  )}

                  {oauthAdAccounts.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                      <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-slate-900">
                        <BarChart2 className="h-4 w-4 text-sky-600" />
                        <span>3. Meta Ad Account</span>
                      </div>
                      <div className="space-y-2">
                        {oauthAdAccounts.map((acc) => (
                          <label
                            key={acc.id}
                            className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                              selectedAdAccountId === acc.id
                                ? "border-sky-400 bg-white ring-1 ring-sky-200"
                                : "border-slate-200 bg-white/80 hover:border-slate-300"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <input
                                type="radio"
                                name="adAccount"
                                checked={selectedAdAccountId === acc.id}
                                onChange={() => setSelectedAdAccountId(acc.id)}
                                className="accent-sky-600"
                              />
                              <span>
                                <span className="block font-bold text-slate-900">{acc.name}</span>
                                <span className="block text-[11px] text-slate-500">
                                  {acc.id} · {acc.currency} ·{" "}
                                  {acc.accountStatus === 1 ? "Active" : `Status ${acc.accountStatus}`}
                                </span>
                              </span>
                            </span>
                          </label>
                        ))}
                        <label className="flex cursor-pointer items-center gap-2 px-2 pt-1 text-[11px] font-medium text-slate-500">
                          <input
                            type="radio"
                            name="adAccount"
                            checked={selectedAdAccountId === ""}
                            onChange={() => setSelectedAdAccountId("")}
                            className="accent-sky-600"
                          />
                          <span>Skip Ad Account</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {oauthWhatsAppNumbers.length > 0 && (
                    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                      <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-slate-900">
                        <MessageCircle className="h-4 w-4 text-emerald-600" />
                        <span>WhatsApp Business Phone Number</span>
                      </div>
                      <div className="space-y-2">
                        {oauthWhatsAppNumbers.map((num) => (
                          <label
                            key={num.phoneNumberId}
                            className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                              selectedWhatsAppPhoneId === num.phoneNumberId
                                ? "border-emerald-400 bg-white ring-1 ring-emerald-200"
                                : "border-slate-200 bg-white/80 hover:border-slate-300"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <input
                                type="radio"
                                name="waNumber"
                                checked={selectedWhatsAppPhoneId === num.phoneNumberId}
                                onChange={() => setSelectedWhatsAppPhoneId(num.phoneNumberId)}
                                className="accent-emerald-600"
                              />
                              <span>
                                <span className="block font-bold text-slate-900">{num.displayLabel}</span>
                                <span className="block text-[11px] text-slate-500">
                                  Phone ID: {num.phoneNumberId} · WABA: {num.wabaId}
                                </span>
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={oauthSubmitting}
                    className="cielora-ai-btn inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3 text-sm font-bold text-white transition disabled:opacity-60"
                  >
                    <span>
                      {oauthSubmitting
                        ? "Saving Encrypted Connections…"
                        : "Connect Selected Accounts"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 1: META SOCIAL CONNECT (INSTAGRAM / FACEBOOK)
  // ============================================================================
  if (metaFlowOpen) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <button
          type="button"
          onClick={() => setMetaFlowOpen(false)}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-800 hover:text-violet-700"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Integrations</span>
        </button>

        <div className="rounded-[26px] border border-violet-100 bg-white p-6 shadow-[0_14px_40px_-14px_rgba(91,33,182,0.16)] sm:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EEF4FF] to-[#F5F0FF] ring-1 ring-violet-100">
              <MetaBrandEmblem className="h-9 w-12" />
            </div>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
              Connect {metaEntryFocus === "INSTAGRAM" ? "Instagram" : "Facebook"} &amp; Meta
            </h1>
            <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
              One quick Facebook login securely links both your Facebook Page and linked Instagram Business account.
            </p>
          </div>

          {/* 3-step visual summary */}
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-center text-[11px]">
            {[
              { step: "1", title: "Sign in", desc: "Redirect to Meta" },
              { step: "2", title: "Select", desc: "Pick Page & IG" },
              { step: "3", title: "Publish", desc: "Auto-post & sync" },
            ].map((s) => (
              <div key={s.step} className="space-y-0.5">
                <span className="mx-auto inline-flex h-5 w-5 items-center justify-center rounded-full bg-violet-600 text-[10px] font-black text-white">
                  {s.step}
                </span>
                <div className="font-bold text-slate-900">{s.title}</div>
                <div className="text-[10.5px] text-slate-500">{s.desc}</div>
              </div>
            ))}
          </div>

          {metaError && (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{metaError}</span>
            </div>
          )}

          {/* Primary OAuth action */}
          <div className="mt-5 rounded-2xl border border-violet-200/80 bg-violet-50/40 p-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900">Recommended · 1-Click OAuth Redirect</span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                Long-lived token
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
              Redirects safely to Facebook and returns straight back to your callback URL below.
            </p>
            <a
              href="/api/integrations/meta/oauth/start"
              className="cielora-ai-btn mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white transition"
            >
              <span>Continue with Facebook</span>
              <ArrowRight className="h-4 w-4" />
            </a>

            <div className="mt-3 flex items-center gap-2 rounded-xl border border-violet-200/70 bg-white px-3 py-2 text-[11px]">
              <code className="flex-1 truncate font-mono text-slate-600">{callbackUrl}</code>
              <button
                type="button"
                onClick={copyCallbackUrl}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-violet-50 px-2 py-1 font-bold text-violet-700 hover:bg-violet-100"
              >
                {copiedCallback ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedCallback ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          {/* Collapsible manual fallback */}
          <details className="group mt-4 rounded-2xl border border-slate-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <span>Advanced: Paste Page ID &amp; Access Token manually</span>
              <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
            </summary>
            <form onSubmit={handleCompleteMetaConnect} className="space-y-3 border-t border-slate-100 p-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-900">
                  <input
                    type="checkbox"
                    checked={connectFb}
                    onChange={(e) => setConnectFb(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#7C3AED]"
                  />
                  <FacebookBrandBadge size="xs" />
                  <span>Facebook Page</span>
                </label>
                {connectFb && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={fbPageName}
                      onChange={(e) => setFbPageName(e.target.value)}
                      placeholder="Page Name"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-violet-400 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={fbPageId}
                      onChange={(e) => setFbPageId(e.target.value)}
                      placeholder="Numeric Page ID"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-violet-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-900">
                  <input
                    type="checkbox"
                    checked={connectIg}
                    onChange={(e) => setConnectIg(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#7C3AED]"
                  />
                  <InstagramBrandBadge size="xs" />
                  <span>Instagram Business Account</span>
                </label>
                {connectIg && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={igHandle}
                      onChange={(e) => setIgHandle(e.target.value)}
                      placeholder="@your_handle"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-violet-400 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={igAccountId}
                      onChange={(e) => setIgAccountId(e.target.value)}
                      placeholder="Numeric IG Account ID"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-violet-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Meta Page Access Token
                </label>
                <input
                  type="password"
                  required
                  value={metaAccessToken}
                  onChange={(e) => setMetaAccessToken(e.target.value)}
                  placeholder="Paste your long-lived Page Access Token"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={metaSaving}
                className="cielora-gradient-btn w-full cursor-pointer rounded-xl py-2.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {metaSaving ? "Saving Encrypted…" : "Save Manual Connection"}
              </button>
            </form>
          </details>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: META CONNECTED ACCOUNT DETAILS
  // ============================================================================
  if (metaDetailOpen) {
    const connectedOn = facebookItem?.lastSyncedAt || instagramItem?.lastSyncedAt;

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setMetaDetailOpen(false)}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-900 hover:text-violet-700"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Integrations</span>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)]">
          <div className="flex items-center gap-3.5">
            <div className="flex items-center -space-x-2">
              <FacebookBrandBadge size="md" className="ring-2 ring-white" />
              <InstagramBrandBadge size="md" className="ring-2 ring-white" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                Facebook &amp; Instagram Connected
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200/70">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  <span>{metaConnectedCount}/2 active</span>
                </span>
                {connectedOn && (
                  <span>
                    Synced {formatDate(connectedOn, user.timezone, user.locale)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/integrations/meta/oauth/start"
              className="rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-700 hover:bg-violet-100"
            >
              Reconnect / Switch Accounts
            </a>
            <button
              type="button"
              onClick={handleDisconnectMetaAll}
              className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100"
            >
              Disconnect Both
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8 flex flex-col justify-between rounded-[24px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)]">
            <div>
              <div className="flex items-center gap-2">
                <Zap className="h-4.5 w-4.5 text-[#7C3AED]" />
                <h2 className="text-[15px] font-bold text-slate-900">What you can do next</h2>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    step: "1. Draft Post",
                    desc: "Write copy or generate images with AI.",
                    icon: Plus,
                    bg: "bg-violet-600 text-white",
                  },
                  {
                    step: "2. Schedule",
                    desc: "Pick date & time for FB and IG together.",
                    icon: Calendar,
                    bg: "bg-purple-50 text-purple-700",
                  },
                  {
                    step: "3. Track Results",
                    desc: "Review real likes, comments & reach.",
                    icon: Rocket,
                    bg: "bg-emerald-50 text-emerald-700",
                  },
                ].map((s) => {
                  const Icon = s.icon;
                  return (
                    <div key={s.step} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                      <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${s.bg}`}>
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                      <div className="mt-2.5 text-xs font-bold text-slate-900">{s.step}</div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{s.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <Link
              href="/automation"
              className="cielora-ai-btn mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full py-3 text-xs font-bold text-white"
            >
              <span>Open Social Post Scheduler</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="lg:col-span-4 rounded-[24px] border border-violet-100 bg-white p-5 shadow-[0_8px_28px_rgba(91,33,182,0.05)]">
            <div className="flex items-center gap-2">
              <Lock className="h-4.5 w-4.5 text-[#7C3AED]" />
              <h2 className="text-[15px] font-bold text-slate-900">Active Permissions</h2>
            </div>
            <ul className="mt-4 space-y-2.5 text-xs font-semibold text-slate-700">
              {[
                { label: "Manage Facebook Page", active: facebookItem?.status === "CONNECTED" },
                { label: "Publish Instagram Posts", active: instagramItem?.status === "CONNECTED" },
                { label: "Read Engagement & Reach", active: metaConnectedCount > 0 },
                { label: "AES-256-GCM Token Storage", active: true },
              ].map((perm) => (
                <li
                  key={perm.label}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                >
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${perm.active ? "text-emerald-600" : "text-slate-300"}`}
                  />
                  <span className={perm.active ? "text-slate-800" : "text-slate-400"}>
                    {perm.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 3: MAIN UNDERSTANDABLE INTEGRATIONS HUB
  // ============================================================================
  const activeGroups = GROUPS.filter((group) =>
    filteredItems.some((item) => (PROVIDER_META[item.provider]?.group ?? "dev") === group.id)
  );

  const selectedMeta = selected ? PROVIDER_META[selected.provider] : undefined;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-violet-200/80 bg-[#F3EEFF] text-[#6D28D9]">
            <LayoutGrid className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-[22px] font-extrabold tracking-tight text-slate-900">
              Integrations
            </h1>
            <p className="text-xs text-slate-500">
              Connect social accounts, WhatsApp, ad platforms, and developer tools in one place.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-violet-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Setup Guide</span>
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>AES-256-GCM Encrypted</span>
          </span>
        </div>
      </div>

      {/* Clear 3-card Summary Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        {/* Progress card */}
        <div className="md:col-span-3 rounded-[20px] border border-violet-100 bg-white p-4 shadow-[0_4px_20px_rgba(91,33,182,0.04)]">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Connected
            </span>
            <span className="text-xs font-bold text-violet-700 tabular-nums">
              {progressPct}%
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {connectedItems.length}
            </span>
            <span className="text-xs font-medium text-slate-400">of {totalCount} apps</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-violet-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Ready capabilities card */}
        <div className="md:col-span-4 rounded-[20px] border border-violet-100 bg-white p-4 shadow-[0_4px_20px_rgba(91,33,182,0.04)]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Channels Ready
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {capabilitiesReady.map((cap) => (
              <div
                key={cap.label}
                className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${
                  cap.active
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70"
                    : "bg-slate-50 text-slate-400 ring-1 ring-slate-200/60"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${cap.active ? "bg-emerald-600" : "bg-slate-300"}`}
                />
                <span>{cap.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Meta OAuth Callback URL card */}
        <div className="md:col-span-5 flex flex-col justify-between rounded-[20px] border border-violet-100 bg-white p-4 shadow-[0_4px_20px_rgba(91,33,182,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Meta OAuth Callback URL
            </span>
            <span className="text-[10.5px] font-medium text-slate-400">
              Add in Meta App Settings
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <code className="flex-1 truncate font-mono text-[11px] text-slate-700">
              {callbackUrl}
            </code>
            <button
              type="button"
              onClick={copyCallbackUrl}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-50"
            >
              {copiedCallback ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copiedCallback ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Toast Notice */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded-lg p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter Pills & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-violet-100 bg-white p-1 shadow-2xs">
          {FILTER_OPTIONS.map((opt) => {
            const count =
              opt.key === "all"
                ? items.length
                : opt.key === "connected"
                  ? connectedItems.length
                  : items.filter((i) => PROVIDER_META[i.provider]?.group === opt.key).length;
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] text-white shadow-xs"
                    : "text-slate-600 hover:bg-violet-50 hover:text-violet-700"
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative flex w-full items-center sm:w-64">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search apps (e.g. WhatsApp)..."
            className="w-full rounded-xl border border-violet-100 bg-white py-2 pr-3 pl-9 text-xs text-slate-800 placeholder:text-slate-400 shadow-2xs focus:border-violet-400 focus:outline-none"
          />
        </label>
      </div>

      {/* Grouped Clear Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-[22px] border border-violet-100 bg-white/80 p-5"
            />
          ))}
        </div>
      ) : activeGroups.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-sm font-bold text-slate-800">No matching integrations found</p>
          <p className="mt-1 text-xs text-slate-500">
            Try clearing your search or switching back to All apps.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setSearch("");
            }}
            className="mt-4 cursor-pointer rounded-full border border-violet-200 bg-violet-50 px-4 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100"
          >
            Show All Integrations
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {activeGroups.map((group) => {
            const GroupIcon = group.icon;
            const groupItems = filteredItems.filter(
              (item) => (PROVIDER_META[item.provider]?.group ?? "dev") === group.id
            );
            return (
              <section key={group.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${group.accent}`}>
                      <GroupIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-extrabold text-slate-900">
                        {group.title}
                      </h2>
                      <p className="text-xs text-slate-500">{group.subtitle}</p>
                    </div>
                  </div>
                  {group.id === "messaging" && (
                    <Link
                      href="/automation"
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200/80 hover:bg-emerald-100"
                    >
                      <span>Prefer QR Phone Link? Open Automation</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {groupItems.map((item) => {
                    const meta = PROVIDER_META[item.provider];
                    const isConnected = item.status === "CONNECTED";
                    const isMetaSocial =
                      item.provider === "INSTAGRAM" || item.provider === "FACEBOOK";

                    return (
                      <article
                        key={item.provider}
                        className={`relative flex flex-col justify-between rounded-[22px] border bg-white p-5 transition hover:shadow-[0_10px_28px_rgba(91,33,182,0.08)] ${
                          isConnected
                            ? "border-emerald-200/90 shadow-[0_4px_20px_rgba(5,150,105,0.06)]"
                            : "border-violet-100 shadow-[0_4px_18px_rgba(91,33,182,0.04)]"
                        }`}
                      >
                        <div>
                          {/* Top row: Icon + Name + Status */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <ProviderIcon provider={item.provider} size="md" />
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-extrabold text-slate-900">
                                    {item.name}
                                  </h3>
                                  <MethodBadge meta={meta} />
                                </div>
                                <p className="mt-0.5 text-xs leading-snug text-slate-500">
                                  {item.description}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                                isConnected
                                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isConnected ? "bg-emerald-600" : "bg-slate-400"
                                }`}
                              />
                              <span>{isConnected ? "Connected" : "Not connected"}</span>
                            </span>
                          </div>

                          {/* Connected details OR Clear highlights */}
                          {isConnected ? (
                            <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/45 px-3.5 py-2.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700">
                                    Active Account
                                  </span>
                                  <span className="block truncate font-bold text-slate-900">
                                    {item.displayName}
                                  </span>
                                </div>
                                {item.configPreview && (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 font-mono text-[10.5px] text-slate-600 ring-1 ring-emerald-100">
                                    <KeyRound className="h-3 w-3 text-emerald-600" />
                                    {item.configPreview}
                                  </span>
                                )}
                              </div>
                              {item.lastSyncedAt && (
                                <p className="mt-1.5 text-[10.5px] text-slate-500">
                                  Last synced {formatDate(item.lastSyncedAt, user.timezone, user.locale)}
                                </p>
                              )}
                              {item.provider === "WHATSAPP_CLOUD" && (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      item.whatsappMeta?.registeredAt
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    <Lock className="h-2.5 w-2.5" />
                                    {item.whatsappMeta?.registeredAt
                                      ? "Number Registered (PIN Set)"
                                      : "PIN Not Registered"}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      item.whatsappMeta?.subscribedAt
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    <Zap className="h-2.5 w-2.5" />
                                    {item.whatsappMeta?.subscribedAt
                                      ? "Webhook Subscribed"
                                      : "Not Subscribed"}
                                  </span>
                                  {item.whatsappMeta?.webhookOverrideUrl && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                      <CheckCircle2 className="h-2.5 w-2.5" />
                                      Routed to Cielora AI
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                              {(meta?.highlights ?? []).map((line) => (
                                <li key={line} className="flex items-center gap-2">
                                  <Check className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {/* Footer action bar */}
                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                          {isConnected ? (
                            <>
                              <button
                                type="button"
                                disabled={syncingProvider === item.provider}
                                onClick={() => handleSyncNow(item.provider)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${
                                    syncingProvider === item.provider ? "animate-spin" : ""
                                  }`}
                                />
                                <span>
                                  {syncingProvider === item.provider ? "Syncing…" : "Sync"}
                                </span>
                              </button>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {item.provider === "WHATSAPP_CLOUD" && (
                                  <button
                                    type="button"
                                    onClick={() => openWaManageModal(item)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                                  >
                                    <Lock className="h-3 w-3" />
                                    <span>Set PIN &amp; Subscribe</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleCardAction(item)}
                                  className="cursor-pointer rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100"
                                >
                                  {isMetaSocial ? "Manage" : "Reconnect"}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`More actions for ${item.name}`}
                                  onClick={() =>
                                    setMenuProvider((cur) =>
                                      cur === item.provider ? null : item.provider
                                    )
                                  }
                                  className="cursor-pointer rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="truncate text-[11px] text-slate-400">
                                {item.category}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCardAction(item)}
                                className="cielora-gradient-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
                              >
                                <span>{meta?.ctaLabel || `Connect ${item.name}`}</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>

                        {menuProvider === item.provider && (
                          <div className="absolute right-5 bottom-14 z-20 w-44 rounded-xl border border-slate-200 bg-white p-1.5 text-xs shadow-xl">
                            {isMetaSocial ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuProvider(null);
                                  setMetaDetailOpen(true);
                                }}
                                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                              >
                                <Layers className="h-3.5 w-3.5" />
                                <span>View Details</span>
                              </button>
                            ) : (
                              <>
                                {item.provider === "WHATSAPP_CLOUD" && (
                                  <button
                                    type="button"
                                    onClick={() => openWaManageModal(item)}
                                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-medium text-emerald-700 hover:bg-emerald-50"
                                  >
                                    <Lock className="h-3.5 w-3.5" />
                                    <span>Set PIN &amp; Subscribe</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openModal(item)}
                                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Update Credentials</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDisconnect(item.provider)}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 font-medium text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Disconnect</span>
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Setup Guide Modal */}
      {guideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setGuideOpen(false)}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  How Integrations Work
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Every token is encrypted with AES-256-GCM before saving. Choose the method that matches your channel:
                </p>
              </div>
              <button
                type="button"
                aria-label="Close setup guide"
                onClick={() => setGuideOpen(false)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  title: "1. Meta OAuth",
                  desc: "Best for Instagram, Facebook, Meta Ads & WhatsApp Cloud. Click Continue with Facebook to sign in and return here.",
                  icon: ShieldCheck,
                  tone: "bg-violet-50 text-violet-700",
                },
                {
                  title: "2. API Keys",
                  desc: "Best for Google Ads, SendGrid/SMTP & Twilio SMS. Paste your provider key once and rotate anytime.",
                  icon: KeyRound,
                  tone: "bg-amber-50 text-amber-700",
                },
                {
                  title: "3. WhatsApp QR",
                  desc: "No Meta developer setup needed. Link your phone directly via QR code inside Automation → Connect.",
                  icon: Smartphone,
                  tone: "bg-emerald-50 text-emerald-700",
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                    <span className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${card.tone}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="mt-2.5 text-xs font-bold text-slate-900">{card.title}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{card.desc}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5 text-xs">
              <div className="font-bold text-slate-900">Required Meta Valid OAuth Redirect URI</div>
              <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-violet-200/70 bg-white px-3 py-2">
                <code className="flex-1 truncate font-mono text-[11px] text-slate-700">
                  {callbackUrl}
                </code>
                <button
                  type="button"
                  onClick={copyCallbackUrl}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-100"
                >
                  {copiedCallback ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedCallback ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setGuideOpen(false);
                  startMetaFlow("INSTAGRAM");
                }}
                className="cielora-ai-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white"
              >
                <span>Connect Meta Accounts</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Cloud API: Set PIN (Register Number) & Subscribe Webhook Modal */}
      {waManageOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setWaManageOpen(false)}
          />
          <div className="relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProviderIcon provider="WHATSAPP_CLOUD" size="md" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Register Number &amp; Subscribe
                  </h2>
                  <p className="text-xs text-slate-500">
                    {waManageMeta?.displayName || "WhatsApp Cloud API"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setWaManageOpen(false)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-[11px]">
              <div>
                <span className="block font-semibold text-slate-400">Phone Number ID</span>
                <span className="block truncate font-mono font-bold text-slate-800">
                  {waManageMeta?.phoneNumberId || "Not set"}
                </span>
              </div>
              <div>
                <span className="block font-semibold text-slate-400">Status</span>
                <span className="block font-bold text-emerald-700">
                  {waManageMeta?.registeredAt ? "Registered" : "Not registered"} ·{" "}
                  {waManageMeta?.subscribedAt ? "Subscribed" : "Unsubscribed"}
                </span>
              </div>
            </div>

            {waManageError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{waManageError}</span>
              </div>
            )}

            {waManageResults && (
              <div className="mt-3 space-y-2 text-xs">
                {waManageResults.register && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                      waManageResults.register.ok
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {waManageResults.register.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      <strong>Register:</strong> {waManageResults.register.message}
                    </span>
                  </div>
                )}
                {waManageResults.subscribe && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                      waManageResults.subscribe.ok
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {waManageResults.subscribe.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      <strong>Subscribe:</strong> {waManageResults.subscribe.message}
                    </span>
                  </div>
                )}
                {waManageResults.override && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                      waManageResults.override.ok
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {waManageResults.override.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      <strong>Number Webhook Override:</strong> {waManageResults.override.message}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  6-Digit Two-Step Verification PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="new-password"
                  value={waPin}
                  onChange={(e) => setWaPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="Enter 6-digit PIN (e.g. 123456)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm tracking-[0.25em] text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                  Calls Meta&apos;s <code className="font-mono">POST /&#123;phone-number-id&#125;/register</code> to activate this number on Cloud API. The PIN is never saved on our server.
                </p>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  WhatsApp Business Account ID (WABA ID)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={waWabaIdInput}
                  onChange={(e) =>
                    setWaWabaIdInput(e.target.value.replace(/\D/g, "").slice(0, 32))
                  }
                  placeholder="Auto-detected if blank, or paste WABA ID"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                  Calls Meta&apos;s <code className="font-mono">POST /&#123;waba-id&#125;/subscribed_apps</code> so incoming messages reach your webhook.
                </p>
              </div>

              <button
                type="button"
                disabled={Boolean(waManageBusy)}
                onClick={() => void handleWaManageAction("register_and_subscribe")}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {waManageBusy === "register_and_subscribe" ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>
                  {waManageBusy === "register_and_subscribe"
                    ? "Calling Meta API…"
                    : "Set PIN & Subscribe"}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(waManageBusy)}
                  onClick={() => void handleWaManageAction("register")}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {waManageBusy === "register" && (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  )}
                  <span>Register Only</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(waManageBusy)}
                  onClick={() => void handleWaManageAction("subscribe")}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 py-2 text-[11px] font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-60"
                >
                  {waManageBusy === "subscribe" && (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  )}
                  <span>Subscribe Only</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clear Connect Modal (WhatsApp Cloud API / Paid Ads / Email / SMS / Webhook) */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setSelected(null)}
          />
          <div className="relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProviderIcon provider={selected.provider} size="md" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Connect {selected.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Encrypted before storage — never shown again in plaintext.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setSelected(null)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedMeta?.setupHint && (
              <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-600">
                {selectedMeta.setupHint}
              </p>
            )}

            {error && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Recommended Meta OAuth section for WhatsApp Cloud API */}
            {selected.provider === "WHATSAPP_CLOUD" && (
              <div className="mt-4 space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900">
                    Recommended · Official Meta Redirect Login
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    Auto-subscribes webhook
                  </span>
                </div>

                {/* 3 quick visual steps */}
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/80 p-2.5 text-center text-[10.5px] ring-1 ring-emerald-100">
                  <div>
                    <span className="font-extrabold text-emerald-700">1.</span> Sign in
                  </div>
                  <div>
                    <span className="font-extrabold text-emerald-700">2.</span> Pick Number
                  </div>
                  <div>
                    <span className="font-extrabold text-emerald-700">3.</span> Ready
                  </div>
                </div>

                <WhatsAppSignup
                  onConnected={() => {
                    setSelected(null);
                    void loadIntegrations();
                    showToast("WhatsApp Cloud API connected successfully.");
                  }}
                  onNeedsSelection={() => {
                    setSelected(null);
                    openOAuthPicker();
                  }}
                />

                <div className="flex items-center gap-2 rounded-xl border border-emerald-200/70 bg-white px-3 py-2 text-[11px]">
                  <code className="flex-1 truncate font-mono text-slate-600">{callbackUrl}</code>
                  <button
                    type="button"
                    onClick={copyCallbackUrl}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 font-bold text-emerald-700 hover:bg-emerald-100"
                  >
                    {copiedCallback ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedCallback ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Recommended OAuth shortcut for Meta Ads Manager */}
            {selected.provider === "META_MARKETING" && (
              <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
                <div className="text-xs font-bold text-slate-900">
                  Recommended · Connect via Facebook OAuth
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Automatically discovers your Ad Accounts, Page ID &amp; Instagram ID with zero manual token copy-paste.
                </p>
                <a
                  href="/api/integrations/meta/oauth/start?include_ads=1"
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 py-2.5 text-xs font-bold text-white transition hover:bg-sky-700"
                >
                  <span>Continue with Facebook (Ads)</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            )}

            {/* OAuth-only connection for LinkedIn */}
            {selected.provider === "LINKEDIN" && (
              <div className="mt-4 rounded-2xl border border-[#0A66C2]/25 bg-sky-50/60 p-4">
                <div className="text-xs font-bold text-slate-900">
                  Connect with LinkedIn OAuth
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Authorizes OpenID profile + <code className="font-mono">w_member_social</code> publishing and stores your author URN automatically.
                </p>
                <a
                  href="/api/integrations/linkedin/oauth/start"
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0A66C2] py-2.5 text-xs font-bold text-white transition hover:bg-[#0958A8]"
                >
                  <span>Continue with LinkedIn</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            {/* Recommended OAuth shortcut for Google Ads */}
            {selected.provider === "GOOGLE_ADS" && (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                <div className="text-xs font-bold text-slate-900">
                  Recommended · Connect via Google Ads OAuth
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Requests <code className="font-mono">adwords</code> scope with offline refresh token and discovers accessible Customer IDs when <code className="font-mono">GOOGLE_ADS_DEVELOPER_TOKEN</code> is set.
                </p>
                <a
                  href="/api/integrations/google-ads/oauth/start"
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700"
                >
                  <span>Continue with Google Ads</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            )}

            {/* Credentials Form (hidden for OAuth-only LinkedIn; collapsible when OAuth is recommended) */}
            {selected.provider !== "LINKEDIN" && (
            <details
              open={
                selected.provider !== "WHATSAPP_CLOUD" &&
                selected.provider !== "META_MARKETING" &&
                selected.provider !== "GOOGLE_ADS"
              }
              className={
                selected.provider === "WHATSAPP_CLOUD" ||
                selected.provider === "META_MARKETING" ||
                selected.provider === "GOOGLE_ADS"
                  ? "group mt-4 rounded-2xl border border-slate-200"
                  : "mt-4"
              }
            >
              <summary
                className={
                  selected.provider === "WHATSAPP_CLOUD" ||
                  selected.provider === "META_MARKETING" ||
                  selected.provider === "GOOGLE_ADS"
                    ? "flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    : "hidden"
                }
              >
                <span>Or enter credentials manually</span>
                <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
              </summary>

              <form
                onSubmit={handleSave}
                className={`space-y-3.5 text-xs ${
                  selected.provider === "WHATSAPP_CLOUD" ||
                  selected.provider === "META_MARKETING" ||
                  selected.provider === "GOOGLE_ADS"
                    ? "border-t border-slate-100 p-4"
                    : ""
                }`}
              >
                {selected.provider === "SENDGRID_SMTP" && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { id: "SMTP", label: "Your Email (SMTP)" },
                          { id: "SENDGRID", label: "SendGrid" },
                          { id: "RESEND", label: "Resend" },
                          { id: "BREVO", label: "Brevo" },
                        ] as const
                      ).map((prov) => (
                        <button
                          key={prov.id}
                          type="button"
                          onClick={() => setEmailProviderType(prov.id)}
                          className={`cursor-pointer rounded-xl border py-2 text-[11px] font-bold transition ${
                            emailProviderType === prov.id
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          {prov.label}
                        </button>
                      ))}
                    </div>

                    {emailProviderType === "SMTP" && (
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-2.5">
                        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-indigo-700">
                          Quick Provider Presets
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { label: "Gmail", host: "smtp.gmail.com", port: "465", secure: true },
                              { label: "Outlook / 365", host: "smtp.office365.com", port: "587", secure: false },
                              { label: "Zoho (.com)", host: "smtp.zoho.com", port: "465", secure: true },
                              { label: "Zoho (.in)", host: "smtp.zoho.in", port: "465", secure: true },
                              { label: "Hostinger", host: "smtp.hostinger.com", port: "465", secure: true },
                              { label: "Yahoo", host: "smtp.mail.yahoo.com", port: "465", secure: true },
                            ] as const
                          ).map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setSmtpHost(preset.host);
                                setSmtpPort(preset.port);
                                setSmtpSecure(preset.secure);
                              }}
                              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${
                                smtpHost === preset.host
                                  ? "border-indigo-400 bg-indigo-600 text-white"
                                  : "border-indigo-200/70 bg-white text-indigo-700 hover:bg-indigo-50"
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        <p className="mt-1.5 text-[10px] leading-snug text-slate-600">
                          For <strong>Gmail</strong>, enable 2-Step Verification and generate a 16-character{" "}
                          <strong>App Password</strong> (regular login passwords are blocked by Google).
                        </p>
                      </div>
                    )}
                  </div>
                )}
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Connection Label
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={selectedMeta?.labelPlaceholder || selected.name}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {selected.provider === "SENDGRID_SMTP"
                      ? emailProviderType === "SMTP"
                        ? "App Password / Email Password"
                        : `${emailProviderType} API Key`
                      : selectedMeta?.keyLabel || "API Token / Secret Key"}
                  </label>
                  <input
                    type="password"
                    required
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      selected.provider === "SENDGRID_SMTP"
                        ? emailProviderType === "SMTP"
                          ? "Paste 16-char App Password or SMTP password"
                          : emailProviderType === "RESEND"
                            ? "re_xxxxxxxx"
                            : emailProviderType === "BREVO"
                              ? "xkeysib-xxxxxxxx"
                              : "SG.xxxxxxxx"
                        : selectedMeta?.keyPlaceholder || "Enter provider secret"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {selected.provider === "SENDGRID_SMTP"
                      ? "Your Email ID (From Address)"
                      : selectedMeta?.accountLabel || "Account / Phone Number ID (optional)"}
                  </label>
                  <input
                    type={selected.provider === "SENDGRID_SMTP" ? "email" : "text"}
                    required={selected.provider === "SENDGRID_SMTP"}
                    value={accountId}
                    onChange={(e) => {
                      setAccountId(e.target.value);
                      if (selected.provider === "SENDGRID_SMTP" && emailProviderType === "SMTP" && !smtpUser) {
                        setSmtpUser(e.target.value);
                      }
                    }}
                    placeholder={
                      selected.provider === "SENDGRID_SMTP"
                        ? "you@gmail.com or hello@yourbrand.com"
                        : selectedMeta?.accountPlaceholder
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                  />
                </div>
                {selected.provider === "SENDGRID_SMTP" && emailProviderType === "SMTP" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block font-bold text-slate-700">
                        SMTP Host
                      </label>
                      <input
                        type="text"
                        required
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="smtp.gmail.com"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Port
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={65535}
                        value={smtpPort}
                        onChange={(e) => {
                          setSmtpPort(e.target.value);
                          setSmtpSecure(e.target.value === "465");
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block font-bold text-slate-700">
                        SMTP Login Username (optional if same as Email ID)
                      </label>
                      <input
                        type="text"
                        value={smtpUser}
                        onChange={(e) => setSmtpUser(e.target.value)}
                        placeholder={accountId || "you@gmail.com"}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <label className="flex items-center gap-2 self-end pb-2.5 font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={smtpSecure}
                        onChange={(e) => setSmtpSecure(e.target.checked)}
                        className="h-4 w-4 rounded accent-indigo-600"
                      />
                      <span>Use SSL/TLS</span>
                    </label>
                  </div>
                )}
                {selected.provider === "GOOGLE_ADS" && (
                  <>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Manager / MCC Login Customer ID (optional)
                      </label>
                      <input
                        type="text"
                        value={loginCustomerId}
                        onChange={(e) => setLoginCustomerId(e.target.value)}
                        placeholder="999-888-7777"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        OAuth Access Token (optional, ya29...)
                      </label>
                      <input
                        type="password"
                        value={oauthAccessTokenInput}
                        onChange={(e) => setOauthAccessTokenInput(e.target.value)}
                        placeholder="ya29.a0..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </>
                )}
                {selected.provider === "SENDGRID_SMTP" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Sender Name (From Name)
                      </label>
                      <input
                        type="text"
                        value={emailFromName}
                        onChange={(e) => setEmailFromName(e.target.value)}
                        placeholder={user.workspaceName || "Your Brand"}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">
                        Reply-To Email (optional)
                      </label>
                      <input
                        type="email"
                        value={emailReplyTo}
                        onChange={(e) => setEmailReplyTo(e.target.value)}
                        placeholder="support@yourcompany.com"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}
                {selected.provider === "WEBHOOK" && (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Webhook HTTPS URL
                    </label>
                    <input
                      type="url"
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      placeholder="https://example.com/webhooks/cielora"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 focus:border-violet-400 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="cielora-gradient-btn cursor-pointer rounded-xl px-5 py-2 font-bold text-white disabled:opacity-60"
                  >
                    {saving ? "Encrypting…" : "Save Encrypted"}
                  </button>
                </div>
              </form>
              {selected.provider === "SENDGRID_SMTP" && selected.status === "CONNECTED" && (
                <div className="mt-4 space-y-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3.5 text-xs">
                  <div className="font-bold text-indigo-950">
                    Send Email from Your Connected Email ID
                  </div>
                  <input
                    type="email"
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder="Recipient email (e.g., client@example.com)"
                    className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={testEmailSubject}
                    onChange={(e) => setTestEmailSubject(e.target.value)}
                    placeholder="Subject (optional — defaults to test subject)"
                    className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={testEmailBody}
                    onChange={(e) => setTestEmailBody(e.target.value)}
                    placeholder="Message body (optional — sends a test confirmation if empty)"
                    className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-indigo-800/80">
                      Sends live from your connected email ID to the recipient above.
                    </span>
                    <button
                      type="button"
                      disabled={testEmailBusy}
                      onClick={async () => {
                        setTestEmailBusy(true);
                        setTestEmailStatus(null);
                        try {
                          const r = await fetch("/api/integrations/email/test", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              toEmail: testEmailTo.trim() || user.email,
                              subject: testEmailSubject.trim() || undefined,
                              message: testEmailBody.trim() || undefined,
                            }),
                          });
                          const d = await r.json().catch(() => ({}));
                          setTestEmailStatus(
                            r.ok
                              ? {
                                  ok: true,
                                  text: `Email sent via ${d.provider} from ${d.fromEmail} → ${d.toEmail}!`,
                                }
                              : { ok: false, text: d.error || "Email delivery failed." }
                          );
                        } finally {
                          setTestEmailBusy(false);
                        }
                      }}
                      className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {testEmailBusy ? "Sending…" : "Send Email"}
                    </button>
                  </div>
                  {testEmailStatus && (
                    <p
                      className={`text-[11px] font-semibold ${
                        testEmailStatus.ok ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {testEmailStatus.text}
                    </p>
                  )}
                </div>
              )}
            </details>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
