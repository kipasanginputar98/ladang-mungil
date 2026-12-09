// Efek suara sederhana yang disintesis dengan Web Audio (tanpa file audio).
type Sfx = 'hoe' | 'water' | 'plant' | 'harvest' | 'coin' | 'click' | 'error' | 'sleep' | 'talk' | 'step' | 'refill';

function readMuted(): boolean {
  try {
    return localStorage.getItem('ladang-mungil:muted') === '1';
  } catch {
    return false;
  }
}

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = readMuted();

  /** Harus dipanggil dari gesture pengguna (tap/klik/tombol) karena aturan browser. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem('ladang-mungil:muted', m ? '1' : '0');
    } catch {
      /* penyimpanan tidak tersedia */
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol = 0.5, delay = 0, slideTo?: number): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, freq: number, vol = 0.5, delay = 0, type: BiquadFilterType = 'lowpass'): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  play(s: Sfx): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    switch (s) {
      case 'hoe':
        this.noise(0.12, 900, 0.7);
        this.tone(110, 0.1, 'square', 0.25, 0, 60);
        break;
      case 'water':
        this.noise(0.35, 2500, 0.25, 0, 'bandpass');
        this.tone(900, 0.08, 'sine', 0.15, 0.05, 1400);
        break;
      case 'refill':
        for (let i = 0; i < 4; i++) this.tone(500 + i * 120, 0.08, 'sine', 0.2, i * 0.06, 700 + i * 150);
        break;
      case 'plant':
        this.tone(520, 0.08, 'triangle', 0.4);
        this.tone(780, 0.1, 'triangle', 0.3, 0.06);
        break;
      case 'harvest':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.12, 'square', 0.18, i * 0.05));
        break;
      case 'coin':
        this.tone(988, 0.08, 'square', 0.2);
        this.tone(1319, 0.2, 'square', 0.2, 0.07);
        break;
      case 'click':
        this.tone(660, 0.04, 'square', 0.15);
        break;
      case 'error':
        this.tone(180, 0.15, 'sawtooth', 0.2, 0, 120);
        break;
      case 'talk':
        this.tone(320 + Math.random() * 80, 0.04, 'square', 0.08);
        break;
      case 'step':
        this.noise(0.04, 600, 0.08);
        break;
      case 'sleep':
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.35, 'sine', 0.3, i * 0.22));
        break;
    }
  }
}
