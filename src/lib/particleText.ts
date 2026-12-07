// 肩書きを粒子にして散らす／集めるための小さな描画エンジン。
// canvas に文字を描いてピクセルをサンプリングし、粒子を動かす。依存ライブラリなし。

type OutDot = { x: number; y: number; r: number; delay: number; dur: number; dx: number; dy: number; amp: number; ph: number; fr: number }
type InDot = { x: number; y: number; r: number; delay: number; dur: number; sx: number; sy: number; amp: number; ph: number; fr: number }

const STEP = 1.6 // サンプリング間隔 (CSS px)
const MAX_DOTS = 3500
const TOTAL = 1.55 // 切替アニメ全体の長さ (秒)
const OLD_FADE = 0.18 // 元の文字がくっきり表示から粒子に切り替わるまで
const NEW_RAMP = 0.25 // 最後に粒子からくっきりした文字に切り替わる時間

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

type Geometry = {
  dpr: number
  w: number
  h: number
  ox: number
  oy: number
  fs: number
  font: string
  color: string
  spacing: string
}

export class ParticleText {
  private ctx: CanvasRenderingContext2D
  private off: HTMLCanvasElement
  private offCtx: CanvasRenderingContext2D
  private raf = 0
  private fadeTimer = 0
  private running = false
  private canvas: HTMLCanvasElement
  private textEl: HTMLElement
  private probe: HTMLElement

  constructor(canvas: HTMLCanvasElement, textEl: HTMLElement, probe: HTMLElement) {
    this.canvas = canvas
    this.textEl = textEl
    this.probe = probe
    const ctx = canvas.getContext("2d")
    this.off = document.createElement("canvas")
    const offCtx = this.off.getContext("2d", { willReadFrequently: true })
    if (!ctx || !offCtx) throw new Error("canvas unavailable")
    this.ctx = ctx
    this.offCtx = offCtx
  }

  get isRunning() {
    return this.running
  }

  private measure(): Geometry {
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const cs = getComputedStyle(this.textEl)
    const c = this.canvas.getBoundingClientRect()
    const t = this.textEl.getBoundingClientRect()
    const p = this.probe.getBoundingClientRect()
    const w = Math.max(1, Math.round(c.width * dpr))
    const h = Math.max(1, Math.round(c.height * dpr))
    for (const el of [this.canvas, this.off]) {
      if (el.width !== w) el.width = w
      if (el.height !== h) el.height = h
    }
    return {
      dpr,
      w: c.width,
      h: c.height,
      ox: t.left - c.left,
      oy: p.bottom - c.top, // 文字のベースライン位置
      fs: parseFloat(cs.fontSize) || 40,
      font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      color: cs.color,
      spacing: cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing,
    }
  }

