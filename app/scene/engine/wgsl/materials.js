const SURFACE = `
struct Surf {
  alb: vec3f,
  rough: f32,
  n: vec3f,
  metal: f32,
  emi: vec3f,
  sss: f32,
  ao: f32,
  snow: f32
};

fn triNoise(p: vec3f, n: vec3f) -> vec4f {
  let q = n * n;
  var w = q * q;
  w = max(w / (w.x + w.y + w.z) - 0.004, vec3f(0.0));
  w /= w.x + w.y + w.z;
  var c = vec4f(0.0);
  if (w.x > 0.0) {
    c += textureSample(tNoise, sWrap, p.zy) * w.x;
  }
  if (w.y > 0.0) {
    c += textureSample(tNoise, sWrap, p.xz) * w.y;
  }
  if (w.z > 0.0) {
    c += textureSample(tNoise, sWrap, p.xy) * w.z;
  }
  return c;
}

fn bump(n: vec3f, p: vec3f, h: f32, k: f32) -> vec3f {
  let dx = dpdx(p);
  let dy = dpdy(p);
  let r1 = cross(dy, n);
  let r2 = cross(n, dx);
  let det = dot(dx, r1);
  let g = sign(det) * (dpdx(h) * r1 + dpdy(h) * r2);
  return normalize(abs(det) * n - k * g + n * 1e-9);
}

fn snowSurf(p: vec3f, n: vec3f, ao: f32) -> Surf {
  return snowLayer(p, p.xz, n, ao, 1.0);
}

fn snowOnTop(p: vec3f, n: vec3f, ao: f32) -> Surf {
  return snowLayer(p, p.xz - p.y * vec2f(0.35, 0.7), n, ao, 0.3);
}

fn snowLayer(p: vec3f, t: vec2f, n: vec3f, ao: f32, k: f32) -> Surf {
  var s: Surf;
  let a = textureSample(tNoise, sWrap, t * 0.05).g;
  let b = textureSample(tNoise, sWrap, t * 0.43 + p.y * 0.1).r;
  let c = textureSample(tNoise, sWrap, t.yx * 1.7 + 0.3).r;
  s.alb = mix(vec3f(0.74, 0.82, 0.94), vec3f(0.90, 0.93, 0.97), a);
  s.n = bump(n, p, (a * 0.30 + b * 0.035 + c * 0.008) * k, 1.0);
  s.rough = 0.62;
  s.metal = 0.0;
  s.emi = vec3f(0.0);
  s.sss = 1.0;
  s.ao = ao;
  s.snow = 1.0;
  return s;
}
`

const SIGNATURE = `fn material(id: u32, lp: vec3f, ln: vec3f, wp: vec3f, wn: vec3f, a: vec3f, lamp: f32, seed: f32) -> Surf`

const START = `
let ao = a.x;
let snowIn = a.y;
let aux = a.z;
var s: Surf;
s.alb = vec3f(0.5);
s.rough = 0.8;
s.n = wn;
s.metal = 0.0;
s.emi = vec3f(0.0);
s.sss = 0.0;
s.ao = ao;
s.snow = 0.0;
`

const NOISE = `
let nz = triNoise(lp * 0.35, ln);
let fine = triNoise(lp * 2.3, ln);
`

