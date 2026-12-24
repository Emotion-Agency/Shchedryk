# Shchedryk

An interactive New Year scene, live at [shchedryk.emotion-agency.com](https://shchedryk.emotion-agency.com).

The world knows this Ukrainian carol as Carol of the Bells. Tonight its village has fallen asleep before midnight. Fly
the swallow from house to house, wake the lights and the voices, and bring in the New Year.

## The story

Shchedryi Vechir, or Generous Eve, is the last evening of the old year in Ukraine. It falls on December 31, or on
January 13 if you keep the old calendar. People go from house to house and sing shchedrivky, songs that wish the family
a good year.

"Shchedryk" is one of those songs. A swallow flies up to a house and calls the owner out to see how rich the coming year
will be. The words are thought to be much older than the melody we know, from the times when the new year began in
spring, which would explain what a swallow is doing there in the middle of winter.

Mykola Leontovych arranged the song for a choir, and it was first sung in Kyiv in December 1916. On October 5, 1922 the
Ukrainian National Chorus performed it at Carnegie Hall in New York. Peter Wilhousky, an American conductor of Ukrainian
descent, published his English words in 1936. He wrote about bells instead of the swallow, and that is where the other
name comes from.

This scene goes back to the swallow. Seven houses and a church in a snowy Carpathian village each keep one voice of the
carol, and the voice joins in when the windows light up. Once all eight are awake, the swallow flies to the great tree
and the New Year begins.

## How it is made

Plain WebGPU and Web Audio inside a Nuxt 4 page. The page is built on Emotion Agency's Nuxt template, version 5.0.0,
without its WebGL part.

## Setup

Node 26.13+ and [pnpm](https://pnpm.io/) 10.

```bash
pnpm install
pnpm dev --port 3010
pnpm build       # production build
pnpm preview     # serve the production build
pnpm generate    # static site
```

WebGPU works only over `https` or on `localhost`. To open the scene on a phone in the same network:

```bash
pnpm dev --port 3010 --host 0.0.0.0 --https
```

The canonical link and `og:url` use the live address from `nuxt.config.ts`. To deploy somewhere else, set
`NUXT_PUBLIC_SITE_URL`.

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

If nobody touches anything for a while, the swallow flies on by itself, but it waits for you if you switch to another tab
or window. On December 31 the page counts down the last 10 seconds and starts the finale at midnight.

`?q=0.7` in the address fixes the resolution scale.

## Project structure

```
app/
├── scene/
│   ├── engine/      # the scene: WebGPU, WGSL, sound
│   └── *.ts         # what starts it and ties it to the page
├── components/
│   └── Scene/       # title, glow of the button, hint, signpost, voices, buttons, countdown
├── composables/     # useShow, useHint, useNewYear, usePresence, useStillness, useTick
├── lib/             # gsap, the site's one clock, page transition, scroll
├── assets/styles/   # SCSS: helpers (injected everywhere), tokens, reset
└── pages/
eslint-rules/        # the project's own lint rules
```

## Good to know

- The sound is computed in a worker, imported as `audio.js?worker`. If the worker shared a chunk with the page, it would
  pull in the whole application and fail.
- The fireworks write the year in Bona Nova, so the family is `global` in `nuxt.config.ts`.
- In development the scene is in `window.shchedryk`: `shchedryk.director.awaken(0)`, `shchedryk.director.midnight()`.

You need a browser with WebGPU: Chrome or Edge 113+, Safari 26+ or Firefox 141+. In any other browser the page tells you
so.
