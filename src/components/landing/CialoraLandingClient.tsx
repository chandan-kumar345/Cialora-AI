"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pause,
  Play,
  Plus,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  BOSS_ACTIONS,
  BOSS_PRINCIPLES,
  CIALORA_FAQS,
  CIALORA_ROLES,
  CialoraRole,
  createCustomRole,
  DAY_CHAPTERS,
  getIndefiniteArticle,
  PALETTES,
  RolePalette,
} from "./cialoraData";
import { BestIcon } from "./BestIcons";
import { GooFooter } from "./GooFooter";
import { GooNavbar } from "./GooNavbar";
import { GooSurface } from "./GooSurface";
import {
  DropletInfo,
  PersistentJellyStage,
  PersistentStageHandle,
  SectionRefsMap,
} from "./PersistentJellyStage";
import { jellyAudio } from "./soundEngine";
import { ScrollReveal, SplitHeadline } from "./SplitTextReveal";

export function CialoraLandingClient({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const router = useRouter();

  const [heroRoleIdx, setHeroRoleIdx] = useState(0);
  const [customHeroRole, setCustomHeroRole] = useState<CialoraRole | null>(null);
  const [heroRoleInput, setHeroRoleInput] = useState("");
  const [heroPaused, setHeroPaused] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [droplets, setDroplets] = useState<DropletInfo[]>([]);
  const [selectedDropletId, setSelectedDropletId] = useState<string | null>(
    null
  );
  const [mergeSignal] = useState(0);
  const [morphSignal, setMorphSignal] = useState(0);

  const [carouselIdx, setCarouselIdx] = useState(0);
  const dragStartX = useRef<number | null>(null);

  const [activeNavId, setActiveNavId] = useState<string>("be");
  const [activeDayIdx, setActiveDayIdx] = useState<number>(0);
  const [activeMitosisStep, setActiveMitosisStep] = useState<number>(0);
  // Header & pill chrome color — updated only when the expanding color wave physically reaches the header on #be/#who
  const [waveHeaderPalette, setWaveHeaderPalette] = useState<RolePalette>(
    CIALORA_ROLES[0].palette
  );
  const [manualSplitOverride] = useState<number | null>(null);

  const [bossIdx, setBossIdx] = useState(0);
  const [bossStatus, setBossStatus] = useState<"ask" | "approved" | "held">(
    "ask"
  );

  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  const [ctaRoleInput, setCtaRoleInput] = useState("");
  const [copiedEmail, setCopiedEmail] = useState(false);

  const stageRef = useRef<PersistentStageHandle>(null);
  const sectionsRef = useRef<SectionRefsMap>({
    root: null,
    be: null,
    who: null,
    day: null,
    team: null,
    boss: null,
    questions: null,
    get: null,
    getSpot: null,
    dayRows: [],
    whoItems: [],
    whoCopy: null,
    bossCard: null,
  });

  const heroRole: CialoraRole = useMemo(
    () => customHeroRole ?? CIALORA_ROLES[heroRoleIdx],
    [customHeroRole, heroRoleIdx]
  );

  const carouselRole = CIALORA_ROLES[carouselIdx];

  React.useEffect(() => {
    if (
      heroPaused ||
      activeNavId !== "be" ||
      (typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setCustomHeroRole(null);
      setHeroRoleIdx((prev) => (prev + 1) % CIALORA_ROLES.length);
      setMorphSignal((s) => s + 1);
    }, 4200);

    return () => window.clearInterval(timer);
  }, [heroPaused, activeNavId]);

  const activePalette: RolePalette = useMemo(() => {
    switch (activeNavId) {
      case "who":
        return waveHeaderPalette;
      case "day":
        return DAY_CHAPTERS[activeDayIdx]?.palette ?? PALETTES.sunshine;
      case "team":
        return PALETTES.ice;
      case "boss":
        return PALETTES.lavender;
      case "questions":
        return PALETTES.apricot;
      case "get":
        return PALETTES.rose;
      case "be":
      default:
        return waveHeaderPalette;
    }
  }, [activeNavId, waveHeaderPalette, activeDayIdx]);

  const handleStepCarousel = useCallback((dir: -1 | 1) => {
    setCarouselIdx(
      (prev) => (prev + dir + CIALORA_ROLES.length) % CIALORA_ROLES.length
    );
    jellyAudio.playSquish(dir > 0 ? 1.12 : 0.92);
  }, []);

  const handleTypeOwnJump = () => {
    setSelectedDropletId(null);
    sectionsRef.current.get?.scrollIntoView({ behavior: "smooth" });
  };

  const handleBossChoice = (choice: "approved" | "held") => {
    setBossStatus(choice);
    jellyAudio.playPop();
  };

  const handleNextBossAction = () => {
    setBossStatus("ask");
    setBossIdx((prev) => (prev + 1) % BOSS_ACTIONS.length);
    jellyAudio.playSquish(1.06);
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText("hello@cielora.ai");
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2200);
    } catch {
      setCopiedEmail(true);
    }
  };

  const handleHeroSwap = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = heroRoleInput.trim();
    const nextRole = raw
      ? createCustomRole(raw)
      : CIALORA_ROLES[(heroRoleIdx + 1) % CIALORA_ROLES.length];

    if (selectedDropletId) {
      stageRef.current?.updateDropletRole(selectedDropletId, nextRole);
    } else {
      setCustomHeroRole(nextRole);
      setMorphSignal((s) => s + 1);
    }
    jellyAudio.playSwapChord();
  };

  const handleTogglePause = () => {
    setHeroPaused((prev) => !prev);
    jellyAudio.playSquish(1.04);
  };

  const handleToggleSound = () => {
    const next = !soundOn;
    jellyAudio.enabled = next;
    setSoundOn(next);
    if (next) {
      jellyAudio.playSwapChord();
    }
  };

  const handleScrollToTeamStep = (targetProgress: number, idx: number) => {
    const teamEl = sectionsRef.current.team;
    if (teamEl && typeof window !== "undefined") {
      const rect = teamEl.getBoundingClientRect();
      const absTop = rect.top + window.scrollY;
      const scrollable = Math.max(rect.height - window.innerHeight, 1);
      window.scrollTo({
        top: Math.round(absTop + targetProgress * scrollable),
        behavior: "smooth",
      });
    }
    jellyAudio.playSquish(1 + idx * 0.08);
  };

  const handleClosingLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthenticated) {
      router.push("/dashboard");
      return;
    }
    const roleQuery = ctaRoleInput.trim()
      ? `?role=${encodeURIComponent(ctaRoleInput.trim())}`
      : "";
    router.push(`/register${roleQuery}`);
  };

  const ctaArticle = getIndefiniteArticle(ctaRoleInput || "viral reels");
  const currentBoss = BOSS_ACTIONS[bossIdx];
  const len = CIALORA_ROLES.length;

  return (
    <div
      ref={(el) => {
        sectionsRef.current.root = el;
      }}
      className="cialora-landing-root relative min-h-screen overflow-x-clip bg-[#FF9EC6]"
      style={
        {
          color: heroRole.palette.ink,
          "--goo-jelly": activePalette.spot,
          "--goo-dark-top": activePalette.darkPillEdge,
          "--goo-dark-mid": activePalette.darkPill,
          "--goo-dark-bot": activePalette.darkPill,
        } as React.CSSProperties
      }
    >
      {/* Persistent 60fps Full-Viewport Sculpted Wet-Glass Jelly Canvas */}
      <PersistentJellyStage
        ref={stageRef}
        sectionsRef={sectionsRef}
        heroRole={heroRole}
        carouselRole={carouselRole}
        carouselIdx={carouselIdx}
        manualSplitOverride={manualSplitOverride}
        morphSignal={morphSignal}
        mergeSignal={mergeSignal}
        bossApproved={bossStatus === "approved"}
        openFaqIdx={openFaqIdx}
        selectedDropletId={selectedDropletId}
        onActiveNavChange={setActiveNavId}
        onActiveDayChange={setActiveDayIdx}
        onMitosisStepChange={setActiveMitosisStep}
        onDropletsChange={setDroplets}
        onSelectDroplet={setSelectedDropletId}
        onWavePaletteArrive={setWaveHeaderPalette}
      />

      {/* Exact Jellico-Style Centered Floating Goo Header */}
      <GooNavbar
        activeId={activeNavId}
        palette={activePalette}
        isAuthenticated={isAuthenticated}
        mode="home"
      />

      {/* =========================================================
          1. HERO SECTION (#be)
      ========================================================= */}
      <section
        id="be"
        ref={(el) => {
          sectionsRef.current.be = el;
        }}
        className="relative z-10 flex min-h-[100svh] flex-col justify-between px-4 pb-5 pt-[92px] sm:px-8 sm:pb-8 sm:pt-[86px]"
      >
        <div className="mx-auto max-w-[960px] text-center">
          <SplitHeadline
            as="h1"
            text="What do you want your growth agent to be?"
            className="font-display text-[clamp(1.9rem,7.8vw,2.25rem)] font-black leading-[1.03] tracking-[-0.03em] sm:text-[clamp(2.25rem,4.7vw,3.85rem)]"
          />

          <p
            className="mx-auto mt-2.5 max-w-[580px] text-[14px] font-medium leading-relaxed sm:mt-3 sm:text-[17px]"
            style={{ color: heroRole.palette.muted }}
          >
            Cielora is one AI marketing agent that turns into campaigns, viral
            reels, ads run, automation, leads, or messaging—or splits into a
            whole team.
          </p>
        </div>

        {/* Center Interactive Jelly Pointer Layer */}
        <div
          onPointerDown={(e) => {
            const captured = stageRef.current?.handlePointerDown(
              e.clientX,
              e.clientY
            );
            if (captured) {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }
          }}
          onPointerMove={(e) => {
            stageRef.current?.handlePointerMove(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            stageRef.current?.handlePointerUp();
          }}
          className="relative mx-auto my-2 flex min-h-[220px] w-full max-w-[960px] flex-1 cursor-grab touch-pan-y select-none active:cursor-grabbing sm:min-h-[290px]"
        />

        {/* Bottom Jellico-Style Pull Hint + Interactive Morph Capsule + Motion/Sound Controls */}
        <div className="relative mx-auto flex w-full min-w-0 max-w-[1140px] flex-col items-center gap-2.5">
          <div className="flex flex-wrap items-center justify-center gap-2 text-center text-xs font-semibold sm:text-[13px]">
            <span style={{ color: heroRole.palette.muted }}>
              {droplets.length > 0
                ? "Drag pieces back into the jelly to melt together"
                : "Pull hard and a piece comes off."}
            </span>
            {droplets.length > 0 && (
              <button
                type="button"
                onClick={() => stageRef.current?.mergeAll()}
                className="cursor-pointer rounded-full bg-white/75 px-3 py-0.5 text-[11px] font-bold shadow-2xs transition hover:bg-white"
                style={{ color: heroRole.palette.ink }}
              >
                Merge back ({droplets.length})
              </button>
            )}
          </div>

          <div className="flex w-full min-w-0 flex-col items-center justify-center gap-2.5 sm:flex-row sm:gap-3">
            <div className="hidden w-20 sm:block" />

            <form
              onSubmit={handleHeroSwap}
              className="w-full min-w-0 max-w-[500px]"
            >
              <GooSurface
                variant="dark"
                shape="pill"
                jellyColor={heroRole.palette.spot}
                tintColor={heroRole.palette.darkPillEdge}
                accentColor={heroRole.palette.darkPill}
                className="w-full min-w-0"
                contentClassName="flex min-w-0 items-center gap-1.5 py-1.5 pl-4 pr-1.5 sm:gap-2 sm:pl-5 sm:pr-1.5"
              >
                <label
                  htmlFor="hero-role-input"
                  className="shrink-0 whitespace-nowrap text-[13px] font-bold text-white/85 sm:text-[15px]"
                >
                  Make it {getIndefiniteArticle(heroRoleInput || heroRole.name)}
                </label>
                <input
                  id="hero-role-input"
                  type="text"
                  size={1}
                  value={heroRoleInput}
                  onChange={(e) => setHeroRoleInput(e.target.value)}
                  placeholder={heroRole.name.toLowerCase()}
                  className="font-display w-full min-w-0 flex-1 bg-transparent text-base font-normal text-white placeholder:text-white/65 focus:outline-none sm:text-lg"
                />
                <button
                  type="submit"
                  className="jelly-cta-pill font-display shrink-0 cursor-pointer rounded-full bg-white px-4 py-1.5 text-[14px] font-normal shadow-xs sm:px-5 sm:py-2 sm:text-[15px]"
                  style={{ color: heroRole.palette.darkPill }}
                >
                  Swap
                </button>
              </GooSurface>
            </form>

            <div className="flex shrink-0 items-center justify-center gap-2 sm:w-20 sm:justify-end sm:gap-1.5">
              <button
                type="button"
                onClick={handleTogglePause}
                aria-label={heroPaused ? "Resume auto morph" : "Hold still"}
                title={heroPaused ? "Resume auto morph" : "Hold still"}
                className="jelly-nav-item inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/45 transition hover:bg-white/75 focus:outline-none"
                style={{ color: heroRole.palette.ink }}
              >
                {heroPaused ? (
                  <Play className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={soundOn ? "Mute sound" : "Turn sound on"}
                title={soundOn ? "Mute sound" : "Turn sound on"}
                className="jelly-nav-item inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/45 transition hover:bg-white/75 focus:outline-none"
                style={{ color: heroRole.palette.ink }}
              >
                {soundOn ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          2. 16-ROLE SCULPTED WET-GLASS ARC CAROUSEL (#who)
      ========================================================= */}
      <section
        id="who"
        ref={(el) => {
          sectionsRef.current.who = el;
        }}
        className="relative z-10 flex min-h-[100svh] flex-col items-center justify-center overflow-hidden px-4 py-16 sm:px-8 sm:py-20"
      >
        <div className="mx-auto max-w-[780px] text-center">
          <SplitHeadline
            as="h2"
            text="One agent instead of sixteen."
            className="font-display text-[clamp(2rem,4.6vw,3.5rem)] font-black leading-[1.06] tracking-[-0.03em]"
          />
          <p
            className="mt-2.5 text-sm font-semibold sm:text-base"
            style={{ color: carouselRole.palette.muted }}
          >
            Role {carouselIdx + 1} of {CIALORA_ROLES.length} &middot;{" "}
            {carouselRole.heroTag}
          </p>
        </div>

        {/* Accessible Transparent Hit Targets & Swipe Stage over Canvas 3D Arc */}
        <div
          role="group"
          aria-roledescription="carousel"
          aria-label="Sixteen marketing workflows Cielora can become"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") handleStepCarousel(-1);
            if (e.key === "ArrowRight") handleStepCarousel(1);
          }}
          onPointerDown={(e) => {
            dragStartX.current = e.clientX;
          }}
          onPointerUp={(e) => {
            if (dragStartX.current === null) return;
            const delta = e.clientX - dragStartX.current;
            dragStartX.current = null;
            if (Math.abs(delta) > 34) {
              handleStepCarousel(delta < 0 ? 1 : -1);
            }
          }}
          className="relative mt-4 h-[330px] w-full max-w-[1280px] cursor-grab select-none active:cursor-grabbing sm:h-[380px]"
        >
          <ul className="relative h-full w-full">
            {CIALORA_ROLES.map((role, idx) => {
              let delta = idx - carouselIdx;
              if (delta > len / 2) delta -= len;
              if (delta < -len / 2) delta += len;
              const abs = Math.abs(delta);
              const isVisible = abs <= 2;
              const isCenter = delta === 0;

              const xPx = delta * 260;
              const yArc = abs * abs * 16;

              return (
                <li
                  key={role.id}
                  ref={(el) => {
                    sectionsRef.current.whoItems[idx] = el;
                  }}
                  aria-hidden={!isVisible}
                  style={{
                    transform: `translate3d(calc(-50% + ${xPx}px), calc(-50% + ${yArc}px), 0)`,
                    opacity: isVisible ? 1 : 0,
                    zIndex: 10 - abs,
                    pointerEvents: isVisible ? "auto" : "none",
                  }}
                  className="absolute top-1/2 left-1/2 will-change-transform"
                >
                  <button
                    type="button"
                    tabIndex={isVisible ? 0 : -1}
                    onClick={() => {
                      if (!isCenter) {
                        setCarouselIdx(idx);
                        jellyAudio.playSquish(1.08);
                      }
                    }}
                    aria-label={`Select ${role.name}`}
                    className="h-[220px] w-[200px] cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:h-[290px] sm:w-[270px]"
                  />
                </li>
              );
            })}
          </ul>
        </div>

        {/* Flanking Dark Goo Arrows + Role Summary */}
        <div
          ref={(el) => {
            sectionsRef.current.whoCopy = el;
          }}
          className="mt-4 flex w-full max-w-[760px] flex-col items-center will-change-transform"
        >
          <div className="flex w-full items-center justify-between gap-4 sm:gap-6">
            <button
              type="button"
              onClick={() => handleStepCarousel(-1)}
              aria-label="The one before"
              className="shrink-0 cursor-pointer focus:outline-none"
            >
              <GooSurface
                variant="dark"
                shape="circle"
                interactive
                tintColor={carouselRole.palette.darkPillEdge}
                accentColor={carouselRole.palette.darkPill}
                contentClassName="flex h-12 w-12 items-center justify-center sm:h-14 sm:w-14"
              >
                <ChevronLeft className="h-6 w-6 text-white" />
              </GooSurface>
            </button>

            <p
              key={carouselRole.id}
              className="min-h-[3.5rem] flex-1 text-center text-[15px] font-semibold leading-relaxed sm:text-lg"
              style={{ color: carouselRole.palette.ink }}
            >
              {carouselRole.summary}
            </p>

            <button
              type="button"
              onClick={() => handleStepCarousel(1)}
              aria-label="The next one"
              className="shrink-0 cursor-pointer focus:outline-none"
            >
              <GooSurface
                variant="dark"
                shape="circle"
                interactive
                tintColor={carouselRole.palette.darkPillEdge}
                accentColor={carouselRole.palette.darkPill}
                contentClassName="flex h-12 w-12 items-center justify-center sm:h-14 sm:w-14"
              >
                <ChevronRight className="h-6 w-6 text-white" />
              </GooSurface>
            </button>
          </div>

          <p
            className="mt-5 text-sm font-semibold"
            style={{ color: carouselRole.palette.muted }}
          >
            Swipe to swap, or{" "}
            <button
              type="button"
              onClick={handleTypeOwnJump}
              className="cursor-pointer underline decoration-2 underline-offset-4 hover:opacity-75"
              style={{ color: carouselRole.palette.ink }}
            >
              type your own
            </button>
            .
          </p>
        </div>
      </section>

      {/* =========================================================
          3. DAY-IN-THE-LIFE EDITORIAL SCROLL CHOREOGRAPHY (#day)
      ========================================================= */}
      <section
        id="day"
        ref={(el) => {
          sectionsRef.current.day = el;
        }}
        className="relative z-10 px-4 py-24 sm:px-8"
      >
        <div className="mx-auto max-w-[1140px]">
          <div className="mx-auto max-w-[680px] text-center">
            <SplitHeadline
              as="h2"
              text="It changes with your day."
              className="font-display text-[clamp(2rem,4.5vw,3.4rem)] font-black leading-[1.06] tracking-[-0.03em]"
            />
            <p className="mt-3 text-base font-medium leading-relaxed opacity-80 sm:text-lg">
              Say you run a growing brand. This is how one Tuesday across
              promotions, ads run, reels, and messaging could go.
            </p>
          </div>

          <div className="mt-20 space-y-28 sm:space-y-44 lg:space-y-56">
            {DAY_CHAPTERS.map((chapter, idx) => {
              const alignLeft = chapter.align === "left";
              return (
                <article
                  key={chapter.id}
                  ref={(el) => {
                    sectionsRef.current.dayRows[idx] = el;
                  }}
                  data-stop={chapter.id}
                  className={`flex min-h-[42vh] items-center ${
                    alignLeft ? "justify-start" : "justify-end"
                  }`}
                >
                  <ScrollReveal
                    direction={alignLeft ? "left" : "right"}
                    className="w-full max-w-[460px]"
                  >
                    <GooSurface
                      variant="dark"
                      shape="pill"
                      tintColor={chapter.palette.darkPillEdge}
                      accentColor={chapter.palette.darkPill}
                      className="max-w-full"
                      contentClassName="inline-flex max-w-full items-center gap-2.5 px-4 py-2.5 sm:px-5 sm:py-3"
                    >
                      <BestIcon
                        icon={chapter.icon}
                        className="h-4 w-4 shrink-0"
                        accentA="#FFFFFF"
                        accentB={chapter.palette.jellyRim}
                      />
                      <span className="text-sm font-bold leading-snug text-white sm:text-[15px]">
                        &ldquo;{chapter.prompt}&rdquo;
                      </span>
                    </GooSurface>

                    <h3 className="font-display mt-5 text-[clamp(1.7rem,3vw,2.45rem)] font-black leading-[1.08] tracking-tight">
                      {chapter.heading}
                    </h3>
                    <p className="mt-2.5 text-[15px] font-medium leading-relaxed opacity-85 sm:text-base">
                      {chapter.detail}
                    </p>
                    <p className="mt-3 text-[15px] font-extrabold sm:text-base">
                      {chapter.outcome}
                    </p>
                  </ScrollReveal>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* =========================================================
          4. PINNED MULTI-AGENT MITOSIS SEQUENCE (#team)
      ========================================================= */}
      <section
        id="team"
        ref={(el) => {
          sectionsRef.current.team = el;
        }}
        className="relative z-10 min-h-[280vh] px-4 py-16 sm:px-8"
      >
        <div className="sticky top-24 mx-auto grid min-h-[calc(100svh-7rem)] max-w-[1160px] grid-cols-1 items-center gap-8 lg:grid-cols-12">
          {/* Clean Left Column matching Jellico (prompt thought bubble sits over the blue sphere!) */}
          <div className="lg:col-span-5">
            <SplitHeadline
              as="h2"
              text="Too big for one? It splits."
              className="font-display text-[clamp(2.1rem,4.5vw,3.45rem)] font-black leading-[1.04] tracking-[-0.03em]"
            />

            <ol className="mt-8 space-y-6">
              {[
                {
                  title: "Give it the whole job.",
                  body: "Say it in one line, the way you would to your growth lead.",
                  targetProgress: 0.1,
                },
                {
                  title: "It splits into a team.",
                  body: "Creative, copywriting, automation, and campaigns bud off one jelly and execute in parallel.",
                  targetProgress: 0.56,
                },
                {
                  title: "They melt back into one.",
                  body: "You get one launched campaign and one clean revenue report. Nobody to chase.",
                  targetProgress: 0.9,
                },
              ].map((step, idx) => {
                const isOn = activeMitosisStep === idx;
                return (
                  <li key={step.title}>
                    <button
                      type="button"
                      onClick={() => handleScrollToTeamStep(step.targetProgress, idx)}
                      className="flex w-full cursor-pointer items-start gap-3.5 text-left focus:outline-none"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-4 w-4 shrink-0 rounded-full border border-white/85 transition-all duration-300 ${
                          isOn ? "scale-125" : "scale-95 opacity-45"
                        }`}
                        style={{
                          background: isOn
                            ? "radial-gradient(circle at 30% 30%, #BAE6FD, #0284C7)"
                            : "rgba(148, 163, 184, 0.45)",
                          boxShadow: isOn
                            ? "0 0 14px rgba(14, 165, 233, 0.65)"
                            : "none",
                        }}
                      />
                      <div>
                        <p
                          className={`text-lg font-extrabold tracking-tight transition-opacity sm:text-xl ${
                            isOn ? "opacity-100" : "opacity-55"
                          }`}
                        >
                          {step.title}
                        </p>
                        <div
                          className={`grid transition-all duration-300 ${
                            isOn
                              ? "mt-1 grid-rows-[1fr] opacity-90"
                              : "grid-rows-[0fr] opacity-0"
                          }`}
                        >
                          <p className="overflow-hidden text-sm leading-relaxed">
                            {step.body}
                          </p>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="hidden min-h-[460px] lg:col-span-7 lg:block" />
        </div>
      </section>

      {/* =========================================================
          5. HUMAN-IN-THE-LOOP CONTROL (#boss)
      ========================================================= */}
      <section
        id="boss"
        ref={(el) => {
          sectionsRef.current.boss = el;
        }}
        className="relative z-10 flex min-h-[100svh] items-center px-4 py-24 sm:px-8"
      >
        <div className="mx-auto grid w-full max-w-[1140px] grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="flex flex-col items-center pb-36 lg:col-span-6 lg:pb-44">
            <div
              ref={(el) => {
                sectionsRef.current.bossCard = el;
              }}
              className="w-full max-w-[440px]"
            >
              <GooSurface
                variant="light"
                shape="card"
                className="backdrop-blur-md"
                contentClassName="p-6 text-center sm:p-7"
              >
                {bossStatus === "ask" ? (
                  <>
                    <p className="text-lg font-extrabold leading-snug sm:text-xl">
                      {currentBoss.question}
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleBossChoice("approved")}
                        className="cursor-pointer focus:outline-none"
                      >
                        <GooSurface
                          variant="dark"
                          shape="pill"
                          interactive
                          tintColor={PALETTES.lavender.darkPillEdge}
                          accentColor={PALETTES.lavender.darkPill}
                          contentClassName="px-5 py-2 text-sm font-extrabold text-white"
                        >
                          {currentBoss.yesLabel}
                        </GooSurface>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBossChoice("held")}
                        className="cursor-pointer rounded-full border border-slate-900/15 bg-white/85 px-5 py-2 text-sm font-bold transition-transform hover:scale-[1.03] active:scale-95"
                      >
                        {currentBoss.noLabel}
                      </button>
                    </div>
                  </>
                ) : (
                  <div>
                    <p className="text-base font-bold leading-relaxed sm:text-lg">
                      {bossStatus === "approved"
                        ? currentBoss.approvedReply
                        : currentBoss.heldReply}
                    </p>
                    <button
                      type="button"
                      onClick={handleNextBossAction}
                      className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-950 px-4 py-2 text-xs font-extrabold text-white transition-transform hover:scale-[1.03]"
                    >
                      What else?
                    </button>
                  </div>
                )}
              </GooSurface>
            </div>
          </div>

          <div className="lg:col-span-6">
            <SplitHeadline
              as="h2"
              text="You stay the boss."
              className="font-display text-[clamp(2rem,4.5vw,3.4rem)] font-black leading-[1.06] tracking-[-0.03em]"
            />

            <ul className="mt-8 space-y-6">
              {BOSS_PRINCIPLES.map((item, idx) => (
                <ScrollReveal key={item.title} delay={idx * 80}>
                  <li className="flex items-start gap-4">
                    <span
                      aria-hidden="true"
                      className="relative mt-1 h-7 w-7 shrink-0 rounded-full border border-white/85 shadow-md"
                      style={{
                        background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,0.88), ${item.colorA} 55%, ${item.colorB})`,
                      }}
                    >
                      <span className="absolute left-1.5 top-1 h-1.5 w-1.5 rounded-full bg-white/95" />
                    </span>
                    <div>
                      <h3 className="text-lg font-extrabold tracking-tight sm:text-xl">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed opacity-75 sm:text-[15px]">
                        {item.body}
                      </p>
                    </div>
                  </li>
                </ScrollReveal>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* =========================================================
          6. FAQ ACCORDION (#questions)
      ========================================================= */}
      <section
        id="questions"
        ref={(el) => {
          sectionsRef.current.questions = el;
        }}
        className="relative z-10 px-4 py-24 sm:px-8"
      >
        <div className="mx-auto grid w-full max-w-[1140px] grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="lg:sticky lg:top-28 lg:col-span-5">
            <SplitHeadline
              as="h2"
              text="Fair questions."
              className="font-display text-center text-[clamp(2rem,4.5vw,3.3rem)] font-black leading-[1.06] tracking-[-0.03em] lg:text-left"
            />
          </div>

          <div className="space-y-3.5 lg:col-span-7">
            {CIALORA_FAQS.map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={faq.q}>
                  <GooSurface
                    variant={isOpen ? "light" : "tinted"}
                    shape={isOpen ? "card" : "pill"}
                    jellyColor="#FF721C"
                    tintColor="rgba(255,244,234,0.82)"
                    accentColor="rgba(255,226,198,0.58)"
                    className="backdrop-blur-md"
                    contentClassName="p-0"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => {
                        setOpenFaqIdx(isOpen ? -1 : idx);
                        jellyAudio.playSquish(1.04);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left sm:px-6 sm:py-5"
                    >
                      <span className="text-[15px] font-extrabold tracking-tight sm:text-lg">
                        {faq.q}
                      </span>
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/75 transition-transform duration-300 ${
                          isOpen ? "rotate-45" : ""
                        }`}
                      >
                        <Plus className="h-4 w-4" />
                      </span>
                    </button>

                    <div
                      className={`grid transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isOpen
                          ? "grid-rows-[1fr] opacity-100"
                          : "grid-rows-[0fr] opacity-0"
                      }`}
                    >
                      <div className="overflow-hidden">
                        <p className="px-5 pb-5 text-sm leading-relaxed opacity-80 sm:px-6 sm:text-[15px]">
                          {faq.a}
                        </p>
                      </div>
                    </div>
                  </GooSurface>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* =========================================================
          7. CLOSING CTA & LAUNCH PILL (#get)
      ========================================================= */}
      <section
        id="get"
        ref={(el) => {
          sectionsRef.current.get = el;
        }}
        className="relative z-10 flex min-h-[100svh] flex-col justify-between px-4 pb-16 pt-24 sm:px-8"
      >
        <div className="mx-auto max-w-[820px] text-center">
          <SplitHeadline
            as="h2"
            text="Take Cielora home."
            className="font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black leading-[1.04] tracking-[-0.03em]"
          />
          <p className="mx-auto mt-3.5 max-w-[560px] text-base font-medium leading-relaxed opacity-80 sm:text-lg">
            One isolated workspace for campaigns, viral reels, ads run,
            messaging, automation, and leads. Name your first workflow and
            launch free.
          </p>
        </div>

        <div
          ref={(el) => {
            sectionsRef.current.getSpot = el;
          }}
          className="mx-auto my-2 h-[250px] w-full max-w-[380px] sm:h-[290px]"
        />

        <div className="mx-auto w-full max-w-[680px] text-center">
          <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-xs font-bold opacity-80">
            <span>Launch instantly or contact</span>
            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex cursor-pointer items-center gap-1 underline decoration-2 underline-offset-4 hover:opacity-100"
            >
              {copiedEmail ? (
                <>
                  <Check className="h-3 w-3 text-emerald-700" />
                  <span>Copied hello@cielora.ai</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>hello@cielora.ai</span>
                </>
              )}
            </button>
          </div>

          <form onSubmit={handleClosingLaunch} className="mx-auto w-full min-w-0 max-w-[600px]">
            <GooSurface
              variant="dark"
              shape="pill"
              tintColor={PALETTES.rose.darkPillEdge}
              accentColor={PALETTES.rose.darkPill}
              className="w-full min-w-0"
              contentClassName="flex min-w-0 flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3 sm:py-2 sm:pl-5 sm:pr-2"
            >
              <label
                htmlFor="cta-role-input"
                className="shrink-0 text-center text-sm font-bold text-white/85 sm:text-left"
              >
                Mine should be {ctaArticle}
              </label>
              <input
                id="cta-role-input"
                type="text"
                size={1}
                value={ctaRoleInput}
                onChange={(e) => setCtaRoleInput(e.target.value)}
                placeholder="viral reels, ads run, leads..."
                className="w-full min-w-0 flex-1 bg-transparent text-center text-[15px] font-bold text-white placeholder:text-white/75 focus:outline-none sm:text-left"
              />
              <button
                type="submit"
                className="font-display shrink-0 cursor-pointer rounded-full bg-white px-5 py-2.5 text-sm font-black shadow-sm transition-transform hover:scale-[1.03] active:scale-95"
                style={{ color: PALETTES.rose.darkPill }}
              >
                {isAuthenticated ? "Open Workspace" : "Get Cielora"}
              </button>
            </GooSurface>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs font-bold">
            <Link
              href="/features"
              className="inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/75 px-3.5 py-2 shadow-xs transition-transform hover:scale-[1.03]"
            >
              Explore 6 Suite Modules
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/75 px-3.5 py-2 shadow-xs transition-transform hover:scale-[1.03]"
            >
              Compare Plans
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      <GooFooter palette={activePalette} isAuthenticated={isAuthenticated} />
    </div>
  );
}