const LOOKS = [
  {
    ids: [1, 2, 7],
    code: `
let along = select(select(lp.x, lp.z, abs(ln.x) > 0.7), lp.y, id == 7u);
let across = select(lp.y, lp.x + lp.z, id == 7u);
let g = textureSample(tNoise, sWrap, vec2f(along * 0.09 + seed, across * 2.6)).r;
let g2_ = textureSample(tNoise, sWrap, vec2f(along * 0.5, across * 7.0)).g;
var c = mix(vec3f(0.085, 0.046, 0.026), vec3f(0.27, 0.165, 0.092), g * 0.75 + g2_ * 0.35);
if (id == 2u) {
  c = mix(c, vec3f(0.15, 0.115, 0.09), 0.55);
}

if (id == 7u) {
  c = mix(vec3f(0.05, 0.036, 0.028), vec3f(0.17, 0.125, 0.09), g2_);
}

s.alb = c * (0.75 + 0.5 * nz.r);
s.rough = 0.82;
s.n = bump(wn, wp, (g * 0.6 + g2_ * 0.5) * 0.022, 1.0);
`,
  },
  {
    ids: [3],
    code: `
let row = lp.y * 3.4;
let r = floor(row);
let u = (lp.x + lp.z) * 4.2 + hash11(r + 3.0) * 7.0;
let col = floor(u);
let h = hash21(vec2f(r, col));
let e = fract(row);
s.alb = mix(vec3f(0.07, 0.05, 0.04), vec3f(0.19, 0.14, 0.105), h)
  * (0.55 + 0.45 * smoothstep(0.0, 0.25, e)) * (0.7 + 0.3 * smoothstep(0.0, 0.08, fract(u)));
s.rough = 0.85;
s.n = bump(wn, wp, (1.0 - e) * 0.045 + h * 0.012, 1.0);
`,
  },
  {
    ids: [4],
    code: `
let L = F.lights[u32(clamp(lamp + 0.5, 0.0, 11.0))].level;
let w = hash11(aux * 255.0 + seed * 31.0);
let fl = 0.86 + 0.10 * sin(F.time * (5.0 + 3.0 * w) + w * 40.0) * sin(F.time * 2.3 + w * 9.0)
  + 0.05 * sin(F.time * 13.0 + w * 70.0);
let v = wp.y * 1.0;
let glow = 0.62 + 0.55 * textureSample(tNoise, sWrap, lp.xy * 0.45 + w).r;
let on = smoothstep(w * 0.55, w * 0.55 + 0.4, L);
s.alb = vec3f(0.018, 0.024, 0.034);
s.rough = 0.08;
s.emi = mix(vec3f(1.0, 0.42, 0.10), vec3f(1.0, 0.64, 0.27), glow) * (on * fl * glow * 7.5);
`,
  },
  {
    ids: [5],
    code: `
let c = mix(vec3f(0.62, 0.62, 0.60), vec3f(0.80, 0.79, 0.75), nz.g + 0.2 * fine.r);
s.alb = c * (0.82 + 0.18 * smoothstep(0.1, 0.9, lp.y * 0.6 + nz.r));
s.rough = 0.93;
s.n = bump(wn, wp, nz.r * 0.02 + fine.r * 0.006, 1.0);
`,
  },
  {
    ids: [6],
    code: `
let c = mix(vec3f(0.012, 0.030, 0.026), vec3f(0.036, 0.078, 0.050), fine.r * 0.7 + seed * 0.4);
s.alb = c * (0.6 + 0.4 * ao);
s.rough = 0.72;
s.sss = 0.35;
s.n = bump(wn, wp, fine.r * 0.10, 1.0);
`,
  },
  {
    ids: [8],
    code: `
s.alb = vec3f(1.0, 0.70, 0.29);
s.rough = 0.26 + 0.12 * nz.r;
s.metal = 1.0;
s.emi = vec3f(1.0, 0.58, 0.20) * (0.05 + 0.30 * F.story.x) * (0.55 + 0.45 * wn.y + 0.35 * nz.g);
`,
  },
  {
    ids: [9],
    code: `
s.alb = mix(vec3f(0.13, 0.135, 0.145), vec3f(0.33, 0.33, 0.34), nz.g);
s.rough = 0.9;
s.n = bump(wn, wp, nz.b * 0.06 + fine.r * 0.02, 1.0);
`,
  },
  {
    ids: [10],
    code: `
s.alb = vec3f(0.05, 0.19, 0.36) * (0.7 + 0.5 * nz.r);
s.rough = 0.62;
`,
  },
  {
    ids: [11],
    code: `
s.alb = vec3f(0.42, 0.035, 0.030) * (0.7 + 0.5 * nz.r);
s.rough = 0.58;
`,
  },
  {
    ids: [12],
    code: `
let g = textureSample(tNoise, sWrap, vec2f((lp.x + lp.z) * 5.0, lp.y * 0.5)).r;
s.alb = mix(vec3f(0.17, 0.115, 0.05), vec3f(0.52, 0.38, 0.18), g);
s.rough = 0.9;
s.n = bump(wn, wp, g * 0.03, 1.0);
`,
  },
  {
    ids: [13],
    code: `
let k = u32(aux * 255.0 + 0.5) % 5u;
var c = vec3f(0.62, 0.02, 0.03);
if (k == 1u) {
  c = vec3f(0.90, 0.52, 0.14);
}

if (k == 2u) {
  c = vec3f(0.05, 0.20, 0.50);
}

if (k == 3u) {
  c = vec3f(0.75, 0.78, 0.84);
}

if (k == 4u) {
  c = vec3f(0.03, 0.27, 0.16);
}

s.alb = c;
s.rough = 0.14;
s.metal = 0.85;
`,
  },
  {
    ids: [14],
    code: `
let h = fract(aux * 7.3);
var c = vec3f(0.16, 0.10, 0.065);
if (h > 0.33) {
  c = vec3f(0.30, 0.045, 0.04);
}

if (h > 0.66) {
  c = vec3f(0.42, 0.38, 0.33);
}

s.alb = c * (0.7 + 0.5 * fine.r);
s.rough = 0.95;
`,
  },
  {
    ids: [15],
    code: `
let L = F.lights[8].level;
let on = smoothstep(aux * 0.85, aux * 0.85 + 0.12, L);
let h = hash11(floor(aux * 255.0) + 7.0 * seed);
let tw = 0.55 + 0.45 * sin(F.time * (1.4 + h * 2.2) + h * 40.0);
var c = vec3f(1.0, 0.55, 0.18);
if (h > 0.62) {
  c = vec3f(1.0, 0.16, 0.07);
}

if (h > 0.80) {
  c = vec3f(0.25, 0.55, 1.0);
}

s.alb = c * 0.3;
s.rough = 0.3;
s.emi = c * on * tw * 16.0;
`,
  },
  {
    ids: [16],
    code: `
s.alb = vec3f(0.55, 0.33, 0.24);
s.sss = 0.5;
`,
  },
  {
    ids: [17],
    code: `
s.alb = vec3f(0.07, 0.072, 0.08);
s.rough = 0.45;
s.metal = 0.7;
`,
  },
]

