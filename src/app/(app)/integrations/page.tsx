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
} from "@/components/SocialBrandIcons";
import WhatsAppSignup from "@/components/WhatsAppSignup";
import { useToast } from "@/components/ToastProvider";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatDate } from "@/lib/format";

interface WhatsAppAccountItem {
  id: string;
  phoneNumberId: string;
  wabaId: string | null;
  displayName: string;
  configPreview: string | null;
  isDefault: boolean;
  status: string;
  registeredAt: string | null;
  subscribedAt: string | null;
  webhookOverrideUrl: string | null;
  lastSyncedAt: string | null;
}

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
  whatsappAccounts?: WhatsAppAccountItem[];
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
    highlights: ["Schedule Posts, Reels & Stories"],
    setupHint: "Link an Instagram Business account connected to your Facebook Page.",
    labelPlaceholder: "@your_business",
    keyLabel: "Page Access Token",
    keyPlaceholder: "Long-lived Meta Page Access Token",
    accountLabel: "Instagram Business Account ID",
    accountPlaceholder: "17841400000000000",
    accountOptional: false,
    ctaLabel: "Connect",
  },
  FACEBOOK: {
    group: "social",
    methodLabel: "Meta OAuth",
    methodTone: "oauth",
    highlights: ["Publish feed posts & Reels"],
    setupHint: "Sign in with a Facebook account that manages your Page.",
    labelPlaceholder: "Your Business Page",
    keyLabel: "Page Access Token",
    keyPlaceholder: "Long-lived Meta Page Access Token",
    accountLabel: "Facebook Page ID",
    accountPlaceholder: "100000000000000",
    accountOptional: false,
    ctaLabel: "Connect",
  },
  LINKEDIN: {
    group: "social",
    methodLabel: "OAuth",
    methodTone: "oauth",
    highlights: ["Publish B2B posts & images"],
    setupHint: "1-click OAuth connects your LinkedIn profile for publishing.",
    labelPlaceholder: "LinkedIn Profile",
    keyLabel: "LinkedIn OAuth Access Token",
    keyPlaceholder: "AQV...",
    accountLabel: "Author URN or Page ID",
    accountPlaceholder: "urn:li:organization:12345678",
    accountOptional: true,
    ctaLabel: "Connect",
  },
  WHATSAPP_CLOUD: {
    group: "messaging",
    methodLabel: "OAuth / Token",
    methodTone: "oauth",
    highlights: ["Cloud API broadcasts & AI replies"],
    setupHint: "Or link via QR inside Automation.",
    labelPlaceholder: "Main Business Number",
    keyLabel: "Permanent System User Token",
    keyPlaceholder: "EAAG...",
    accountLabel: "WhatsApp Phone Number ID",
    accountPlaceholder: "105000000000000",
    accountOptional: false,
    ctaLabel: "Connect",
  },
  TWILIO_SMS: {
    group: "messaging",
    methodLabel: "API Key",
    methodTone: "key",
    highlights: ["Global SMS campaigns"],
    setupHint: "Copy Auth Token & Account SID from Twilio Console.",
    labelPlaceholder: "Twilio Production",
    keyLabel: "Auth Token",
    keyPlaceholder: "Twilio Auth Token",
    accountLabel: "Account SID",
    accountPlaceholder: "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    accountOptional: true,
    ctaLabel: "Connect",
  },
  META_MARKETING: {
    group: "ads",
    methodLabel: "Meta OAuth",
    methodTone: "oauth",
    highlights: ["FB & IG live ads & spend sync"],
    setupHint: "Use Facebook OAuth to auto-detect Ad Accounts.",
    labelPlaceholder: "Main Meta Ad Account",
    keyLabel: "Marketing API Access Token",
    keyPlaceholder: "Long-lived Meta token",
    accountLabel: "Meta Ad Account ID",
    accountPlaceholder: "act_1234567890",
    accountOptional: false,
    ctaLabel: "Connect",
  },
  GOOGLE_ADS: {
    group: "ads",
    methodLabel: "OAuth / Token",
    methodTone: "oauth",
    highlights: ["Search, Display & PMax sync"],
    setupHint: "Use Google Ads OAuth or paste Developer Token + Customer ID.",
    labelPlaceholder: "Google Ads Production",
    keyLabel: "Developer Token (or ya29...)",
    keyPlaceholder: "Google Ads developer token",
    accountLabel: "Customer ID",
    accountPlaceholder: "123-456-7890",
    accountOptional: true,
    ctaLabel: "Connect",
  },
  SENDGRID_SMTP: {
    group: "dev",
    methodLabel: "SMTP / API",
    methodTone: "key",
    highlights: ["Gmail, Outlook, Zoho, Resend & SendGrid"],
    setupHint: "Use your Email ID + App Password, or an API key.",
    labelPlaceholder: "My Business Email",
    keyLabel: "App Password / API Key",
    keyPlaceholder: "App Password or API Key",
    accountLabel: "Your Email ID (From)",
    accountPlaceholder: "you@gmail.com",
    accountOptional: false,
    ctaLabel: "Connect",
  },
  WEBHOOK: {
    group: "dev",
    methodLabel: "Webhook",
    methodTone: "webhook",
    highlights: ["Signed HTTPS event stream"],
    setupHint: "Enter signing secret and HTTPS endpoint.",
    labelPlaceholder: "CRM Event Webhook",
    keyLabel: "Signing Secret",
    keyPlaceholder: "whsec_xxxxxxxx",
    accountLabel: "Label / Account ID",
    accountPlaceholder: "prod-crm-hook",
    accountOptional: true,
    ctaLabel: "Add",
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
    title: "Social",
    subtitle: "Instagram, Facebook & LinkedIn",
    icon: Sparkles,
    accent: "bg-violet-100 text-violet-700",
  },
  {
    id: "messaging",
    title: "Messaging",
    subtitle: "WhatsApp Cloud & SMS",
    icon: MessageCircle,
    accent: "bg-emerald-100 text-emerald-700",
  },
  {
    id: "ads",
    title: "Paid Ads",
    subtitle: "Meta & Google Ads",
    icon: Megaphone,
    accent: "bg-sky-100 text-sky-700",
  },
  {
    id: "dev",
    title: "Email & Dev",
    subtitle: "SMTP, API email & webhooks",
    icon: Webhook,
    accent: "bg-amber-100 text-amber-700",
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
  const { toast } = useToast();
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
  const [selectedWhatsAppPhoneIds, setSelectedWhatsAppPhoneIds] = useState<string[]>([]);
  const [waAccountBusyId, setWaAccountBusyId] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthSubmitting, setOauthSubmitting] = useState(false);

  // Sync / row menu / help modal / credential modal
  const [syncingProvider, setSyncingProvider] = useState<string | null>(null);
  const [menuProvider, setMenuProvider] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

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

  const copyCallbackUrl = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedCallback(true);
      toast.success("Meta OAuth Callback URL copied.");
      window.setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      toast.error("Copy failed — please select and copy the URL manually.");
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
        setSelectedWhatsAppPhoneIds(waNums.map((n) => n.phoneNumberId));
      })
      .catch((err) => {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not load accounts from Meta.";
        setOauthError(msg);
        toast.error(msg);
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
      const fullErr = errDetail ? `${base} (${errDetail})` : base;
      setMetaError(fullErr);
      toast.error(fullErr);
      setMetaFlowOpen(true);
      window.history.replaceState({}, "", "/integrations");
      return;
    }

    if (waErrCode) {
      const base =
        META_OAUTH_ERROR_MESSAGES[waErrCode] ||
        `WhatsApp signup did not finish (${waErrCode}).`;
      const fullErr = errDetail ? `${base} (${errDetail})` : base;
      setError(fullErr);
      const waItem = items.find((i) => i.provider === "WHATSAPP_CLOUD");
      if (waItem) {
        setSelected(waItem);
        setDisplayName(waItem.displayName || waItem.name);
        toast.error(fullErr);
        window.history.replaceState({}, "", "/integrations");
      } else if (!loading) {
        setMetaError(fullErr);
        toast.error(fullErr);
        setMetaFlowOpen(true);
        window.history.replaceState({}, "", "/integrations");
      }
      return;
    }

    if (waOauth === "connected") {
      toast.success("WhatsApp Cloud API connected successfully via Meta callback.");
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
      toast.success("LinkedIn connected via OAuth — ready to publish B2B posts!");
      window.history.replaceState({}, "", "/integrations");
      void loadIntegrations();
      return;
    }
    const liErr = params.get("linkedin_error");
    if (liErr) {
      toast.error(
        liErr === "not_configured"
          ? "Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in env to enable LinkedIn OAuth."
          : `LinkedIn OAuth did not complete (${liErr}).`
      );
      window.history.replaceState({}, "", "/integrations");
      return;
    }

    if (params.get("google_ads") === "connected") {
      toast.success("Google Ads connected via OAuth!");
      window.history.replaceState({}, "", "/integrations");
      void loadIntegrations();
      return;
    }
    const gaErr = params.get("google_ads_error");
    if (gaErr) {
      toast.error(
        gaErr === "not_configured"
          ? "Set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (or GOOGLE_ADS_CLIENT_ID/SECRET) to enable Google Ads OAuth."
          : `Google Ads OAuth did not complete (${gaErr}).`
      );
      window.history.replaceState({}, "", "/integrations");
    }
  }, [items, loading, loadIntegrations, openOAuthPicker, toast]);

  const handleCompleteMetaOAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oauthSessionId) return;
    if (
      !selectedFbPageId &&
      !selectedIgPageId &&
      !selectedAdAccountId &&
      selectedWhatsAppPhoneIds.length === 0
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
          whatsappPhoneNumberIds: selectedWhatsAppPhoneIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error ?? "Unable to finish connecting Meta accounts.";
        setOauthError(msg);
        toast.error(msg);
        return;
      }
      const connectedWaCount = selectedWhatsAppPhoneIds.length;
      const connectedWa = connectedWaCount > 0;
      setOauthPickerOpen(false);
      setOauthSessionId(null);
      setOauthPages([]);
      setOauthAdAccounts([]);
      setOauthWhatsAppNumbers([]);
      setSelectedAdAccountId("");
      setSelectedWhatsAppPhoneIds([]);
      setMetaDetailOpen(!connectedWa);
      await loadIntegrations();
      toast.success(
        connectedWa
          ? connectedWaCount > 1
            ? `${connectedWaCount} WhatsApp numbers connected with encrypted credentials.`
            : "WhatsApp Cloud API connected with encrypted credentials."
          : selectedAdAccountId
            ? "Meta Page, Instagram & Ad Account connected with encrypted tokens."
            : "Facebook & Instagram accounts connected with encrypted long-lived tokens."
      );
    } catch {
      const msg = "Network error while finishing Meta connection.";
      setOauthError(msg);
      toast.error(msg);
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
        const msg = errData.error ?? "Unable to save Meta account connection.";
        setMetaError(msg);
        toast.error(msg);
        return;
      }

      setMetaAccessToken("");
      setMetaFlowOpen(false);
      setMetaDetailOpen(true);
      await loadIntegrations();
      toast.success("Meta accounts connected and encrypted in your workspace vault.");
    } catch {
      const msg = "Network error while connecting Meta accounts.";
      setMetaError(msg);
      toast.error(msg);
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
        toast.success("Account synced just now.");
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not sync account right now.");
      }
    } catch {
      toast.error("Network error while syncing account.");
    } finally {
      setSyncingProvider(null);
    }
  };

  const handleDisconnect = async (provider: string) => {
    setMenuProvider(null);
    try {
      const res = await fetch(`/api/integrations/${provider}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error ?? "Could not disconnect integration.");
        return;
      }
      await loadIntegrations();
      toast.success("Integration disconnected from workspace.");
    } catch {
      toast.error("Network error while disconnecting integration.");
    }
  };

  const handleDisconnectMetaAll = async () => {
    const targets = [facebookItem, instagramItem].filter(
      (i): i is IntegrationItem => Boolean(i && i.status === "CONNECTED")
    );
    try {
      const results = await Promise.all(
        targets.map((t) =>
          fetch(`/api/integrations/${t.provider}`, { method: "DELETE" })
        )
      );
      if (results.some((r) => !r.ok)) {
        toast.error("Could not disconnect all Meta connections.");
        return;
      }
      setMetaDetailOpen(false);
      await loadIntegrations();
      toast.success("Facebook & Instagram connections removed.");
    } catch {
      toast.error("Network error while removing Meta connections.");
    }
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

  const [waManageAccountId, setWaManageAccountId] = useState<string | null>(null);

  const openWaManageModal = (
    item: IntegrationItem,
    account?: WhatsAppAccountItem
  ) => {
    setMenuProvider(null);
    setWaManageOpen(true);
    setWaPin("");
    setWaManageError(null);
    setWaManageResults(null);
    setWaManageAccountId(account?.id ?? null);
    setWaWabaIdInput(account?.wabaId || item.whatsappMeta?.wabaId || "");
    setWaManageMeta({
      displayName: account?.displayName || item.displayName,
      phoneNumberId: account?.phoneNumberId || item.whatsappMeta?.phoneNumberId || null,
      wabaId: account?.wabaId || item.whatsappMeta?.wabaId || null,
      registeredAt: account?.registeredAt || item.whatsappMeta?.registeredAt || null,
      subscribedAt: account?.subscribedAt || item.whatsappMeta?.subscribedAt || null,
      webhookOverrideUrl:
        account?.webhookOverrideUrl || item.whatsappMeta?.webhookOverrideUrl || null,
    });
  };

  const handleSetDefaultWaAccount = async (accountId: string) => {
    setWaAccountBusyId(accountId);
    try {
      const res = await fetch("/api/integrations/whatsapp/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: accountId, action: "set_default" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not switch primary WhatsApp number.");
        return;
      }
      toast.success("Primary WhatsApp number updated.");
      await loadIntegrations();
    } finally {
      setWaAccountBusyId(null);
    }
  };

  const handleRemoveWaAccount = async (accountId: string) => {
    setWaAccountBusyId(accountId);
    try {
      const res = await fetch(
        `/api/integrations/whatsapp/accounts?id=${encodeURIComponent(accountId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not remove WhatsApp number.");
        return;
      }
      toast.success("WhatsApp number removed.");
      await loadIntegrations();
    } finally {
      setWaAccountBusyId(null);
    }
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
          ...(waManageAccountId ? { accountId: waManageAccountId } : {}),
          ...(waManageMeta?.phoneNumberId
            ? { phoneNumberId: waManageMeta.phoneNumberId }
            : {}),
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
        const msg =
          data.error || "Meta could not complete this request. Check the details below.";
        setWaManageError(msg);
        toast.error(msg);
        if (data.details?.register?.ok || data.details?.subscribe?.ok) {
          await loadIntegrations();
        }
        return;
      }

      if (action === "register" || action === "register_and_subscribe") {
        setWaPin("");
      }
      await loadIntegrations();
      toast.success(
        action === "register_and_subscribe"
          ? "WhatsApp number registered & subscribed to webhooks on Meta!"
          : action === "register"
            ? "WhatsApp number registered with your 6-digit PIN."
            : "WhatsApp Business Account subscribed to webhooks."
      );
    } catch {
      const msg = "Network error while contacting Meta Cloud API.";
      setWaManageError(msg);
      toast.error(msg);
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error ?? "Unable to save integration.";
        setError(msg);
        toast.error(msg);
        return;
      }
      const savedName = selected.name;
      setSelected(null);
      await loadIntegrations();
      toast.success(`${savedName} connected successfully.`);
    } catch {
      const msg = "Network error while saving integration.";
      setError(msg);
      toast.error(msg);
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
          className="jelly-pill inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <div className="jelly-surface jelly-card-enter rounded-[30px] p-6 sm:p-7">
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200/80">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Meta Verified</span>
            </span>
            <h1 className="mt-2.5 text-xl font-black tracking-tight text-slate-900">
              Pick Accounts
            </h1>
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
                      <div className="mb-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-900">
                        <span className="flex items-center gap-2">
                          <MessageCircle className="h-4 w-4 text-emerald-600" />
                          <span>WhatsApp Business Phone Numbers</span>
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          {selectedWhatsAppPhoneIds.length} selected
                        </span>
                      </div>
                      <div className="space-y-2">
                        {oauthWhatsAppNumbers.map((num) => {
                          const checked = selectedWhatsAppPhoneIds.includes(num.phoneNumberId);
                          return (
                            <label
                              key={num.phoneNumberId}
                              className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-xs transition ${
                                checked
                                  ? "border-emerald-400 bg-white ring-1 ring-emerald-200"
                                  : "border-slate-200 bg-white/80 hover:border-slate-300"
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedWhatsAppPhoneIds((prev) =>
                                      prev.includes(num.phoneNumberId)
                                        ? prev.filter((id) => id !== num.phoneNumberId)
                                        : [...prev, num.phoneNumberId]
                                    )
                                  }
                                  className="h-4 w-4 rounded accent-emerald-600"
                                />
                                <span>
                                  <span className="block font-bold text-slate-900">{num.displayLabel}</span>
                                  <span className="block text-[11px] text-slate-500">
                                    Phone ID: {num.phoneNumberId} · WABA: {num.wabaId}
                                  </span>
                                </span>
                              </span>
                            </label>
                          );
                        })}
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
      <div className="mx-auto max-w-lg space-y-4">
        <button
          type="button"
          onClick={() => setMetaFlowOpen(false)}
          className="jelly-pill inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <div className="jelly-surface jelly-card-enter rounded-[30px] p-6 sm:p-7">
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[20px] border-4 border-white bg-white shadow-[0_0_0_6px_rgba(255,255,255,0.45),0_14px_30px_-10px_rgba(214,36,159,0.38)]">
              {metaEntryFocus === "INSTAGRAM" ? (
                <InstagramBrandBadge size="lg" />
              ) : (
                <FacebookBrandBadge size="lg" />
              )}
            </div>
            <h1 className="mt-3 text-xl font-black tracking-tight text-slate-900">
              Connect {metaEntryFocus === "INSTAGRAM" ? "Instagram" : "Facebook"}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Links your Page &amp; Instagram in one login.
            </p>
          </div>

          {metaError && (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{metaError}</span>
            </div>
          )}

          {/* Primary OAuth action */}
          <div className="jelly-card-violet mt-5 rounded-[24px] p-4">
            <a
              href="/api/integrations/meta/oauth/start"
              className="jelly-btn-shimmer cielora-ai-btn relative inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-full py-3 text-sm font-bold text-white transition active:scale-[0.97]"
            >
              <span>Continue with Facebook</span>
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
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
      <div className="mx-auto max-w-3xl space-y-4">
        <button
          type="button"
          onClick={() => setMetaDetailOpen(false)}
          className="jelly-pill inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <div className="jelly-surface jelly-card-enter flex flex-wrap items-center justify-between gap-4 rounded-[30px] p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex items-center -space-x-2">
              <FacebookBrandBadge size="md" className="ring-2 ring-white" />
              <InstagramBrandBadge size="md" className="ring-2 ring-white" />
            </div>
            <div>
              <h1 className="text-base font-black text-slate-900">
                Meta Connected
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-700 ring-1 ring-emerald-200/70">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span>{metaConnectedCount}/2 Active</span>
                </span>
                {connectedOn && (
                  <span className="text-[11px]">
                    {formatDate(connectedOn, user.timezone, user.locale)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/integrations/meta/oauth/start"
              className="jelly-pill rounded-full px-4 py-2 text-xs font-bold text-violet-700"
            >
              Reconnect
            </a>
            <button
              type="button"
              onClick={handleDisconnectMetaAll}
              className="cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-100 active:scale-[0.97]"
            >
              Disconnect
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: "Facebook Page", ok: facebookItem?.status === "CONNECTED", cls: "jelly-card-sky" },
            { label: "Instagram Business", ok: instagramItem?.status === "CONNECTED", cls: "jelly-card-rose" },
            { label: "Auto-Scheduling", ok: metaConnectedCount > 0, cls: "jelly-card-mint" },
          ].map((p, idx) => (
            <div
              key={p.label}
              className={`${p.cls} jelly-card-enter flex items-center justify-between rounded-[24px] p-4`}
              style={{ animationDelay: `${idx * 50}ms` }}
            >
              <span className="text-xs font-extrabold text-slate-900">{p.label}</span>
              <CheckCircle2 className={`h-4.5 w-4.5 ${p.ok ? "text-emerald-600" : "text-slate-300"}`} />
            </div>
          ))}
        </div>

        <Link
          href="/automation"
          className="jelly-btn-shimmer cielora-ai-btn relative inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-full py-3 text-xs font-bold text-white"
        >
          <span>Open Scheduler</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  // ============================================================================
  // VIEW 3: MAIN CLEAN JELLY INTEGRATIONS HUB
  // ============================================================================
  const activeGroups = GROUPS.filter((group) =>
    filteredItems.some((item) => (PROVIDER_META[item.provider]?.group ?? "dev") === group.id)
  );

  const selectedMeta = selected ? PROVIDER_META[selected.provider] : undefined;

  const groupCardTone: Record<string, string> = {
    social: "jelly-card-violet",
    messaging: "jelly-card-mint",
    ads: "jelly-card-sky",
    dev: "jelly-card-amber",
  };

  return (
    <div className="min-w-0 space-y-5 pb-8">
      {/* Compact Candy Jelly Header Bar */}
      <div className="jelly-surface jelly-card-enter flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-[30px] p-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="jelly-brand-badge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 via-purple-600 to-fuchsia-500 text-white shadow-md">
            <LayoutGrid className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
              Integrations
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-violet-700 tabular-nums">
                {connectedItems.length}/{totalCount} Connected
              </span>
              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-violet-100">
                <span
                  className="block h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899] transition-transform duration-500 origin-left"
                  style={{ transform: `scaleX(${Math.max(0.04, progressPct / 100)})` }}
                />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Segmented Jelly Filter Pills & Search */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="jelly-segmented flex flex-wrap items-center gap-1 p-1">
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
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "jelly-pill-active text-white"
                    : "text-slate-600 hover:bg-white/70 hover:text-violet-700"
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    active ? "bg-white/25 text-white" : "bg-white/80 text-slate-500"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative flex w-full items-center sm:w-60">
          <Search className="pointer-events-none absolute left-3.5 h-3.5 w-3.5 text-violet-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search apps..."
            className="jelly-input w-full rounded-full py-2 pr-4 pl-9 text-xs"
          />
        </label>
      </div>

      {/* Grouped Clean Jelly Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="jelly-surface h-36 animate-pulse rounded-[26px] p-5"
            />
          ))}
        </div>
      ) : activeGroups.length === 0 ? (
        <div className="jelly-surface jelly-card-enter rounded-[28px] px-6 py-12 text-center">
          <p className="text-sm font-black text-slate-800">No apps found</p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setSearch("");
            }}
            className="jelly-pill mt-3 cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold text-violet-700"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {activeGroups.map((group, gIdx) => {
            const GroupIcon = group.icon;
            const groupItems = filteredItems.filter(
              (item) => (PROVIDER_META[item.provider]?.group ?? "dev") === group.id
            );
            return (
              <section key={group.id} className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2.5">
                    <span className={`flex h-8 w-8 items-center justify-center rounded-xl shadow-2xs ${group.accent}`}>
                      <GroupIcon className="h-4 w-4" />
                    </span>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="text-sm font-black tracking-tight text-slate-900">
                        {group.title}
                      </h2>
                      <span className="text-[11px] font-medium text-slate-500">
                        {group.subtitle}
                      </span>
                    </div>
                  </div>
                  {group.id === "messaging" && (
                    <Link
                      href="/automation"
                      className="jelly-pill inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold text-emerald-700"
                    >
                      <Smartphone className="h-3 w-3" />
                      <span>QR Link</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {groupItems.map((item, idx) => {
                    const meta = PROVIDER_META[item.provider];
                    const isConnected = item.status === "CONNECTED";
                    const isMetaSocial =
                      item.provider === "INSTAGRAM" || item.provider === "FACEBOOK";
                    const cardDelay = Math.min(320, gIdx * 60 + idx * 45);
                    const toneCls = isConnected
                      ? "jelly-card-mint"
                      : groupCardTone[meta?.group ?? "dev"] || "jelly-surface";

                    return (
                      <article
                        key={item.provider}
                        style={{ animationDelay: `${cardDelay}ms` }}
                        className={`${toneCls} jelly-card-enter jelly-hover-lift relative flex min-w-0 flex-col justify-between rounded-[26px] p-4`}
                      >
                        <div>
                          {/* Top row */}
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="jelly-brand-badge shrink-0 rounded-2xl">
                                <ProviderIcon provider={item.provider} size="md" />
                              </span>
                              <div className="min-w-0">
                                <h3 className="truncate text-sm font-black text-slate-900">
                                  {item.name}
                                </h3>
                                <div className="mt-0.5 flex items-center gap-1.5">
                                  <MethodBadge meta={meta} />
                                </div>
                              </div>
                            </div>

                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                isConnected
                                  ? "bg-emerald-500/15 text-emerald-800"
                                  : "bg-white/75 text-slate-500"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isConnected ? "bg-emerald-600" : "bg-slate-400"
                                }`}
                              />
                              <span>{isConnected ? "Live" : "Off"}</span>
                            </span>
                          </div>

                          {/* Minimal connected info OR 1-line feature */}
                          {isConnected ? (
                            <div className="mt-3 rounded-2xl bg-white/80 px-3 py-2 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-bold text-slate-900">
                                  {item.displayName}
                                </span>
                                {item.configPreview && (
                                  <span className="shrink-0 font-mono text-[10px] text-slate-500">
                                    {item.configPreview}
                                  </span>
                                )}
                              </div>
                              {item.provider === "WHATSAPP_CLOUD" && (
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {(item.whatsappAccounts?.length ?? 0) > 1 && (
                                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[9.5px] font-extrabold text-violet-700">
                                      {item.whatsappAccounts!.length} Numbers
                                    </span>
                                  )}
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                                      item.whatsappMeta?.registeredAt
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    {item.whatsappMeta?.registeredAt ? "PIN Set" : "No PIN"}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                                      item.whatsappMeta?.subscribedAt
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    {item.whatsappMeta?.subscribedAt ? "Subscribed" : "No Hook"}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <p className="mt-3 truncate px-0.5 text-[11.5px] font-medium text-slate-600">
                              {meta?.highlights?.[0] || item.category}
                            </p>
                          )}
                        </div>

                        {/* Compact footer actions */}
                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                          {isConnected ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={syncingProvider === item.provider}
                                  onClick={() => handleSyncNow(item.provider)}
                                  className="jelly-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-slate-700 disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${
                                      syncingProvider === item.provider ? "animate-spin" : ""
                                    }`}
                                  />
                                  <span>Sync</span>
                                </button>
                                {item.provider === "WHATSAPP_CLOUD" && (
                                  <button
                                    type="button"
                                    onClick={() => openWaManageModal(item)}
                                    className="jelly-pill-mint cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-bold"
                                  >
                                    PIN
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCardAction(item)}
                                  className="jelly-pill cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-bold text-violet-700"
                                >
                                  {isMetaSocial
                                    ? "Manage"
                                    : item.provider === "WHATSAPP_CLOUD"
                                      ? "Numbers"
                                      : "Edit"}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`More actions for ${item.name}`}
                                  onClick={() =>
                                    setMenuProvider((cur) =>
                                      cur === item.provider ? null : item.provider
                                    )
                                  }
                                  className="jelly-pill cursor-pointer rounded-full p-1.5 text-slate-500"
                                >
                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleCardAction(item)}
                              className="jelly-btn-shimmer cielora-gradient-btn relative inline-flex w-full cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-full py-2 text-xs font-bold text-white transition active:scale-[0.97]"
                            >
                              <span>{meta?.ctaLabel || "Connect"}</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {menuProvider === item.provider && (
                          <div className="jelly-popover-pop absolute right-4 bottom-12 z-20 w-40 rounded-2xl border border-white bg-white/95 p-1.5 text-xs shadow-xl backdrop-blur-md">
                            {isMetaSocial ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuProvider(null);
                                  setMetaDetailOpen(true);
                                }}
                                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                              >
                                <Layers className="h-3.5 w-3.5" />
                                <span>Details</span>
                              </button>
                            ) : (
                              <>
                                {item.provider === "WHATSAPP_CLOUD" && (
                                  <button
                                    type="button"
                                    onClick={() => openWaManageModal(item)}
                                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 font-bold text-emerald-700 hover:bg-emerald-50"
                                  >
                                    <Lock className="h-3.5 w-3.5" />
                                    <span>PIN &amp; Hook</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openModal(item)}
                                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Credentials</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDisconnect(item.provider)}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 font-bold text-rose-600 hover:bg-rose-50"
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

      {/* Compact Jelly Setup Guide Modal */}
      {guideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
            onClick={() => setGuideOpen(false)}
          />
          <div className="jelly-modal-sheet jelly-surface relative z-10 w-full max-w-lg rounded-[30px] p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-black text-slate-900">Quick Setup</h2>
              <button
                type="button"
                aria-label="Close setup guide"
                onClick={() => setGuideOpen(false)}
                className="jelly-pill cursor-pointer rounded-full p-1.5 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
              {[
                { title: "OAuth", desc: "IG · FB · LinkedIn · Ads", icon: ShieldCheck, cls: "jelly-card-violet" },
                { title: "SMTP / Key", desc: "Email · SMS · Webhook", icon: KeyRound, cls: "jelly-card-amber" },
                { title: "QR Link", desc: "WhatsApp in Automation", icon: Smartphone, cls: "jelly-card-mint" },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className={`${card.cls} rounded-[20px] p-3`}>
                    <Icon className="mx-auto h-4 w-4 text-slate-800" />
                    <div className="mt-1.5 text-xs font-black text-slate-900">{card.title}</div>
                    <div className="mt-0.5 text-[10px] font-medium text-slate-600">{card.desc}</div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-2xl bg-white/85 px-3 py-2 text-[11px]">
              <code className="flex-1 truncate font-mono text-slate-700">{callbackUrl}</code>
              <button
                type="button"
                onClick={copyCallbackUrl}
                className="jelly-pill inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold text-violet-700"
              >
                {copiedCallback ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedCallback ? "Copied" : "Copy"}</span>
              </button>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="jelly-pill cursor-pointer rounded-full px-4 py-2 text-xs font-bold text-slate-600"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setGuideOpen(false);
                  startMetaFlow("INSTAGRAM");
                }}
                className="jelly-btn-shimmer cielora-ai-btn relative inline-flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-full px-5 py-2 text-xs font-bold text-white"
              >
                <span>Connect Meta</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Cloud API: Set PIN & Subscribe Modal */}
      {waManageOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
            onClick={() => setWaManageOpen(false)}
          />
          <div className="jelly-modal-sheet jelly-surface relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto rounded-[30px] p-6">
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
                className="jelly-pill-mint inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-2.5 text-xs font-bold disabled:opacity-60"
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

      {/* Connect Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
            onClick={() => setSelected(null)}
          />
          <div className="jelly-modal-sheet jelly-surface relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[30px] p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="jelly-brand-badge rounded-2xl">
                  <ProviderIcon provider={selected.provider} size="md" />
                </span>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    {selected.name}
                  </h2>
                  {selectedMeta?.setupHint && (
                    <p className="text-[11px] font-medium text-slate-500">
                      {selectedMeta.setupHint}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setSelected(null)}
                className="jelly-pill cursor-pointer rounded-full p-1.5 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Multi-Number WhatsApp Cloud API Manager (OAuth only — no callback box or manual token) */}
            {selected.provider === "WHATSAPP_CLOUD" && (() => {
              const waItemLive = items.find((i) => i.provider === "WHATSAPP_CLOUD");
              const waAccounts = waItemLive?.whatsappAccounts ?? [];
              return (
                <div className="mt-4 space-y-3.5">
                  {waAccounts.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-0.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                        <span>Connected WhatsApp Numbers ({waAccounts.length})</span>
                      </div>
                      <div className="jelly-scrollbar max-h-56 space-y-2 overflow-y-auto pr-1">
                        {waAccounts.map((acc) => (
                          <div
                            key={acc.id}
                            className={`rounded-2xl border-2 p-3 text-xs ${
                              acc.isDefault
                                ? "border-emerald-300 bg-emerald-50/70"
                                : "border-white bg-white/80"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-extrabold text-slate-900">
                                    {acc.displayName}
                                  </span>
                                  {acc.isDefault && (
                                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[9.5px] font-bold text-white">
                                      Primary
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                                  ID: {acc.phoneNumberId}
                                  {acc.wabaId ? ` · WABA: ${acc.wabaId}` : ""}
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {!acc.isDefault && (
                                  <button
                                    type="button"
                                    disabled={waAccountBusyId === acc.id}
                                    onClick={() => void handleSetDefaultWaAccount(acc.id)}
                                    className="jelly-pill cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-bold text-violet-700 disabled:opacity-50"
                                  >
                                    Set Primary
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelected(null);
                                    openWaManageModal(waItemLive || selected, acc);
                                  }}
                                  className="jelly-pill-mint cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-bold"
                                >
                                  PIN
                                </button>
                                <button
                                  type="button"
                                  disabled={waAccountBusyId === acc.id}
                                  onClick={() => void handleRemoveWaAccount(acc.id)}
                                  className="jelly-btn-icon cursor-pointer rounded-full p-1 text-rose-600 disabled:opacity-50"
                                  title="Remove number"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900">
                        {waAccounts.length > 0
                          ? "Add Another WhatsApp Number"
                          : "Official Meta Redirect Login"}
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Auto-subscribes webhook
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/80 p-2.5 text-center text-[10.5px] ring-1 ring-emerald-100">
                      <div>
                        <span className="font-extrabold text-emerald-700">1.</span> Sign in
                      </div>
                      <div>
                        <span className="font-extrabold text-emerald-700">2.</span> Pick Numbers
                      </div>
                      <div>
                        <span className="font-extrabold text-emerald-700">3.</span> Ready
                      </div>
                    </div>

                    <WhatsAppSignup
                      onConnected={() => {
                        setSelected(null);
                        void loadIntegrations();
                        toast.success("WhatsApp Cloud API number connected.");
                      }}
                      onNeedsSelection={() => {
                        setSelected(null);
                        openOAuthPicker();
                      }}
                    />
                  </div>
                </div>
              );
            })()}

            {/* Recommended OAuth shortcut for Meta Ads Manager */}
            {selected.provider === "META_MARKETING" && (
              <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
                <div className="text-xs font-bold text-slate-900">
                  Connect via Facebook OAuth
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Automatically discovers your Ad Accounts, Page ID &amp; Instagram ID with zero manual token copy-paste.
                </p>
                <a
                  href="/api/integrations/meta/oauth/start?include_ads=1"
                  className="goo-btn-dark mt-3 inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold"
                >
                  <span>Continue with Facebook (Ads)</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="jelly-pill cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold text-slate-600"
                  >
                    Close
                  </button>
                </div>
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
                  className="goo-btn-dark mt-3 inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold"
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
                  className="goo-btn-dark mt-3 inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold"
                >
                  <span>Continue with Google Ads</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            )}

            {/* Credentials Form (hidden for OAuth-only LinkedIn, WhatsApp Cloud API, and Meta Ads Manager) */}
            {selected.provider !== "LINKEDIN" &&
              selected.provider !== "WHATSAPP_CLOUD" &&
              selected.provider !== "META_MARKETING" && (
            <details
              open={selected.provider !== "GOOGLE_ADS"}
              className={
                selected.provider === "GOOGLE_ADS"
                  ? "group mt-4 rounded-2xl border border-slate-200"
                  : "mt-4"
              }
            >
              <summary
                className={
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
                          if (r.ok) {
                            const okText = `Email sent via ${d.provider} from ${d.fromEmail} → ${d.toEmail}!`;
                            setTestEmailStatus({ ok: true, text: okText });
                            toast.success(okText);
                          } else {
                            const errText = d.error || "Email delivery failed.";
                            setTestEmailStatus({ ok: false, text: errText });
                            toast.error(errText);
                          }
                        } catch {
                          const errText = "Network error while sending test email.";
                          setTestEmailStatus({ ok: false, text: errText });
                          toast.error(errText);
                        } finally {
                          setTestEmailBusy(false);
                        }
                      }}
                      className="goo-btn-dark cursor-pointer px-4 py-2 text-xs font-bold disabled:opacity-50"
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
