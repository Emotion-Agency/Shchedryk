import { BLEND } from './gpu.js'

const MAX = 9
export const STAR = 3.6

const WGSL = `
struct Beacon {
  pos: vec3f,
  level: f32,
  flash: f32,
  focus: f32,
  seed: f32,
  pad: f32
};

@group(1) @binding(0) var<uniform> U: array<Beacon, ${MAX}>;

struct O {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) k: vec4f
};

fn corner(i: u32) -> vec2f {
  return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0;
}

fn hidden() -> O {
  var o: O;
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  return o;
}

@vertex fn shaftV(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> O {
  let b = U[n];
  if (b.level + b.flash < 0.004) {
    return hidden();
  }
  var o: O;
  let q = corner(i);
  let to = F.camPos - b.pos;
  let side = normalize(vec3f(to.z, 0.0, -to.x));
  let dist = length(to);
  let h = (13.0 + 5.0 * b.focus) * (1.0 + 0.8 * b.flash);
  let w = max(1.5, dist * 0.020) * (1.0 + 0.35 * b.focus + 1.6 * b.flash);
  o.pos = F.viewProj * vec4f(b.pos + side * q.x * w + vec3f(0.0, (q.y * 0.5 + 0.5) * h - 0.6, 0.0),
    1.0);
  o.q = vec2f(q.x, q.y * 0.5 + 0.5);
  o.k = vec4f(b.level, b.flash, b.focus, b.seed);
  return o;
}

@fragment fn shaftF(i: O) -> @location(0) vec4f {
  let x = i.q.x;
  let y = i.q.y;
  let edge = 1.0 - x * x;
  let t = F.time;
  let veil = textureSampleLevel(tNoise, sWrap,
    vec2f(x * 0.10 + i.k.w * 0.37 + t * 0.010, y * 0.22 - t * 0.045), 0.0).g;
  let body = (0.55 * exp(-x * x * 26.0) + 0.22 * exp(-x * x * 5.0)) * edge
    * smoothstep(0.0, 0.05, y) * pow(1.0 - y, 1.6) * (0.55 + 0.9 * veil);
  let breath = 0.85 + 0.15 * sin(t * 2.2 + i.k.w * 5.0);
  return vec4f(vec3f(1.0, 0.60, 0.22) * body
    * (i.k.x * breath * (0.42 + 0.75 * i.k.z) + 2.6 * i.k.y), 0.0);
}

@vertex fn starV(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> O {
  let b = U[n];
  if (b.level + b.flash < 0.004) {
    return hidden();
  }
  var o: O;
  let q = corner(i);
  let c = b.pos + vec3f(0.0, ${STAR.toFixed(1)} + 0.35 * sin(F.time * 1.3 + b.seed * 9.0) + 5.0 * b.flash, 0.0);
  let s = max(1.6, length(F.camPos - c) * 0.030) * (0.85 + 0.45 * b.focus + 1.5 * b.flash);
  o.pos = F.viewProj * vec4f(c + (F.camRight * q.x + F.camUp * q.y) * s, 1.0);
  o.q = q;
  o.k = vec4f(b.level, b.flash, b.focus, b.seed);
  return o;
}

@fragment fn starF(i: O) -> @location(0) vec4f {
  let r = length(i.q);
  if (r > 1.0) {
    discard;
  }
  let a = abs(i.q);
  let fall = (1.0 - r) * (1.0 - r);
  let core = exp(-r * r * 190.0) * 5.0;
  let glow = exp(-r * 6.5) * 0.55;
  let ray = (exp(-a.x * 46.0) * exp(-a.y * 4.2) + exp(-a.y * 46.0) * exp(-a.x * 4.2)) * 1.1;
  let pulse = 0.82 + 0.18 * sin(F.time * 3.1 + i.k.w * 7.0);
  let c = vec3f(1.0, 0.86, 0.58) * core + vec3f(1.0, 0.60, 0.22) * (glow + ray);
  return vec4f(c * fall * pulse * (i.k.x * (0.55 + 0.75 * i.k.z) + 1.6 * i.k.y), 0.0);
}`

export async function createBeacons(ctx) {
  const { device } = ctx
  const layout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }],
  })
  const buf = ctx.empty(
    MAX * 32,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    'beacons'
  )
  const group = device.createBindGroup({
    layout,
    entries: [{ binding: 0, resource: { buffer: buf } }],
  })
  const data = new Float32Array(MAX * 8)
  const module = ctx.shader(WGSL, 'beacons')
  const base = {
    module,
    layouts: [layout],
    topology: 'triangle-strip',
    blend: BLEND.add,
    depthWrite: false,
  }
  const [shaft, star, starR] = await Promise.all([
    ctx.pipelines({
      ...base,
      label: 'beacon shaft',
      vs: 'shaftV',
      fs: 'shaftF',
    }),
    ctx.pipelines({
      ...base,
      label: 'beacon star',
      vs: 'starV',
      fs: 'starF',
      depthCompare: 'always',
      refl: false,
    }),
    ctx.pipelines({
      ...base,
      label: 'beacon star mirrored',
      vs: 'starV',
      fs: 'starF',
      main: false,
    }),
  ])
  let any = false
  return {
    update(s) {
      any = false
      data.fill(0)
      s.beacons.forEach((b, i) => {
        data.set([...b.pos, b.level, b.flash, b.focus, i * 0.137, 0], i * 8)
        if (b.level + b.flash > 0.004) any = true
      })
      if (any) device.queue.writeBuffer(buf, 0, data)
    },
    blend(p, kind) {
      if (!any) return
      p.setBindGroup(1, group)
      p.setPipeline(shaft[kind])
      p.draw(4, MAX)
      p.setPipeline(kind === 'main' ? star.main : starR.refl)
      p.draw(4, MAX)
    },
  }
}
