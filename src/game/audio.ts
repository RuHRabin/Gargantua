// An original procedural organ score, an audible clock-comparison cue and the ship's effects.
//
// Every sound is synthesised here, but not while you fly. The organ, its long reverb and each one-shot are
// rendered once into short buffers by an OfflineAudioContext (off the main thread, before launch), so in
// flight the audio thread only mixes a few samples. The previous live graph ran a 5.5 s stereo convolver and
// up to a hundred oscillators beside the renderer, which starved phone audio threads into crackling, and it
// had no limiter, so stacked chimes clipped.
const CHORDS: number[][] = [
  [57, 64, 69, 72, 76], // Am
  [53, 60, 65, 69, 72], // F
  [48, 55, 60, 64, 67], // C
  [55, 62, 67, 71, 74], // G
  [52, 59, 64, 67, 71], // Em
  [53, 60, 65, 69, 74], // Fadd
];
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

const CHORD_SECONDS = 9;
const ORGAN_SECONDS = CHORDS.length * CHORD_SECONDS;
const ORGAN_TAIL = 8;
const MAX_VOICES = 6;
/** Chimes are rendered at a few pitches and shifted at most four semitones to reach the rest. */
const CHIME_ANCHORS = [54, 62, 70, 78, 86];

type Samples = Map<string, AudioBuffer>;
type Voice = { source: AudioBufferSourceNode; gain: GainNode };

function makeOfflineContext(seconds: number, rate: number) {
  const Offline = window.OfflineAudioContext
    || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  try { return new Offline(2, Math.ceil(seconds * rate), rate); }
  catch { return new Offline(2, Math.ceil(seconds * 44100), 44100); } // older Safari only renders at 44.1 kHz
}

/** A hall that darkens as it decays, the way air and stone absorb the highs first. */
function makeImpulse(ctx: BaseAudioContext, seconds: number) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const decay = Math.exp(-6.9 / length);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let level = 1;
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const open = 0.62 - 0.5 * (i / length);
      smooth += ((Math.random() * 2 - 1) - smooth) * open;
      data[i] = smooth * level * Math.min(1, i / 400);
      level *= decay;
    }
  }
  return buffer;
}

/** Scale a rendered buffer to a known peak, so playback gains mean the same thing for every sound. */
function normalise(buffer: AudioBuffer, peak = 1) {
  let max = 1e-6;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > max) max = a; }
  }
  const k = peak / max;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= k;
  }
  return buffer;
}

/** Fold the audio after `seconds` back onto the start, so release and reverb tails survive the loop point. */
function foldLoop(ctx: BaseAudioContext, rendered: AudioBuffer, seconds: number) {
  const length = Math.floor(seconds * rendered.sampleRate);
  const loop = ctx.createBuffer(rendered.numberOfChannels, length, rendered.sampleRate);
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    const from = rendered.getChannelData(c);
    const to = loop.getChannelData(c);
    to.set(from.subarray(0, length));
    for (let i = length; i < from.length; i++) to[i - length] += from[i];
  }
  return loop;
}

/** Play one enveloped partial into `out`. */
function note(ctx: BaseAudioContext, out: AudioNode, type: OscillatorType, freq: number, at: number, peak: number, attack: number, end: number) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, 0);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + end);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + end + 0.02);
}

/** Render a one-shot with its reverb already in it. */
async function renderShot(seconds: number, wet: number, build: (ctx: OfflineAudioContext, out: AudioNode) => void) {
  const ctx = makeOfflineContext(seconds, 44100);
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  if (wet > 0) {
    const hall = ctx.createConvolver();
    hall.buffer = makeImpulse(ctx, Math.min(3, seconds));
    const send = ctx.createGain();
    send.gain.value = wet;
    bus.connect(send).connect(hall).connect(ctx.destination);
  }
  build(ctx, bus);
  // Fade the last moment so a truncated tail never ends on a click.
  const buffer = normalise(await ctx.startRendering());
  const fade = Math.floor(buffer.sampleRate * 0.25);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < fade && i < d.length; i++) d[d.length - 1 - i] *= i / fade;
  }
  return buffer;
}

