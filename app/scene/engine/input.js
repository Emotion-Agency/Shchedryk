import { v3, clamp } from './math.js'
import { terrainH } from './world.js'

const LEFT = ['ArrowLeft', 'KeyA']
const RIGHT = ['ArrowRight', 'KeyD']
const UP = ['ArrowUp', 'KeyW']
const DOWN = ['ArrowDown', 'KeyS']
const STEER = new Set([...LEFT, ...RIGHT, ...UP, ...DOWN])

export function createInput(el, { signal } = {}) {
  const I = {
    x: 0.5,
    y: 0.45,
    source: 'keys',
    active: false,
    away: false,
    press: false,
    tap: null,
    zoom: 0,
    keys: new Set(),
    touchDraw: false,
    lastMove: -1e9,
  }
  const at = e => {
    const r = el.getBoundingClientRect()
    I.x = clamp((e.clientX - r.left) / r.width)
    I.y = clamp((e.clientY - r.top) / r.height)
  }
  const lead = () => {
    I.source = 'point'
    I.active = true
    I.lastMove = performance.now()
  }
  let down = null
  let pinch = 0
  const touches = new Map()
  const isTouch = e => e.pointerType === 'touch'
  el.addEventListener('pointerdown', e => {
    try {
      el.setPointerCapture(e.pointerId)
    } catch {}
    if (!touches.size) at(e)
    down = {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      mouse: !isTouch(e) && e.button === 0,
    }
    if (isTouch(e)) {
      lead()
      touches.set(e.pointerId, e)
      if (touches.size === 2) {
        const [a, b] = [...touches.values()]
        pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      }
      I.press = I.touchDraw && touches.size === 1
    }
  })
  el.addEventListener('pointermove', e => {
    if (isTouch(e) && touches.has(e.pointerId)) {
      touches.set(e.pointerId, e)
      if (touches.size === 2) {
        const [a, b] = [...touches.values()]
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        I.zoom = clamp(I.zoom + (d - pinch) * 0.004)
        pinch = d
        I.press = false
        return
      }
    }
    at(e)
    if (isTouch(e)) lead()
    else if (down?.mouse) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) I.press = true
      if (I.press) lead()
    }
  })
  const up = e => {
    touches.delete(e.pointerId)
    const quick =
      down &&
      !I.press &&
      e.type === 'pointerup' &&
      performance.now() - down.t < 350 &&
      Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10
    if (
      quick ||
      (down &&
        isTouch(e) &&
        e.type === 'pointerup' &&
        performance.now() - down.t < 260)
    )
      I.tap = { x: I.x, y: I.y, mouse: down.mouse }
    if (down?.mouse) I.source = 'keys'
    I.press = false
    down = null
  }
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('contextmenu', e => e.preventDefault())
  el.addEventListener(
    'wheel',
    e => {
      e.preventDefault()
      I.zoom = clamp(I.zoom - e.deltaY * (e.ctrlKey ? 0.012 : 0.0011))
    },
    { passive: false }
  )
  addEventListener(
    'keydown',
    e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target.closest?.('button,a,input')) {
        if (e.code === 'Space' || e.code === 'Enter') return
      }
      I.keys.add(e.code)
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault()
    },
    { signal }
  )
  addEventListener(
    'keyup',
    e => {
      if (e.metaKey || e.key === 'Meta') I.keys.clear()
      else I.keys.delete(e.code)
    },
    { signal }
  )
  addEventListener(
    'blur',
    () => {
      I.keys.clear()
      I.press = false
    },
    { signal }
  )
  const any = l => (l.some(k => I.keys.has(k)) ? 1 : 0)
  I.steer = () => {
    const h = any(RIGHT) - any(LEFT)
    const v = any(DOWN) - any(UP)
    const l = Math.hypot(h, v) || 1
    return [h / l, v / l]
  }
  I.update = () => {
    if (down?.mouse && !I.press && performance.now() - down.t > 350)
      I.press = true
    if (I.press && down?.mouse) lead()
    for (const k of I.keys)
      if (STEER.has(k) || k === 'Space') {
        I.source = 'keys'
        I.active = true
        I.lastMove = performance.now()
        break
      }
  }
  Object.defineProperty(I, 'drawing', {
    get: () => I.press || I.keys.has('Space'),
  })
  return I
}

export function screenRay(state, aspect, x, y) {
  const f = v3.norm(v3.sub(state.target, state.eye))
  const r = v3.norm(v3.cross(f, [0, 1, 0]))
  const u = v3.cross(r, f)
  const t = Math.tan(state.fov / 2)
  return v3.norm(
    v3.add(
      f,
      v3.add(v3.mul(r, (x * 2 - 1) * t * aspect), v3.mul(u, (1 - y * 2) * t))
    )
  )
}

export function pickPoint(eye, dir, lift, farZ = -56) {
  const curtain = dir[2] < -0.05 ? (farZ - eye[2]) / dir[2] : 90
  const ground = p => Math.max(0, terrainH(p[0], p[2])) + lift
  let a = 4
  let b = 4
  let hit = false
  for (let t = 6; t < curtain; t += 1.5) {
    b = t
    const p = v3.mad(eye, dir, t)
    if (p[1] < ground(p)) {
      hit = true
      break
    }
    a = t
  }
  if (!hit) {
    const p = v3.mad(eye, dir, Math.min(curtain, 105))
    return { p, ground: false }
  }
  for (let i = 0; i < 9; i++) {
    const m = (a + b) / 2
    const p = v3.mad(eye, dir, m)
    p[1] < ground(p) ? (b = m) : (a = m)
  }
  return { p: v3.mad(eye, dir, b), ground: true }
}
