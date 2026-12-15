import type { MusicMood, SoundCue } from "./cues";
import { MUSIC_FILES, SOUND_FILES } from "./manifest";

export interface SoundLevels {
  muted: boolean;
  /** 0 to 1. */
  music: number;
  /** 0 to 1. */
  effects: number;
}

/**
 * Plays sound effects and music with the Web Audio API. Recorded files from the
 * manifest are used when they exist; otherwise each cue is a short sound made
 * in code, and the music is a slow generated melody on a Japanese pentatonic
 * scale (hirajoshi) whose pace follows the mood. Browsers only allow sound
 * after the player clicks, so nothing plays until `unlock` runs.
 */
export class SoundDirector {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private levels: SoundLevels;
  private mood: MusicMood = "silent";
  private musicTimer: ReturnType<typeof setTimeout> | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicGain: GainNode | null = null;

  constructor(levels: SoundLevels) {
    this.levels = levels;
  }

  /** Call from a click or key press. */
  unlock(): void {
    if (typeof AudioContext === "undefined") return;
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.musicBus = this.context.createGain();
      this.effectsBus = this.context.createGain();
      this.musicBus.connect(this.master);
      this.effectsBus.connect(this.master);
      this.master.connect(this.context.destination);
      this.applyLevels();
      const wanted = this.mood;
      this.mood = "silent";
      this.setMood(wanted);
    }
    if (this.context.state === "suspended") void this.context.resume();
  }

  setLevels(levels: SoundLevels): void {
    this.levels = levels;
    this.applyLevels();
  }

  private applyLevels(): void {
    if (!this.context || !this.master || !this.musicBus || !this.effectsBus) return;
    const now = this.context.currentTime;
    this.master.gain.setTargetAtTime(this.levels.muted ? 0 : 1, now, 0.05);
    this.musicBus.gain.setTargetAtTime(this.levels.music * 0.6, now, 0.1);
    this.effectsBus.gain.setTargetAtTime(this.levels.effects, now, 0.05);
  }

  /** Plays cues one after another, a little apart, the way the moves happen. */
  playAll(cues: SoundCue[]): void {
    cues.forEach((cue, i) => setTimeout(() => this.play(cue), i * 140));
  }

  play(cue: SoundCue): void {
    if (!this.context || !this.effectsBus) return;
    const files = SOUND_FILES[cue];
    if (files && files.length > 0) {
      const url = files[Math.floor(Math.random() * files.length)] as string;
      void this.load(url).then((buffer) => {
        if (buffer) this.playBuffer(buffer, this.effectsBus as GainNode);
        else this.synth(cue);
      });
      return;
    }
    this.synth(cue);
  }

  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!this.context || !this.musicBus) return;
    this.stopMusic();
    if (mood === "silent") return;
    const file = MUSIC_FILES[mood];
    if (file) {
      void this.load(file).then((buffer) => {
        if (!buffer || this.mood !== mood || !this.context || !this.musicBus) return;
        const gain = this.context.createGain();
        gain.gain.setValueAtTime(0, this.context.currentTime);
        gain.gain.linearRampToValueAtTime(1, this.context.currentTime + 2);
        gain.connect(this.musicBus);
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(gain);
        source.start();
        this.musicSource = source;
        this.musicGain = gain;
      });
      return;
    }
    this.generativeMusic(mood);
  }

  stop(): void {
    this.stopMusic();
    void this.context?.close();
    this.context = null;
  }

  private stopMusic(): void {
    if (this.musicTimer) clearTimeout(this.musicTimer);
    this.musicTimer = null;
    if (this.musicSource && this.musicGain && this.context) {
      const source = this.musicSource;
      this.musicGain.gain.setTargetAtTime(0, this.context.currentTime, 0.6);
      setTimeout(() => source.stop(), 3000);
    }
    this.musicSource = null;
    this.musicGain = null;
  }

  private load(url: string): Promise<AudioBuffer | null> {
    let pending = this.buffers.get(url);
    if (!pending) {
      const context = this.context;
      pending = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
        .then((data) => (context ? context.decodeAudioData(data) : null))
        .catch(() => null);
      this.buffers.set(url, pending);
    }
    return pending;
  }

  private playBuffer(buffer: AudioBuffer, bus: GainNode): void {
    if (!this.context) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.95 + Math.random() * 0.1;
    source.connect(bus);
    source.start();
  }

  // ---------- Placeholder sounds made in code ----------

  /** A short tone with an attack and a decay. */
  private tone(
    freq: number,
    start: number,
    length: number,
    type: OscillatorType,
    volume: number,
    bus?: GainNode,
    glideTo?: number,
  ): void {
    const ctx = this.context;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain);
    gain.connect(bus ?? (this.effectsBus as GainNode));
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  /** Filtered noise: footsteps, rustles and splashes. */
  private noise(
    start: number,
    length: number,
    filterFreq: number,
    q: number,
    volume: number,
    type: BiquadFilterType = "bandpass",
  ): void {
    const ctx = this.context;
    if (!ctx || !this.effectsBus) return;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * length));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.effectsBus);
    source.start(start);
  }

  private synth(cue: SoundCue): void {
    const ctx = this.context;
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    switch (cue) {
      case "step-plain":
        this.noise(t, 0.08, 900, 1.2, 0.5);
        break;
      case "step-grass":
        this.noise(t, 0.16, 3500, 0.7, 0.35, "highpass");
        break;
      case "step-stone":
        this.noise(t, 0.05, 2200, 4, 0.7);
        this.tone(1800, t, 0.05, "square", 0.03);
        break;
      case "step-wood":
        this.tone(190, t, 0.12, "triangle", 0.35);
        this.noise(t, 0.04, 600, 3, 0.4);
        break;
      case "step-water":
        this.noise(t, 0.25, 700, 0.8, 0.45, "lowpass");
        this.tone(600, t + 0.02, 0.18, "sine", 0.12, undefined, 1400);
        break;
      case "step-sand":
        this.noise(t, 0.2, 2600, 0.5, 0.25);
        break;
      case "step-mire":
        this.noise(t, 0.3, 500, 0.7, 0.4, "lowpass");
        this.tone(140, t + 0.05, 0.25, "sine", 0.15, undefined, 90);
        break;
      case "step-sinkhole":
        this.noise(t, 0.25, 1400, 0.6, 0.3);
        this.tone(120, t + 0.08, 0.3, "triangle", 0.12, undefined, 70);
        break;
      case "capture":
        this.noise(t, 0.3, 400, 0.7, 0.6, "lowpass");
        this.tone(220, t, 0.25, "triangle", 0.25, undefined, 110);
        break;
      case "master-captured":
        this.noise(t, 0.5, 300, 0.7, 0.7, "lowpass");
        this.tone(110, t, 0.9, "sine", 0.4, undefined, 55);
        break;
      case "temple-reached":
        [523, 659, 784].forEach((f, i) => this.tone(f, t + i * 0.12, 0.8, "sine", 0.18));
        break;
      case "spirit-swap":
        this.tone(400, t, 0.35, "sine", 0.18, undefined, 900);
        this.tone(900, t + 0.08, 0.35, "sine", 0.12, undefined, 400);
        break;
      case "card-pass":
        this.noise(t, 0.22, 5000, 0.6, 0.18, "highpass");
        break;
      case "card-take-reserve":
      case "draft-pick":
        this.noise(t, 0.12, 4000, 1, 0.22);
        this.tone(880, t + 0.05, 0.12, "sine", 0.08);
        break;
      case "pass":
        this.tone(330, t, 0.3, "sine", 0.12, undefined, 262);
        break;
      case "coin-flip":
        [0, 0.09, 0.17, 0.24, 0.3].forEach((d, i) => this.tone(2400 - i * 150, t + d, 0.05, "square", 0.04));
        this.tone(1320, t + 0.42, 0.5, "sine", 0.15);
        break;
      case "ninja-hidden":
        this.noise(t, 0.3, 1200, 0.5, 0.12, "lowpass");
        break;
      case "ninja-reveal":
        this.tone(1600, t, 0.08, "square", 0.05, undefined, 3200);
        this.noise(t + 0.05, 0.2, 6000, 0.5, 0.3, "highpass");
        break;
      case "reserve-draw":
        this.tone(660, t, 0.2, "sine", 0.1);
        this.tone(990, t + 0.1, 0.25, "sine", 0.08);
        break;
      case "win":
        [392, 494, 587, 784].forEach((f, i) => this.tone(f, t + 0.3 + i * 0.16, 1.1, "triangle", 0.16));
        break;
      case "lose":
        [392, 349, 311, 262].forEach((f, i) => this.tone(f, t + 0.3 + i * 0.2, 1, "sine", 0.14));
        break;
      case "select":
        this.tone(1200, t, 0.06, "sine", 0.06);
        break;
    }
  }

  /** A slow plucked melody on the hirajoshi scale; faster and lower when tense. */
  private generativeMusic(mood: MusicMood): void {
    const scale = [0, 2, 3, 7, 8]; // hirajoshi intervals in semitones
    const root = mood === "tense" ? 146.83 : 196; // D3 when tense, G3 when calm
    const gap = mood === "tense" ? 420 : mood === "finale" ? 700 : 950;
    let step = 0;
    const tick = () => {
      if (!this.context || this.mood !== mood || !this.musicBus) return;
      const degree = scale[Math.floor(Math.random() * scale.length)] as number;
      const octave = Math.random() < 0.3 ? 2 : 1;
      const freq = root * octave * Math.pow(2, degree / 12);
      const t = this.context.currentTime + 0.02;
      this.tone(freq, t, mood === "tense" ? 0.9 : 2.2, "triangle", 0.08, this.musicBus);
      if (step % 4 === 0) this.tone(root / 2, t, 3, "sine", 0.06, this.musicBus);
      step++;
      const jitter = gap * (0.6 + Math.random() * 0.8);
      this.musicTimer = setTimeout(tick, mood === "finale" && step > 12 ? 2600 : jitter);
    };
    tick();
  }
}
