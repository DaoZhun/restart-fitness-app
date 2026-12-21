// =========================================================
// Workout Audio & Offline Media Store
// - Phase-adaptive Web Audio procedural workout EDM beat engine
// - IndexedDB storage for custom local MP3/M4A BGM & MP4 exercise videos
// =========================================================

const MediaStore = {
  DB_NAME: 'restart_fitness_media_db',
  STORE: 'media_blobs',
  dbPromise: null,
  objectUrls: {},

  open() {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(this.STORE)) {
          db.createObjectStore(this.STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  },

  async save(key, fileOrBlob, metaName = '') {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE, 'readwrite');
      tx.objectStore(this.STORE).put({ blob: fileOrBlob, name: metaName || fileOrBlob.name || key, savedAt: Date.now() }, key);
      tx.oncomplete = () => {
        if (this.objectUrls[key]) {
          URL.revokeObjectURL(this.objectUrls[key]);
          delete this.objectUrls[key];
        }
        resolve(true);
      };
      tx.onerror = () => reject(tx.error);
    });
  },

  async get(key) {
    const db = await this.open();
    return new Promise((resolve) => {
      const tx = db.transaction(this.STORE, 'readonly');
      const req = tx.objectStore(this.STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  },

  async getUrl(key) {
    if (this.objectUrls[key]) return this.objectUrls[key];
    const rec = await this.get(key);
    if (!rec || !rec.blob) return null;
    const url = URL.createObjectURL(rec.blob);
    this.objectUrls[key] = url;
    return url;
  },

  async remove(key) {
    const db = await this.open();
    return new Promise((resolve) => {
      const tx = db.transaction(this.STORE, 'readwrite');
      tx.objectStore(this.STORE).delete(key);
      tx.oncomplete = () => {
        if (this.objectUrls[key]) {
          URL.revokeObjectURL(this.objectUrls[key]);
          delete this.objectUrls[key];
        }
        resolve(true);
      };
      tx.onerror = () => resolve(false);
    });
  },

  async listKeys() {
    const db = await this.open();
    return new Promise((resolve) => {
      const tx = db.transaction(this.STORE, 'readonly');
      const req = tx.objectStore(this.STORE).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  }
};

// =========================================================
// Phase-Adaptive Workout Music Engine
// Phases: 'warmup' (112 BPM) | 'strength' (126 BPM) | 'cardio' (140 BPM) | 'rest' (88 BPM)
// =========================================================
const MUSIC_PHASES = {
  warmup: {
    label: '热身律动 · 112 BPM',
    bpm: 112,
    bass: [110, 0, 110, 0, 130.8, 0, 146.8, 0, 110, 0, 110, 0, 164.8, 0, 146.8, 0],
    lead: [440, 0, 523.2, 0, 587.3, 0, 523.2, 0, 440, 0, 392, 0, 440, 0, 0, 0],
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    hat:  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    snare:[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]
  },
  strength: {
    label: '力量重拍 · 126 BPM',
    bpm: 126,
    bass: [82.4, 82.4, 0, 82.4, 98, 0, 82.4, 0, 73.4, 73.4, 0, 73.4, 98, 0, 110, 0],
    lead: [329.6, 0, 392, 0, 440, 0, 392, 329.6, 293.6, 0, 329.6, 0, 392, 0, 440, 0],
    kick: [1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0],
    hat:  [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1],
    snare:[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1]
  },
  cardio: {
    label: '高燃冲刺 · 140 BPM',
    bpm: 140,
    bass: [110, 0, 110, 110, 130.8, 0, 146.8, 0, 164.8, 0, 146.8, 130.8, 110, 0, 98, 0],
    lead: [440, 523.2, 659.2, 523.2, 587.3, 659.2, 784, 659.2, 880, 784, 659.2, 587.3, 523.2, 587.3, 659.2, 0],
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
    hat:  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    snare:[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]
  },
  rest: {
    label: '回气舒缓 · 88 BPM',
    bpm: 88,
    bass: [130.8, 0, 0, 0, 164.8, 0, 0, 0, 146.8, 0, 0, 0, 123.5, 0, 0, 0],
    lead: [523.2, 0, 0, 659.2, 0, 0, 587.3, 0, 493.9, 0, 0, 523.2, 0, 0, 0, 0],
    kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    hat:  [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    snare:[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  }
};

const WorkoutMusic = {
  enabled: true,
  volume: 0.42,
  playing: false,
  phase: 'strength',
  step: 0,
  nextNoteTime: 0,
  schedTimer: null,
  masterGain: null,
  duckTimer: null,
  customAudioEl: null,
  usingCustom: false,
  noiseBuffer: null,

  ensureGain() {
    const ctx = VoiceCoach.getAudioContext();
    if (!ctx) return null;
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(ctx.destination);
    }
    if (!this.noiseBuffer) {
      const bufSize = ctx.sampleRate * 0.2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    return ctx;
  },

  setVolume(v) {
    this.volume = Math.max(0.05, Math.min(1, Number(v) || 0.42));
    if (this.masterGain && VoiceCoach.audioCtx) {
      this.masterGain.gain.setTargetAtTime(this.volume, VoiceCoach.audioCtx.currentTime, 0.05);
    }
    if (this.customAudioEl) {
      this.customAudioEl.volume = this.volume;
    }
  },

  duck(ms = 2200) {
    if (!this.playing) return;
    clearTimeout(this.duckTimer);
    const duckVol = Math.max(0.06, this.volume * 0.22);
    if (this.masterGain && VoiceCoach.audioCtx) {
      this.masterGain.gain.setTargetAtTime(duckVol, VoiceCoach.audioCtx.currentTime, 0.04);
    }
    if (this.customAudioEl) {
      this.customAudioEl.volume = duckVol;
    }
    this.duckTimer = setTimeout(() => {
      if (!this.playing) return;
      if (this.masterGain && VoiceCoach.audioCtx) {
        this.masterGain.gain.setTargetAtTime(this.volume, VoiceCoach.audioCtx.currentTime, 0.12);
      }
      if (this.customAudioEl) {
        this.customAudioEl.volume = this.volume;
      }
    }, ms);
  },

  async start(phase = 'strength') {
    this.phase = MUSIC_PHASES[phase] ? phase : 'strength';
    if (!this.enabled) {
      this.stop();
      return;
    }
    this.stop();
    this.playing = true;

    // Check if user imported a custom MP3/M4A track for this phase
    try {
      const customUrl = await MediaStore.getUrl('music_' + this.phase);
      if (customUrl && this.playing) {
        this.usingCustom = true;
        const audio = new Audio(customUrl);
        audio.loop = true;
        audio.volume = this.volume;
        this.customAudioEl = audio;
        await audio.play().catch(() => {
          this.usingCustom = false;
          this._startSynth();
        });
        return;
      }
    } catch (e) {}

    this.usingCustom = false;
    this._startSynth();
  },

  _startSynth() {
    const ctx = this.ensureGain();
    if (!ctx || !this.playing) return;
    this.step = 0;
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.masterGain.gain.setValueAtTime(this.volume, ctx.currentTime);
    clearInterval(this.schedTimer);
    this.schedTimer = setInterval(() => this._schedule(), 40);
  },

  _schedule() {
    const ctx = VoiceCoach.audioCtx;
    if (!ctx || !this.playing || this.usingCustom) return;
    const cfg = MUSIC_PHASES[this.phase] || MUSIC_PHASES.strength;
    const stepDur = (60 / cfg.bpm) / 4; // 16th note

    while (this.nextNoteTime < ctx.currentTime + 0.14) {
      const idx = this.step % 16;
      const t = this.nextNoteTime;
      if (cfg.kick[idx]) this._playKick(ctx, t);
      if (cfg.snare[idx]) this._playSnare(ctx, t);
      if (cfg.hat[idx]) this._playHat(ctx, t, idx % 4 === 2 ? 0.12 : 0.06);
      if (cfg.bass[idx]) this._playBass(ctx, t, cfg.bass[idx], stepDur * 1.6);
      if (cfg.lead[idx]) this._playLead(ctx, t, cfg.lead[idx], stepDur * (this.phase === 'rest' ? 2.4 : 0.85));
      this.nextNoteTime += stepDur;
      this.step++;
    }
  },

  _playKick(ctx, t) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.68, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);
  },

  _playSnare(ctx, t) {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.12);
  },

  _playHat(ctx, t, vol) {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.045);
  },

  _playBass(ctx, t, freq, dur) {
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = this.phase === 'rest' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    flt.type = 'lowpass';
    flt.frequency.value = this.phase === 'rest' ? 320 : 520;
    g.gain.setValueAtTime(this.phase === 'rest' ? 0.18 : 0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },

  _playLead(ctx, t, freq, dur) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = this.phase === 'rest' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(this.phase === 'rest' ? 0.09 : 0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },

  stop() {
    this.playing = false;
    clearInterval(this.schedTimer);
    clearTimeout(this.duckTimer);
    if (this.customAudioEl) {
      try {
        this.customAudioEl.pause();
        this.customAudioEl.currentTime = 0;
      } catch (e) {}
      this.customAudioEl = null;
    }
  },

  getPhaseLabel() {
    const base = (MUSIC_PHASES[this.phase] || MUSIC_PHASES.strength).label;
    return this.usingCustom ? `自定义歌单 · ${base.split('·')[0].trim()}` : base;
  }
};

window.MediaStore = MediaStore;
window.WorkoutMusic = WorkoutMusic;
