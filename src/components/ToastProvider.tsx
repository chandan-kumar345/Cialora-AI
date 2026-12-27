"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  title?: string;
  duration: number;
  createdAt: number;
}

export interface ToastOptions {
  title?: string;
  duration?: number;
}

export interface ToastContextValue {
  toasts: ToastItem[];
  showToast: (
    message: string,
    variant?: ToastVariant,
    options?: ToastOptions
  ) => string;
  toast: {
    success: (message: string, options?: ToastOptions | string) => string;
    error: (message: string, options?: ToastOptions | string) => string;
    warning: (message: string, options?: ToastOptions | string) => string;
    info: (message: string, options?: ToastOptions | string) => string;
  };
  dismiss: (id: string) => void;
  clear: () => void;
}

const DEFAULT_DURATIONS: Record<ToastVariant, number> = {
  success: 4500,
  info: 4500,
  warning: 5500,
  error: 6500,
};

const MAX_TOASTS = 5;
const DEDUPE_WINDOW_MS = 1500;

const VARIANT_CONFIG: Record<
  ToastVariant,
  {
    surface: string;
    iconWrap: string;
    titleCls: string;
    textCls: string;
    closeCls: string;
    barCls: string;
    defaultTitle: string;
    role: "status" | "alert";
    live: "polite" | "assertive";
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  success: {
    surface: "jelly-toast-success",
    iconWrap: "bg-emerald-500 text-white shadow-[0_6px_14px_-4px_rgba(16,185,129,0.55)]",
    titleCls: "text-emerald-950",
    textCls: "text-emerald-900",
    closeCls: "text-emerald-700 hover:bg-emerald-500/15 hover:text-emerald-950",
    barCls: "bg-gradient-to-r from-emerald-500 to-teal-400",
    defaultTitle: "Success",
    role: "status",
    live: "polite",
    Icon: CheckCircle2,
  },
  error: {
    surface: "jelly-toast-error",
    iconWrap: "bg-rose-500 text-white shadow-[0_6px_14px_-4px_rgba(244,63,94,0.55)]",
    titleCls: "text-rose-950",
    textCls: "text-rose-900",
    closeCls: "text-rose-700 hover:bg-rose-500/15 hover:text-rose-950",
    barCls: "bg-gradient-to-r from-rose-500 to-pink-500",
    defaultTitle: "Error",
    role: "alert",
    live: "assertive",
    Icon: XCircle,
  },
  warning: {
    surface: "jelly-toast-warning",
    iconWrap: "bg-amber-500 text-white shadow-[0_6px_14px_-4px_rgba(245,158,11,0.55)]",
    titleCls: "text-amber-950",
    textCls: "text-amber-900",
    closeCls: "text-amber-800 hover:bg-amber-500/15 hover:text-amber-950",
    barCls: "bg-gradient-to-r from-amber-500 to-orange-400",
    defaultTitle: "Notice",
    role: "alert",
    live: "polite",
    Icon: AlertTriangle,
  },
  info: {
    surface: "jelly-toast-info",
    iconWrap: "bg-violet-600 text-white shadow-[0_6px_14px_-4px_rgba(124,58,237,0.55)]",
    titleCls: "text-violet-950",
    textCls: "text-violet-900",
    closeCls: "text-violet-700 hover:bg-violet-500/15 hover:text-violet-950",
    barCls: "bg-gradient-to-r from-violet-600 to-fuchsia-500",
    defaultTitle: "Info",
    role: "status",
    live: "polite",
    Icon: Info,
  },
};

function normalizeOptions(options?: ToastOptions | string): ToastOptions {
  if (typeof options === "string") return { title: options };
  return options ?? {};
}

