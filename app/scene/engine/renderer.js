import { FrameUniforms } from './frame.js'
import { bakeTerrainMaps, blankMaps, createScene } from './scene.js'
import { createIce, lakeWindow } from './ice.js'
import { createPost } from './post.js'
import { createBirdShadow } from './birdshadow.js'

export async function createRenderer(ctx, canvas) {
  const { device } = ctx
  const gc = canvas.getContext('webgpu')
  const format = navigator.gpu.getPreferredCanvasFormat()
  gc.configure({
    device,
    format,
    alphaMode: 'opaque',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
  })
  const parts = Promise.all([
    createBirdShadow(ctx),
    createPost(ctx, format),
    createIce(ctx),
  ])
  const cpu = bakeTerrainMaps(ctx)
  const blank = blankMaps(ctx)
  const scene = await createScene(ctx, cpu)
  const [shadow, post, ice] = await parts
  const uMain = new FrameUniforms(device)
  const uRefl = new FrameUniforms(device)
  const views = {
    terrain: cpu.terrain.createView(),
    noise: cpu.noise.createView(),
    occ: blank.occ.createView(),
    deform: blank.deform.createView(),
    moon: blank.moon.createView(),
    calm: blank.calm.createView(),
  }
  views.bird = shadow.view
  shadow.bind(uMain.buffer, views.occ)
  const maps = {
    terrain: cpu.terrain,
    noise: cpu.noise,
    occ: blank.occ,
    deform: blank.deform,
  }
  let gMain
  let gRefl
  const regroup = () => {
    gMain = ctx.frameGroup(uMain.buffer, views)
    gRefl = ctx.frameGroup(uRefl.buffer, views)
  }
  regroup()
  const modules = []
  const prof = device.features.has('timestamp-query')
    ? {
        qs: device.createQuerySet({ type: 'timestamp', count: 32 }),
        buf: ctx.empty(
          256,
          GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
        ),
        names: [],
        busy: false,
      }
    : null
  const stamp = name => {
    if (!R.profile || !prof) return undefined
    const i = prof.names.push(name) - 1
    return {
      querySet: prof.qs,
      beginningOfPassWriteIndex: i * 2,
      endOfPassWriteIndex: i * 2 + 1,
    }
  }
  let T = null
  let W = 0
  let H = 0
  let hasPicture = false
  let shownViewProj = null
  const RA = GPUTextureUsage.RENDER_ATTACHMENT
  const TB = GPUTextureUsage.TEXTURE_BINDING
  function resize(w, h) {
    if (w === W && h === H) return
    W = w
    H = h
    if (T) for (const t of Object.values(T)) t.tex.destroy()
    const mk = (a, b, f, u, x) => {
      const tex = ctx.texture(Math.max(1, a), Math.max(1, b), f, u, x)
      return { tex, view: tex.createView() }
    }
    const rw = Math.ceil(w / 2)
    const rh = Math.ceil(h / 2)
    T = {
      ms: mk(w, h, ctx.HDR, RA, { sampleCount: ctx.SAMPLES }),
      depth: mk(w, h, ctx.DEPTH, RA | TB, { sampleCount: ctx.SAMPLES }),
      hdr: mk(w, h, ctx.HDR, RA | TB),
      refl: mk(rw, rh, ctx.HDR, RA | TB, { mipLevelCount: 4 }),
      reflDepth: mk(rw, rh, ctx.DEPTH, RA),
      picture: mk(w, h, format, RA | GPUTextureUsage.COPY_SRC),
    }
    hasPicture = false
    ice.resize(T)
    post.resize(T, w, h)
  }
  const present = () => {
    const enc = device.createCommandEncoder()
    enc.copyTextureToTexture(
      { texture: T.picture.tex },
      { texture: gc.getCurrentTexture() },
      [W, H]
    )
    device.queue.submit([enc.finish()])
    shownViewProj = uMain.vp
  }
  const R = {
    ctx,
    scene,
    modules,
    maps,
    post,
    get size() {
      return [W, H]
    },
    get viewProj() {
      return shownViewProj
    },
    add(m) {
      modules.push(m)
      return m
    },
    setMap(name, tex) {
      maps[name] = tex
      views[name] = tex.createView()
      regroup()
      if (name === 'occ') shadow.bind(uMain.buffer, views.occ)
    },
    bake() {
      uMain.write({ ...R.lastState }, 16, 16, { moonProj: scene.moonProj })
      const v = {
        ...views,
        occ: blank.occ.createView(),
        moon: blank.moon.createView(),
        bird: blank.bird.createView(),
        calm: blank.calm.createView(),
      }
      const group = ctx.frameGroup(uMain.buffer, v)
      const { moon, occ, calm, ready } = scene.bakeStatic(group)
      ice.bake(group)
      R.setMap('moon', moon)
      R.setMap('calm', calm)
      R.setMap('occ', occ)
      return ready
    },
    lastState: null,
    profile: false,
    timings: {},
    resize,
    frame(state) {
      if (hasPicture) present()
      const enc = device.createCommandEncoder()
      if (prof) prof.names = []
      uMain.write(state, W, H, { moonProj: scene.moonProj })
      const lake = state.reflect !== false && lakeWindow(uMain.vp)
      const reflect = !!lake
      if (reflect)
        uRefl.write(state, Math.ceil(W / 2), Math.ceil(H / 2), {
          mirror: true,
          moonProj: scene.moonProj,
          clipY: 0.0,
        })
      shadow.encode(enc, state, stamp('shadow'))
      for (const m of modules) m.encode?.(enc, state, gMain)
      const cp = enc.beginComputePass({ timestampWrites: stamp('compute') })
      cp.setBindGroup(0, gMain)
      for (const m of modules) m.compute?.(cp, state)
      cp.end()
      const paint = (p, kind, g) => {
        p.setBindGroup(0, g)
        if (kind === 'main') ice.draw(p)
        scene.draw(
          p,
          kind,
          state,
          (kind === 'main' ? uMain : uRefl).vp,
          kind === 'main' ? undefined : lake
        )
        for (const m of modules) {
          if (m.draw) {
            p.setBindGroup(0, g)
            m.draw(p, kind, state)
          }
        }
        for (const m of modules)
          if (m.blend) {
            p.setBindGroup(0, g)
            m.blend(p, kind, state)
          }
      }
      if (reflect) {
        const p = enc.beginRenderPass({
          colorAttachments: [
            {
              view: T.refl.tex.createView({
                baseMipLevel: 0,
                mipLevelCount: 1,
              }),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0, 0, 0, 1],
            },
          ],
          depthStencilAttachment: {
            view: T.reflDepth.view,
            depthClearValue: 0,
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
          },
          timestampWrites: stamp('mirror'),
        })
        const { width: rw, height: rh } = T.refl.tex
        const box = [
          Math.floor((lake[0] * 0.5 + 0.5) * rw),
          Math.floor((0.5 - lake[3] * 0.5) * rh),
          Math.ceil((lake[2] * 0.5 + 0.5) * rw),
          Math.ceil((0.5 - lake[1] * 0.5) * rh),
        ]
        p.setScissorRect(box[0], box[1], box[2] - box[0], box[3] - box[1])
        paint(p, 'refl', gRefl)
        p.end()
        ice.mips(enc, box)
      }
      const p = enc.beginRenderPass({
        colorAttachments: [
          {
            view: T.ms.view,
            resolveTarget: T.hdr.view,
            loadOp: 'clear',
            storeOp: 'discard',
            clearValue: [0, 0, 0, 1],
          },
        ],
        depthStencilAttachment: {
          view: T.depth.view,
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
        timestampWrites: stamp('main'),
      })
      paint(p, 'main', gMain)
      p.end()
      post.run(enc, gMain, state, T.picture.view, stamp)
      let rb = null
      if (R.profile && prof && !prof.busy) {
        prof.busy = true
        const n = prof.names.length
        enc.resolveQuerySet(prof.qs, 0, n * 2, prof.buf, 0)
        rb = ctx.empty(256, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ)
        enc.copyBufferToBuffer(prof.buf, 0, rb, 0, 256)
      }
      device.queue.submit([enc.finish()])
      if (!hasPicture) present()
      hasPicture = true
      if (rb) {
        const names = [...prof.names]
        rb.mapAsync(GPUMapMode.READ).then(() => {
          const t = new BigUint64Array(rb.getMappedRange())
          names.forEach((k, i) => {
            const ms = Number(t[i * 2 + 1] - t[i * 2]) / 1e6
            R.timings[k] = R.timings[k] ? R.timings[k] * 0.8 + ms * 0.2 : ms
          })
          rb.destroy()
          prof.busy = false
        })
      }
    },
  }
  return R
}
