const FS = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

\n`

const VOL = `${FS}
@group(1) @binding(0) var tDepth: texture_depth_multisampled_2d;
@group(1) @binding(1) var tHist: texture_2d<f32>;

fn phase(c: f32, g: f32) -> f32 {
  let k = 1.0 + g * g - 2.0 * g * c;
  return (1.0 - g * g) / (12.566 * k * sqrt(k));
}

fn airlight(l: vec3f, rd: vec3f, T: f32, s: f32) -> f32 {
  let v = l - F.camPos;
  let b = dot(v, rd);
  let h = sqrt(max(dot(v, v) - b * b, 0.0) + s);
  return atan2(T * h, h * h - b * (T - b)) / h;
}

fn moonlight(c: vec3f) -> f32 {
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) {
    return 1.0;
  }
  let z = c.z - 0.001;
  let calm = textureLoad(tCalm, vec2i(uv * vec2f(textureDimensions(tCalm))), 0).xy;
  if (z <= calm.x) {
    return 1.0;
  }
  if (z > calm.y) {
    return 0.0;
  }
  return textureSampleCompareLevel(tMoon, sCmp, uv, z);
}

fn reach(f: f32) -> f32 {
  return f * (0.35 + 0.65 * f);
}

struct VO {
  @location(0) c: vec4f,
  @location(1) z: f32
};

@fragment fn fs(@builtin(position) p: vec4f) -> VO {
  let uv = p.xy / vec2f(textureDimensions(tHist));
  let z = textureLoad(tDepth, vec2i(uv * F.res), 0);
  let rd = viewRay(uv);
  let fwd = normalize(cross(F.camUp, F.camRight));
  let far = min(viewDist(z) / max(dot(rd, fwd), 0.1), 170.0);
  let j = ign(p.xy, F.frameIdx);
  let N = 13;
  let span = 1.0 / f32(N);
  var sc = vec3f(0.0);
  var tr = 1.0;
  let cm = dot(rd, F.moonDir);
  let pm = phase(cm, 0.62) * 0.8 + 0.035;
  let moonFrom = (F.moonProj * vec4f(F.camPos, 1.0)).xyz;
  let moonStep = (F.moonProj * vec4f(rd, 0.0)).xyz;
  for (var i = 0; i < N; i++) {
    let f = (f32(i) + j) / f32(N);
    let t = far * reach(f);
    let dt = t - far * reach(max(f - span, 0.0));
    let q = F.camPos + rd * t;
    let g = max(q.y, 0.0);
    let drift = textureSampleLevel(tNoise, sWrap,
      q.xz * 0.011 + F.wind.xz * F.time * 0.006 + q.y * 0.013, 0.0).g;
    let dens = F.fogDensity * (0.25 * exp(-g * 0.045)
      + 2.6 * exp(-g * 0.16) * smoothstep(0.25, 0.8, drift));
    let ms = moonlight(moonFrom + moonStep * t);
    let e = exp(-dens * dt);
    sc += tr * (1.0 - e) * (F.ambSky * 0.28 + F.moonCol * ms * pm * 3.2) * 3.0;
    tr *= e;
  }
  let v = F.birdPos - F.camPos;
  let b = dot(v, rd);
  let h2 = max(dot(v, v) - b * b, 0.0);
  if (h2 < F.birdRadius * F.birdRadius && F.birdLevel > 0.001) {
    let s = 1.7;
    let h = sqrt(h2 + s);
    let a0 = atan(-b / h);
    let a1 = atan((far - b) / h);
    let M = 7;
    var acc = 0.0;
    for (var i = 0; i < M; i++) {
      let a = mix(a0, a1, (f32(i) + j) / f32(M));
      let q = F.camPos + rd * (b + h * tan(a));
      let d = F.birdPos - q;
      let d2 = dot(d, d);
      let w = sat(1.0 - d2 / (F.birdRadius * F.birdRadius));
      acc += birdShadow(q) * w * w * (phase(dot(rd, d) / sqrt(d2 + 0.01), 0.45) * 2.0 + 0.05);
    }
    sc += F.birdCol * F.birdLevel * acc / f32(M) * (a1 - a0) / h * F.fogDensity * 52.0;
  }
  let k = F.fogDensity * 2.4;
  for (var i = 0u; i < 12u; i++) {
    let Q = lampAt(i);
    if (Q.level < 0.01) {
      continue;
    }
    let u = Q.pos - F.camPos;
    let a = dot(u, rd);
    if (dot(u, u) - a * a > 3.86 * Q.radius * Q.radius) {
      continue;
    }
    sc += Q.color * Q.level * k * 1.15 * max(airlight(Q.pos, rd, far, 3.0) - 1.6 / Q.radius, 0.0);
  }
  for (var i = 0u; i < 4u; i++) {
    let Q = flashAt(i);
    if (Q.level < 0.01) {
      continue;
    }
    sc += Q.color * Q.level * k * 16.0 * airlight(Q.pos, rd, far, 160.0);
  }
  var o = vec4f(sc, tr);
  let mid = F.camPos + rd * min(far, 40.0);
  let h = F.prevViewProj * vec4f(mid, 1.0);
  let pu = vec2f(h.x, -h.y) / h.w * 0.5 + 0.5;
  if (F.frameIdx > 1.0 && all(pu > vec2f(0.0)) && all(pu < vec2f(1.0))) {
    let hs = textureSampleLevel(tHist, sClamp, pu, 0.0);
    let m = lum(abs(hs.rgb - o.rgb)) / (lum(o.rgb) + 0.02);
    o = mix(hs, o, select(1.0, clamp(0.10 + 0.12 * m, 0.10, 0.45), hs.a > 0.01));
  }
  return VO(o, min(viewDist(z), 900.0));
}`

const BLOOM = `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var tFine: texture_2d<f32>;