  private setupText(ctx: CanvasRenderingContext2D, g: Geometry) {
    ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0)
    ctx.font = g.font
    ctx.textBaseline = "alphabetic"
    ctx.textAlign = "left"
    if ("letterSpacing" in ctx) ctx.letterSpacing = g.spacing
  }

  // 文字を描いて、塗られている場所に粒子の目標点を作る
  private sample(text: string, g: Geometry): { x: number; y: number }[] {
    const ctx = this.offCtx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.off.width, this.off.height)
    this.setupText(ctx, g)
    ctx.fillStyle = "#000"
    ctx.fillText(text, g.ox, g.oy)
    const { width, height } = this.off
    const data = ctx.getImageData(0, 0, width, height).data
    let step = Math.max(1, Math.round(STEP * g.dpr))
    let pts: { x: number; y: number }[] = []
    for (let attempt = 0; attempt < 4; attempt++) {
      pts = []
      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          if (data[(y * width + x) * 4 + 3] > 110) pts.push({ x: (x + step / 2) / g.dpr, y: (y + step / 2) / g.dpr })
        }
      }
      if (pts.length <= MAX_DOTS) break
      step += 1
    }
    return pts
  }

  private makeOut(pts: { x: number; y: number }[], g: Geometry, textW: number): OutDot[] {
    return pts.map((p) => {
      const r = Math.random()
      const rel = clamp01((p.x - g.ox) / Math.max(1, textW))
      return {
        x: p.x,
        y: p.y,
        r: STEP * (0.32 + 0.55 * r * r),
        delay: 0.3 * rel + Math.random() * 0.08, // 左から右へ流れるように崩れる
        dur: 0.55 + Math.random() * 0.3,
        dx: (Math.random() - 0.35) * 1.0 * g.fs,
        dy: -(0.25 + Math.random() * 1.05) * g.fs, // 炭酸の泡のように上へ
        amp: (0.04 + Math.random() * 0.14) * g.fs,
        ph: Math.random() * Math.PI * 2,
        fr: 6 + Math.random() * 6,
      }
    })
  }

  private makeIn(pts: { x: number; y: number }[], g: Geometry, textW: number): InDot[] {
    return pts.map((p) => {
      const r = Math.random()
      const rel = clamp01((p.x - g.ox) / Math.max(1, textW))
      return {
        x: p.x,
        y: p.y,
        r: STEP * (0.32 + 0.55 * r * r),
        delay: 0.18 + 0.3 * rel + Math.random() * 0.08,
        dur: 0.55 + Math.random() * 0.25,
        sx: (Math.random() - 0.5) * 1.4 * g.fs,
        sy: (0.2 + Math.random() * 1.0) * g.fs,
        amp: (0.04 + Math.random() * 0.14) * g.fs,
        ph: Math.random() * Math.PI * 2,
        fr: 6 + Math.random() * 6,
      }
    })
  }

  // from の文字が粒子になって散り、to の文字が粒子から集まる
  run(from: string, to: string, onDone: () => void): boolean {
    this.abort()
    window.clearTimeout(this.fadeTimer)
    const g = this.measure()
    this.setupText(this.ctx, g)
    const textW = this.ctx.measureText(to).width
    const oldW = this.ctx.measureText(from).width
    const outDots = this.makeOut(this.sample(from, g), g, oldW)
    const inDots = this.makeIn(this.sample(to, g), g, textW)

    this.canvas.style.transition = "none"
    this.canvas.style.opacity = "1"
    this.textEl.style.opacity = "0"
    this.running = true
    const ctx = this.ctx
    const start = performance.now()

    const frame = (now: number) => {
      const t = (now - start) / 1000
      const done = t >= TOTAL
      const tt = Math.min(t, TOTAL)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
      ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0)
      ctx.fillStyle = g.color

      const oldAlpha = clamp01(1 - tt / OLD_FADE)
      if (oldAlpha > 0) {
        this.setupText(ctx, g)
        ctx.globalAlpha = oldAlpha
        ctx.fillText(from, g.ox, g.oy)
      }

      for (const d of outDots) {
        const u = (tt - d.delay) / d.dur
        if (u >= 1) continue
        const k = clamp01(u)
        const e = 1 - (1 - k) * (1 - k)
        const wob = Math.sin(d.ph + d.fr * tt) * d.amp * k
        ctx.globalAlpha = Math.pow(1 - k, 1.3)
        const r = d.r * (1 - 0.4 * k)
        ctx.fillRect(d.x + d.dx * e + wob - r, d.y + d.dy * e - r, r * 2, r * 2)
      }

      const ca = clamp01((tt - (TOTAL - NEW_RAMP)) / NEW_RAMP)
      for (const d of inDots) {
        const u = (tt - d.delay) / d.dur
        if (u <= 0) continue
        const k = clamp01(u)
        const e = 1 - Math.pow(1 - k, 3)
        const wob = Math.sin(d.ph + d.fr * tt) * d.amp * (1 - e)
        ctx.globalAlpha = Math.min(1, k * 4) * (1 - ca)
        if (ctx.globalAlpha <= 0.01) continue
        const r = d.r
        ctx.fillRect(d.x + d.sx * (1 - e) + wob - r, d.y + d.sy * (1 - e) - r, r * 2, r * 2)
      }

      if (ca > 0) {
        this.setupText(ctx, g)
        ctx.globalAlpha = ca
        ctx.fillText(to, g.ox, g.oy)
      }
      ctx.globalAlpha = 1

      if (done) {
        this.finish()
        onDone()
        return
      }
      this.raf = requestAnimationFrame(frame)
    }
    this.raf = requestAnimationFrame(frame)
    return true
  }

  // 最後はHTMLの文字を出し、その上のcanvasの文字をふわっと消す
  private finish() {
    this.running = false
    this.raf = 0
    this.textEl.style.opacity = ""
    this.canvas.style.transition = "opacity 200ms linear"
    this.canvas.style.opacity = "0"
    this.fadeTimer = window.setTimeout(() => this.clear(), 260)
  }

  private clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0)
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
  }

  // 途中で止めたら、すぐ普通の文字に戻す
  abort() {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    if (this.running) {
      this.running = false
      this.textEl.style.opacity = ""
      this.canvas.style.transition = "none"
      this.canvas.style.opacity = "0"
      this.clear()
    }
  }

  destroy() {
    this.abort()
    window.clearTimeout(this.fadeTimer)
    this.textEl.style.opacity = ""
  }
}
