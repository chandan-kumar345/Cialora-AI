---
name: ui-animation
description: >-
  Designs and implements smooth, accessible 60fps UI animations, micro-interactions,
  transitions, and gamified feedback (hover/press jelly physics, scroll reveals, tab/modal
  transitions, progress rings, streaks, and celebration bursts). Use when the user asks
  to add, polish, debug, or optimize UI animations, motion, or interactive feedback.
---

# UI Animation Skill

Follow these guidelines whenever adding or refining animations, transitions, or
interactive micro-interactions in this repository.

## 1. Check Existing Motion System First
- Reuse the repository's CSS motion tokens and classes before adding any new animation dependency (no extra runtime library is needed for CSS/spring micro-interactions).
- Read [cielora-motion-tokens.md](./references/cielora-motion-tokens.md) when matching Cielora AI's Bold 3D Candy Jelly feel (`jelly-*`, `goo-navbar-*`, `cubic-bezier(0.22, 1.25–1.4, 0.36, 1)`).
- For landing-page sensory effects, coordinate with existing interactive modules (`src/components/landing/JellyCanvas.tsx`, `src/components/landing/SplitTextReveal.tsx`, `src/components/landing/soundEngine.ts`).

## 2. Performance Rules (60fps)
1. **Animate GPU-composited properties only:** `transform` (`translate3d`, `scale3d`, `rotate`), `opacity`, and `clip-path`. Avoid animating `width`, `height`, `top`, `left`, `margin`, `padding`, or large `box-shadow` spreads.
2. **Use `will-change: transform` sparingly:** Apply only on elements that actively animate on pointer/scroll interaction; never put it on large containers or long lists.
3. **Pointer sheen & tilt effects:** Drive with CSS custom properties (e.g., `--mx`, `--my`, `--sheen-o`) inside `requestAnimationFrame` instead of calling React `setState` on every `mousemove`.
4. **No layout thrashing:** Never read `getBoundingClientRect()` and write styles repeatedly in the same loop.

## 3. Timing & Easing Defaults
- **Micro-interactions (hover, press, icon bounce):** `140–290ms` with spring overshoot `cubic-bezier(0.22, 1.3, 0.36, 1)`.
- **Press feedback (`:active`):** `80ms ease` with subtle squash/stretch (`scale3d(0.94, 1.05, 1)` or `scale3d(0.97, 0.97, 1)`).
- **Tabs, dropdowns, popovers, toasts:** `180–260ms` ease-out.
- **Modals, drawers, page section reveals:** `280–450ms`; stagger sibling cards by `40–70ms` capped under `350ms` total.
- **Ambient loops (floating badges, pulse dots):** `3–5s ease-in-out infinite`, subtle amplitude only.
- **Gamification moments (quest complete, badge unlock, streak milestone, spin/scratch reveal):** `400–700ms` celebratory pop + optional lightweight particle/confetti burst (CSS/canvas, auto-cleaned after completion).

## 4. Accessibility (Mandatory)
- Every new keyframe, loop, parallax, wobble, or slide animation **must** have a `@media (prefers-reduced-motion: reduce)` override that disables movement or reduces it to a gentle opacity fade.
- Never block user clicks or form submission while an animation plays.
- Avoid rapid flashing (`> 3 Hz`).
- Ensure focus-visible states animate identically to hover states where appropriate (`:hover, :focus-visible`).

## 5. Verification Steps
1. Check `src/app/globals.css` or component styles to confirm no duplicate `@keyframes` names and that `prefers-reduced-motion: reduce` covers all new classes.
2. Run `npm run typecheck` after component edits.
3. When verifying visually, check desktop + mobile viewports, verify no clipping behind sticky headers (`z-index` / `top-*`), and confirm zero layout shift (`CLS`) during entrance/hover animations.
