"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Globe2, Sparkles } from "lucide-react";
import { BestIcon } from "./BestIcons";
import { USE_CASE_PLAYBOOKS } from "./cialoraData";
import { GooFooter } from "./GooFooter";
import { GooNavbar } from "./GooNavbar";
import { GooSurface } from "./GooSurface";
import { JellyCanvas } from "./JellyCanvas";
import { jellyAudio } from "./soundEngine";
import { ScrollReveal, SplitHeadline } from "./SplitTextReveal";

const CURRENCY_DEMOS = [
  { code: "USD", locale: "en-US", tz: "America/New_York", rate: 1, label: "New York" },
  { code: "EUR", locale: "de-DE", tz: "Europe/Berlin", rate: 0.92, label: "Berlin" },
  { code: "GBP", locale: "en-GB", tz: "Europe/London", rate: 0.79, label: "London" },
  { code: "INR", locale: "en-IN", tz: "Asia/Kolkata", rate: 84.2, label: "Mumbai" },
  { code: "AED", locale: "en-AE", tz: "Asia/Dubai", rate: 3.67, label: "Dubai" },
  { code: "JPY", locale: "ja-JP", tz: "Asia/Tokyo", rate: 152, label: "Tokyo" },
];

export function UseCasesLandingClient({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [morphSignal, setMorphSignal] = useState(0);
  const [currencyIdx, setCurrencyIdx] = useState(0);

  const active = USE_CASE_PLAYBOOKS[selectedIdx];
  const activeLocale = CURRENCY_DEMOS[currencyIdx];

  const formattedSample = useMemo(() => {
    const baseRevenueUsd = 14850;
    const baseBudgetUsd = 2400;
    const valRev = baseRevenueUsd * activeLocale.rate;
    const valBudget = baseBudgetUsd * activeLocale.rate;

    const fmt = new Intl.NumberFormat(activeLocale.locale, {
      style: "currency",
      currency: activeLocale.code,
      maximumFractionDigits: activeLocale.code === "JPY" ? 0 : 0,
    });

    let timeString = "09:30";
    try {
      timeString = new Intl.DateTimeFormat(activeLocale.locale, {
        timeZone: activeLocale.tz,
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());
    } catch {
      timeString = "09:30";
    }

    return {
      revenue: fmt.format(valRev),
      budget: fmt.format(valBudget),
      localTime: timeString,
    };
  }, [activeLocale]);

  return (
    <div
      className="min-h-screen overflow-x-clip transition-colors duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
      style={
        {
          backgroundColor: active.palette.bg,
          color: active.palette.ink,
          "--goo-dark-top": active.palette.darkPillEdge,
          "--goo-dark-mid": active.palette.darkPill,
          "--goo-dark-bot": active.palette.darkPill,
        } as React.CSSProperties
      }
    >
      <GooNavbar
        activeId="use-cases"
        palette={active.palette}
        isAuthenticated={isAuthenticated}
        mode="subpage"
      />

      <main className="px-4 pb-16 pt-28 sm:px-8 sm:pt-32">
        <section className="mx-auto max-w-[1160px]">
          <div className="mx-auto max-w-[780px] text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3.5 py-1 text-xs font-extrabold tracking-wide shadow-xs backdrop-blur">
              <Sparkles
                className="h-3.5 w-3.5"
                style={{ color: active.palette.accent }}
              />
              <span>PLAYBOOKS BY TEAM &amp; INDUSTRY</span>
            </span>

            <SplitHeadline
              as="h1"
              text="Who Cielora turns into for your team."
              className="font-display mt-3 text-[clamp(2.1rem,4.6vw,3.7rem)] font-black leading-[1.05] tracking-[-0.03em]"
            />

            <p
              className="mx-auto mt-3.5 max-w-[600px] text-base font-medium leading-relaxed sm:text-lg"
              style={{ color: active.palette.muted }}
            >
              Whether you sell festive retail drops, run a global SaaS funnel,
              or manage isolated client accounts—Cielora reshapes its split
              squad around your playbook.
            </p>
          </div>

          {/* Persona Selector */}
          <div className="mt-8 flex flex-wrap justify-center gap-2.5">
            {USE_CASE_PLAYBOOKS.map((pb, idx) => {
              const isOn = idx === selectedIdx;
              return (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setMorphSignal((s) => s + 1);
                    jellyAudio.playSquish(1 + idx * 0.05);
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  <GooSurface
                    variant={isOn ? "dark" : "light"}
                    shape="pill"
                    interactive
                    tintColor={isOn ? pb.palette.darkPillEdge : undefined}
                    accentColor={isOn ? pb.palette.darkPill : undefined}
                    contentClassName="flex items-center gap-2 px-4 py-2 text-xs font-extrabold sm:text-sm"
                  >
                    <BestIcon
                      icon={pb.icon}
                      className="h-4 w-4"
                      accentA={isOn ? "#FFFFFF" : pb.palette.jellyA}
                      accentB={isOn ? pb.palette.jellyRim : pb.palette.jellyB}
                    />
                    <span className={isOn ? "text-white" : ""}>
                      {pb.persona}
                    </span>
                  </GooSurface>
                </button>
              );
            })}
          </div>

          {/* Active Playbook Stage */}
          <div className="mt-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="relative h-[300px] sm:h-[360px] lg:col-span-5">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-colors duration-700"
                style={{ backgroundColor: active.palette.spot }}
              />
              <JellyCanvas
                mode="hero"
                colorA={active.palette.jellyA}
                colorB={active.palette.jellyB}
                bgWord={active.persona.split(" ")[0].toUpperCase()}
                icon={active.icon}
                roleLabel={active.persona.split(" ")[0]}
                morphSignal={morphSignal}
                showFluidBackdrop
                fluidColor={active.palette.wall}
                showEyes
                interactive
              />
            </div>

            <div className="lg:col-span-7">
              <GooSurface
                variant="light"
                shape="card"
                className="backdrop-blur-md"
                contentClassName="p-6 sm:p-8"
              >
                <span
                  className="inline-block rounded-full bg-white/80 px-3 py-1 text-[11px] font-extrabold tracking-wider"
                  style={{ color: active.palette.accent }}
                >
                  {active.tag}
                </span>

                <h2 className="font-display mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                  {active.headline}
                </h2>
                <p
                  className="mt-2.5 text-[15px] leading-relaxed"
                  style={{ color: active.palette.muted }}
                >
                  {active.summary}
                </p>

                {/* Split Squad */}
                <div className="mt-5">
                  <p className="text-xs font-extrabold uppercase tracking-wider opacity-70">
                    Active Split Squad
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {active.splitSquad.map((member) => (
                      <span
                        key={member}
                        className="rounded-full border border-white/85 bg-white/80 px-3 py-1 text-xs font-extrabold shadow-2xs"
                      >
                        {member}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 4-Step Workflow */}
                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {active.workflow.map((w, i) => (
                    <ScrollReveal key={w.step} delay={i * 60}>
                      <div className="h-full rounded-2xl border border-white/85 bg-white/70 p-3.5">
                        <p className="text-xs font-extrabold">{w.step}</p>
                        <p
                          className="mt-1 text-xs leading-relaxed"
                          style={{ color: active.palette.muted }}
                        >
                          {w.detail}
                        </p>
                      </div>
                    </ScrollReveal>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    href={
                      isAuthenticated
                        ? "/dashboard"
                        : `/register?role=${encodeURIComponent(active.persona)}`
                    }
                    className="focus:outline-none"
                  >
                    <GooSurface
                      variant="dark"
                      shape="pill"
                      interactive
                      tintColor={active.palette.darkPillEdge}
                      accentColor={active.palette.darkPill}
                      contentClassName="flex items-center gap-2 px-5 py-2.5 text-sm font-extrabold text-white"
                    >
                      <span>
                        {isAuthenticated
                          ? "Open Workspace"
                          : `Launch ${active.persona} Setup`}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </GooSurface>
                  </Link>
                </div>
              </GooSurface>
            </div>
          </div>
        </section>

        {/* Global Localization Interactive Demo */}
        <section className="mx-auto mt-20 max-w-[1160px]">
          <GooSurface
            variant="light"
            shape="card"
            className="backdrop-blur-md"
            contentClassName="p-6 sm:p-10"
          >
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-xs font-extrabold">
                  <Globe2 className="h-3.5 w-3.5" />
                  <span>TAKE IT GLOBALLY</span>
                </div>
                <h2 className="font-display mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                  Real currency, locale, and timezone adaptation.
                </h2>
                <p
                  className="mt-2.5 text-sm leading-relaxed sm:text-[15px]"
                  style={{ color: active.palette.muted }}
                >
                  Click any region below to preview how Cialora formats campaign
                  budgets, attributed revenue, and workspace timestamps in real
                  time via Intl localization.
                </p>

                <div className="mt-5 flex flex-wrap gap-2">
                  {CURRENCY_DEMOS.map((c, idx) => {
                    const selected = idx === currencyIdx;
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => {
                          setCurrencyIdx(idx);
                          jellyAudio.playPop();
                        }}
                        className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-all ${
                          selected
                            ? "text-white shadow-sm"
                            : "bg-white/75 hover:bg-white"
                        }`}
                        style={{
                          backgroundColor: selected
                            ? active.palette.darkPill
                            : undefined,
                        }}
                      >
                        {c.label} · {c.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-6">
                <div className="rounded-3xl border border-white/85 bg-white/80 p-4 shadow-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-65">
                    Sample Pipeline
                  </p>
                  <p className="font-display mt-1 text-2xl font-black">
                    {formattedSample.revenue}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold opacity-70">
                    {activeLocale.locale}
                  </p>
                </div>
                <div className="rounded-3xl border border-white/85 bg-white/80 p-4 shadow-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-65">
                    Ad Spend Cap
                  </p>
                  <p className="font-display mt-1 text-2xl font-black">
                    {formattedSample.budget}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold opacity-70">
                    ISO 4217 {activeLocale.code}
                  </p>
                </div>
                <div className="rounded-3xl border border-white/85 bg-white/80 p-4 shadow-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-65">
                    Local Clock
                  </p>
                  <p className="font-display mt-1 text-2xl font-black">
                    {formattedSample.localTime}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold opacity-70">
                    {activeLocale.tz}
                  </p>
                </div>
              </div>
            </div>
          </GooSurface>
        </section>
      </main>

      <GooFooter palette={active.palette} isAuthenticated={isAuthenticated} />
    </div>
  );
}
