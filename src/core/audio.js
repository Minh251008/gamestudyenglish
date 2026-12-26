/* ============================================================================
   BỘ ÂM THANH WEB AUDIO API + SMART TTS (`src/core/audio.js`)
   - Thang ngũ cung tăng dần cao độ khi gõ đúng từng chữ
   - Tiếng kết liễu, gõ sai trầm gọn, gió Dash, chắn khiên, mở rương, chọn thẻ
   - SmartTTS hủy giọng cũ + trễ 25ms chống trễ & chồng tiếng
   ============================================================================ */
const PENTATONIC = [
  523.25, 587.33, 659.25, 783.99, 880.00,
  1046.50, 1174.66, 1318.51, 1567.98, 1760.00,
];

const _g = typeof window !== 'undefined' ? window : globalThis;

export class SmartTTS {
  constructor() {
    this.supported = typeof _g.speechSynthesis !== 'undefined';
    this.voice = null;
    this.timer = null;
    this.volume = 0.85;
    this.enabled = true;
    if (this.supported) {
      this._pickVoice();
      this._onVoicesChanged = () => this._pickVoice();
      try { _g.speechSynthesis.addEventListener('voiceschanged', this._onVoicesChanged); } catch (_) {}
    } else {
      this._onVoicesChanged = null;
    }
  }

  _pickVoice() {
    if (!this.supported) return;
    const voices = _g.speechSynthesis.getVoices() || [];
    this.voice =
      voices.find((v) => /^en-US/i.test(v.lang) && /natural|google|aria|guy|samantha/i.test(v.name)) ||
      voices.find((v) => /^en-US/i.test(v.lang)) ||
      voices.find((v) => /^en-GB/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang)) ||
      null;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (!this.enabled) this.stop();
  }

  setVolume(vol) {
    if (vol === null || vol === undefined || vol === '' || typeof vol === 'boolean') return;
    const n = Number(vol);
    if (Number.isNaN(n)) return;
    this.volume = Math.max(0, Math.min(1, n));
  }

  speak(word, opts) {
    if (!this.supported || !this.enabled || !word) return;
    try {
      clearTimeout(this.timer);
      _g.speechSynthesis.cancel();
      this.timer = setTimeout(() => {
        try {
          const u = new SpeechSynthesisUtterance(String(word));
          u.lang = (this.voice && this.voice.lang) || 'en-US';
          if (this.voice) u.voice = this.voice;
          u.rate = (opts && typeof opts.rate === 'number') ? opts.rate : 1.02;
          u.volume = this.volume;
          u.onerror = () => {};
          _g.speechSynthesis.speak(u);
        } catch (_) {}
      }, 25);
    } catch (_) {}
  }

  stop() {
    if (!this.supported) return;
    clearTimeout(this.timer);
    this.timer = null;
    try { _g.speechSynthesis.cancel(); } catch (_) {}
  }

  destroy() {
    this.stop();
    if (!this.supported || !this._onVoicesChanged) return;
    try { _g.speechSynthesis.removeEventListener('voiceschanged', this._onVoicesChanged); } catch (_) {}
  }
}

export class ArenaAudio {
  constructor() {
    this.ctx = null;
    this.tts = new SmartTTS();
    this.sfxMuted = false;
    this._noiseCache = new Map();
  }

  toggleSfxMute() {
    this.sfxMuted = !this.sfxMuted;
    return this.sfxMuted;
  }

  applySettings(settings) {
    if (!settings || typeof settings !== 'object') return;
    if (typeof settings.sfxMuted === 'boolean') this.sfxMuted = settings.sfxMuted;
    if (typeof settings.ttsEnabled === 'boolean') this.tts.setEnabled(settings.ttsEnabled);
    if (typeof settings.ttsVolume === 'number') this.tts.setVolume(settings.ttsVolume);
  }

