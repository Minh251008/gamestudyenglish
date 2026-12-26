/* ============================================================================
   HÀNG ĐỢI ĐỌC TỪ DƠI SÓNG ÂM (`src/core/dictationQueue.js`)
   - Pure logic ES Module (NO Canvas drawing).
   - Điều phối lần lượt từng con Dơi đang sống đọc từ vựng theo vòng tròn
     (round-robin), đảm bảo không bao giờ 2 con Dơi nói chồng lên nhau.
   - Hỗ trợ phát lại miễn phí (Tab) cho con Dơi đang khóa mục tiêu.
   ============================================================================ */
import { BAT_SPEAK_INTERVAL } from './config.js';
import { emit, EVENTS } from './eventBus.js';

const MIN_SPEAK_INTERVAL = 2.5;
const PULSE_DURATION = 0.85;

export class DictationQueue {
  constructor(interval = BAT_SPEAK_INTERVAL) {
    this.bats = [];
    this.cooldown = 0;
    this.cursor = 0;
    this.lastSpokeId = null;
    this.interval = Math.max(MIN_SPEAK_INTERVAL, interval || MIN_SPEAK_INTERVAL);
  }

  register(bat) {
    if (!bat || !bat.id) return;
    if (!this.bats.some((b) => b.id === bat.id)) {
      this.bats.push(bat);
    }
  }

  unregister(batId) {
    if (batId == null) return;
    const idx = this.bats.findIndex((b) => b && b.id === batId);
    if (idx >= 0) {
      this.bats.splice(idx, 1);
    }
    if (this.lastSpokeId === batId) {
      this.lastSpokeId = null;
    }
    if (this.bats.length === 0) {
      this.cursor = 0;
    } else if (this.cursor >= this.bats.length) {
      this.cursor = this.cursor % this.bats.length;
    }
  }

  clear() {
    this.bats = [];
    this.cooldown = 0;
    this.cursor = 0;
    this.lastSpokeId = null;
  }

  pruneDead() {
    let write = 0;
    for (let i = 0; i < this.bats.length; i++) {
      const b = this.bats[i];
      if (b && b.alive && b.word) {
        this.bats[write] = b;
        write += 1;
      }
    }
    this.bats.length = write;
    if (this.bats.length === 0) {
      this.cursor = 0;
    } else if (this.cursor >= this.bats.length) {
      this.cursor = this.cursor % this.bats.length;
    }
  }

  size() {
    this.pruneDead();
    return this.bats.length;
  }

  requestImmediate(bat, audio) {
    if (!bat || !bat.alive || !bat.word) return null;
    const spokenWord = String(bat.word.en || '');
    if (audio && typeof audio.speakWord === 'function' && spokenWord) {
      audio.speakWord(spokenWord);
    }
    this.cooldown = this.interval;
    bat.speakPulseTimer = Math.max(bat.speakPulseTimer || 0, PULSE_DURATION);
    emit(EVENTS.DICTATION_SPEAK_START, {
      enemyId: bat.id,
      word: spokenWord,
      x: bat.x,
      y: bat.y,
      freeReplay: true,
    });
    return bat;
  }

  step(dt, audio, onBatSpoke) {
    this.pruneDead();
    this.cooldown = Math.max(0, this.cooldown - (dt || 0));
    if (this.bats.length === 0 || this.cooldown > 0) return null;

    let idx = this.cursor % this.bats.length;
    let bat = this.bats[idx];
    if (this.bats.length >= 2 && bat.id === this.lastSpokeId) {
      idx = (idx + 1) % this.bats.length;
      bat = this.bats[idx];
    }
    this.cursor = (idx + 1) % this.bats.length;

    const spokenWord = String(bat.word.en || '');
    this.lastSpokeId = bat.id;
    this.cooldown = this.interval;
    bat.speakPulseTimer = PULSE_DURATION;

    if (audio && typeof audio.speakWord === 'function' && spokenWord) {
      audio.speakWord(spokenWord);
    }
    emit(EVENTS.DICTATION_SPEAK_START, {
      enemyId: bat.id,
      word: spokenWord,
      x: bat.x,
      y: bat.y,
      freeReplay: false,
    });
    if (typeof onBatSpoke === 'function') {
      onBatSpoke(bat);
    }
    return bat;
  }
}

export const dictationQueue = new DictationQueue();

if (typeof window !== 'undefined') {
  window.ArenaDictationQueue = dictationQueue;
}

export default dictationQueue;
