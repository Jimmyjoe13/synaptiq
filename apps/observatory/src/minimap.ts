/* Radar tactique 2D de la constellation (vue de dessus XZ). */
import type { RadarSnapshot } from './nebula'

export class Minimap {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private captionEl: HTMLElement
  private getSnapshot: () => RadarSnapshot
  private onSelectBrain: (agent: string | null) => void
  private hitPoints: { agent: string; px: number; py: number }[] = []
  private hoveredAgent: string | null = null
  private size = 164
  private theme: 'dark' | 'light' = 'dark'

  constructor(
    canvas: HTMLCanvasElement,
    captionEl: HTMLElement,
    getSnapshot: () => RadarSnapshot,
    onSelectBrain: (agent: string | null) => void,
  ) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.captionEl = captionEl
    this.getSnapshot = getSnapshot
    this.onSelectBrain = onSelectBrain

    const dpr = Math.min(devicePixelRatio || 1, 2)
    this.canvas.width = this.size * dpr
    this.canvas.height = this.size * dpr
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    this.canvas.addEventListener('pointermove', this.onMove)
    this.canvas.addEventListener('pointerleave', this.onLeave)
    this.canvas.addEventListener('click', this.onClick)
  }

  private findUnderPointer(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect()
    const mx = ((clientX - rect.left) / rect.width) * this.size
    const my = ((clientY - rect.top) / rect.height) * this.size
    let best: string | null = null
    let bestD = 14
    for (const p of this.hitPoints) {
      const d = Math.hypot(p.px - mx, p.py - my)
      if (d < bestD) { bestD = d; best = p.agent }
    }
    return best
  }

  private onMove = (e: PointerEvent) => {
    this.hoveredAgent = this.findUnderPointer(e.clientX, e.clientY)
    this.canvas.style.cursor = this.hoveredAgent ? 'pointer' : 'crosshair'
  }

  private onLeave = () => {
    this.hoveredAgent = null
  }

  private onClick = (e: MouseEvent) => {
    const agent = this.findUnderPointer(e.clientX, e.clientY)
    this.onSelectBrain(agent)
  }

  setTheme(theme: 'dark' | 'light') {
    this.theme = theme
    this.render()
  }

  render() {
    const snap = this.getSnapshot()
    const ctx = this.ctx
    const s = this.size
    const cx = s * 0.5
    const cy = s * 0.5
    const pad = 16
    const scale = (s * 0.5 - pad) / Math.max(snap.maxExtent, 40)
    const isLight = this.theme === 'light'

    ctx.clearRect(0, 0, s, s)

    // cercles concentriques & axes discrets
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 184, 232, 0.11)'
    ctx.lineWidth = 1
    for (const frac of [0.33, 0.66, 1.0]) {
      ctx.beginPath()
      ctx.arc(cx, cy, (s * 0.5 - pad) * frac, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 184, 232, 0.07)'
    ctx.beginPath()
    ctx.moveTo(cx, pad * 0.5)
    ctx.lineTo(cx, s - pad * 0.5)
    ctx.moveTo(pad * 0.5, cy)
    ctx.lineTo(s - pad * 0.5, cy)
    ctx.stroke()

    // cône de vision de la caméra en projection XZ
    const camPx = Math.max(6, Math.min(s - 6, cx + snap.camX * scale))
    const camPy = Math.max(6, Math.min(s - 6, cy + snap.camZ * scale))
    const tgtPx = cx + snap.targetX * scale
    const tgtPy = cy + snap.targetZ * scale
    const ang = Math.atan2(tgtPy - camPy, tgtPx - camPx)
    const fov = 0.44
    const coneLen = 36
    ctx.save()
    ctx.fillStyle = isLight ? 'rgba(2, 132, 199, 0.18)' : 'rgba(56, 232, 255, 0.12)'
    ctx.beginPath()
    ctx.moveTo(camPx, camPy)
    ctx.arc(camPx, camPy, coneLen, ang - fov, ang + fov)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    ctx.fillStyle = isLight ? '#0284c7' : '#38e8ff'
    ctx.beginPath()
    ctx.arc(camPx, camPy, 2.4, 0, Math.PI * 2)
    ctx.fill()

    // points des galaxies
    this.hitPoints = []
    for (const b of snap.brains) {
      const px = cx + b.x * scale
      const py = cy + b.z * scale
      const r = Math.max(3.2, Math.min(8.5, b.radius * 0.23))
      this.hitPoints.push({ agent: b.agent, px, py })

      if (b.focused || this.hoveredAgent === b.agent) {
        ctx.strokeStyle = isLight ? 'rgba(2, 132, 199, 0.82)' : 'rgba(56, 232, 255, 0.72)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(px, py, r + 3.5, 0, Math.PI * 2)
        ctx.stroke()
      }
      if (b.recentCount > 0) {
        ctx.strokeStyle = isLight ? 'rgba(180, 83, 9, 0.78)' : 'rgba(245, 185, 99, 0.68)'
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.arc(px, py, r + 1.8, 0, Math.PI * 2)
        ctx.stroke()
      }

      ctx.fillStyle = b.color
      ctx.beginPath()
      ctx.arc(px, py, r, 0, Math.PI * 2)
      ctx.fill()
    }

    const label = this.hoveredAgent ?? snap.focused ?? 'Constellation'
    if (this.captionEl.textContent !== label) {
      this.captionEl.textContent = label
    }
  }

  dispose() {
    this.canvas.removeEventListener('pointermove', this.onMove)
    this.canvas.removeEventListener('pointerleave', this.onLeave)
    this.canvas.removeEventListener('click', this.onClick)
  }
}
