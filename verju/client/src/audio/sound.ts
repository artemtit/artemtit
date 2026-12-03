import { useSettings } from '../store/settings';

/**
 * Звуки синтезируются WebAudio — без файлов и сторонних ассетов.
 */
export type SoundName = 'deal' | 'place' | 'select' | 'flip' | 'bust' | 'truth' | 'win' | 'lose' | 'notify' | 'turn';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function ensure(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Браузеры разрешают звук только после жеста пользователя. */
export function unlockAudio(): void {
  ensure();
}

function tone(c: AudioContext, out: AudioNode, freq: number, start: number, dur: number, type: OscillatorType, peak: number): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

function noise(c: AudioContext, out: AudioNode, start: number, dur: number, freq: number, q: number, peak: number, filter: BiquadFilterType = 'bandpass'): void {
  if (!noiseBuffer) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, start);
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(out);
  src.start(start, Math.random() * 0.5);
  src.stop(start + dur + 0.05);
}

const recipes: Record<SoundName, (c: AudioContext, out: AudioNode, t: number) => void> = {
  deal(c, out, t) {
    for (let i = 0; i < 9; i++) noise(c, out, t + i * 0.07, 0.07, 2400 + i * 120, 1.2, 0.35);
  },
  place(c, out, t) {
    noise(c, out, t, 0.12, 900, 0.9, 0.5);
    tone(c, out, 110, t, 0.14, 'sine', 0.35);
  },
  select(c, out, t) {
    noise(c, out, t, 0.04, 4200, 3, 0.18, 'highpass');
  },
  flip(c, out, t) {
    noise(c, out, t, 0.05, 3000, 2, 0.35);
    noise(c, out, t + 0.06, 0.05, 3600, 2, 0.3);
  },
  bust(c, out, t) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, out, f, t + i * 0.07, 0.35, 'triangle', 0.28));
    noise(c, out, t, 0.25, 6000, 0.7, 0.12, 'highpass');
  },
  truth(c, out, t) {
    tone(c, out, 392, t, 0.22, 'square', 0.08);
    tone(c, out, 311.13, t + 0.16, 0.38, 'square', 0.08);
  },
  win(c, out, t) {
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
      tone(c, out, f, t + i * 0.11, i === 5 ? 0.9 : 0.3, 'triangle', 0.3),
    );
    tone(c, out, 261.63, t + 0.55, 0.9, 'sine', 0.2);
  },
  lose(c, out, t) {
    [392, 349.23, 311.13, 261.63].forEach((f, i) => tone(c, out, f, t + i * 0.2, 0.45, 'sine', 0.25));
  },
  notify(c, out, t) {
    tone(c, out, 880, t, 0.18, 'sine', 0.15);
    tone(c, out, 1318.5, t + 0.08, 0.25, 'sine', 0.12);
  },
  turn(c, out, t) {
    tone(c, out, 660, t, 0.15, 'sine', 0.14);
    tone(c, out, 990, t + 0.1, 0.22, 'sine', 0.14);
  },
};

export function playSound(name: SoundName): void {
  const { sound, volume } = useSettings.getState();
  if (!sound || volume <= 0) return;
  const c = ensure();
  if (!c || !master) return;
  master.gain.value = volume;
  recipes[name](c, master, c.currentTime + 0.01);
}
