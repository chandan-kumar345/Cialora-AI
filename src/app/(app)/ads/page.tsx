"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { upload } from "@vercel/blob/client";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Link2,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  UploadCloud,
  Wallet,
  Wand2,
  X,
} from "lucide-react";
import { AdPreviewCard } from "@/components/ads/AdPreviewCard";
import { ChannelBadge, StatusBadge } from "@/components/ChannelBadge";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  fromMinorUnits,
  getCurrencyMeta,
  toMinorUnits,
} from "@/lib/format";

interface AdCampaignItem {
  id: string;
  name: string;
  platform: string;
  objective: string;
  billingMode: string;
  status: string;
  syncStatus: string;
  adAccountId: string | null;
  metaCampaignId: string | null;
  metaAdSetId: string | null;
  headline: string | null;
  primaryText: string | null;
  destinationUrl: string | null;
  callToAction: string | null;
  mediaUrl: string | null;
  placementsJson: string | null;
  targetingJson: string | null;
  dailyBudgetCents: number;
  lifetimeCapCents: number;
  reservedCents: number;
  billedSpendCents: number;
  spendCents: number;
  impressionsCount: number;
  clicksCount: number;
  conversionsCount: number;
  revenueCents: number;
  lastError: string | null;
  lastSyncedAt: string | null;
}

interface WalletAccountView {
  id: string;
  currency: string;
  balanceCents: number;
  reservedCents: number;
  totalToppedUpCents: number;
  totalSpentCents: number;
}

interface WalletTransactionItem {
  id: string;
  type: string;
  status: string;
  amountCents: number;
  currency: string;
  balanceAfterCents: number;
  provider: string;
  description: string;
  createdAt: string;
}

interface AdsCapabilities {
  ownAccountConfigured: boolean;
  ownAccountId: string | null;
  ownAccountPageReady: boolean;
  facebookConnected: boolean;
  facebookName: string | null;
  instagramConnected: boolean;
  instagramName: string | null;
  prepaidMasterReady: boolean;
  prepaidMasterAccountId: string | null;
  razorpayConfigured: boolean;
  stripeConfigured: boolean;
  platformFeePercent: number;
  safetyBufferCents: number;
}

interface WalletCapabilities {
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  stripeConfigured: boolean;
  platformFeePercent: number;
  safetyBufferCents: number;
}

interface MetaAccountHealth {
  id: string;
  name: string;
  accountStatus: number;
  accountStatusLabel: string;
  disableReason: number;
  currency: string;
  timezoneName: string | null;
  amountSpentCents: number;
  spendCapCents: number;
  balanceCents: number;
  fundingSource: string | null;
  pixels: Array<{ id: string; name: string; lastFiredTime: string | null }>;
}

interface InterestOption {
  id: string;
  name: string;
  audienceSizeLowerBound: number | null;
  audienceSizeUpperBound: number | null;
  topic: string | null;
}

type RazorpayHandlerResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

const QUICK_COUNTRIES = [
  { code: "IN", label: "India" },
  { code: "US", label: "USA" },
  { code: "AE", label: "UAE" },
  { code: "GB", label: "UK" },
  { code: "SG", label: "Singapore" },
  { code: "AU", label: "Australia" },
  { code: "CA", label: "Canada" },
];

const IG_POSITIONS = [
  { id: "stream", label: "IG Feed" },
  { id: "story", label: "IG Stories" },
  { id: "reels", label: "IG Reels" },
  { id: "explore", label: "Explore" },
] as const;

const FB_POSITIONS = [
  { id: "feed", label: "FB Feed" },
  { id: "story", label: "FB Stories" },
  { id: "facebook_reels", label: "FB Reels" },
  { id: "marketplace", label: "Marketplace" },
] as const;

const STUDIO_AD_PRESETS = [
  { label: "Festive Jewellery", src: "/images/campaign-festive-jewellery.jpg" },
  { label: "Product Launch", src: "/images/campaign-product-launch.jpg" },
];

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function billingModeLabel(mode: string) {
  if (mode === "PREPAID_WALLET") return "Prepaid Wallet";
  if (mode === "OWN_ACCOUNT") return "My Meta Account";
  return "Track Only";
}

