"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Crown, ShieldCheck } from "lucide-react";
import { CIALORA_FAQS, PALETTES, PRICING_TIERS } from "./cialoraData";
import { GooFooter } from "./GooFooter";
import { GooNavbar } from "./GooNavbar";
import { GooSurface } from "./GooSurface";
import { jellyAudio } from "./soundEngine";
import { ScrollReveal, SplitHeadline } from "./SplitTextReveal";

const PLAN_CURRENCIES = [
  { code: "USD", locale: "en-US", mult: 1 },
  { code: "EUR", locale: "de-DE", mult: 0.92 },
  { code: "GBP", locale: "en-GB", mult: 0.79 },
  { code: "INR", locale: "en-IN", mult: 84 },
  { code: "AED", locale: "en-AE", mult: 3.67 },
];

export function PricingLandingClient({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const [annual, setAnnual] = useState(true);
  const [currIdx, setCurrIdx] = useState(0);
  const [focusedTierIdx, setFocusedTierIdx] = useState(1);

  const curr = PLAN_CURRENCIES[currIdx];
  const palette = PRICING_TIERS[focusedTierIdx]?.palette ?? PALETTES.rose;

  const formatPlanPrice = useMemo(() => {
    const fmt = new Intl.NumberFormat(curr.locale, {
      style: "currency",
      currency: curr.code,
      maximumFractionDigits: 0,
    });
    return (usd: number) => (usd === 0 ? fmt.format(0) : fmt.format(Math.round(usd * curr.mult)));
  }, [curr]);

  return (
    <div
      className="min-h-screen overflow-x-clip transition-colors duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
      style={
        {
          backgroundColor: palette.bg,
          color: palette.ink,
          "--goo-dark-top": palette.darkPillEdge,
          "--goo-dark-mid": palette.darkPill,
          "--goo-dark-bot": palette.darkPill,
        } as React.CSSProperties
      }
    >
      <GooNavbar
        activeId="pricing"
        palette={palette}
        isAuthenticated={isAuthenticated}
        mode="subpage"
      />

      <main className="px-4 pb-16 pt-28 sm:px-8 sm:pt-32">
        <section className="mx-auto max-w-[1160px]">
          <div className="mx-auto max-w-[760px] text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3.5 py-1 text-xs font-extrabold tracking-wide shadow-xs backdrop-blur">
              <Crown
                className="h-3.5 w-3.5"
                style={{ color: palette.accent }}
              />
              <span>SIMPLE GLOBAL PRICING</span>
            </span>

            <SplitHeadline
              as="h1"
              text="One workspace instead of six subscriptions."
              className="font-display mt-3 text-[clamp(2.1rem,4.6vw,3.7rem)] font-black leading-[1.05] tracking-[-0.03em]"
            />

            <p
              className="mx-auto mt-3.5 max-w-[580px] text-base font-medium leading-relaxed sm:text-lg"
              style={{ color: palette.muted }}
            >
              Start free with zero dummy data, verify every telemetry flow in
              your own isolated boundary, and scale globally in your preferred
              currency.
            </p>

            {/* Animated Billing Toggle & Currency Switcher */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <GooSurface
                variant="light"
                shape="pill"
                contentClassName="flex items-center gap-1 p-1.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setAnnual(false);
                    jellyAudio.playPop();
                  }}
                  className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold transition-all ${
                    !annual ? "text-white shadow-sm" : "opacity-75"
                  }`}
                  style={{
                    backgroundColor: !annual ? palette.darkPill : "transparent",
                  }}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnnual(true);
                    jellyAudio.playPop();
                  }}
                  className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold transition-all ${
                    annual ? "text-white shadow-sm" : "opacity-75"
                  }`}
                  style={{
                    backgroundColor: annual ? palette.darkPill : "transparent",
                  }}
                >
                  Annual · Save 20%
                </button>
              </GooSurface>

              <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-white/80 bg-white/65 p-1.5 backdrop-blur">
                {PLAN_CURRENCIES.map((c, idx) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      setCurrIdx(idx);
                      jellyAudio.playSquish(1.05);
                    }}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-extrabold transition-colors ${
                      idx === currIdx ? "text-white" : "hover:bg-white/75"
                    }`}
                    style={{
                      backgroundColor:
                        idx === currIdx ? palette.darkPill : "transparent",
                    }}
                  >
                    {c.code}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3 Goo Pricing Cards */}
          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {PRICING_TIERS.map((tier, idx) => {
              const priceUsd = annual ? tier.annualUsd : tier.monthlyUsd;
              const isHighlighted = Boolean(tier.highlighted);

              return (
                <ScrollReveal key={tier.id} delay={idx * 90}>
                  <div
                    onMouseEnter={() => setFocusedTierIdx(idx)}
                    className="h-full"
                  >
                    <GooSurface
                      variant={isHighlighted ? "dark" : "light"}
                      shape="card"
                      interactive
                      tintColor={
                        isHighlighted ? tier.palette.darkPillEdge : undefined
                      }
                      accentColor={
                        isHighlighted ? tier.palette.darkPill : undefined
                      }
                      className="h-full backdrop-blur-md"
                      contentClassName={`flex h-full flex-col justify-between p-7 ${
                        isHighlighted ? "text-white" : ""
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-full px-3 py-1 text-[10px] font-extrabold tracking-wider ${
                              isHighlighted
                                ? "bg-white/15 text-pink-200"
                                : "bg-white/80"
                            }`}
                          >
                            {tier.badge}
                          </span>
                          {isHighlighted && (
                            <span className="h-3 w-3 rounded-full bg-pink-400 shadow-[0_0_12px_#f472b6]" />
                          )}
                        </div>

                        <h2 className="font-display mt-4 text-2xl font-black tracking-tight">
                          {tier.name}
                        </h2>

                        <div className="mt-4 flex items-baseline gap-1.5">
                          <span className="font-display text-4xl font-black tracking-tight">
                            {formatPlanPrice(priceUsd)}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              isHighlighted ? "text-white/75" : "opacity-70"
                            }`}
                          >
                            {priceUsd === 0 ? "forever free" : "/ month"}
                          </span>
                        </div>

                        <p
                          className={`mt-3 text-sm leading-relaxed ${
                            isHighlighted ? "text-white/85" : ""
                          }`}
                          style={
                            !isHighlighted
                              ? { color: tier.palette.muted }
                              : undefined
                          }
                        >
                          {tier.description}
                        </p>

                        <ul className="mt-6 space-y-2.5">
                          {tier.features.map((f) => (
                            <li
                              key={f}
                              className="flex items-start gap-2.5 text-sm font-semibold"
                            >
                              <Check
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                  isHighlighted ? "text-pink-300" : ""
                                }`}
                              />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <Link
                        href={
                          isAuthenticated
                            ? "/settings"
                            : `/register?plan=${encodeURIComponent(tier.id)}`
                        }
                        className={`font-display mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-black shadow-sm transition-transform hover:scale-[1.02] active:scale-95 ${
                          isHighlighted
                            ? "bg-white text-slate-950"
                            : "text-white"
                        }`}
                        style={
                          !isHighlighted
                            ? { backgroundColor: tier.palette.darkPill }
                            : undefined
                        }
                      >
                        <span>
                          {isAuthenticated ? "Manage Plan" : tier.cta}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </GooSurface>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>

          {/* Security & Consolidation Callout */}
          <div className="mt-14">
            <GooSurface
              variant="light"
              shape="card"
              className="backdrop-blur-md"
              contentClassName="flex flex-col items-start justify-between gap-6 p-6 sm:flex-row sm:items-center sm:p-8"
            >
              <div className="flex items-start gap-4">
                <span
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm"
                  style={{
                    background: `linear-gradient(135deg, ${palette.jellyA}, ${palette.jellyB})`,
                  }}
                >
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div>
                  <h3 className="font-display text-xl font-black tracking-tight">
                    Included in every tier: Hardened Tenant Isolation
                  </h3>
                  <p
                    className="mt-1 max-w-[620px] text-sm leading-relaxed"
                    style={{ color: palette.muted }}
                  >
                    {CIALORA_FAQS[5].a}
                  </p>
                </div>
              </div>

              <Link
                href="/features"
                className="shrink-0 rounded-full bg-white/85 px-5 py-2.5 text-xs font-extrabold shadow-xs transition-transform hover:scale-[1.03]"
              >
                Explore All 6 Modules &rarr;
              </Link>
            </GooSurface>
          </div>
        </section>
      </main>

      <GooFooter palette={palette} isAuthenticated={isAuthenticated} />
    </div>
  );
}