async function renderOrgan() {
  const ctx = makeOfflineContext(ORGAN_SECONDS + ORGAN_TAIL, 24000);
  // One pipe rank as a single wavetable: 16', 8', 4' and mixture partials in one oscillator instead of four.
  const real = new Float32Array(17);
  const imag = new Float32Array([0, 0.3, 1, 0.08, 0.38, 0.03, 0.12, 0, 0.13, 0, 0.03, 0, 0.05, 0, 0, 0, 0.035]);
  const pipe = ctx.createPeriodicWave(real, imag, { disableNormalization: true });
  const mix = ctx.createGain();
  mix.gain.value = 0.1;
  mix.connect(ctx.destination);
  const hall = ctx.createConvolver();
  hall.buffer = makeImpulse(ctx, 4);
  const send = ctx.createGain();
  send.gain.value = 0.8;
  mix.connect(send).connect(hall).connect(ctx.destination);
  CHORDS.forEach((chord, index) => {
    const at = index * CHORD_SECONDS;
    chord.forEach((midi, i) => {
      const g = ctx.createGain();
      const level = i === 0 ? 0.55 : 0.3;
      g.gain.setValueAtTime(0, 0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(level, at + 3.6);
      g.gain.setValueAtTime(level, at + CHORD_SECONDS);
      g.gain.linearRampToValueAtTime(0, at + CHORD_SECONDS + 3.8);
      g.connect(mix);
      for (const detune of [-3.5, 3.5]) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(pipe);
        o.frequency.value = mtof(midi) / 2; // partial 2 is the written pitch, partial 1 the octave below
        o.detune.value = detune + (Math.random() - 0.5) * 2;
        o.connect(g);
        o.start(at);
        o.stop(at + CHORD_SECONDS + 3.9);
      }
    });
  });
  return normalise(foldLoop(ctx, await ctx.startRendering(), ORGAN_SECONDS));
}

/** Engine noise, crossfaded into itself so the loop point is inaudible. */
function makeRumble(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate;
  const length = rate * 4;
  const cross = Math.floor(rate * 0.3);
  const raw = new Float32Array(length + cross);
  let low = 0;
  for (let i = 0; i < raw.length; i++) {
    low += ((Math.random() * 2 - 1) - low) * 0.09;
    raw[i] = low;
  }
  const buffer = ctx.createBuffer(1, length, rate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) d[i] = raw[i];
  for (let i = 0; i < cross; i++) {
    const k = i / cross;
    d[i] = raw[i] * Math.sqrt(k) + raw[length + i] * Math.sqrt(1 - k);
  }
  return normalise(buffer);
}

export class CosmicAudio {
  ctx: AudioContext | null = null;
  muted = false;
  /** Phone speakers roll off below about 200 Hz; pushing bass at them only makes them rattle. */
  readonly smallSpeaker = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

  private input!: GainNode;
  private master!: GainNode;
  private fader!: GainNode;
  private organGain!: GainNode;
  private organFilter!: BiquadFilterNode;
  private thrustGain!: GainNode;
  private thrustFilter!: BiquadFilterNode;
  private solarGain?: GainNode;
  private ionGain?: GainNode;
  private lastIonAmount = -1;
  private samples: Samples = new Map();
  private baking: Promise<void> | null = null;
  private organPlaying = false;
  private voices: Voice[] = [];
  private tickTimer = 0;
  private wantRunning = true;
  private suspendTimer = 0;
  private closed = false;

  /** Render every sound ahead of time. Needs no user gesture, so it can run while the title screen is up. */
  prepare() {
    this.baking ??= this.bake().catch(() => { /* Without offline rendering the game simply plays quieter. */ });
    return this.baking;
  }