function billingModeBadgeClass(mode: string) {
  if (mode === "PREPAID_WALLET") return "bg-violet-100 text-violet-800 border-violet-200";
  if (mode === "OWN_ACCOUNT") return "bg-sky-100 text-sky-800 border-sky-200";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function accountStatusBadge(label: string) {
  if (label === "ACTIVE") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (label === "UNSETTLED" || label === "IN_GRACE_PERIOD" || label === "PENDING_RISK_REVIEW") {
    return "bg-amber-100 text-amber-800 border-amber-200";
  }
  return "bg-rose-100 text-rose-700 border-rose-200";
}

export default function AdsManagerPage() {
  const { user } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoModeInitialized = useRef(false);

  const [ads, setAds] = useState<AdCampaignItem[]>([]);
  const [wallet, setWallet] = useState<WalletAccountView | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [capabilities, setCapabilities] = useState<AdsCapabilities | null>(null);
  const [walletCaps, setWalletCaps] = useState<WalletCapabilities | null>(null);
  const [accountHealth, setAccountHealth] = useState<MetaAccountHealth | null>(null);
  const [accountHealthError, setAccountHealthError] = useState<string | null>(null);
  const [loadingAccount, setLoadingAccount] = useState(false);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<"campaigns" | "ledger">("campaigns");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Add Funds modal
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpAmountMajor, setTopUpAmountMajor] = useState(user.currency === "INR" ? "1000" : "50");
  const [topUpBusy, setTopUpBusy] = useState<"razorpay" | "stripe" | null>(null);
  const [topUpError, setTopUpError] = useState<string | null>(null);

  // Edit daily budget modal
  const [editBudgetAd, setEditBudgetAd] = useState<AdCampaignItem | null>(null);
  const [editBudgetMajor, setEditBudgetMajor] = useState("");
  const [editBudgetSaving, setEditBudgetSaving] = useState(false);

  // Launch form state
  const [billingMode, setBillingMode] = useState<"PREPAID_WALLET" | "OWN_ACCOUNT" | "TRACK_ONLY">("TRACK_ONLY");
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("META_ADS");
  const [objective, setObjective] = useState<"TRAFFIC" | "CONVERSIONS" | "LEAD_GENERATION" | "BRAND_AWARENESS">("TRAFFIC");
  const [specialCategory, setSpecialCategory] = useState<"NONE" | "HOUSING" | "EMPLOYMENT" | "CREDIT" | "ISSUES_ELECTIONS_POLITICS">("NONE");
  const [launchStatus, setLaunchStatus] = useState<"ACTIVE" | "PAUSED">("PAUSED");

  // Budget & Schedule
  const [budgetType, setBudgetType] = useState<"DAILY" | "LIFETIME">("DAILY");
  const [budgetMajor, setBudgetMajor] = useState(user.currency === "INR" ? "300" : "20");
  const [lifetimeBudgetMajor, setLifetimeBudgetMajor] = useState(user.currency === "INR" ? "2100" : "100");
  const [lifetimeCapMajor, setLifetimeCapMajor] = useState(user.currency === "INR" ? "1000" : "50");
  const [useSchedule, setUseSchedule] = useState(false);
  const [startDateTime, setStartDateTime] = useState("");
  const [endDateTime, setEndDateTime] = useState("");

  // Targeting & Placements
  const [selectedCountries, setSelectedCountries] = useState<string[]>([
    user.country && /^[A-Z]{2}$/i.test(user.country) ? user.country.toUpperCase() : "IN",
  ]);
  const [customCountry, setCustomCountry] = useState("");
  const [ageMin, setAgeMin] = useState("18");
  const [ageMax, setAgeMax] = useState("55");
  const [gender, setGender] = useState<"ALL" | "MEN" | "WOMEN">("ALL");
  const [interestQuery, setInterestQuery] = useState("");
  const [interestResults, setInterestResults] = useState<InterestOption[]>([]);
  const [searchingInterests, setSearchingInterests] = useState(false);
  const [selectedInterests, setSelectedInterests] = useState<Array<{ id: string; name: string }>>([]);
  const [pixelId, setPixelId] = useState("");
  const [customEventType, setCustomEventType] = useState<"PURCHASE" | "LEAD" | "COMPLETE_REGISTRATION" | "ADD_TO_CART" | "INITIATE_CHECKOUT" | "CONTACT">("PURCHASE");

  const [placements, setPlacements] = useState<Array<"INSTAGRAM" | "FACEBOOK">>(["INSTAGRAM", "FACEBOOK"]);
  const [advantagePlacements, setAdvantagePlacements] = useState(true);
  const [igPositions, setIgPositions] = useState<string[]>(["stream", "story", "reels"]);
  const [fbPositions, setFbPositions] = useState<string[]>(["feed", "story", "facebook_reels"]);

  // Creative & AI
  const [headline, setHeadline] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [description, setDescription] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [callToAction, setCallToAction] = useState("LEARN_MORE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiTone, setAiTone] = useState<"PROMOTIONAL" | "FRIENDLY" | "URGENT" | "PROFESSIONAL" | "LUXURY">("PROMOTIONAL");
  const [aiLanguage, setAiLanguage] = useState<"ENGLISH" | "HINGLISH" | "HINDI">("ENGLISH");
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiBadge, setAiBadge] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [googleCaps, setGoogleCaps] = useState<{
    connected: boolean;
    customerId: string | null;
    loginCustomerId: string | null;
    apiReady: boolean;
    oauthConnected: boolean;
    hasDeveloperToken: boolean;
    hasAccessToken: boolean;
    envChecklist?: { oauthClientConfigured: boolean; developerTokenEnvSet: boolean };
  } | null>(null);

  const walletCurrency = wallet?.currency || user.currency;
  const activeCurrency =
    billingMode === "OWN_ACCOUNT" && accountHealth?.currency
      ? accountHealth.currency
      : user.currency;
  const currencyMeta = getCurrencyMeta(activeCurrency);
  const walletCurrencyMeta = getCurrencyMeta(walletCurrency);

  const showNotice = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 6500);
  }, []);

  const loadAccountHealth = useCallback(async () => {
    setLoadingAccount(true);
    setAccountHealthError(null);
    try {
      const res = await fetch("/api/ads/account", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.account) {
          setAccountHealth(data.account as MetaAccountHealth);
          if (data.account.pixels?.length > 0) {
            setPixelId((cur) => cur || data.account.pixels[0].id);
          }
        } else if (data.error) {
          setAccountHealthError(data.error);
        }
      }
    } catch {
      setAccountHealthError("Could not reach Meta account diagnostics.");
    } finally {
      setLoadingAccount(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [adsRes, walletRes] = await Promise.all([
        fetch("/api/ads", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }),
      ]);
      if (adsRes.ok) {
        const data = await adsRes.json();
        setAds(data.ads ?? []);
        if (data.wallet) setWallet(data.wallet);
        if (data.capabilities) {
          const caps = data.capabilities as AdsCapabilities;
          setCapabilities(caps);
          // Auto-select the user's connected live Meta Ad Account instead of bare Track Only!
          if (!autoModeInitialized.current) {
            autoModeInitialized.current = true;
            if (caps.ownAccountConfigured) {
              setBillingMode("OWN_ACCOUNT");
              setPlatform("META_ADS");
            } else if (caps.prepaidMasterReady) {
              setBillingMode("PREPAID_WALLET");
              setPlatform("META_ADS");
            }
          }
          if (caps.ownAccountConfigured) {
            loadAccountHealth();
          }
        }
      }
      if (walletRes.ok) {
        const wData = await walletRes.json();
        if (wData.wallet) setWallet(wData.wallet);
        setTransactions(wData.transactions ?? []);
        if (wData.capabilities) setWalletCaps(wData.capabilities);
      }
      fetch("/api/ads/google/account", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((g) => {
          if (g?.capabilities) setGoogleCaps(g.capabilities);
        })
        .catch(() => {});
    } finally {
      setLoading(false);
    }
  }, [loadAccountHealth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Debounced live Meta interest search
  useEffect(() => {
    const q = interestQuery.trim();
    if (q.length < 2) {
      setInterestResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingInterests(true);
      try {
        const res = await fetch(`/api/ads/interests?q=${encodeURIComponent(q)}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          setInterestResults((data.interests ?? []) as InterestOption[]);
        }
      } finally {
        setSearchingInterests(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [interestQuery]);

  const togglePlacement = (p: "INSTAGRAM" | "FACEBOOK") => {
    setPlacements((prev) => {
      if (prev.includes(p)) {
        return prev.length > 1 ? prev.filter((item) => item !== p) : prev;
      }
      return [...prev, p];
    });
  };

  const toggleCountry = (code: string) => {
    const upper = code.toUpperCase();
    setSelectedCountries((prev) => {
      if (prev.includes(upper)) {
        return prev.length > 1 ? prev.filter((c) => c !== upper) : prev;
      }
      return [...prev, upper];
    });
  };

  const handleAddCustomCountry = () => {
    const code = customCountry.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) return;
    if (!selectedCountries.includes(code)) {
      setSelectedCountries((prev) => [...prev, code]);
    }
    setCustomCountry("");
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    setFormError(null);
    try {
      const blob = await upload(file.name, file, {
        access: "public",
        handleUploadUrl: "/api/social/upload",
      });
      if (blob?.url) setMediaUrl(blob.url);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? `${err.message} — paste a public HTTPS image URL instead.`
          : "Image upload failed. Paste a public HTTPS URL instead."
      );
    } finally {
      setUploadingMedia(false);
      e.target.value = "";
    }
  };

  const handleGenerateAdCopy = async () => {
    const prompt = aiPrompt.trim() || name.trim();
    if (prompt.length < 2) {
      setAiError("Enter what you want to advertise first.");
      return;
    }
    setAiGenerating(true);
    setAiError(null);
    setAiBadge(null);
    try {
      const res = await fetch("/api/ads/ai-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, objective, tone: aiTone, language: aiLanguage }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error ?? "Could not generate ad copy.");
        return;
      }
      if (data.headline) setHeadline(data.headline);
      if (data.primaryText) setPrimaryText(data.primaryText);
      if (data.description) setDescription(data.description);
      if (data.recommendedCta) setCallToAction(data.recommendedCta);
      setAiBadge(data.model ? `Gemini AI · ${data.model}` : "Generated");
    } catch {
      setAiError("Network error while calling Gemini AI.");
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSyncLive = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/ads/sync", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice("error", data.error ?? "Failed to sync live Meta insights.");
        return;
      }
      await loadData();
      showNotice(
        "success",
        `Synced ${data.synced ?? 0} live ad(s)${data.pausedLowBalance ? ` · ${data.pausedLowBalance} auto-paused` : ""}${data.failed ? ` · ${data.failed} failed` : ""}.`
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleRazorpayTopUp = async () => {
    setTopUpError(null);
    const amountCents = toMinorUnits(Number(topUpAmountMajor || "0"), walletCurrency);
    if (amountCents < 100) {
      setTopUpError("Please enter a valid top-up amount.");
      return;
    }
    setTopUpBusy("razorpay");
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setTopUpError("Could not load Razorpay Checkout script.");
        return;
      }
      const orderRes = await fetch("/api/wallet/topup/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents }),
      });
      const orderData = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok) {
        setTopUpError(orderData.error ?? "Unable to create Razorpay order.");
        return;
      }
      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "Cielora AI",
        description: "Ads & Campaign Wallet Top-Up",
        order_id: orderData.orderId,
        prefill: { name: user.fullName, email: user.email },
        theme: { color: "#7C3AED" },
        handler: async (resp: RazorpayHandlerResponse) => {
          const verifyRes = await fetch("/api/wallet/topup/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            }),
          });
          if (!verifyRes.ok) {
            const vData = await verifyRes.json().catch(() => ({}));
            setTopUpError(vData.error ?? "Verification failed.");
            return;
          }
          setTopUpOpen(false);
          await loadData();
          showNotice("success", "Wallet credited via Razorpay!");
        },
      });
      rzp.open();
    } finally {
      setTopUpBusy(null);
    }
  };

  const handleStripeTopUp = async () => {
    setTopUpError(null);
    const amountCents = toMinorUnits(Number(topUpAmountMajor || "0"), walletCurrency);
    if (amountCents < 100) {
      setTopUpError("Please enter a valid top-up amount.");
      return;
    }
    setTopUpBusy("stripe");
    try {
      const res = await fetch("/api/wallet/topup/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents, returnPath: "/ads" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setTopUpError(data.error ?? "Unable to start Stripe Checkout.");
        return;
      }
      window.location.href = data.url;
    } finally {
      setTopUpBusy(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const isLiveMeta = billingMode !== "TRACK_ONLY";

    const dailyBudgetCents = toMinorUnits(Number(budgetMajor || "0"), activeCurrency);
    const lifetimeBudgetCents = toMinorUnits(Number(lifetimeBudgetMajor || "0"), activeCurrency);
    const lifetimeCapCents = toMinorUnits(Number(lifetimeCapMajor || "0"), walletCurrency);

    const effectiveDestUrl =
      callToAction === "WHATSAPP_MESSAGE"
        ? `https://wa.me/${whatsappNumber.replace(/\D/g, "")}`
        : destinationUrl.trim();

    if (isLiveMeta) {
      if (callToAction === "WHATSAPP_MESSAGE" && whatsappNumber.replace(/\D/g, "").length < 8) {
        setFormError("Enter a valid WhatsApp phone number with country code (e.g. +919876543210).");
        return;
      }
      if (callToAction !== "WHATSAPP_MESSAGE" && !/^https?:\/\//i.test(effectiveDestUrl)) {
        setFormError("Enter a valid destination URL starting with https://");
        return;
      }
      if (budgetType === "LIFETIME" && !endDateTime) {
        setFormError("Pick an end date & time for Lifetime Budget campaigns.");
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          platform: isLiveMeta ? "META_ADS" : platform,
          objective,
          billingMode,
          status: isLiveMeta ? launchStatus : "DRAFT",
          budgetType,
          dailyBudgetCents: budgetType === "DAILY" ? dailyBudgetCents : 0,
          lifetimeBudgetCents: budgetType === "LIFETIME" ? lifetimeBudgetCents : 0,
          lifetimeCapCents: billingMode === "PREPAID_WALLET" ? lifetimeCapCents : 0,
          startTime: useSchedule && startDateTime ? new Date(startDateTime).toISOString() : null,
          endTime:
            (useSchedule || budgetType === "LIFETIME") && endDateTime
              ? new Date(endDateTime).toISOString()
              : null,
          specialAdCategories: specialCategory === "NONE" ? [] : [specialCategory],
          pixelId: objective === "CONVERSIONS" && pixelId ? pixelId : null,
          customEventType: objective === "CONVERSIONS" && pixelId ? customEventType : null,
          placements,
          headline: isLiveMeta ? headline.trim() : undefined,
          primaryText: isLiveMeta ? primaryText.trim() : undefined,
          description: isLiveMeta && description.trim() ? description.trim() : undefined,
          destinationUrl: isLiveMeta ? effectiveDestUrl : undefined,
          destinationType: callToAction === "WHATSAPP_MESSAGE" ? "WHATSAPP" : "WEBSITE",
          callToAction: isLiveMeta ? callToAction : undefined,
          mediaUrl: isLiveMeta && mediaUrl.trim() ? mediaUrl.trim() : undefined,
          targeting: isLiveMeta
            ? {
                countries: selectedCountries.length > 0 ? selectedCountries : ["IN"],
                ageMin: Number(ageMin || "18"),
                ageMax: Number(ageMax || "55"),
                genders: gender === "MEN" ? [1] : gender === "WOMEN" ? [2] : undefined,
                interests: selectedInterests.length > 0 ? selectedInterests : undefined,
                instagramPositions:
                  !advantagePlacements && placements.includes("INSTAGRAM")
                    ? igPositions
                    : undefined,
                facebookPositions:
                  !advantagePlacements && placements.includes("FACEBOOK")
                    ? fbPositions
                    : undefined,
              }
            : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error ?? "Failed to launch ad campaign.");
        return;
      }

      setName("");
      setHeadline("");
      setPrimaryText("");
      setDescription("");
      setDestinationUrl("");
      setMediaUrl("");
      showNotice(
        "success",
        isLiveMeta
          ? `Ad launched to Meta (${launchStatus})! Sync Live Insights anytime to track results.`
          : "Tracked ad saved."
      );
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (ad: AdCampaignItem) => {
    const next = ad.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    const res = await fetch(`/api/ads/${ad.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice("error", data.error ?? "Failed to update ad status.");
      return;
    }
    showNotice("success", `Campaign "${ad.name}" is now ${next}.`);
    loadData();
  };

  const handleSaveBudget = async () => {
    if (!editBudgetAd) return;
    const cents = toMinorUnits(Number(editBudgetMajor || "0"), activeCurrency);
    if (cents < 100) return;
    setEditBudgetSaving(true);
    try {
      const res = await fetch(`/api/ads/${editBudgetAd.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dailyBudgetCents: cents }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice("error", data.error ?? "Could not update daily budget.");
        return;
      }
      setEditBudgetAd(null);
      showNotice("success", "Daily budget updated on Meta!");
      await loadData();
    } finally {
      setEditBudgetSaving(false);
    }
  };

  const handleDuplicateToForm = (ad: AdCampaignItem) => {
    setName(`${ad.name} (Copy)`);
    if (ad.billingMode === "OWN_ACCOUNT" || ad.billingMode === "PREPAID_WALLET" || ad.billingMode === "TRACK_ONLY") {
      setBillingMode(ad.billingMode);
    }
    if (ad.objective === "TRAFFIC" || ad.objective === "CONVERSIONS" || ad.objective === "LEAD_GENERATION" || ad.objective === "BRAND_AWARENESS") {
      setObjective(ad.objective);
    }
    setHeadline(ad.headline ?? "");
    setPrimaryText(ad.primaryText ?? "");
    setDestinationUrl(ad.destinationUrl ?? "");
    setCallToAction(ad.callToAction ?? "LEARN_MORE");
    setMediaUrl(ad.mediaUrl ?? "");
    if (ad.dailyBudgetCents > 0) {
      setBudgetType("DAILY");
      setBudgetMajor(String(fromMinorUnits(ad.dailyBudgetCents, activeCurrency)));
    }
    setLaunchStatus("PAUSED");
    window.scrollTo({ top: 360, behavior: "smooth" });
    showNotice("success", `Loaded "${ad.name}" into launcher as Paused draft.`);
  };

  const handleComplete = async (ad: AdCampaignItem) => {
    const res = await fetch(`/api/ads/${ad.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice("error", data.error ?? "Failed to complete campaign.");
      return;
    }
    showNotice("success", `Campaign "${ad.name}" completed.`);
    loadData();
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/ads/${id}`, { method: "DELETE" });
    if (res.ok) {
      showNotice("success", "Ad campaign removed.");
      loadData();
    }
  };

  const totals = useMemo(() => {
    return ads.reduce(
      (acc, a) => {
        acc.spend += a.spendCents;
        acc.impressions += a.impressionsCount;
        acc.clicks += a.clicksCount;
        acc.revenue += a.revenueCents;
        return acc;
      },
      { spend: 0, impressions: 0, clicks: 0, revenue: 0 }
    );
  }, [ads]);

  const roas = totals.spend > 0 ? Math.round((totals.revenue / totals.spend) * 100) / 100 : 0;
  const isLiveMode = billingMode !== "TRACK_ONLY";
  const feePercent = capabilities?.platformFeePercent ?? walletCaps?.platformFeePercent ?? 0;
  const previewCapCents = toMinorUnits(Number(lifetimeCapMajor || "0"), walletCurrency);
  const previewFeeCents = Math.round((previewCapCents * feePercent) / 100);
  const previewReserveCents = previewCapCents + previewFeeCents;
  const previewDestUrl =
    callToAction === "WHATSAPP_MESSAGE"
      ? `https://wa.me/${whatsappNumber.replace(/\D/g, "")}`
      : destinationUrl;

  return (
    <div className="space-y-5 pb-12">
      {/* Candy Jelly Header */}
      <div className="jelly-studio-canvas space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-13 w-13 items-center justify-center rounded-[20px] border-2 border-white bg-gradient-to-br from-sky-500 via-violet-600 to-fuchsia-500 text-white shadow-lg shadow-violet-500/25">
              <Target className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <div>
              <h1 className="jelly-text-display text-[26px] leading-tight text-[#1E103D] sm:text-[32px]">
                Ads Manager
              </h1>
              <p className="text-xs font-semibold text-slate-600 sm:text-sm">
                Launch Instagram &amp; Facebook ads with live targeting, AI copy &amp; account health diagnostics.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/wallet"
              className="jelly-card-mint inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold text-emerald-950"
            >
              <Wallet className="h-4 w-4 text-emerald-700" />
              <span className="tabular-nums">
                {formatCurrency(wallet?.balanceCents ?? 0, walletCurrency, user.locale)}
              </span>
            </Link>
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncLive}
              className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-xs disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-violet-600 ${syncing ? "animate-spin" : ""}`} />
              <span>{syncing ? "Syncing..." : "Sync Live Insights"}</span>
            </button>
          </div>
        </div>

        {/* Account Cards */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Option 1: Prepaid Wallet */}
          <div className="jelly-card-violet flex flex-col justify-between rounded-[26px] p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-violet-700 shadow-2xs">
                    <Wallet className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Option 1 · Prepaid Ads Wallet</h2>
                    <p className="text-[11px] text-slate-600">Shared wallet for platform master ads &amp; WhatsApp Cloud API</p>
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    capabilities?.prepaidMasterReady
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {capabilities?.prepaidMasterReady ? "Ready" : "Master Ad Pending"}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-2xl bg-white/85 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Available</div>
                  <div className="mt-0.5 text-sm font-black text-slate-900 tabular-nums">
                    {formatCurrency(wallet?.balanceCents ?? 0, walletCurrency, user.locale)}
                  </div>
                </div>
                <div className="rounded-2xl bg-white/85 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Reserved</div>
                  <div className="mt-0.5 text-sm font-black text-violet-700 tabular-nums">
                    {formatCurrency(wallet?.reservedCents ?? 0, walletCurrency, user.locale)}
                  </div>
                </div>
                <div className="rounded-2xl bg-white/85 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Total Spent</div>
                  <div className="mt-0.5 text-sm font-black text-slate-700 tabular-nums">
                    {formatCurrency(wallet?.totalSpentCents ?? 0, walletCurrency, user.locale)}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setTopUpError(null);
                  setTopUpOpen(true);
                }}
                className="jelly-btn-violet inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs text-white"
              >
                <CreditCard className="h-3.5 w-3.5" />
                <span>Add Funds</span>
              </button>
              <Link
                href="/wallet"
                className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <span>Open Wallet</span>
              </Link>
            </div>
          </div>

          {/* Option 2: Live Connected Meta Ad Account with Health Diagnostics */}
          <div className="jelly-card-sky flex flex-col justify-between rounded-[26px] p-5">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-sky-700 shadow-2xs">
                    <Link2 className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Option 2 · Your Own Meta Ad Account</h2>
                    <p className="text-[11px] text-slate-600">Meta bills your linked card directly — ready for live campaigns</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {accountHealth && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${accountStatusBadge(
                        accountHealth.accountStatusLabel
                      )}`}
                    >
                      {accountHealth.accountStatusLabel.replaceAll("_", " ")}
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                      capabilities?.ownAccountConfigured
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    {capabilities?.ownAccountConfigured ? "Connected" : "Not Connected"}
                  </span>
                </div>
              </div>

              <div className="mt-4 space-y-1.5 rounded-2xl bg-white/85 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Ad Account ID</span>
                  <span className="font-mono font-bold text-slate-900">
                    {capabilities?.ownAccountId ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Facebook Page / IG</span>
                  <span className="font-bold text-slate-800">
                    {capabilities?.facebookName || "—"}
                    {capabilities?.instagramName ? ` · @${capabilities.instagramName.replace(/^@/, "")}` : ""}
                  </span>
                </div>
                {accountHealth && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Payment Method</span>
                      <span className="font-bold text-slate-800">
                        {accountHealth.fundingSource || (
                          <span className="text-amber-700">Add card in Meta Billing</span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Currency · Pixels</span>
                      <span className="font-bold text-slate-800">
                        {accountHealth.currency}
                        {accountHealth.timezoneName ? ` (${accountHealth.timezoneName})` : ""} ·{" "}
                        {accountHealth.pixels.length} pixel(s)
                      </span>
                    </div>
                  </>
                )}
                {accountHealthError && (
                  <p className="text-[11px] font-semibold text-amber-800">{accountHealthError}</p>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href="/api/integrations/meta/oauth/start?include_ads=1"
                className="inline-flex items-center gap-1.5 rounded-full bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-sky-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{capabilities?.ownAccountConfigured ? "Reconnect Account" : "Connect Ad Account"}</span>
              </a>
              {capabilities?.ownAccountConfigured && (
                <button
                  type="button"
                  disabled={loadingAccount}
                  onClick={loadAccountHealth}
                  className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-sky-600 ${loadingAccount ? "animate-spin" : ""}`} />
                  <span>Check Health</span>
                </button>
              )}
              <Link
                href="/integrations"
                className="jelly-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
              >
                <span>Integrations</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Google Ads Setup & Status Strip */}
        <div className="jelly-card-amber flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="rounded-xl bg-white px-2.5 py-1 text-[11px] font-black text-amber-800 shadow-2xs">
              Google Ads
            </span>
            <span className="font-bold text-slate-900">
              {googleCaps?.connected
                ? `Connected${googleCaps.customerId ? ` · ${googleCaps.customerId}` : ""}`
                : "Not Connected"}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                googleCaps?.apiReady
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-white text-amber-800"
              }`}
            >
              {googleCaps?.apiReady
                ? "Live API Sync Ready"
                : googleCaps?.connected
                  ? "Needs Dev Token / OAuth Token"
                  : "Setup Required"}
            </span>
            {googleCaps?.oauthConnected && (
              <span className="rounded-full bg-emerald-100/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                OAuth Linked
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/integrations/google-ads/oauth/start"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-3.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-amber-700"
            >
              <span>{googleCaps?.connected ? "Reconnect Google Ads" : "Connect Google Ads"}</span>
            </a>
            <Link
              href="/integrations"
              className="jelly-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px]"
            >
              <span>Configure</span>
            </Link>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "Total Spend", val: formatCurrency(totals.spend, user.currency, user.locale), cls: "jelly-card-rose" },
            { label: "Impressions", val: formatNumber(totals.impressions, user.locale), cls: "jelly-card-sky" },
            { label: "Ad Clicks", val: formatNumber(totals.clicks, user.locale), cls: "jelly-card-amber" },
            { label: "Blended ROAS", val: `${roas}x`, cls: "jelly-card-mint" },
            { label: "Wallet Balance", val: formatCurrency(wallet?.balanceCents ?? 0, walletCurrency, user.locale), cls: "jelly-card-violet" },
          ].map((k) => (
            <div key={k.label} className={`${k.cls} rounded-[22px] p-3.5`}>
              <div className="text-[10.5px] font-extrabold uppercase text-slate-600">{k.label}</div>
              <div className="mt-1 text-lg font-black text-slate-900 tabular-nums sm:text-xl">{k.val}</div>
            </div>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-2xl border-2 px-4 py-3 text-xs font-bold ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === "success" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            <span>{notice.text}</span>
          </span>
          <button type="button" onClick={() => setNotice(null)} className="hover:underline">Dismiss</button>
        </div>
      )}

      {/* Main Split: Full Meta Ad Launcher (8) + Sticky Live Preview (4) */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <form onSubmit={handleCreate} className="jelly-surface space-y-5 p-5 sm:p-6 text-xs xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="jelly-text-display text-2xl text-[#1E103D]">Launch Ad Campaign</h2>
              <p className="text-xs font-medium text-slate-600">
                Full Meta Ads options — targeting, placements, AI copy, scheduling &amp; live launch.
              </p>
            </div>
            <div className="jelly-segmented inline-flex flex-wrap p-1">
              {(
                [
                  { key: "OWN_ACCOUNT", label: "My Meta Account" },
                  { key: "PREPAID_WALLET", label: "Prepaid Wallet" },
                  { key: "TRACK_ONLY", label: "Track Only" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setBillingMode(opt.key);
                    if (opt.key !== "TRACK_ONLY") setPlatform("META_ADS");
                    setFormError(null);
                  }}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-bold transition ${
                    billingMode === opt.key ? "jelly-pill-active text-white" : "text-slate-600"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {accountHealth && accountHealth.accountStatus !== 1 && billingMode === "OWN_ACCOUNT" && (
            <div className="flex items-start gap-2 rounded-2xl border-2 border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Your Meta Ad Account status is <strong>{accountHealth.accountStatusLabel}</strong>. Fix billing or verification in Meta Ads Manager before setting ads Active.
              </span>
            </div>
          )}

          {formError && (
            <div className="flex items-start gap-2 rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* 1. Core Setup */}
          <div className="jelly-card-violet space-y-3 rounded-[24px] p-4">
            <div className="text-xs font-extrabold uppercase tracking-wider text-violet-700">
              1. Campaign Setup
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">Campaign Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Festive Offer — IG & FB Push"
                  className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Objective</label>
                <select
                  value={objective}
                  onChange={(e) =>
                    setObjective(e.target.value as typeof objective)
                  }
                  className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="TRAFFIC">Traffic (Website Clicks)</option>
                  <option value="CONVERSIONS">Sales / Conversions</option>
                  <option value="LEAD_GENERATION">Lead Generation</option>
                  <option value="BRAND_AWARENESS">Brand Awareness / Reach</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Special Ad Category</label>
                <select
                  value={specialCategory}
                  onChange={(e) => setSpecialCategory(e.target.value as typeof specialCategory)}
                  className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="NONE">None (Standard)</option>
                  <option value="HOUSING">Housing</option>
                  <option value="EMPLOYMENT">Employment</option>
                  <option value="CREDIT">Credit</option>
                  <option value="ISSUES_ELECTIONS_POLITICS">Social / Politics</option>
                </select>
              </div>
            </div>

            {!isLiveMode && (
              <div className="sm:w-56">
                <label className="mb-1 block font-bold text-slate-700">Platform</label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="META_ADS">Meta Ads (IG / FB)</option>
                  <option value="GOOGLE_ADS">Google Ads</option>
                  <option value="LINKEDIN_ADS">LinkedIn Ads</option>
                  <option value="TIKTOK_ADS">TikTok Ads</option>
                </select>
              </div>
            )}
          </div>

          {/* 2. Budget & Schedule */}
          <div className="jelly-card-amber space-y-3 rounded-[24px] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                2. Budget &amp; Schedule ({activeCurrency})
              </span>
              {isLiveMode && (
                <div className="jelly-segmented inline-flex p-0.5">
                  <button
                    type="button"
                    onClick={() => setBudgetType("DAILY")}
                    className={`cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-bold ${
                      budgetType === "DAILY" ? "jelly-pill-active text-white" : "text-slate-600"
                    }`}
                  >
                    Daily Budget
                  </button>
                  <button
                    type="button"
                    onClick={() => setBudgetType("LIFETIME")}
                    className={`cursor-pointer rounded-full px-3 py-1 text-[10.5px] font-bold ${
                      budgetType === "LIFETIME" ? "jelly-pill-active text-white" : "text-slate-600"
                    }`}
                  >
                    Lifetime Budget
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {budgetType === "DAILY" || !isLiveMode ? (
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Daily Budget ({currencyMeta.symbol})
                  </label>
                  <input
                    type="number"
                    min={isLiveMode ? "1" : "0"}
                    step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                    value={budgetMajor}
                    onChange={(e) => setBudgetMajor(e.target.value)}
                    className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Lifetime Budget ({currencyMeta.symbol})
                  </label>
                  <input
                    type="number"
                    min="1"
                    step={currencyMeta.decimals === 0 ? "1" : "0.01"}
                    value={lifetimeBudgetMajor}
                    onChange={(e) => setLifetimeBudgetMajor(e.target.value)}
                    className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                  />
                </div>
              )}

              {isLiveMode && (
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Initial Launch Status</label>
                  <select
                    value={launchStatus}
                    onChange={(e) => setLaunchStatus(e.target.value === "ACTIVE" ? "ACTIVE" : "PAUSED")}
                    className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                  >
                    <option value="PAUSED">Paused (Review in Meta first)</option>
                    <option value="ACTIVE">Active (Start immediately)</option>
                  </select>
                </div>
              )}

              {billingMode === "PREPAID_WALLET" && (
                <div>
                  <label className="mb-1 block font-bold text-violet-800">
                    Wallet Spend Cap ({walletCurrencyMeta.symbol})
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={lifetimeCapMajor}
                    onChange={(e) => setLifetimeCapMajor(e.target.value)}
                    className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                  />
                </div>
              )}
            </div>

            {isLiveMode && (
              <div className="space-y-2 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={useSchedule || budgetType === "LIFETIME"}
                    disabled={budgetType === "LIFETIME"}
                    onChange={(e) => setUseSchedule(e.target.checked)}
                    className="h-4 w-4 accent-amber-600"
                  />
                  <CalendarClock className="h-3.5 w-3.5 text-amber-700" />
                  <span>Set start &amp; end schedule {budgetType === "LIFETIME" ? "(required for lifetime budget)" : ""}</span>
                </label>

                {(useSchedule || budgetType === "LIFETIME") && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">Start Date &amp; Time</label>
                      <input
                        type="datetime-local"
                        value={startDateTime}
                        onChange={(e) => setStartDateTime(e.target.value)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">End Date &amp; Time</label>
                      <input
                        type="datetime-local"
                        required={budgetType === "LIFETIME"}
                        value={endDateTime}
                        onChange={(e) => setEndDateTime(e.target.value)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {billingMode === "PREPAID_WALLET" && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2 text-[11px] font-bold">
                <span>
                  Reserve required: <span className="text-violet-700">{formatCurrency(previewReserveCents, walletCurrency, user.locale)}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" /> Hard Meta spend_cap enforced
                </span>
              </div>
            )}
          </div>

          {isLiveMode && (
            <>
              {/* 3. Audience & Targeting */}
              <div className="jelly-card-sky space-y-3 rounded-[24px] p-4">
                <div className="text-xs font-extrabold uppercase tracking-wider text-sky-900">
                  3. Audience, Targeting &amp; Pixel
                </div>

                {/* Countries */}
                <div className="space-y-2">
                  <label className="block font-bold text-slate-700">Locations (Countries)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_COUNTRIES.map((c) => {
                      const active = selectedCountries.includes(c.code);
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => toggleCountry(c.code)}
                          className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
                            active ? "jelly-pill-active text-white" : "bg-white text-slate-700 hover:bg-sky-50"
                          }`}
                        >
                          {c.label} ({c.code})
                        </button>
                      );
                    })}
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="text"
                        maxLength={2}
                        value={customCountry}
                        onChange={(e) => setCustomCountry(e.target.value.toUpperCase())}
                        placeholder="DE"
                        className="jelly-input w-14 rounded-full px-2.5 py-1 text-center text-[11px] uppercase"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomCountry}
                        className="rounded-full bg-sky-600 px-2.5 py-1 text-[10.5px] font-bold text-white"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>

                {/* Age & Gender */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Age Min</label>
                    <input
                      type="number"
                      min="18"
                      max="65"
                      value={ageMin}
                      onChange={(e) => setAgeMin(e.target.value)}
                      className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Age Max</label>
                    <input
                      type="number"
                      min="18"
                      max="65"
                      value={ageMax}
                      onChange={(e) => setAgeMax(e.target.value)}
                      className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Gender</label>
                    <div className="jelly-segmented grid grid-cols-3 p-0.5">
                      {(["ALL", "MEN", "WOMEN"] as const).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setGender(g)}
                          className={`cursor-pointer rounded-full py-1.5 text-[11px] font-bold ${
                            gender === g ? "jelly-pill-active text-white" : "text-slate-600"
                          }`}
                        >
                          {g === "ALL" ? "All" : g === "MEN" ? "Men" : "Women"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Detailed Interest Search */}
                <div className="space-y-2">
                  <label className="block font-bold text-slate-700">Detailed Interests (Live Meta Search)</label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={interestQuery}
                      onChange={(e) => setInterestQuery(e.target.value)}
                      placeholder="Type e.g. Jewellery, Restaurant, SaaS, Small business..."
                      className="jelly-input w-full rounded-full py-2 pl-9 pr-4 text-xs"
                    />
                    {searchingInterests && (
                      <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-sky-600" />
                    )}
                  </div>
                  {interestResults.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 rounded-2xl bg-white/90 p-2.5 shadow-inner">
                      {interestResults.map((it) => {
                        const already = selectedInterests.some((s) => s.id === it.id);
                        return (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => {
                              if (!already) {
                                setSelectedInterests((prev) => [...prev, { id: it.id, name: it.name }]);
                              }
                              setInterestQuery("");
                              setInterestResults([]);
                            }}
                            className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${
                              already ? "bg-emerald-100 text-emerald-800" : "bg-sky-50 text-sky-800 hover:bg-sky-100"
                            }`}
                          >
                            + {it.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {selectedInterests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedInterests.map((it) => (
                        <span
                          key={it.id}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-sky-900 shadow-2xs"
                        >
                          <span>{it.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedInterests((prev) => prev.filter((x) => x.id !== it.id))
                            }
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Meta Pixel for Conversions */}
                {objective === "CONVERSIONS" && (
                  <div className="grid grid-cols-1 gap-3 rounded-2xl bg-white/80 p-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Meta Pixel / Dataset</label>
                      <select
                        value={pixelId}
                        onChange={(e) => setPixelId(e.target.value)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      >
                        <option value="">No pixel (optimize for Link Clicks)</option>
                        {(accountHealth?.pixels ?? []).map((px) => (
                          <option key={px.id} value={px.id}>
                            {px.name} ({px.id})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Conversion Event</label>
                      <select
                        value={customEventType}
                        onChange={(e) => setCustomEventType(e.target.value as typeof customEventType)}
                        disabled={!pixelId}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs disabled:opacity-50"
                      >
                        <option value="PURCHASE">Purchase</option>
                        <option value="LEAD">Lead</option>
                        <option value="COMPLETE_REGISTRATION">Complete Registration</option>
                        <option value="ADD_TO_CART">Add To Cart</option>
                        <option value="INITIATE_CHECKOUT">Initiate Checkout</option>
                        <option value="CONTACT">Contact</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Placements */}
              <div className="jelly-card-rose space-y-3 rounded-[24px] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-rose-900">
                    4. Placements
                  </span>
                  <div className="flex items-center gap-3">
                    {(["INSTAGRAM", "FACEBOOK"] as const).map((p) => (
                      <label key={p} className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-slate-800">
                        <input
                          type="checkbox"
                          checked={placements.includes(p)}
                          onChange={() => togglePlacement(p)}
                          className="h-4 w-4 accent-fuchsia-600"
                        />
                        <span>{p === "INSTAGRAM" ? "Instagram" : "Facebook"}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={advantagePlacements}
                    onChange={(e) => setAdvantagePlacements(e.target.checked)}
                    className="h-4 w-4 accent-fuchsia-600"
                  />
                  <span>Advantage+ automatic positions (Recommended by Meta)</span>
                </label>

                {!advantagePlacements && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {placements.includes("INSTAGRAM") &&
                      IG_POSITIONS.map((pos) => {
                        const on = igPositions.includes(pos.id);
                        return (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() =>
                              setIgPositions((prev) =>
                                prev.includes(pos.id)
                                  ? prev.length > 1 ? prev.filter((x) => x !== pos.id) : prev
                                  : [...prev, pos.id]
                              )
                            }
                            className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${
                              on ? "jelly-pill-active text-white" : "bg-white text-slate-700"
                            }`}
                          >
                            {pos.label}
                          </button>
                        );
                      })}
                    {placements.includes("FACEBOOK") &&
                      FB_POSITIONS.map((pos) => {
                        const on = fbPositions.includes(pos.id);
                        return (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() =>
                              setFbPositions((prev) =>
                                prev.includes(pos.id)
                                  ? prev.length > 1 ? prev.filter((x) => x !== pos.id) : prev
                                  : [...prev, pos.id]
                              )
                            }
                            className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold ${
                              on ? "jelly-pill-active text-white" : "bg-white text-slate-700"
                            }`}
                          >
                            {pos.label}
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* 5. Creative & AI Copywriter */}
              <div className="space-y-4">
                <div className="jelly-dark-berry space-y-2.5 rounded-[24px] p-4 text-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-base">
                      <Wand2 className="h-4 w-4 text-amber-300" />
                      <span>Write Ad Creative with Cielora AI</span>
                    </span>
                    {aiBadge && (
                      <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-100">
                        {aiBadge}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="e.g., Promote Apna POS 7-day free trial for retail shops"
                      className="jelly-input-dark flex-1 rounded-full px-4 py-2 text-xs placeholder:text-violet-200/80"
                    />
                    <button
                      type="button"
                      disabled={aiGenerating}
                      onClick={handleGenerateAdCopy}
                      className="jelly-pill-mint inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs disabled:opacity-60"
                    >
                      {aiGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      <span>Generate Ad Copy</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["PROMOTIONAL", "FRIENDLY", "URGENT", "PROFESSIONAL", "LUXURY"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAiTone(t)}
                        className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          aiTone === t ? "bg-white text-[#2B0F68]" : "bg-white/15 text-violet-100"
                        }`}
                      >
                        {t.charAt(0) + t.slice(1).toLowerCase()}
                      </button>
                    ))}
                    <span className="mx-1 h-3 w-px bg-white/25" />
                    {(["ENGLISH", "HINGLISH", "HINDI"] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setAiLanguage(lang)}
                        className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          aiLanguage === lang ? "bg-amber-300 text-[#2B0F68]" : "bg-white/15 text-violet-100"
                        }`}
                      >
                        {lang === "HINDI" ? "हिंदी" : lang.charAt(0) + lang.slice(1).toLowerCase()}
                      </button>
                    ))}
                  </div>
                  {aiError && <p className="text-[11px] font-bold text-rose-200">{aiError}</p>}
                </div>

                <div className="jelly-card-mint space-y-3 rounded-[24px] p-4">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                    5. Ad Copy, Destination &amp; Media
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Headline (≤ 40 chars ideal)</label>
                      <input
                        type="text"
                        required
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                        placeholder="Short punchy headline"
                        className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Call To Action</label>
                      <select
                        value={callToAction}
                        onChange={(e) => setCallToAction(e.target.value)}
                        className="jelly-input w-full rounded-xl px-3 py-2 text-xs"
                      >
                        <option value="LEARN_MORE">Learn More</option>
                        <option value="SHOP_NOW">Shop Now</option>
                        <option value="SIGN_UP">Sign Up</option>
                        <option value="CONTACT_US">Contact Us</option>
                        <option value="BOOK_NOW">Book Now</option>
                        <option value="APPLY_NOW">Apply Now</option>
                        <option value="DOWNLOAD">Download</option>
                        <option value="WHATSAPP_MESSAGE">Send WhatsApp Message</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {callToAction === "WHATSAPP_MESSAGE" ? (
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">WhatsApp Number (E.164)</label>
                        <input
                          type="text"
                          required
                          value={whatsappNumber}
                          onChange={(e) => setWhatsappNumber(e.target.value)}
                          placeholder="+919876543210"
                          className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">Destination Website URL</label>
                        <input
                          type="url"
                          required
                          value={destinationUrl}
                          onChange={(e) => setDestinationUrl(e.target.value)}
                          placeholder="https://yoursite.com/offer"
                          className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block font-bold text-slate-700">Link Description (optional)</label>
                      <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Subtext below headline"
                        className="jelly-input w-full rounded-xl px-3.5 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Primary Ad Text</label>
                    <textarea
                      rows={3}
                      required
                      value={primaryText}
                      onChange={(e) => setPrimaryText(e.target.value)}
                      placeholder="Write the main text shown with your ad..."
                      className="jelly-input w-full rounded-2xl p-3 text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block font-bold text-slate-700">Ad Creative Image</label>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => fileInputRef.current?.click()}
                        className="jelly-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[11px]"
                      >
                        <UploadCloud className="h-3.5 w-3.5 text-emerald-700" />
                        <span>{uploadingMedia ? "Uploading..." : "Upload Image"}</span>
                      </button>
                      <input
                        type="url"
                        value={mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        placeholder="https://.../creative.jpg"
                        className="jelly-input min-w-[200px] flex-1 rounded-full px-3.5 py-2 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {STUDIO_AD_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setMediaUrl(p.src)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white bg-white/80 px-2.5 py-1 text-[10.5px] font-bold text-slate-700"
                        >
                          <img src={p.src} alt="" className="h-4 w-5 rounded object-cover" />
                          <span>{p.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="jelly-pill-mint inline-flex cursor-pointer items-center gap-2 rounded-full px-7 py-3 text-xs sm:text-sm disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>
                {saving
                  ? "Launching..."
                  : billingMode === "OWN_ACCOUNT"
                    ? `Launch on Meta (${launchStatus})`
                    : billingMode === "PREPAID_WALLET"
                      ? "Reserve Funds & Launch Ad"
                      : "Save Tracked Ad"}
              </span>
            </button>
          </div>
        </form>

        {/* Sticky Live Ad Preview */}
        <div className="hidden xl:sticky xl:top-6 xl:col-span-4 xl:block">
          <div className="jelly-card-violet rounded-[32px] p-5">
            <AdPreviewCard
              pageName={capabilities?.facebookName || user.workspaceName || "Your Page"}
              instagramHandle={capabilities?.instagramName}
              headline={headline}
              primaryText={primaryText}
              description={description}
              destinationUrl={previewDestUrl}
              callToAction={callToAction}
              mediaUrl={mediaUrl}
              defaultPlacement={placements.includes("INSTAGRAM") ? "INSTAGRAM" : "FACEBOOK"}
            />
          </div>
        </div>
      </div>

      {/* Campaigns & Wallet Ledger Table */}
      <div className="jelly-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="jelly-segmented inline-flex p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("campaigns")}
              className={`cursor-pointer rounded-full px-4 py-1.5 font-bold ${
                activeTab === "campaigns" ? "jelly-pill-active text-white" : "text-slate-600"
              }`}
            >
              Ad Campaigns ({ads.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ledger")}
              className={`cursor-pointer rounded-full px-4 py-1.5 font-bold ${
                activeTab === "ledger" ? "jelly-pill-active text-white" : "text-slate-600"
              }`}
            >
              Wallet Ledger ({transactions.length})
            </button>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-400">Loading...</p>
        ) : activeTab === "campaigns" ? (
          ads.length === 0 ? (
            <p className="py-10 text-center text-xs font-semibold text-slate-500">
              No ad campaigns launched yet. Your connected Meta account{" "}
              <strong>{capabilities?.ownAccountId ?? ""}</strong> is ready above!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead>
                  <tr className="border-b border-violet-100 text-[11px] font-extrabold text-slate-500">
                    <th className="py-3">Campaign</th>
                    <th className="py-3">Billing</th>
                    <th className="py-3">Platform</th>
                    <th className="py-3 text-right">Budget</th>
                    <th className="py-3 text-right">Spend</th>
                    <th className="py-3 text-right">Clicks / CTR</th>
                    <th className="py-3">Status</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  {ads.map((ad) => {
                    const ctr =
                      ad.impressionsCount > 0
                        ? ((ad.clicksCount / ad.impressionsCount) * 100).toFixed(2)
                        : "0.00";
                    return (
                      <tr key={ad.id} className="hover:bg-violet-50/40">
                        <td className="py-3">
                          <div className="font-extrabold text-slate-900">{ad.name}</div>
                          {ad.metaCampaignId && (
                            <div className="font-mono text-[10px] text-slate-400">
                              Meta ID: {ad.metaCampaignId}
                            </div>
                          )}
                          {ad.lastError && (
                            <div className="mt-0.5 max-w-[260px] text-[10.5px] font-semibold text-rose-600">
                              {ad.lastError}
                            </div>
                          )}
                        </td>
                        <td className="py-3">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${billingModeBadgeClass(ad.billingMode)}`}>
                            {billingModeLabel(ad.billingMode)}
                          </span>
                        </td>
                        <td className="py-3"><ChannelBadge channel={ad.platform} /></td>
                        <td className="py-3 text-right font-bold tabular-nums">
                          {ad.dailyBudgetCents > 0
                            ? `${formatCurrency(ad.dailyBudgetCents, activeCurrency, user.locale)}/d`
                            : ad.lifetimeCapCents > 0
                              ? `${formatCurrency(ad.lifetimeCapCents, activeCurrency, user.locale)} total`
                              : "—"}
                        </td>
                        <td className="py-3 text-right font-bold tabular-nums">
                          {formatCurrency(ad.spendCents, activeCurrency, user.locale)}
                        </td>
                        <td className="py-3 text-right tabular-nums">
                          {formatNumber(ad.clicksCount, user.locale)}
                          <span className="block text-[10px] text-slate-400">{ctr}% CTR</span>
                        </td>
                        <td className="py-3"><StatusBadge status={ad.status} /></td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {ad.dailyBudgetCents > 0 && ad.status !== "COMPLETED" && (
                              <button
                                type="button"
                                title="Edit daily budget"
                                onClick={() => {
                                  setEditBudgetAd(ad);
                                  setEditBudgetMajor(String(fromMinorUnits(ad.dailyBudgetCents, activeCurrency)));
                                }}
                                className="rounded-lg p-1.5 text-violet-600 hover:bg-violet-50"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {ad.status !== "COMPLETED" && (
                              <button
                                type="button"
                                onClick={() => toggleStatus(ad)}
                                title={ad.status === "ACTIVE" ? "Pause ad" : "Resume ad"}
                                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                {ad.status === "ACTIVE" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDuplicateToForm(ad)}
                              title="Duplicate into launcher"
                              className="rounded-lg p-1.5 text-sky-600 hover:bg-sky-50"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            {ad.status !== "COMPLETED" && ad.billingMode === "PREPAID_WALLET" && (
                              <button
                                type="button"
                                onClick={() => handleComplete(ad)}
                                title="Complete & release reserve"
                                className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDelete(ad.id)}
                              title="Delete"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="overflow-x-auto">
            {transactions.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No wallet transactions yet.</p>
            ) : (
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-violet-100 text-[11px] font-extrabold text-slate-500">
                    <th className="py-3">Date</th>
                    <th className="py-3">Type</th>
                    <th className="py-3">Description</th>
                    <th className="py-3 text-right">Amount</th>
                    <th className="py-3 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 text-slate-500">{formatDate(tx.createdAt, user.timezone, user.locale)}</td>
                      <td className="py-3 font-bold">{tx.type.replaceAll("_", " ")}</td>
                      <td className="py-3">{tx.description}</td>
                      <td className={`py-3 text-right font-bold tabular-nums ${tx.amountCents >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {tx.amountCents >= 0 ? "+" : ""}
                        {formatCurrency(tx.amountCents, tx.currency, user.locale)}
                      </td>
                      <td className="py-3 text-right tabular-nums">
                        {formatCurrency(tx.balanceAfterCents, tx.currency, user.locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Edit Daily Budget Modal */}
      {editBudgetAd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={() => setEditBudgetAd(null)} />
          <div className="jelly-surface relative z-10 w-full max-w-sm space-y-4 rounded-[28px] p-6 shadow-2xl">
            <h3 className="jelly-text-display text-xl text-slate-900">Edit Daily Budget</h3>
            <p className="text-xs text-slate-600">{editBudgetAd.name}</p>
            <input
              type="number"
              min="1"
              step={currencyMeta.decimals === 0 ? "1" : "0.01"}
              value={editBudgetMajor}
              onChange={(e) => setEditBudgetMajor(e.target.value)}
              className="jelly-input w-full rounded-2xl px-4 py-2.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditBudgetAd(null)} className="jelly-pill rounded-full px-4 py-2 text-xs">
                Cancel
              </button>
              <button
                type="button"
                disabled={editBudgetSaving}
                onClick={handleSaveBudget}
                className="jelly-btn-violet rounded-full px-5 py-2 text-xs text-white"
              >
                {editBudgetSaving ? "Updating..." : "Save to Meta"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Funds Modal */}
      {topUpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={() => setTopUpOpen(false)} />
          <div className="jelly-surface relative z-10 w-full max-w-md space-y-4 rounded-[28px] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="jelly-text-display text-2xl text-slate-900">Add Funds</h2>
              <button type="button" onClick={() => setTopUpOpen(false)} className="jelly-btn-icon rounded-full p-2">
                <X className="h-4 w-4" />
              </button>
            </div>
            {topUpError && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{topUpError}</div>
            )}
            <input
              type="number"
              min="1"
              value={topUpAmountMajor}
              onChange={(e) => setTopUpAmountMajor(e.target.value)}
              className="jelly-input w-full rounded-2xl px-4 py-3 text-base"
            />
            <div className="flex flex-wrap gap-2">
              {(walletCurrency === "INR" ? ["500", "1000", "2500", "5000"] : ["25", "50", "100", "250"]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setTopUpAmountMajor(p)}
                  className="jelly-pill cursor-pointer rounded-full px-3.5 py-1.5 text-xs"
                >
                  {walletCurrencyMeta.symbol}{p}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={topUpBusy !== null || !walletCaps?.razorpayConfigured}
                onClick={handleRazorpayTopUp}
                className="jelly-btn-violet w-full cursor-pointer rounded-full py-3 text-xs text-white disabled:opacity-50"
              >
                {walletCaps?.razorpayConfigured ? "Pay with Razorpay" : "Razorpay not configured"}
              </button>
              <button
                type="button"
                disabled={topUpBusy !== null || !walletCaps?.stripeConfigured}
                onClick={handleStripeTopUp}
                className="jelly-pill w-full cursor-pointer rounded-full py-3 text-xs disabled:opacity-50"
              >
                {walletCaps?.stripeConfigured ? "Pay with Stripe" : "Stripe not configured"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
