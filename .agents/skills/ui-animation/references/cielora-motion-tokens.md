# Cielora AI Motion Tokens & Existing Primitives

Reference for existing motion definitions in `src/app/globals.css` and landing modules.

## Keyframes & Easing Curves (`src/app/globals.css`)
| Effect | Curve / Timing | Use Case |
| --- | --- | --- |
| `jellyPillPop` | `280–290ms cubic-bezier(0.22, 1.3, 0.36, 1)` | Pills, nav items, primary CTAs on hover/focus |
| `jellyHeaderSquish` | `300ms cubic-bezier(0.22, 1.25, 0.36, 1)` | Navbar / container squish feedback |
| `jellyCharWobble` | `280ms cubic-bezier(0.22, 1.25, 0.36, 1)` | Primary hovered character wobble |
| `jellyCharRipple` | `220ms cubic-bezier(0.22, 1.2, 0.36, 1)` | Adjacent character ripple |
| `jellyFloat` | `4.2s ease-in-out infinite` | Ambient floating visual elements |
| Active press | `80ms ease` → `scale3d(0.94, 1.05, 1)` | Tactile button/pill press feedback |
| Sheen opacity | `180ms ease` via `--hdr-sheen-o` | Pointer-tracking radial highlight |

## Reusable Utility Classes
- `.animate-jelly-float` — subtle vertical floating loop.
- `.jelly-hover-char` — pair with `data-jelly-state="hit" | "ripple"`.
- `.jelly-nav-item` / `.jelly-cta-pill` — ready-made pop hover + squash `:active`.
- `.jelly-pill` / `.jelly-pill-active` — glossy pill button with `160ms cubic-bezier(0.22, 1.4, 0.36, 1)` hover lift.
- `.goo-navbar-shell` / `.goo-navbar-sheen` — CSS-variable-driven pointer follow and sheen.
- `.jelly-studio-canvas`, `.jelly-surface`, `.jelly-card-violet`, `.jelly-card-mint`, `.jelly-card-rose`, `.jelly-card-sky`, `.jelly-card-amber` — glossy card surfaces for app studios.

## Interactive Landing Modules (`src/components/landing/`)
- `JellyCanvas.tsx` / `jellyWebGLRenderer.ts` / `jellyRenderer.ts` — WebGL/canvas 3D jelly physics.
- `SplitTextReveal.tsx` — letter-by-letter reveal and hover interaction.
- `soundEngine.ts` — optional tactile audio cues (respect user gesture & mute state).

## Reduced Motion Pattern
Always mirror new animations inside:
```css
@media (prefers-reduced-motion: reduce) {
  .your-animated-class {
    animation: none;
    transition: none;
    transform: none;
  }
}
```