const SNOW_COVER = `
let cover = smoothstep(0.35, 0.75, snowIn + (nz.r - 0.5) * 0.5 * step(0.02, snowIn))
  * smoothstep(-0.1, 0.35, wn.y + 0.25 * snowIn);
if (cover > 0.001) {
  let q = snowOnTop(wp, wn, ao);
  s.alb = mix(s.alb, q.alb, cover);
  s.rough = mix(s.rough, q.rough, cover);
  s.n = normalize(mix(s.n, q.n, cover));
  s.metal *= 1.0 - cover;
  s.emi *= 1.0 - cover;
  s.sss = mix(s.sss, 1.0, cover);
  s.snow = cover;
}

return s;
`

const LIGHT = `
struct Lobe {
  dif: vec3f,
  wrap: f32,
  f0: vec3f,
  k: f32,
  edge: vec3f,
  gv: f32,
  a2: f32
};

fn lobe(s: Surf, V: vec3f) -> Lobe {
  var o: Lobe;
  let k = (s.rough + 1.0) * (s.rough + 1.0) * 0.125;
  let r = max(s.rough, 0.08);
  let a = r * r;
  o.dif = s.alb * (1.0 - s.metal);
  o.wrap = s.sss * 0.32;
  o.f0 = mix(vec3f(0.04), s.alb, s.metal);
  o.k = k;
  o.gv = ((sat(dot(s.n, V)) + 0.05) * (1.0 - k) + k) * 4.0;
  o.a2 = a * a;
  o.edge = o.dif * vec3f(0.35, 0.62, 1.0) * s.sss * s.snow * 0.10;
  return o;
}

fn brdf(o: Lobe, n: vec3f, V: vec3f, L: vec3f) -> vec3f {
  let nl = dot(n, L);
  if (nl <= -0.33) {
    return vec3f(0.0);
  }
  let H = normalize(L + V);
  let nh = sat(dot(n, H));
  let c = 1.0 - sat(dot(V, H));
  let c2 = c * c;
  let q = sat(nl);
  let d = nh * nh * (o.a2 - 1.0) + 1.0;
  let spec = min(o.a2 / (PI * d * d) / ((q * (1.0 - o.k) + o.k) * o.gv), 12.0) * q;
  return o.dif * sat((nl + o.wrap) / (1.0 + o.wrap)) + o.edge * sat(1.0 - abs(nl + 0.05) * 4.0)
    + (o.f0 + (1.0 - o.f0) * (c2 * c2 * c)) * spec;
}

fn glint(p: vec3f, V: vec3f, L: vec3f, dist: f32) -> f32 {
  let H = normalize(L + V);
  let lod = log2(max(dist, 4.0) * 0.32);
  let l0 = floor(lod);
  let t = lod - l0;
  return facet(p, H, l0) * (1.0 - t) + facet(p, H, l0 + 1.0) * t;
}

fn facet(p: vec3f, H: vec3f, l: f32) -> f32 {
  let q = p * (26.0 / exp2(l));
  let c = floor(q);
  let f = q - c - 0.5;
  let r = dot(f, f);
  if (r >= 0.25) {
    return 0.0;
  }
  return smoothstep(0.9965, 0.9995,
    dot(normalize(hash33(c + l) * 2.0 - 1.0 + vec3f(0.0, 0.6, 0.0)), H))
    * smoothstep(0.5, 0.1, sqrt(r));
}

fn shade(s: Surf, P: vec3f, gn: vec3f, V: vec3f, lamps: u32) -> vec3f {
  let dist = distance(P, F.camPos);
  let uv = mapUV(P.xz);
  let inside = inMap(uv);
  let occ = textureSampleLevel(tOcc, sClamp, uv, 0.0);
  let openSky = mix(1.0, mix(occ.b, 1.0, sat((P.y - occ.g) * 0.12)), inside) * s.ao;
  let up = s.n.y * 0.5 + 0.5;
  var c = s.alb * (1.0 - 0.6 * s.metal)
    * mix(F.ambGround * (0.6 + 0.4 * openSky), F.ambSky * openSky, up);
  let R = reflect(-V, s.n);
  let fr = pow(1.0 - sat(dot(s.n, V)), 5.0) * (1.0 - s.rough) + mix(0.04, 1.0, s.metal);
  c += mix(vec3f(1.0), s.alb, s.metal)
    * mix(F.ambGround, F.ambSky * 1.6, smoothstep(-0.2, 0.5, R.y)) * fr * openSky;
  let b = lobe(s, V);
  let ms = moonShadow(P, gn);
  if (ms > 0.0) {
    c += brdf(b, s.n, V, F.moonDir) * F.moonCol * ms;
  }
  if (s.snow > 0.4 && dist < 90.0 && ms > 0.0) {
    c += F.moonCol * glint(P, V, F.moonDir, dist) * 5.0 * ms * s.snow
      * smoothstep(90.0, 20.0, dist);
  }
  let bd = F.birdPos - P;
  let b2 = dot(bd, bd);
  if (b2 < F.birdRadius * F.birdRadius && F.birdLevel > 0.001) {
    let bl = sqrt(b2);
    let L = bd / bl;
    let w = sat(1.0 - b2 / (F.birdRadius * F.birdRadius));
    let sh = birdShadow(P + gn * (0.35 + 0.35 * (1.0 - abs(gn.y))) + L * 0.25);
    let e = F.birdCol * F.birdLevel * 30.0 * w * w / (b2 + 3.0);
    if (sh > 0.0) {
      c += brdf(b, s.n, V, L) * e * sh;
    }
    if (s.snow > 0.4 && sh > 0.0) {
      c += e * glint(P, V, L, dist) * 7.0 * sh * s.snow;
    }
  }
  var m = lamps;
  while (m != 0u) {
    let i = firstTrailingBit(m);
    m &= m - 1u;
    let Q = F.lights[i];
    let d = Q.pos - P;
    let d2 = dot(d, d);
    let up = P.y - Q.pos.y;
    if (d2 > Q.radius * Q.radius || (i < 7u && up >= 2.8)) {
      continue;
    }
    let w = 1.0 - d2 / (Q.radius * Q.radius);
    c += brdf(b, s.n, V, d / sqrt(d2 + 0.01)) * Q.color
      * (Q.level * mix(s.ao, 1.0, 0.35) * w * w * 11.0 / (d2 + 4.0)
      * select(1.0, 1.0 - smoothstep(0.9, 2.8, up), i < 7u));
  }
  if (F.flashes[0].level + F.flashes[1].level + F.flashes[2].level + F.flashes[3].level > 0.004) {
    for (var i = 0; i < 4; i++) {
      let Q = F.flashes[i];
      let d = Q.pos - P;
      let d2 = dot(d, d);
      c += brdf(b, s.n, V, d / sqrt(d2)) * Q.color
        * (Q.level * (0.35 + 0.65 * openSky) * 900.0 / (d2 + 900.0));
    }
  }
  return c + s.emi;
}
`

const ALL_LOOKS = LOOKS.map(
  ({ ids, code }) => `case ${ids.map(id => `${id}u`).join(', ')}: {${code}}`
).join('\n')

const compose = body => `${SURFACE}${SIGNATURE} {${body}}\n${LIGHT}`

const SNOW = 'return snowOnTop(wp, wn, a.x);'

export const MATERIALS = compose(
  `${START}if (id == 0u) { ${SNOW} }${NOISE}switch id {\n${ALL_LOOKS}\ndefault: {}\n}${SNOW_COVER}`
)

export function onlyMaterial(id) {
  if (id === 0) return compose(SNOW)
  const { code } = LOOKS.find(({ ids }) => ids.includes(id))
  const own = code.replace(/\bid == (\d+)u/g, (_, other) =>
    String(Number(other) === id)
  )
  return compose(`${START}${NOISE}{${own}}${SNOW_COVER}`)
}