const ToastContext = createContext<ToastContextValue | null>(null);

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const cfg = VARIANT_CONFIG[item.variant];
  const Icon = cfg.Icon;
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.duration);
  const startedAtRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (paused || item.duration <= 0) return;
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      onDismiss(item.id);
    }, Math.max(0, remainingRef.current));

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      remainingRef.current = Math.max(
        0,
        remainingRef.current - (Date.now() - startedAtRef.current)
      );
    };
  }, [paused, item.duration, item.id, onDismiss]);

  return (
    <div
      role={cfg.role}
      aria-live={cfg.live}
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`${cfg.surface} jelly-toast-enter pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-[22px] px-3.5 py-3 pr-2.5 backdrop-blur-md`}
    >
      <span
        className={`${cfg.iconWrap} mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full`}
      >
        <Icon className="h-4 w-4" strokeWidth={2.4} />
      </span>

      <div className="min-w-0 flex-1 pt-0.5">
        {item.title && (
          <p className={`text-[11px] font-black uppercase tracking-wide ${cfg.titleCls}`}>
            {item.title}
          </p>
        )}
        <p className={`break-words text-xs font-bold leading-snug ${cfg.textCls}`}>
          {item.message}
        </p>
      </div>

      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(item.id)}
        className={`shrink-0 cursor-pointer rounded-full p-1 transition ${cfg.closeCls}`}
      >
        <X className="h-3.5 w-3.5" strokeWidth={2.4} />
      </button>

      {item.duration > 0 && (
        <span
          aria-hidden="true"
          className={`jelly-toast-progress absolute inset-x-0 bottom-0 h-[3px] origin-left ${cfg.barCls}`}
          style={{
            animationDuration: `${item.duration}ms`,
            animationPlayState: paused ? "paused" : "running",
          }}
        />
      )}
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const recentRef = useRef<Map<string, number>>(new Map());
  const idCounterRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => {
    setToasts([]);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      variant: ToastVariant = "success",
      options?: ToastOptions
    ) => {
      const cleanMessage = String(message ?? "").trim();
      if (!cleanMessage) return "";

      const now = Date.now();
      const dedupeKey = `${variant}:${cleanMessage}`;
      const lastShown = recentRef.current.get(dedupeKey);
      if (lastShown && now - lastShown < DEDUPE_WINDOW_MS) {
        return "";
      }
      recentRef.current.set(dedupeKey, now);

      // Prune stale dedupe entries so the map stays tiny
      if (recentRef.current.size > 40) {
        for (const [k, ts] of recentRef.current.entries()) {
          if (now - ts > DEDUPE_WINDOW_MS * 4) recentRef.current.delete(k);
        }
      }

      idCounterRef.current += 1;
      const id = `toast-${now}-${idCounterRef.current}`;
      const duration = options?.duration ?? DEFAULT_DURATIONS[variant];
      const next: ToastItem = {
        id,
        variant,
        message: cleanMessage,
        title: options?.title,
        duration,
        createdAt: now,
      };

      setToasts((prev) => {
        const merged = [...prev, next];
        return merged.length > MAX_TOASTS
          ? merged.slice(merged.length - MAX_TOASTS)
          : merged;
      });
      return id;
    },
    []
  );

  const toast = useMemo(
    () => ({
      success: (message: string, options?: ToastOptions | string) =>
        showToast(message, "success", normalizeOptions(options)),
      error: (message: string, options?: ToastOptions | string) =>
        showToast(message, "error", normalizeOptions(options)),
      warning: (message: string, options?: ToastOptions | string) =>
        showToast(message, "warning", normalizeOptions(options)),
      info: (message: string, options?: ToastOptions | string) =>
        showToast(message, "info", normalizeOptions(options)),
    }),
    [showToast]
  );

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, showToast, toast, dismiss, clear }),
    [toasts, showToast, toast, dismiss, clear]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-label="Notifications"
          className="pointer-events-none fixed top-[82px] right-3 z-[120] flex w-[min(92vw,390px)] flex-col gap-2.5 sm:top-[90px] sm:right-5"
        >
          {toasts.map((item) => (
            <ToastCard key={item.id} item={item} onDismiss={dismiss} />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

const FALLBACK_CONTEXT: ToastContextValue = {
  toasts: [],
  showToast: () => "",
  toast: {
    success: () => "",
    error: () => "",
    warning: () => "",
    info: () => "",
  },
  dismiss: () => {},
  clear: () => {},
};

export function useToast() {
  return useContext(ToastContext) ?? FALLBACK_CONTEXT;
}