fn S(u: vec2f) -> vec3f {
  return min(textureSampleLevel(t, s, u, 0.0).rgb, vec3f(60.0));
}

fn tap13(u: vec2f, d: vec2f, first: bool) -> vec3f {
  let a = S(u + d * vec2f(-2.0, -2.0));
  let b = S(u + d * vec2f(0.0, -2.0));
  let c = S(u + d * vec2f(2.0, -2.0));
  let e = S(u + d * vec2f(-2.0, 0.0));
  let f = S(u);
  let g = S(u + d * vec2f(2.0, 0.0));
  let h = S(u + d * vec2f(-2.0, 2.0));
  let i = S(u + d * vec2f(0.0, 2.0));
  let j = S(u + d * vec2f(2.0, 2.0));
  let k = S(u + d * vec2f(-1.0, -1.0));
  let l = S(u + d * vec2f(1.0, -1.0));
  let m = S(u + d * vec2f(-1.0, 1.0));
  let n = S(u + d * vec2f(1.0, 1.0));
  if (!first) {
    return (k + l + m + n) * 0.125 + (a + c + h + j) * 0.03125 + (b + e + g + i) * 0.0625
      + f * 0.125;
  }
  let q0 = (k + l + m + n) * 0.25;
  let q1 = (a + b + e + f) * 0.25;
  let q2 = (b + c + f + g) * 0.25;
  let q3 = (e + f + h + i) * 0.25;
  let q4 = (f + g + i + j) * 0.25;
  let w0 = 0.5 / (1.0 + dot(q0, vec3f(0.3)));
  let w1 = 0.125 / (1.0 + dot(q1, vec3f(0.3)));
  let w2 = 0.125 / (1.0 + dot(q2, vec3f(0.3)));
  let w3 = 0.125 / (1.0 + dot(q3, vec3f(0.3)));
  let w4 = 0.125 / (1.0 + dot(q4, vec3f(0.3)));
  return (q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4);
}