  private async bake() {
    const s = this.samples;
    s.set("tick", await renderShot(0.4, 0.05, (ctx, out) => {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 2600;
      f.connect(out);
      note(ctx, f, "square", 1800, 0, 1, 0.002, 0.045);
    }));
    for (const midi of CHIME_ANCHORS) {
      s.set(`chime${midi}`, await renderShot(3.2, 0.5, (ctx, out) => {
        [0, 7, 12, 19].forEach((iv, k) => note(ctx, out, "sine", mtof(midi + iv), k * 0.06, 0.3 - k * 0.04, 0.012, 1.6));
      }));
    }
    s.set("boom", await renderShot(4, 0.35, (ctx, out) => {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(96, 0);
      o.frequency.exponentialRampToValueAtTime(27, 3);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(0.6, 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, 3.6);
      o.connect(g).connect(out);
      o.start();
      // Debris crunch: the mid-range part of an impact, and the part a phone can actually reproduce.
      const n = ctx.createBufferSource();
      n.buffer = makeRumble(ctx);
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(1500, 0);
      f.frequency.exponentialRampToValueAtTime(140, 1.4);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0, 0);
      ng.gain.linearRampToValueAtTime(0.55, 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, 1.6);
      n.connect(f).connect(ng).connect(out);
      n.start();
    }));
    for (const stars of [1, 2, 3]) {
      const notes = stars === 3 ? [60, 64, 67, 72, 76, 79] : stars === 2 ? [60, 64, 67, 72] : [60, 64, 67];
      s.set(`fanfare${stars}`, await renderShot(5, 0.55, (ctx, out) => {
        notes.forEach((midi, i) => {
          const last = i === notes.length - 1;
          note(ctx, out, last ? "triangle" : "sine", mtof(midi), i * 0.13, 0.2, 0.015, last ? 2.6 : 0.9);
        });
        // A soft high shimmer under the final chord for a perfect run.
        if (stars === 3) [84, 88, 91].forEach((midi, i) => note(ctx, out, "sine", mtof(midi), 0.75 + i * 0.05, 0.05, 0.4, 3.2));
      }));
    }
    s.set("organ", await renderOrgan());
    this.startOrgan();
  }

  init() {
    if (this.closed) return;
    void this.prepare();
    if (this.ctx) { this.wake(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    // A phone drawing a black hole cannot also refill a 3 ms audio buffer on time. A tenth of a second of
    // slack removes the dropouts, and nothing here is timed tightly enough for the delay to be noticed.
    const ctx = new AC({ latencyHint: this.smallSpeaker ? 0.1 : "balanced" });
    this.ctx = ctx;
    this.buildGraph(ctx);
    // iOS parks the context as "interrupted" after a call, Siri or a lock; the next tap brings it back.
    window.addEventListener("pointerup", this.wake);
    this.startOrgan();
    this.wake();
  }

  /** sources -> input -> speaker high-pass -> master -> limiter -> soft clip -> fader -> output */
  private buildGraph(ctx: AudioContext) {
    const t = ctx.currentTime;
    this.input = ctx.createGain();
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = this.smallSpeaker ? 130 : 28;
    this.master = ctx.createGain();
    this.master.gain.setValueAtTime(0, t);
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.85, t + 2.5);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 8;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.22;
    // Browsers add make-up gain after a compressor; take it back out so the ceiling stays below full scale.
    const trim = ctx.createGain();
    trim.gain.value = 0.7;
    // Last line of defence: straight up to 0.7, then a smooth shoulder that can never pass 0.95.
    const guard = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 1024 - 1);
      const a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25));
    }
    guard.curve = curve;
    this.fader = ctx.createGain();
    this.input.connect(highpass).connect(this.master).connect(limiter).connect(trim).connect(guard).connect(this.fader).connect(ctx.destination);

    this.organFilter = ctx.createBiquadFilter();
    this.organFilter.type = "lowpass";
    this.organFilter.frequency.value = 900;
    this.organFilter.Q.value = 0.5;
    this.organGain = ctx.createGain();
    this.organGain.gain.value = 0.26;
    this.organFilter.connect(this.organGain).connect(this.input);

    const noise = ctx.createBufferSource();
    noise.buffer = makeRumble(ctx);
    noise.loop = true;
    this.thrustFilter = ctx.createBiquadFilter();
    this.thrustFilter.type = "lowpass";
    this.thrustFilter.frequency.value = 260;
    this.thrustGain = ctx.createGain();
    this.thrustGain.gain.value = 0;
    noise.connect(this.thrustFilter).connect(this.thrustGain).connect(this.input);
    noise.start();
  }

  private startOrgan() {
    const buffer = this.samples.get("organ");
    if (!this.ctx || !buffer || this.organPlaying || this.closed) return;
    this.organPlaying = true;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(this.organFilter);
    source.start();
  }

  /** One-shots share a small pool: past the limit the oldest is faded out instead of piling onto the mix. */
  private play(name: string, gain: number, rate = 1) {
    const buffer = this.samples.get(name);
    if (!this.ctx || !buffer || this.muted || !this.wantRunning) return;
    const t = this.ctx.currentTime;
    if (this.voices.length >= MAX_VOICES) {
      const oldest = this.voices.shift()!;
      oldest.gain.gain.setTargetAtTime(0, t, 0.02);
      oldest.source.stop(t + 0.12);
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    source.connect(g).connect(this.input);
    const voice = { source, gain: g };
    source.onended = () => {
      source.disconnect();
      g.disconnect();
      const at = this.voices.indexOf(voice);
      if (at >= 0) this.voices.splice(at, 1);
    };
    this.voices.push(voice);
    source.start();
  }

  tick(strong = false) {
    this.play("tick", strong ? 0.1 : 0.07, strong ? 1.33 : 1);
  }

  chime(pitch = 76, vol = 0.12) {
    let anchor = CHIME_ANCHORS[0];
    for (const a of CHIME_ANCHORS) if (Math.abs(a - pitch) < Math.abs(anchor - pitch)) anchor = a;
    this.play(`chime${anchor}`, vol * 2, Math.pow(2, (pitch - anchor) / 12));
  }

  boom() {
    this.play("boom", 0.6);
  }

  /** Level-complete fanfare: a rising arpeggio that adds a note and a shimmer per star earned. */
  fanfare(stars: 1 | 2 | 3) {
    this.play(`fanfare${stars}`, 0.4);
  }

  /** dilation: time multiplier; proximity 0..1; thrust 0..1 */
  update(dt: number, dilation: number, proximity: number, thrust: number, ticking: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.organFilter.frequency.setTargetAtTime((this.smallSpeaker ? 1100 : 620) + proximity * 3200, t, 0.5);
    this.organGain.gain.setTargetAtTime(0.24 + proximity * 0.14, t, 0.8);
    this.thrustGain.gain.setTargetAtTime(thrust * (this.smallSpeaker ? 0.3 : 0.38), t, 0.08);
    this.thrustFilter.frequency.setTargetAtTime((this.smallSpeaker ? 520 : 240) + thrust * 260, t, 0.12);
    if (ticking) {
      const interval = Math.max(0.09, 1.25 / dilation);
      this.tickTimer += dt;
      if (this.tickTimer >= interval) {
        this.tickTimer = Math.min(this.tickTimer - interval, interval);
        this.tick(dilation > 3);
      }
    }
  }

  /** Shimmering tone that tracks how much light the solar arrays are drinking in. */
  setSolar(amount: number) {
    if (!this.ctx) return;
    if (!this.solarGain) {
      if (amount <= 0) return;
      this.solarGain = this.makeDrone("triangle", 1180, 0.27, 180, 1400, 2.2);
    }
    this.solarGain.gain.setTargetAtTime(Math.min(0.055, amount * 0.055), this.ctx.currentTime, 0.35);
  }

  /** The thin, steady whine of an ion thruster: a high tone with a slow beat, nothing like the chemical rumble. */
  setIon(amount: number) {
    if (!this.ctx) return;
    const target = Math.min(0.04, amount * 0.04);
    if (Math.abs(target - this.lastIonAmount) < 0.002) return;
    this.lastIonAmount = target;
    if (!this.ionGain) {
      if (target <= 0) return;
      this.ionGain = this.makeDrone("sawtooth", 410, 3.1, 6, 1900, 3.4);
    }
    this.ionGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  private makeDrone(type: OscillatorType, freq: number, wobbleHz: number, wobble: number, band: number, q: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = wobbleHz;
    const depth = ctx.createGain();
    depth.gain.value = wobble;
    lfo.connect(depth).connect(osc.frequency);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = band;
    f.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(f).connect(gain).connect(this.input);
    osc.start();
    lfo.start();
    return gain;
  }

  setMuted(m: boolean) {
    if (this.muted === m) return;
    this.muted = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(m ? 0 : 0.85, t, 0.15);
  }

  private wake = () => {
    if (!this.ctx || !this.wantRunning || this.ctx.state === "running" || this.ctx.state === "closed") return;
    void this.ctx.resume().catch(() => {});
  };

  /** Fade before suspending and after resuming: cutting a waveform mid-cycle is heard as a pop. */
  setSuspended(suspended: boolean) {
    this.wantRunning = !suspended;
    if (!this.ctx || this.ctx.state === "closed") return;
    window.clearTimeout(this.suspendTimer);
    this.fader.gain.cancelScheduledValues(this.ctx.currentTime);
    this.fader.gain.setTargetAtTime(suspended ? 0 : 1, this.ctx.currentTime, 0.03);
    if (!suspended) { this.wake(); return; }
    this.suspendTimer = window.setTimeout(() => { void this.ctx?.suspend().catch(() => {}); }, 180);
  }

  dispose() {
    this.closed = true;
    window.clearTimeout(this.suspendTimer);
    window.removeEventListener("pointerup", this.wake);
    if (this.ctx && this.ctx.state !== "closed") void this.ctx.close().catch(() => {});
  }
}
