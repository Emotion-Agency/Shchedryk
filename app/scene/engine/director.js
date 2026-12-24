import { v3, clamp, lerp, smoothstep, damp } from './math.js'
import { HUTS, CHURCH, TREE, terrainH } from './world.js'
import { screenRay, pickPoint } from './input.js'
import { STAR } from './beacons.js'
import { pickNext } from './next.js'

const HOUSES = [...HUTS, CHURCH]
const VOICES = HOUSES.map(h => h.voice)
const N = HOUSES.length
const PATIENCE = { flight: 12, calling: 26 }
const rand = (a, b) => a + Math.random() * (b - a)

const inside = (x, z) => {
  const out = Math.max(1, Math.hypot(x / 41, (z + 17) / 47))
  return [x / out, Math.max(-57, (z + 17) / out - 17)]
}

export function createDirector({
  state,
  input,
  flight,
  snow,
  fireworks,
  sky,
  deform,
  church,
  carolers,
  audio,
  treeTop,
  lamps,
  post,
  calm,
  roofs,
}) {
  const S = state
  const lit = new Array(N).fill(0)
  const awake = new Array(N).fill(false)
  const listeners = {}
  let phase = 'title'
  let hold = 0
  let look = 0
  let peek = 0
  let t = 0
  let patience = 0
  let aspect = 16 / 9
  let visitor = 0
  let sceneT = 0
  let salvoAt = []
  let treeLevel = 0
  let finale = 0
  let walkers = 0
  let shake = 0
  let lastBird = null
  let drew = 0
  let musicT = null
  let rest = 0
  let next = -1
  let gaze = 0
  const queue = []
  let K = null
  let kv = [0, 0]
  let goal = null
  const beacons = [...roofs, treeTop].map(pos => ({
    pos: [...pos],
    level: 0,
    flash: 0,
    focus: 0,
  }))
  state.beacons = beacons
  const emit = (name, data) => listeners[name]?.forEach(f => f(data))
  const cam = { eye: [6, 30, 96], at: [0, 9, -30], fov: 40, focus: 60 }
  lamps.forEach((l, i) => {
    S.lights[i] = {
      pos: l.pos,
      radius: l.radius,
      col: i === 7 ? [1.0, 0.6, 0.27] : [1.0, 0.5, 0.17],
      level: 0,
    }
  })
  S.lights[8] = {
    pos: [TREE.x, TREE.y + 5.0, TREE.z + 7.5],
    radius: 32,
    col: [1.0, 0.52, 0.2],
    level: 0,
  }
  S.lights[9] = {
    pos: [0, -50, 0],
    radius: 11,
    col: [1.0, 0.6, 0.26],
    level: 0,
  }
  S.lights[10] = {
    pos: [treeTop[0], treeTop[1], treeTop[2] + 0.8],
    radius: 24,
    col: [1.0, 0.72, 0.36],
    level: 0,
  }

  const D = {
    get phase() {
      return phase
    },
    get awakeCount() {
      return awake.filter(Boolean).length
    },
    awake,
    total: N,
    voices: VOICES,
    on(name, f) {
      ;(listeners[name] ??= []).push(f)
      return D
    },
    setAspect(a) {
      aspect = a
    },
    go(p) {
      phase = p
      t = 0
      patience = 0
      emit('phase', p)
    },
    start() {
      if (phase === 'title') D.go('flight')
    },
    get next() {
      return next < 0
        ? null
        : {
            index: next,
            pos: next === N ? treeTop : v3.add(beacons[next].pos, [0, STAR, 0]),
          }
    },
    awaken(i, quiet = false) {
      if (awake[i]) return
      awake[i] = true
      const h = HOUSES[i]
      const l = S.lights[i]
      if (!quiet) {
        snow.burst(
          [l.pos[0], l.pos[1] + 0.6, l.pos[2]],
          700,
          7,
          [1.0, 0.58, 0.22]
        )
        snow.burst(beacons[i].pos, 1100, 10, [1.0, 0.66, 0.28])
        beacons[i].flash = 1
        audio.awaken(VOICES[i])
        shake = Math.max(shake, 0.15)
      }
      audio.setVoice(VOICES[i], true)
      if (D.awakeCount === 4) sky.shoot()
      emit('awake', { index: i, count: D.awakeCount, total: N, name: h.voice })
      if (D.awakeCount === N) {
        D.go('calling')
      }
    },
    midnight() {
      queue.length = 0
      for (let i = 0; i < N; i++) D.awaken(i, true)
      if (phase === 'finale') {
        fireworks.write(String(D.year), {
          center: [0, 47, -78],
          width: 58,
          hold: 8,
          palette: 'gold',
        })
        fireworks.salvo('finale')
      } else if (phase !== 'perch') D.perch()
    },
    perch() {
      const y = new Date()
      D.year =
        y.getMonth() === 0 && y.getDate() < 20
          ? y.getFullYear()
          : y.getFullYear() + 1
      D.go('perch')
      flight.perch(S, treeTop)
      fireworks.prepare?.(String(D.year))
    },
    fire() {
      if (phase !== 'free') return
      look = 3.5
      D.launchAt(0.2 + Math.random() * 0.6, 0.12 + Math.random() * 0.2)
    },
    launchAt(x, y) {
      const d = screenRay(S, aspect, x, y)
      const k = (rand(-98, -76) - S.eye[2]) / Math.min(d[2], -0.15)
      const p = v3.mad(S.eye, d, k)
      const kinds = [
        'peony',
        'willow',
        'crackle',
        'ring',
        'star',
        'wheat',
        'peony',
      ]
      const pal = ['gold', 'carmine', 'ice', 'warm', 'gold', 'emerald']
      fireworks.launch({
        x: clamp(p[0], -85, 85),
        y: clamp(p[1], 30, 95),
        z: p[2],
        kind: kinds[(Math.random() * kinds.length) | 0],
        palette: pal[(Math.random() * pal.length) | 0],
        power: rand(0.85, 1.2),
      })
    },
    update(dt) {
      t += dt
      patience = input.away ? 0 : patience + dt
      sceneT += dt
      S.time += dt
      S.dt = dt
      S.frame++
      input.update(dt)
      const byKeys = input.source === 'keys'
      const [right, back] = input.steer()
      const B = S.bird
      const idle = performance.now() - input.lastMove > 9000 || !input.active
      let target
      let high = false
      const drawing =
        input.drawing &&
        (phase === 'flight' || phase === 'calling' || phase === 'free')
      if (phase === 'title') {
        const a = sceneT * 0.42
        target = [
          Math.sin(a) * 15 - 1,
          7.5 + Math.sin(a * 1.7) * 2.2,
          9 + Math.sin(a * 2) * 7,
        ]
      } else if (phase === 'perch' || phase === 'finale') target = treeTop
      else if (idle && phase === 'flight' && patience > PATIENCE.flight) {
        const h =
          HOUSES[
            next >= 0 && next < N ? next : Math.max(0, awake.indexOf(false))
          ]
        const a = sceneT * 0.9
        target = [
          h.x + Math.sin(a) * 2.5,
          h.y + (h === CHURCH ? 15 : 8.5),
          h.z + 4 + Math.cos(a) * 2.5,
        ]
      } else if (idle) {
        const a = sceneT * 0.5
        target = [
          Math.sin(a) * 17,
          6 + terrainH(Math.sin(a) * 17, 0) + Math.sin(a * 1.3) * 1.5,
          1 + Math.sin(a * 2) * 9,
        ]
      } else if (byKeys) {
        if (right || back || drawing) goal = null
        if (goal) {
          target = goal
          K = null
        } else {
          if (!K) {
            K = [B.pos[0], B.pos[2]]
            kv = [B.vel[0], B.vel[2]]
          }
          const fast = drawing ? 10 : 14.5
          kv = [
            damp(kv[0], right * fast, right ? 7 : 4.5, dt),
            damp(kv[1], back * fast * 1.2, back ? 7 : 4.5, dt),
          ]
          K = inside(K[0] + kv[0] * dt, K[1] + kv[1] * dt)
          const ox = K[0] - B.pos[0]
          const oz = K[1] - B.pos[2]
          const far = Math.hypot(ox, oz)
          if (far > 8)
            K = [B.pos[0] + (ox * 8) / far, B.pos[2] + (oz * 8) / far]
          target = [
            K[0],
            Math.max(0, terrainH(K[0], K[1])) + (drawing ? 0.15 : 4.2),
            K[1],
          ]
          if (
            phase === 'calling' &&
            !drawing &&
            Math.hypot(K[0] - TREE.x, K[1] - TREE.z) < 11
          )
            target = treeTop
        }
      } else {
        const dir = screenRay(S, aspect, input.x, input.y)
        const hit = pickPoint(S.eye, dir, drawing ? 0.15 : 4.2)
        target = hit.p
        const gap = v3.len(v3.sub(target, S.eye))
        if (!drawing && gap < 24)
          target = pickPoint(
            S.eye,
            dir,
            lerp(1.5, 4.2, smoothstep(9, 24, gap))
          ).p
        if (drawing && !hit.ground) {
          target = pickPoint(S.eye, dir, 4.2).p
          high = true
        }
        if (!drawing) {
          let best = 1
          const pull = (p, r, to) => {
            const a = v3.sub(p, S.eye)
            const q = v3.mad(S.eye, dir, v3.dot(a, dir))
            const k = v3.len(v3.sub(p, q)) / r
            if (k < best) {
              best = k
              target = to ?? q
            }
          }
          if (phase === 'flight')
            HOUSES.forEach((h, i) => {
              if (!awake[i] && !queue.includes(i))
                pull([h.x, h.y + (i === 7 ? 6 : 2.6), h.z], i === 7 ? 8 : 4.6)
            })
          if (phase === 'calling') {
            pull(treeTop, 5, treeTop)
            pull([treeTop[0], treeTop[1] - 3, treeTop[2]], 3.5, treeTop)
          }
        }
      }
      if (
        !byKeys ||
        idle ||
        phase === 'title' ||
        phase === 'perch' ||
        phase === 'finale'
      )
        K = null
      B.press = damp(B.press, drawing && !high ? 1 : 0, drawing ? 12 : 6, dt)
      if (phase !== 'perch' && phase !== 'finale') flight.update(S, target, dt)
      else flight.update(S, treeTop, dt)
      const g = Math.max(0, terrainH(B.pos[0], B.pos[2]))
      const low = B.pos[1] - g
      if (B.press > 0.5 && low < 2.2) {
        const p = [B.pos[0], B.pos[2]]
        if (
          lastBird &&
          Math.hypot(p[0] - lastBird[0], p[1] - lastBird[1]) < 9
        ) {
          deform.stamp(lastBird, p, { heat: 1, depth: 0.24, radius: 0.46 })
          drew += Math.hypot(p[0] - lastBird[0], p[1] - lastBird[1])
          if (drew > 14) {
            drew = -1e9
            emit('drew')
          }
        }
        lastBird = p
      } else lastBird = null
      if (phase === 'flight')
        for (let i = 0; i < N; i++) {
          const h = HOUSES[i]
          const r = i === 7 ? 9.5 : 7.4
          const l = S.lights[i].pos
          if (
            !awake[i] &&
            !queue.includes(i) &&
            (idle ? patience > PATIENCE.flight : t > 1.5) &&
            (Math.hypot(B.pos[0] - h.x, B.pos[2] - h.z) < r ||
              Math.hypot(B.pos[0] - l[0], B.pos[2] - l[2]) < 4) &&
            B.pos[1] - h.y < (i === 7 ? 24 : 13)
          )
            queue.push(i)
        }
      rest -= dt
      if (!idle) rest = Math.min(rest, 1.5)
      if (queue.length && rest <= 0) {
        D.awaken(queue.shift())
        rest = idle ? 6 : 1.5
      }
      if (phase === 'calling') {
        const d = Math.hypot(
          B.pos[0] - treeTop[0],
          (B.pos[1] - treeTop[1]) * 0.7,
          B.pos[2] - treeTop[2]
        )
        if ((t > 2.5 && d < 5.5) || patience > PATIENCE.calling) D.perch()
      }
      if (phase === 'perch' && ((flight.landed && t > 1.2) || t > 7)) {
        D.go('finale')
        const r = audio.finale() ?? {}
        const hit = clamp(r.hitAt ?? 6, 3, 12)
        emit('finale', { hit })
        musicT = audio.running ? audio.beat().t : null
        salvoAt = [
          [hit - 1.6, () => fireworks.salvo('opening')],
          [hit + 5.5, () => fireworks.salvo('fan')],
          [
            hit + 10.5,
            () =>
              fireworks.write(String(D.year), {
                center: [0, 47, -78],
                width: 58,
                hold: 8,
                palette: 'gold',
              }),
          ],
          [hit + 14, () => fireworks.salvo('crown')],
          [hit + 21, () => fireworks.salvo('finale')],
          [
            hit + 44,
            () => {
              D.go('free')
              flight.leave()
            },
          ],
        ]
      }
      const ft = musicT !== null && audio.running ? audio.beat().t - musicT : t
      while (
        salvoAt.length &&
        phase === 'finale' &&
        Math.max(ft, t - 4) > salvoAt[0][0]
      )
        salvoAt.shift()[1]()
      if (input.tap) {
        const { x, y, mouse } = input.tap
        input.tap = null
        if (phase === 'free' && y < 0.42) {
          D.launchAt(x, y)
          hold = 2.4
        } else if (mouse && /flight|calling|free/.test(phase)) {
          const dir = screenRay(S, aspect, x, y)
          let best = 1
          const g = pickPoint(S.eye, dir, 4.2).p
          const [gx, gz] = inside(g[0], g[2])
          goal = [gx, Math.max(0, terrainH(gx, gz)) + 4.2, gz]
          input.active = true
          input.lastMove = performance.now()
          const near = (p, r, to) => {
            const a = v3.sub(p, S.eye)
            const k = v3.len(v3.sub(p, v3.mad(S.eye, dir, v3.dot(a, dir)))) / r
            if (k < best) {
              best = k
              goal = to
            }
          }
          if (phase === 'flight')
            HOUSES.forEach((h, i) => {
              if (!awake[i]) {
                near([h.x, h.y + 3, h.z], i === 7 ? 11 : 8, [
                  h.x,
                  h.y + (i === 7 ? 13 : 8.5),
                  h.z + (i === 7 ? 6 : 0),
                ])
                near(v3.add(beacons[i].pos, [0, STAR, 0]), 6, [
                  h.x,
                  h.y + (i === 7 ? 13 : 8.5),
                  h.z + (i === 7 ? 6 : 0),
                ])
              }
            })
          if (phase === 'calling')
            near([TREE.x, TREE.y + 9, TREE.z], 9, treeTop)
        }
      }
      if (phase === 'flight') {
        next =
          t < 1.2
            ? -1
            : pickNext({
                now: next,
                count: N,
                isAwake: i => awake[i],
                isTouched: i => queue.includes(i),
                metresTo: i =>
                  (i === 7 ? 6 : 0) +
                  Math.hypot(B.pos[0] - HOUSES[i].x, B.pos[2] - HOUSES[i].z),
              })
      } else next = phase === 'calling' && t > 1 ? N : -1
      beacons.forEach((b, i) => {
        const on =
          i === N
            ? phase === 'calling' && t > 1
            : phase === 'flight' &&
              !awake[i] &&
              !queue.includes(i) &&
              t > 1 + i * 0.22
        b.level = damp(b.level, on ? 1 : 0, on ? 2 : 5, dt)
        b.focus = damp(b.focus, i === next ? 1 : 0, 3, dt)
        b.flash = Math.max(0, b.flash - dt * 0.75) * Math.exp(-dt * 0.9)
      })
      peek = damp(peek, next === 6 && D.awakeCount > 3 ? 1 : 0, 0.8, dt)
      for (let i = 0; i < N; i++) {
        lit[i] = awake[i]
          ? Math.min(1, lit[i] + dt / 1.5)
          : Math.max(0, lit[i] - dt / 1.8)
        S.lights[i].level =
          smoothstep(0, 1, lit[i]) *
          (1 + 0.8 * beacons[i].flash) *
          (0.95 +
            0.05 * Math.sin(S.time * 7 + i * 2.1) * Math.sin(S.time * 3.1 + i))
        if (!awake[i])
          S.lights[i].level = Math.max(
            S.lights[i].level,
            beacons[i].level *
              (0.04 + 0.1 * beacons[i].focus) *
              (1 +
                0.28 *
                  Math.sin(S.time * 9 + i) *
                  Math.sin(S.time * 3.7 + i * 2))
          )
      }
      const tree = phase === 'finale' || phase === 'free'
      treeLevel = tree
        ? Math.min(1, treeLevel + dt / 6.5)
        : Math.max(0, treeLevel - dt / 2.5)
      S.lights[8].level = treeLevel
      const call =
        phase === 'calling'
          ? smoothstep(1.5, 4, t) * (1.3 + 0.7 * Math.sin(S.time * 2.4))
          : 0
      S.lights[10].level = damp(
        S.lights[10].level,
        phase === 'finale' || phase === 'perch'
          ? 0.9
          : phase === 'free'
            ? 0.55
            : call,
        2.5,
        dt
      )
      finale = damp(
        finale,
        phase === 'finale' ? 1 : phase === 'free' ? 0.55 : 0,
        0.5,
        dt
      )
      visitor = damp(visitor, D.awakeCount / N, 1.2, dt)
      S.story = [
        visitor,
        finale,
        phase === 'title' ? 0 : smoothstep(0, 5, phase === 'flight' ? t : 9),
        S.lights[10].level,
      ]
      S.stars = 0.15 + 0.6 * visitor + 0.25 * finale
      S.snowfall = lerp(0.62, 0.42, finale) + 0.12 * Math.sin(S.time * 0.07)
      const gust = Math.sin(S.time * 0.13) + 0.6 * Math.sin(S.time * 0.31 + 1)
      S.wind = [0.75 + 0.45 * gust, 0, 0.28 + 0.2 * Math.sin(S.time * 0.19)]
      B.level = damp(B.level, phase === 'finale' ? 1.25 : 1, 2, dt)
      walkers = damp(walkers, visitor > 0.48 ? 1 : 0, 0.6, dt)
      carolers.update(S, dt, walkers)
      const cp = carolers.pos()
      S.lights[9].pos = cp
      S.lights[9].level = walkers * 0.62
      if (carolers.steps)
        for (const s of carolers.steps())
          deform.stamp(s, s, { radius: 0.2, depth: 0.14, rim: 0.03 })
      const swing = damp(
        church.amount ?? 0,
        awake[7] ? (phase === 'finale' ? 1 : 0.45) : 0,
        1,
        dt
      )
      if (swing) church.swing(S, swing)
      D.camera(dt, idle)
      const sp = clamp(v3.len(B.vel) / 24)
      audio.bird(
        sp * (phase === 'finale' ? 0 : 1),
        B.press,
        clamp((B.pos[0] - S.eye[0]) / 45, -1, 1)
      )
    },
    camera(dt, idle) {
      const b = S.bird.pos
      const B = [34 * Math.tanh(b[0] / 34), b[1], b[2]]
      const sway = calm ? 0.25 : 1
      let eye
      let at
      let fov
      let rate = 1.1
      if (phase === 'title') {
        const a = sceneT * 0.05
        eye = [Math.sin(a) * 4, 11 + Math.sin(a * 1.3) * 1.5, 61]
        at = [0, 18, -26]
        fov = 40
        rate = 0.9
      } else if (phase === 'finale' || phase === 'perch') {
        const k = smoothstep(3, 15, phase === 'finale' ? t : 0)
        const a = Math.sin(sceneT * 0.06) * 6
        eye = [lerp(7, a, k), lerp(9.5, 6.4, k), lerp(28, 58, k)]
        at = [lerp(TREE.x, 0, k), lerp(TREE.y + 9, 23, k), lerp(TREE.z, -46, k)]
        fov = lerp(40, 50, k)
        rate = 0.75
      } else {
        const deep = clamp((20 - B[2]) / 75)
        const z = lerp(54, 34, deep) - input.zoom * 17
        gaze = damp(
          gaze,
          phase !== 'free'
            ? 0
            : input.source === 'point' && !idle
              ? smoothstep(0.45, 0.1, input.y)
              : look > 0
                ? 1
                : 0.35,
          1.5,
          dt
        )
        const sky = gaze
        eye = [
          lerp(B[0] * 0.36, 12 + B[0] * 0.08, peek),
          lerp(10.6, 12.8, deep) - input.zoom * 2.2,
          z,
        ]
        at = [
          B[0] * 0.62 + (K ? kv[0] * 0.3 : 0),
          lerp(6.8, 9.8, deep) + B[1] * 0.12 + sky * 13,
          lerp(-9, -31, deep),
        ]
        fov = lerp(37, 34, input.zoom) + sky * 8
        if (phase === 'calling') {
          eye[0] = lerp(eye[0], TREE.x, 0.35)
          at[0] = lerp(at[0], TREE.x, 0.55)
        }
        if (phase === 'flight') rate = lerp(0.45, 1.15, smoothstep(0, 6, t))
        if (K) rate = Math.max(rate, 1.7)
        hold = Math.max(0, hold - dt)
        look = Math.max(0, look - dt)
        rate *=
          (1 - (input.source === 'point' ? 1 : 0.45) * S.bird.press) *
          (1 - clamp(hold * 2))
      }
      cam.eye = cam.eye.map((v, i) => damp(v, eye[i], rate, dt))
      cam.at = cam.at.map((v, i) => damp(v, at[i], rate * 1.15, dt))
      cam.fov = damp(cam.fov, fov, rate, dt)
      shake = damp(shake, 0, 3.5, dt)
      const T = S.time
      const n = (a, b) =>
        Math.sin(T * a + b) * 0.6 + Math.sin(T * a * 2.3 + b * 3) * 0.4
      S.eye = [
        cam.eye[0] + n(0.31, 0) * 0.16 * sway,
        cam.eye[1] + n(0.27, 2) * 0.12 * sway,
        cam.eye[2],
      ]
      S.target = [
        cam.at[0] +
          n(0.23, 4) * 0.14 * sway +
          rand(-1, 1) * shake * sway * 0.12,
        cam.at[1] + n(0.29, 5) * 0.1 * sway,
        cam.at[2],
      ]
      S.roll = n(0.17, 1) * 0.004 * sway
      const base = (cam.fov * Math.PI) / 180
      const minH = (44 * Math.PI) / 180
      S.fov =
        aspect < 1.25
          ? Math.min(
              1.25,
              2 *
                Math.atan(
                  Math.max(Math.tan(base / 2), Math.tan(minH / 2) / aspect)
                )
            )
          : base
      const fd = v3.len(
        v3.sub(phase === 'finale' ? treeTop : S.bird.pos, S.eye)
      )
      cam.focus = damp(cam.focus, fd, 2.2, dt)
      post.focus = cam.focus
    },
    reset() {
      awake.fill(false)
      VOICES.forEach(v => audio.setVoice(v, false))
      salvoAt = []
      queue.length = 0
      goal = null
      flight.leave()
      D.go('flight')
    },
  }
  return D
}