@compute @workgroup_size(8, 8) fn first(@builtin(global_invocation_id) id: vec3u) {
  let d = 1.0 / vec2f(textureDimensions(t));
  textureStore(dst, id.xy, vec4f(tap13((vec2f(id.xy) * 2.0 + 1.0) * d, d, true), 1.0));
}

@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) id: vec3u) {
  let d = 1.0 / vec2f(textureDimensions(t));
  textureStore(dst, id.xy, vec4f(tap13((vec2f(id.xy) * 2.0 + 1.0) * d, d, false), 1.0));
}

@compute @workgroup_size(8, 8) fn up(@builtin(global_invocation_id) id: vec3u) {
  let d = 1.0 / vec2f(textureDimensions(t));
  let u = (vec2f(id.xy) * 0.5 + 0.25) * d;
  let side = (1.0 - 2.0 * vec2f(id.xy % 2u)) * d;
  let a = u - side * 0.916667;
  let b = u + side * 0.55;
  let tent = S(a) * 0.140625 + (S(vec2f(b.x, a.y)) + S(vec2f(a.x, b.y))) * 0.234375
    + S(b) * 0.390625;
  textureStore(dst, id.xy, vec4f(textureLoad(tFine, id.xy, 0).rgb + tent * 0.62, 1.0));
}`

const LENS = Array.from({ length: 13 }, (_, k) => {
  const a = (k + 1) * 2.39996
  const r = Math.sqrt((k + 1) / 13)
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, r }
})

const GRADE = `${FS}
@group(1) @binding(0) var tHdr: texture_2d<f32>;
@group(1) @binding(1) var tBloom: texture_2d<f32>;
@group(1) @binding(2) var tVol: texture_2d<f32>;
@group(1) @binding(3) var tDepth: texture_depth_multisampled_2d;
@group(1) @binding(4) var<uniform> G: vec4f;
@group(1) @binding(5) var tZ: texture_2d<f32>;

