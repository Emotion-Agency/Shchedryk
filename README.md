# Shchedryk

An interactive New Year scene: a snowy Carpathian village at night. A swallow made of light flies from house to house,
wakes the windows and the voices of the Ukrainian carol "Shchedryk", and brings in the New Year.

Plain WebGPU and Web Audio inside a Nuxt 4 page. Built on the Nuxt template of Emotion Agency, version 5.0.0, without
its WebGL part.

## Setup

Node 26.13+ and [pnpm](https://pnpm.io/) 10.

```bash
pnpm install
pnpm dev --port 3010
pnpm build       # production build
pnpm preview     # serve the production build
pnpm generate    # static site
```

For a release set `NUXT_PUBLIC_SITE_URL=https://your-site.com`: canonical and `og:url` need it and are left out without
it. WebGPU works only over `https` or on `localhost`.

Checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

## Controls

| Input | What it does |
| --- | --- |
| Arrow keys or WASD | fly the swallow |
| Space, held | dive and draw light on the snow |
| F | fireworks, after the finale |
| M | sound on or off |
| Mouse | click a house to send the swallow there, hold and drag to draw, wheel to zoom, click the sky for fireworks after the finale |
| Touch | lead the swallow with a finger, the Draw button switches to drawing, pinch to zoom |

If nobody touches anything for 9 seconds, the swallow flies on by itself. On December 31 the page counts down the last
10 seconds and starts the finale at midnight.

`?q=0.7` in the address fixes the resolution scale.

## Project structure

```
app/
├── scene/
│   ├── engine/      # the scene: WebGPU, WGSL, sound
│   └── *.ts         # what starts it and ties it to the page
├── components/
│   └── Scene/       # title, glow of the button, hint, signpost, voices, buttons, countdown
├── composables/     # useShow, useHint, useNewYear, useStillness, useTick
├── lib/             # gsap, the site's one clock, page transition, scroll
├── assets/styles/   # SCSS: helpers (injected everywhere), tokens, reset
└── pages/
eslint-rules/        # the project's own lint rules
```

## Good to know

- The sound is computed in a worker, imported as `audio.js?worker`. As a part of the page's own chunk the worker would
  pull in the whole application and fail.
- The fireworks write the year in Bona Nova, so the family is `global` in `nuxt.config.ts`.
- In development the scene is in `window.shchedryk`: `shchedryk.director.awaken(0)`, `shchedryk.director.midnight()`.

Needs a browser with WebGPU: Chrome or Edge 113+, Safari 26+, Firefox 141+. Without it the page says so.
