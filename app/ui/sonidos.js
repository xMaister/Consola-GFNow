// Sonidos de navegación sintetizados (sin archivos). Muy suaves; se activan en Ajustes.
export class Sonidos {
  constructor() { this.activados = false; this.volumen = 0.5; this.ctx = null; }

  configurar({ activados, volumen }) { this.activados = !!activados; this.volumen = volumen ?? 0.5; }

  tono(frecuencias, duracion, ganancia, tipo = 'sine') {
    if (!this.activados) return;
    try {
      this.ctx = this.ctx || new AudioContext();
      const t = this.ctx.currentTime;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(ganancia * this.volumen, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
      g.connect(this.ctx.destination);
      const o = this.ctx.createOscillator();
      o.type = tipo;
      o.frequency.setValueAtTime(frecuencias[0], t);
      if (frecuencias[1]) o.frequency.exponentialRampToValueAtTime(frecuencias[1], t + duracion * 0.8);
      o.connect(g);
      o.start(t);
      o.stop(t + duracion + 0.02);
    } catch (_) { /* sin audio */ }
  }

  mover() { this.tono([1400], 0.045, 0.035); }
  aceptar() { this.tono([660, 990], 0.12, 0.06); }
  atras() { this.tono([620, 420], 0.11, 0.05); }
  limite() { this.tono([180], 0.07, 0.04, 'triangle'); }
}
