"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Layers, Sparkles } from "lucide-react";
import { BestIcon } from "./BestIcons";
import { SUITE_MODULES } from "./cialoraData";
import { GooFooter } from "./GooFooter";
import { GooNavbar } from "./GooNavbar";
import { GooSurface } from "./GooSurface";
import { JellyCanvas } from "./JellyCanvas";
import { jellyAudio } from "./soundEngine";
import { ScrollReveal, SplitHeadline } from "./SplitTextReveal";

export function FeaturesLandingClient({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [morphSignal, setMorphSignal] = useState(0);

  const active = SUITE_MODULES[selectedIdx];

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
        activeId="features"
        palette={active.palette}
        isAuthenticated={isAuthenticated}
        mode="subpage"
      />

      <main className="px-4 pb-16 pt-28 sm:px-8 sm:pt-32">
        {/* Interactive Module Morph Stage */}
        <section className="mx-auto max-w-[1160px]">
          <div className="mx-auto max-w-[780px] text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3.5 py-1 text-xs font-extrabold tracking-wide shadow-xs backdrop-blur">
              <Layers
                className="h-3.5 w-3.5"
                style={{ color: active.palette.accent }}
              />
              <span>CIELORA SUITE ARCHITECTURE</span>
            </span>

            <SplitHeadline
              as="h1"
              text="Six marketing modules. One living intelligence."
              className="font-display mt-3 text-[clamp(2.1rem,4.6vw,3.7rem)] font-black leading-[1.05] tracking-[-0.03em]"
            />

            <p
              className="mx-auto mt-3.5 max-w-[600px] text-base font-medium leading-relaxed sm:text-lg"
              style={{ color: active.palette.muted }}
            >
              Pick any capability below to watch Cielora reshape its workflows,
              telemetry, and execution channels in one strictly isolated
              workspace.
            </p>
          </div>

          {/* Interactive Module Selector Pills */}
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {SUITE_MODULES.map((mod, idx) => {
              const isSelected = idx === selectedIdx;
              return (
                <button
                  key={mod.slug}
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setMorphSignal((s) => s + 1);
                    jellyAudio.playSquish(1 + idx * 0.04);
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  <GooSurface
                    variant={isSelected ? "dark" : "light"}
                    shape="pill"
                    interactive
                    tintColor={
                      isSelected ? mod.palette.darkPillEdge : undefined
                    }
                    accentColor={isSelected ? mod.palette.darkPill : undefined}
                    contentClassName="flex items-center gap-2 px-4 py-2 text-xs font-extrabold sm:text-sm"
                  >
                    <BestIcon
                      icon={mod.icon}
                      className="h-4 w-4"
                      accentA={isSelected ? "#FFFFFF" : mod.palette.jellyA}
                      accentB={isSelected ? mod.palette.jellyRim : mod.palette.jellyB}
                    />
                    <span className={isSelected ? "text-white" : ""}>
                      {mod.title}
                    </span>
                  </GooSurface>
                </button>
              );
            })}
          </div>

          {/* Selected Module Interactive Showcase */}
          <div className="mt-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="relative h-[300px] sm:h-[360px] lg:col-span-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 h-[320px] w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-colors duration-700"
                style={{ backgroundColor: active.palette.spot }}
              />
              <JellyCanvas
                mode="hero"
                colorA={active.palette.jellyA}
                colorB={active.palette.jellyB}
                bgWord={active.title.split(" ")[0].toUpperCase()}
                icon={active.icon}
                roleLabel={active.title.split(" ")[0]}
                morphSignal={morphSignal}
                showFluidBackdrop
                fluidColor={active.palette.wall}
                showEyes
                interactive
              />
            </div>

            <div className="lg:col-span-6">
              <GooSurface
                variant="light"
                shape="card"
                className="backdrop-blur-md"
                contentClassName="p-6 sm:p-8"
              >
                <span
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-[11px] font-extrabold tracking-wider"
                  style={{ color: active.palette.accent }}
                >
                  <Sparkles className="h-3 w-3" />
                  {active.badge}
                </span>

                <h2 className="font-display mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                  {active.headline}
                </h2>

                <p
                  className="mt-3 text-[15px] leading-relaxed"
                  style={{ color: active.palette.muted }}
                >
                  {active.description}
                </p>

                {/* Preview Specs */}
                <div className="mt-5 grid grid-cols-3 gap-2.5">
                  {active.previewMetrics.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-2xl border border-white/80 bg-white/65 px-3 py-2.5 text-center"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider opacity-70">
                        {m.label}
                      </p>
                      <p className="mt-0.5 text-xs font-extrabold sm:text-sm">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>

                <ul className="mt-5 space-y-2">
                  {active.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2 text-sm font-semibold">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0"
                        style={{ color: active.palette.accent }}
                      />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    href={isAuthenticated ? active.appRoute : "/register"}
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
                          ? `Open ${active.title}`
                          : "Launch in Workspace"}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </GooSurface>
                  </Link>

                  <Link
                    href="/use-cases"
                    className="rounded-full bg-white/75 px-4 py-2.5 text-xs font-extrabold transition-transform hover:scale-[1.03]"
                  >
                    See Industry Playbooks
                  </Link>
                </div>
              </GooSurface>
            </div>
          </div>
        </section>

        {/* All 6 Modules Bento Overview */}
        <section className="mx-auto mt-20 max-w-[1160px]">
          <div className="text-center">
            <h2 className="font-display text-[clamp(1.8rem,3.6vw,2.7rem)] font-black tracking-tight">
              Every module shares one isolated telemetry core.
            </h2>
            <p
              className="mx-auto mt-2 max-w-[560px] text-sm font-medium sm:text-base"
              style={{ color: active.palette.muted }}
            >
              No glued-together CSV exports between tools—every click, WhatsApp
              reply, ad dollar, and CRM stage updates the same live graph.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {SUITE_MODULES.map((mod, idx) => (
              <ScrollReveal key={mod.slug} delay={idx * 70}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setMorphSignal((s) => s + 1);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="h-full w-full cursor-pointer text-left focus:outline-none"
                >
                  <GooSurface
                    variant="light"
                    shape="card"
                    interactive
                    className="h-full backdrop-blur-md"
                    contentClassName="flex h-full flex-col justify-between p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className="flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-sm"
                          style={{
                            background: `linear-gradient(135deg, ${mod.palette.jellyA}, ${mod.palette.jellyB})`,
                          }}
                        >
                          <BestIcon
                            icon={mod.icon}
                            className="h-6 w-6"
                            accentA="#FFFFFF"
                            accentB={mod.palette.jellyRim}
                          />
                        </span>
                        <span className="rounded-full bg-white/80 px-2.5 py-1 text-[10px] font-extrabold tracking-wider">
                          {mod.badge}
                        </span>
                      </div>
                      <h3 className="font-display mt-4 text-xl font-black tracking-tight">
                        {mod.title}
                      </h3>
                      <p
                        className="mt-2 text-sm leading-relaxed"
                        style={{ color: mod.palette.muted }}
                      >
                        {mod.description}
                      </p>
                    </div>

                    <span className="mt-5 inline-flex items-center gap-1 text-xs font-extrabold">
                      Preview module
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </GooSurface>
                </button>
              </ScrollReveal>
            ))}
          </div>
        </section>
      </main>

      <GooFooter palette={active.palette} isAuthenticated={isAuthenticated} />
    </div>
  );
}