  unlock() {
    const AC = _g.AudioContext || _g.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) this.ctx = new AC();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _tone(freq, dur, type, vol, endFreq, delay) {
    if (!this.ctx || this.sfxMuted) return;
    const now = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.015);
  }

  _noise(dur, vol, hpFreq, lpFreq) {
    if (!this.ctx || this.sfxMuted) return;
    const sr = this.ctx.sampleRate;
    const len = Math.max(1024, Math.ceil((sr * dur) / 1024) * 1024);
    const key = `${sr}:${len}`;
    let buf = this._noiseCache.get(key);
    if (!buf) {
      if (this._noiseCache.size >= 16) this._noiseCache.clear();
      buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this._noiseCache.set(key, buf);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = lpFreq ? 'bandpass' : 'highpass';
    filter.frequency.value = lpFreq || hpFreq || 900;
    filter.Q.value = 1.1;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.01);
  }

  playKeyHit(charIndex, combo) {
    const idx = Math.min(PENTATONIC.length - 1, charIndex + Math.min(3, Math.floor((combo || 0) / 8)));
    const freq = PENTATONIC[idx];
    this._tone(freq, 0.11, 'triangle', 0.17, freq * 1.04);
    this._tone(freq * 2, 0.045, 'sine', 0.055);
  }

  playWordFinisher(killed) {
    this._tone(190, 0.16, 'sine', 0.24, 58);
    this._noise(0.11, 0.12, 1200, 1800);
    if (killed) {
      this._tone(523.25, 0.14, 'triangle', 0.14, 659.25, 0.01);
      this._tone(783.99, 0.18, 'sine', 0.13, 1046.5, 0.04);
    } else {
      this._tone(440, 0.13, 'triangle', 0.14, 587.33, 0.01);
    }
  }

  playWrongKey() {
    this._tone(165, 0.085, 'triangle', 0.15, 92);
  }

  playHintChime() {
    this._tone(740, 0.1, 'sine', 0.12, 987.77);
  }

  playDash() {
    this._noise(0.16, 0.16, 600, 1450);
    this._tone(420, 0.14, 'sine', 0.09, 170);
  }

  playShieldBlock() {
    this._tone(580, 0.16, 'triangle', 0.16, 860);
    this._tone(880, 0.12, 'sine', 0.09, 1174, 0.03);
  }

  playChestReward() {
    this._tone(523.25, 0.12, 'triangle', 0.15, null, 0);
    this._tone(659.25, 0.12, 'triangle', 0.15, null, 0.07);
    this._tone(783.99, 0.14, 'triangle', 0.16, null, 0.14);
    this._tone(1046.5, 0.24, 'sine', 0.16, null, 0.21);
  }

  playChestTrap() {
    this._tone(150, 0.2, 'sawtooth', 0.16, 55);
    this._noise(0.15, 0.16, 500, 900);
  }

  playCardPick() {
    this._tone(587.33, 0.11, 'triangle', 0.14, 880);
    this._tone(880, 0.16, 'sine', 0.12, 1174.66, 0.05);
  }

  playPlayerHit() {
    this._tone(140, 0.22, 'sawtooth', 0.18, 48);
    this._noise(0.14, 0.14, 400, 750);
  }

  playRoundEnd() {
    this._tone(523.25, 0.16, 'triangle', 0.14, null, 0);
    this._tone(659.25, 0.16, 'triangle', 0.14, null, 0.1);
    this._tone(783.99, 0.28, 'triangle', 0.16, null, 0.2);
  }

  speakWord(word, opts) {
    this.tts.speak(word, opts);
  }

  destroy() {
    try {
      if (this.tts && typeof this.tts.destroy === 'function') this.tts.destroy();
    } catch (_) {}
    this._noiseCache.clear();
    try {
      if (this.ctx) {
        const c = this.ctx;
        this.ctx = null;
        if (typeof c.close === 'function' && c.state !== 'closed') {
          c.close().catch(() => {});
        }
      }
    } catch (_) {}
  }
}

if (typeof window !== 'undefined') {
  window.ArenaAudio = ArenaAudio;
}

export default ArenaAudio;
