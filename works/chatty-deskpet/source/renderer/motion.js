// Subtle portrait motion, deliberately not advertised as a 3D rig or lip sync.
export class PortraitMotion {
  constructor(element, meter) {
    this.element = element; this.meter = meter; this.state = 'idle'; this.enabled = true;
    this.level = 0; this.gaze = 0; this.frame = 0; this.started = performance.now();
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.tick = this.tick.bind(this); this.tick(this.started);
  }
  setState(state) { this.state = state; }
  setLevel(value) { this.level = Math.min(1, Math.max(0, value || 0)); }
  point(x) { this.gaze = Math.max(-1, Math.min(1, x)); }
  tick(now) {
    const t = (now - this.started) / 1000;
    if (this.enabled && !this.reduced.matches && !document.hidden) {
      const breathe = Math.sin(t * 1.22), sway = Math.sin(t * .42);
      const listen = this.state === 'listening' ? -0.65 : 0;
      const think = this.state === 'thinking' ? Math.sin(t * .7) * .35 : 0;
      const speaking = this.state === 'speaking' ? this.level * 1.4 : 0;
      this.element.style.transform = `translate3d(${sway * 1.5}px,${breathe * 1.7 - speaking}px,0) rotate(${sway * .28 + this.gaze * .22 + listen + think}deg) scale(${1 + (breathe + 1) * .0016})`;
    } else this.element.style.transform = 'none';
    this.meter.style.setProperty('--level', String(this.level));
    this.frame = requestAnimationFrame(this.tick);
  }
  destroy() { cancelAnimationFrame(this.frame); }
}
