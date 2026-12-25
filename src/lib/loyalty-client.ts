"use client";

import {
  normalizeLoyaltyPhone,
  type CustomerLoyaltyView,
  type LoyaltyBrandingSummary,
  type LoyaltyOrderType,
  type LoyaltyUpdatedPayload,
} from "@/lib/loyalty-shared";

const CUSTOMER_CACHE_STORAGE_KEY = "cielora_customer_loyalty_cache_v1";
const CUSTOMER_TTL_MS = 5_000;
const MAX_CACHED_PHONES = 50;

interface CachedCustomerEntry {
  data: CustomerLoyaltyView;
  cachedAt: number;
}

const memoryBrandingCache = new Map<string, LoyaltyBrandingSummary>();
const memoryCustomerCache = new Map<string, CachedCustomerEntry>();
const inFlightCustomerQueries = new Map<string, Promise<CustomerLoyaltyView | null>>();
const listeners = new Set<(payload: LoyaltyUpdatedPayload) => void>();

let broadcastChannel: BroadcastChannel | null = null;
let activeEventSource: EventSource | null = null;
let refCount = 0;

function brandingStorageKey(userId: string) {
  return `cielora_cached_loyalty_branding_${userId}`;
}

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel("cielora_loyalty_updates");
    broadcastChannel.onmessage = (evt) => {
      if (evt.data && typeof evt.data === "object" && evt.data.customerPhone) {
        applyRealtimeCustomerLoyaltyUpdate(evt.data as LoyaltyUpdatedPayload, true);
      }
    };
  }
  return broadcastChannel;
}

function loadCustomerStorage(): Record<string, CachedCustomerEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CUSTOMER_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, CachedCustomerEntry>)
      : {};
  } catch {
    return {};
  }
}

function persistCustomerEntry(key: string, entry: CachedCustomerEntry) {
  if (typeof window === "undefined") return;
  try {
    const existing = loadCustomerStorage();
    existing[key] = entry;
    const keys = Object.keys(existing).sort(
      (a, b) => (existing[b]?.cachedAt ?? 0) - (existing[a]?.cachedAt ?? 0)
    );
    const trimmed: Record<string, CachedCustomerEntry> = {};
    for (const k of keys.slice(0, MAX_CACHED_PHONES)) {
      trimmed[k] = existing[k];
    }
    window.localStorage.setItem(CUSTOMER_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function cacheLoyaltyBranding(userId: string, branding: LoyaltyBrandingSummary) {
  memoryBrandingCache.set(userId, branding);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(brandingStorageKey(userId), JSON.stringify(branding));
  } catch {
    // Ignore
  }
}

export function peekLoyaltyBranding(userId: string): LoyaltyBrandingSummary | null {
  const mem = memoryBrandingCache.get(userId);
  if (mem) return mem;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(brandingStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoyaltyBrandingSummary;
    memoryBrandingCache.set(userId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Returns the cached balance synchronously so modals open without blocking spinners.
 */
export function peekCachedCustomerLoyalty(rawPhone: string): CustomerLoyaltyView | null {
  const key = normalizeLoyaltyPhone(rawPhone);
  if (!key) return null;
  const mem = memoryCustomerCache.get(key);
  if (mem) return mem.data;
  const stored = loadCustomerStorage()[key];
  if (stored?.data) {
    memoryCustomerCache.set(key, stored);
    return stored.data;
  }
  return null;
}

/**
 * Uses the 5s in-memory freshness window + in-flight request deduplication.
 */
export async function getCustomerLoyaltyFast(
  rawPhone: string,
  options?: { orderType?: LoyaltyOrderType; force?: boolean }
): Promise<CustomerLoyaltyView | null> {
  const key = normalizeLoyaltyPhone(rawPhone);
  if (!key) return null;

  if (!options?.force) {
    const mem = memoryCustomerCache.get(key);
    if (mem && Date.now() - mem.cachedAt < CUSTOMER_TTL_MS) {
      return mem.data;
    }
  }

  const dedupeKey = `${key}:${options?.orderType ?? ""}`;
  const inFlight = inFlightCustomerQueries.get(dedupeKey);
  if (inFlight && !options?.force) {
    return inFlight;
  }

  const promise = (async () => {
    try {
      const qs = new URLSearchParams({ phone: rawPhone });
      if (options?.orderType) qs.set("orderType", options.orderType);
      const res = await fetch(`/api/loyalty/customer?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { customer?: CustomerLoyaltyView };
      if (!json.customer) return null;
      const entry: CachedCustomerEntry = { data: json.customer, cachedAt: Date.now() };
      memoryCustomerCache.set(json.customer.normalizedPhone, entry);
      memoryCustomerCache.set(key, entry);
      persistCustomerEntry(json.customer.normalizedPhone, entry);
      return json.customer;
    } catch {
      return peekCachedCustomerLoyalty(rawPhone);
    } finally {
      inFlightCustomerQueries.delete(dedupeKey);
    }
  })();

  inFlightCustomerQueries.set(dedupeKey, promise);
  return promise;
}

export function applyRealtimeCustomerLoyaltyUpdate(
  payload: LoyaltyUpdatedPayload,
  fromBroadcast = false
) {
  const key = normalizeLoyaltyPhone(payload.customerPhone);
  if (key) {
    const prev = memoryCustomerCache.get(key)?.data ?? loadCustomerStorage()[key]?.data;
    const merged: CustomerLoyaltyView = {
      normalizedPhone: key,
      customerPhone: payload.customerPhone,
      customerName: payload.customerName,
      cashbackBalance: payload.cashbackBalance,
      totalCashbackEarned: payload.totalCashbackEarned,
      totalCashbackRedeemed: payload.totalCashbackRedeemed,
      totalVisits: payload.totalVisits,
      totalOrderValue: prev?.totalOrderValue ?? 0,
      lastOrderAt: payload.timestamp,
      programName: payload.programName,
      isProgramActive: payload.isProgramActive,
      hasActiveCashback: payload.hasActiveCashback,
      orderTypes: payload.orderTypes,
      transactions: prev?.transactions,
      timestamp: payload.timestamp,
    };
    const entry: CachedCustomerEntry = { data: merged, cachedAt: Date.now() };
    memoryCustomerCache.set(key, entry);
    persistCustomerEntry(key, entry);
  }

  for (const listener of listeners) {
    try {
      listener(payload);
    } catch {
      // Ignore individual subscriber errors
    }
  }

  if (!fromBroadcast) {
    try {
      getBroadcastChannel()?.postMessage(payload);
    } catch {
      // Ignore broadcast errors
    }
  }
}

export function subscribeLoyaltyStream(
  handler: (payload: LoyaltyUpdatedPayload) => void
): () => void {
  listeners.add(handler);
  refCount += 1;

  if (typeof window !== "undefined" && !activeEventSource) {
    getBroadcastChannel();
    try {
      const es = new EventSource("/api/loyalty/stream");
      es.addEventListener("loyalty:updated", (evt) => {
        try {
          const parsed = JSON.parse((evt as MessageEvent<string>).data) as LoyaltyUpdatedPayload;
          applyRealtimeCustomerLoyaltyUpdate(parsed, false);
        } catch {
          // Ignore malformed event
        }
      });
      activeEventSource = es;
    } catch {
      // SSE unavailable
    }
  }

  return () => {
    listeners.delete(handler);
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0 && activeEventSource) {
      activeEventSource.close();
      activeEventSource = null;
    }
  };
}
