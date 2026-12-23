import { FRAME_BYTES } from './wgsl/common.js'
import { invM, mulM, ident, perspRevZ, lookAt } from './math.js'
import { MOON_DIR } from './world.js'

export function newState() {
  return {
    time: 0,
    dt: 1 / 60,
    frame: 0,
    near: 0.2,
    fov: (36 * Math.PI) / 180,
    eye: [0, 11, 56],
    target: [0, 5, -14],
    roll: 0,
    moonDir: MOON_DIR,
    moonCol: [0.15, 0.225, 0.38],
    ambSky: [0.0135, 0.027, 0.058],
    ambGround: [0.007, 0.012, 0.023],
    snowfall: 0.6,
    fogDensity: 0.0014,
    stars: 0.3,
    beacons: [],
    exposure: 1.0,
    bird: {
      pos: [-2, 9, 6],
      vel: [0, 0, 0],
      col: [1.0, 0.56, 0.2],
      level: 1,
      radius: 46,
      press: 0,
    },
    wind: [0.9, 0, 0.35],
    story: [0, 0, 1, 0],
    lights: Array.from({ length: 12 }, () => ({
      pos: [0, -99, 0],
      radius: 1,
      col: [0, 0, 0],
      level: 0,
    })),
    flashes: Array.from({ length: 4 }, () => ({
      pos: [0, 200, 0],
      radius: 1,
      col: [0, 0, 0],
      level: 0,
    })),
  }
}

export class FrameUniforms {
  constructor(device) {
    this.f = new Float32Array(FRAME_BYTES / 4)
    this.prev = ident()
    this.buffer = device.createBuffer({
      size: FRAME_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    this.device = device
  }
  write(s, w, h, { mirror = false, moonProj = ident(), clipY = -1e6 } = {}) {
    const f = this.f
    let view = lookAt(s.eye, s.target, [Math.sin(s.roll), Math.cos(s.roll), 0])
    let eye = s.eye
    const proj = perspRevZ(s.fov, w / h, s.near)
    if (s.jitter && !mirror) {
      proj[8] += (s.jitter[0] * 2) / w
      proj[9] += (s.jitter[1] * 2) / h
    }
    const right = [view[0], view[4], view[8]]
    const up = [view[1], view[5], view[9]]
    if (mirror) {
      const R = ident()
      R[5] = -1
      view = mulM(view, R)
      eye = [eye[0], -eye[1], eye[2]]
      right[1] *= -1
      up[1] *= -1
    }
    const vp = mulM(proj, view)
    f.set(vp, 0)
    f.set(invM(vp), 16)
    f.set(this.prev, 32)
    f.set(view, 48)
    f.set(moonProj, 64)
    this.prev = vp
    this.view = view
    this.vp = vp
    let o = 80
    const v = (a, b) => {
      f[o] = a[0]
      f[o + 1] = a[1]
      f[o + 2] = a[2]
      f[o + 3] = b
      o += 4
    }
    v(eye, s.time)
    v(right, s.dt)
    v(up, s.frame)
    f.set([w, h, s.near, mirror ? 1 : 0], o)
    o += 4
    v(s.moonDir, clipY)
    v(s.moonCol, s.snowfall)
    v(s.ambSky, s.fogDensity)
    v(s.ambGround, s.stars)
    const b = s.bird
    v(b.pos, b.radius)
    v(b.col, b.level)
    v(b.vel, b.press)
    v(s.wind, s.exposure)
    f.set(s.story, o)
    o += 4
    for (const l of s.lights) {
      v(l.pos, l.radius)
      v(l.col, l.level)
    }
    for (const l of s.flashes) {
      v(l.pos, l.radius)
      v(l.col, l.level)
    }
    this.device.queue.writeBuffer(this.buffer, 0, f)
  }
}