fn curve(x: vec3f) -> vec3f {
  let M = mat3x3f(0.842479, 0.0423282, 0.0423756, 0.0784336, 0.878468, 0.0784336, 0.0792237,
    0.0791661, 0.879142);
  let I = mat3x3f(1.196879, -0.0528968, -0.0529716, -0.0980209, 1.151903, -0.0980435, -0.0990297,
    -0.0989612, 1.151074);
  var v = M * max(x, vec3f(1e-6));
  v = clamp((log2(v) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  let a = v * v;
  let b = a * a;
  var c = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + 0.4298 * a + 0.1191 * v
    - 0.00232;
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = max(vec3f(0.0), l + (c * vec3f(1.0, 0.995, 1.0) - l) * 1.24);
  c = pow(c, vec3f(1.6));
  return max(I * c, vec3f(0.0));
}

fn vol(uv: vec2f) -> vec4f {
  let d = 1.0 / vec2f(textureDimensions(tVol));
  return (textureSampleLevel(tVol, sClamp, uv, 0.0) * 2.0
    + textureSampleLevel(tVol, sClamp, uv + d * vec2f(1.0, 0.6), 0.0)
    + textureSampleLevel(tVol, sClamp, uv + d * vec2f(-0.6, 1.0), 0.0)
    + textureSampleLevel(tVol, sClamp, uv + d * vec2f(-1.0, -0.6), 0.0)
    + textureSampleLevel(tVol, sClamp, uv + d * vec2f(0.6, -1.0), 0.0)) / 6.0;
}

fn blurOf(z: f32) -> f32 {
  return clamp((z - G.x) / max(z, 0.5), -1.0, 1.0) * G.y * (1.0 - smoothstep(90.0, 170.0, z));
}

fn near(u: vec2f, r: f32) -> f32 {
  return smoothstep(-1.0, 1.0,
    abs(blurOf(textureSampleLevel(tZ, sClamp, u, 0.0).r)) * F.res.y * 0.0075 - r);
}

@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy / F.res;
  let q = uv - 0.5;
  let r2 = dot(q, q);
  let asp = F.res.x / F.res.y;
  let c0 = blurOf(viewDist(textureLoad(tDepth, vec2i(p.xy), 0)));
  var col = textureSampleLevel(tHdr, sClamp, uv, 0.0).rgb;
  let R = abs(c0) * F.res.y * 0.0075;
  if (R > 0.75) {
    var w = 1.0;
    let a0 = hash21(p.xy) * 6.283;
    let t = vec2f(cos(a0), sin(a0)) * R;
    let X = t / F.res;
    let Y = vec2f(-t.y, t.x) / F.res;
    ${LENS.map(q => `{ let u = uv + X * ${q.x.toFixed(6)} + Y * ${q.y.toFixed(6)}; let k = near(u, R * ${q.r.toFixed(6)}); if (k > 0.0) { col += textureSampleLevel(tHdr, sClamp, u, 0.0).rgb * k; w += k; } }`).join('\n    ')}
    col /= w;
  }
  let v = vol(uv);
  col = col * v.a + v.rgb;
  let ca = q * r2 * 0.010;
  let bl = vec3f(textureSampleLevel(tBloom, sClamp, uv + ca, 0.0).r,
    textureSampleLevel(tBloom, sClamp, uv, 0.0).g,
    textureSampleLevel(tBloom, sClamp, uv - ca, 0.0).b);
  col = mix(col, bl, 0.085) + bl * 0.05;
  col *= F.exposure * (1.0 - G.w * smoothstep(0.10, 0.62, r2 * mix(1.0, asp * 0.62, 0.5)));
  var o = curve(col * 1.85);
  let l = lum(o);
  o = mix(o, o * vec3f(0.90, 0.98, 1.10), 0.35 * (1.0 - smoothstep(0.0, 0.5, l)));
  o = clamp(o, vec3f(0.0), vec3f(1.0));
  let gr = (hash21(p.xy + fract(F.time) * 311.0) - 0.5);
  o += gr * mix(0.020, 0.010, l);
  return vec4f(o * G.z, 1.0);
}`

export async function createPost(ctx, format) {
  const { device } = ctx
  const F = GPUShaderStage.FRAGMENT
  const ms = { sampleType: 'depth', multisampled: true }
  const volL = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: F, texture: ms },
      { binding: 1, visibility: F, texture: {} },
    ],
  })
  const grL = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: F, texture: {} },
      { binding: 1, visibility: F, texture: {} },
      { binding: 2, visibility: F, texture: {} },
      { binding: 3, visibility: F, texture: ms },
      { binding: 4, visibility: F, buffer: {} },
      { binding: 5, visibility: F, texture: {} },
    ],
  })
  const C = GPUShaderStage.COMPUTE
  const blL = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, texture: {} },
      { binding: 1, visibility: C, sampler: {} },
      { binding: 2, visibility: C, storageTexture: { format: 'rgba16float' } },
      { binding: 3, visibility: C, texture: {} },
    ],
  })
  const full = (module, layouts, fmt, entryPoint, extra = []) =>
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
      vertex: { module, entryPoint: 'vs' },
      fragment: {
        module,
        entryPoint,
        targets: [{ format: fmt }, ...extra],
      },
    })
  const bm = device.createShaderModule({ code: BLOOM })
  const bloomL = device.createPipelineLayout({ bindGroupLayouts: [blL] })
  const bloom = entryPoint =>
    device.createComputePipelineAsync({
      layout: bloomL,
      compute: { module: bm, entryPoint },
    })
  const [pVol, pFirst, pDown, pUp, pGrade] = await Promise.all([
    full(ctx.shader(VOL, 'volumetric'), [ctx.frameBGL, volL], ctx.HDR, 'fs', [
      { format: 'r16float' },
    ]),
    bloom('first'),
    bloom('down'),
    bloom('up'),
    full(ctx.shader(GRADE, 'grade'), [ctx.frameBGL, grL], format, 'fs'),
  ])
  const params = ctx.empty(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST)
  let vols
  let zTex
  let zView
  let volBG
  let gradeBG
  let bloomTex = []
  let bloomSteps
  let flip = 0
  const pass = (enc, view, pipe, groups, timestampWrites, more = []) => {
    const p = enc.beginRenderPass({
      colorAttachments: [view, ...more].map(v => ({
        view: v,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 1],
      })),
      timestampWrites,
    })
    p.setPipeline(pipe)
    groups.forEach((g, i) => p.setBindGroup(i, g))
    p.draw(3)
    p.end()
  }
  const spread = (enc, timestampWrites) => {
    const p = enc.beginComputePass({ timestampWrites })
    for (const { pipe, group, size } of bloomSteps) {
      p.setPipeline(pipe)
      p.setBindGroup(0, group)
      p.dispatchWorkgroups(...size.map(n => Math.ceil(n / 8)))
    }
    p.end()
  }
  const post = {
    focus: 48,
    dof: 0.75,
    fade: 1,
    vignette: 0.55,
    resize(T, w, h) {
      if (vols) for (const v of vols) v.destroy()
      for (const t of bloomTex) t.destroy()
      const RT =
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      const hw = Math.max(1, w >> 1)
      const hh = Math.max(1, h >> 1)
      vols = [0, 1].map(() =>
        ctx.texture(Math.ceil(w * 0.4), Math.ceil(h * 0.4), ctx.HDR, RT)
      )
      const vv = vols.map(t => t.createView())
      zTex?.destroy()
      zTex = ctx.texture(vols[0].width, vols[0].height, 'r16float', RT)
      zView = zTex.createView()
      volBG = [0, 1].map(k => ({
        out: vv[k],
        bg: device.createBindGroup({
          layout: volL,
          entries: [
            { binding: 0, resource: T.depth.view },
            { binding: 1, resource: vv[1 - k] },
          ],
        }),
      }))
      const ST =
        GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
      const layer = ([a, b]) => ctx.texture(a, b, 'rgba16float', ST)
      const bg = (from, to, fine = from) =>
        device.createBindGroup({
          layout: blL,
          entries: [from, ctx.sClamp, to, fine].map((resource, binding) => ({
            binding,
            resource,
          })),
        })
      const sizes = []
      for (
        let a = hw, b = hh;
        sizes.length < 7 && Math.min(a, b) > 4;
        a >>= 1, b >>= 1
      )
        sizes.push([a, b])
      const down = sizes.map(layer)
      const up = sizes.slice(0, -1).map(layer)
      bloomTex = [...down, ...up]
      const downViews = down.map(t => t.createView())
      const upViews = [...up.map(t => t.createView()), downViews.at(-1)]
      bloomSteps = [
        ...sizes.map((size, i) => ({
          pipe: i ? pDown : pFirst,
          group: bg(i ? downViews[i - 1] : T.hdr.view, downViews[i]),
          size,
        })),
        ...up
          .map((_, i) => ({
            pipe: pUp,
            group: bg(upViews[i + 1], upViews[i], downViews[i]),
            size: sizes[i],
          }))
          .reverse(),
      ]
      gradeBG = [0, 1].map(k =>
        device.createBindGroup({
          layout: grL,
          entries: [
            { binding: 0, resource: T.hdr.view },
            { binding: 1, resource: upViews[0] },
            { binding: 2, resource: vv[k] },
            { binding: 3, resource: T.depth.view },
            { binding: 4, resource: { buffer: params } },
            { binding: 5, resource: zView },
          ],
        })
      )
    },
    run(enc, g, state, target, stamp = () => undefined) {
      flip = 1 - flip
      device.queue.writeBuffer(
        params,
        0,
        new Float32Array([post.focus, post.dof, post.fade, post.vignette])
      )
      pass(
        enc,
        volBG[flip].out,
        pVol,
        [g, volBG[flip].bg],
        stamp('volumetric'),
        [zView]
      )
      spread(enc, stamp('bloom'))
      pass(enc, target, pGrade, [g, gradeBG[flip]], stamp('grade'))
    },
  }
  return post
}
