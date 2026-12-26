/* ============================================================================
   KHO TỪ VỰNG CHUẨN FORUMFLASH, CHIA TẦNG CEFR, LỊCH ÔN TẬP & BỘ TRỘN RỔ TỪ
   - 300 từ vựng A1 thực tế (30 bài × 10 từ/bài) giữ nguyên cho Phòng Học / Luyện Nghe.
   - 100 từ mẫu thực tế (SAMPLE_100_WORDS) phủ kín đủ 26 chữ cái đầu a–z.
   - Hàm thuần buildFloorTable(countsByCefr, wordsPerFloor) chia đều 4922 từ thành 49 tầng.
   - Lưu trữ độc lập trong localStorage key: `arena_endless_v1` (schema v2)
   - ES Module + mirror window.ArenaWordStore để tương thích cả code cũ lẫn mới.
   ============================================================================ */
import {
  ArenaConfig,
  CEFR_WORD_COUNTS,
  WORDS_PER_FLOOR,
  FLOOR_UNLOCK_MASTERY_RATIO,
  SPILLOVER_WEAK_RATIO,
  SRS_CLEAN_STREAK_FOR_PROMOTE,
  CEFR_VOCAB_URL,
} from '../core/config.js';
import { planLessonsForWords } from './lessonPlanner.js';

const _global = typeof window !== 'undefined' ? window : globalThis;

const SAVE_KEY = 'arena_endless_v1';
const SCHEMA_VERSION = 2;

// Khoảng cách ôn tập ngầm theo cấp độ nhớ 1 -> 5 (1 -> 3 -> 7 -> 14 -> 30 ngày)
const DAY_MS = 24 * 60 * 60 * 1000;
const REVIEW_INTERVALS_MS = [
  0,
  1 * DAY_MS,   // Cấp 1: 1 ngày
  3 * DAY_MS,   // Cấp 2: 3 ngày
  7 * DAY_MS,   // Cấp 3: 7 ngày
  14 * DAY_MS,  // Cấp 4: 14 ngày
  30 * DAY_MS,  // Cấp 5: 30 ngày
];

// Ánh xạ loài quái -> dạng viết trong chiến đấu (mở rộng thêm loài quái mới tại đây!)
export const ENEMY_PROMPT_MODES = {
  slime: 'translate_type', // Hiện Nghĩa Tiếng Việt -> gõ từ Tiếng Anh
};

// Fallback CEFR stages matching Contract A (used if ArenaConfig.CEFR_STAGES is unavailable)
const DEFAULT_CEFR_STAGES = [
  { cefr: 'A1', totalWords: CEFR_WORD_COUNTS.A1, biomeId: 'forest_a1' },
  { cefr: 'A2', totalWords: CEFR_WORD_COUNTS.A2, biomeId: 'meadow_a2' },
  { cefr: 'B1', totalWords: CEFR_WORD_COUNTS.B1, biomeId: 'ruins_b1' },
  { cefr: 'B2', totalWords: CEFR_WORD_COUNTS.B2, biomeId: 'citadel_b2' },
  { cefr: 'C1', totalWords: CEFR_WORD_COUNTS.C1, biomeId: 'abyss_c1', segments: [7, 6] },
  { cefr: 'C2', totalWords: CEFR_WORD_COUNTS.C2, biomeId: 'sanctum_c2' },
];

const CEFR_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const CEFR_BIOME_MAP = {
  A1: 'forest_a1',
  A2: 'meadow_a2',
  B1: 'ruins_b1',
  B2: 'citadel_b2',
  C1: 'abyss_c1',
  C2: 'sanctum_c2',
};

// Phân bố xen kẽ trên 120 từ đầu (~42% green, ~33% orange, ~17% red, ~8% wall)
const STARTER_TIER_PATTERN = [
  'green', 'orange', 'green', 'red',
  'green', 'orange', 'wall',  'green',
  'orange', 'green', 'orange', 'red',
];

const VALID_SLIME_TIERS = new Set(['green', 'orange', 'red', 'wall']);

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasValidCloze(w) {
  return Boolean(
    w &&
    typeof w.clozeEasy === 'string' && w.clozeEasy.includes('___') &&
    typeof w.clozeHard === 'string' && w.clozeHard.includes('___')
  );
}

function deriveClozeFallback(wordObj) {
  const en = String((wordObj && wordObj.en) || '').trim();
  const sentence = String((wordObj && wordObj.sentenceEn) || '').trim();
  const pos = String((wordObj && wordObj.pos) || '').toLowerCase();
  const re = en ? new RegExp('\\b' + escapeRegExp(en) + '\\b', 'gi') : null;

  let clozeEasy = '';
  if (re && sentence && re.test(sentence)) {
    re.lastIndex = 0;
    clozeEasy = sentence.replace(re, '___');
  }
  if (!clozeEasy || !clozeEasy.includes('___')) {
    if (pos.includes('động')) {
      clozeEasy = 'They will ___ it soon.';
    } else if (pos.includes('tính')) {
      clozeEasy = 'This feels very ___ today.';
    } else {
      clozeEasy = 'I saw a ___ there.';
    }
  }

  let clozeHard = '';
  if (pos.includes('động')) {
    clozeHard = 'Please try to ___ before we leave.';
  } else if (pos.includes('tính')) {
    clozeHard = 'The whole room looked ___ this morning.';
  } else {
    clozeHard = 'She pointed directly at the ___ nearby.';
  }

  if (en) {
    const checkRe = new RegExp('\\b' + escapeRegExp(en) + '\\b', 'i');
    if (checkRe.test(clozeHard)) {
      clozeHard = 'Write the missing word: ___';
    }
  }

  return { clozeEasy, clozeHard };
}

/**
 * Xáo trộn chữ cái của 1 từ (hàm thuần) cho Sói Đảo Chữ.
 * Trả về mảng ký tự chữ thường; đảm bảo khác từ gốc khi len >= 3 và >= 2 ký tự khác nhau.
 * @param {string} word
 * @returns {string[]}
 */
export function scrambleWord(word) {
  const clean = String(word || '').toLowerCase().trim().replace(/[^a-z]/g, '');
  if (!clean) return [];
  const base = clean.split('');
  const distinctCount = new Set(base).size;
  if (base.length < 3 || distinctCount < 2) {
    return base.reverse();
  }

  for (let attempt = 0; attempt < 24; attempt++) {
    const arr = base.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    if (arr.join('') !== clean) return arr;
  }

  // Fallback xoay vị trí tất định khi Fisher-Yates trùng ngẫu nhiên quá 24 lần
  for (let shift = 1; shift < base.length; shift++) {
    const cand = base.slice(shift).concat(base.slice(0, shift));
    if (cand.join('') !== clean) return cand;
  }
  return base.reverse();
}

/**
 * Hàm thuần chia bảng tầng CEFR theo số từ mỗi tầng (0 mất từ).
 * @param {Record<string, number>} countsByCefr
 * @param {number} wordsPerFloor
 * @returns {Array<{globalFloor:number, cefr:string, floorInCefr:number, totalFloorsInCefr:number, wordStartIndex:number, wordEndIndex:number, wordCount:number}>}
 */
export function buildFloorTable(countsByCefr = CEFR_WORD_COUNTS, wordsPerFloor = WORDS_PER_FLOOR) {
  const src = countsByCefr && typeof countsByCefr === 'object' ? countsByCefr : CEFR_WORD_COUNTS;
  const wpf = Math.max(1, Number(wordsPerFloor) || WORDS_PER_FLOOR || 100);

  const orderedKeys = [];
  for (const level of CEFR_ORDER) {
    if (Object.prototype.hasOwnProperty.call(src, level)) {
      orderedKeys.push(level);
    }
  }
  for (const level of Object.keys(src)) {
    if (!orderedKeys.includes(level)) {
      orderedKeys.push(level);
    }
  }

  const table = [];
  let globalFloor = 1;

  for (const cefr of orderedKeys) {
    const total = Math.max(0, Math.floor(Number(src[cefr]) || 0));
    if (total <= 0) continue;

    const n = Math.max(1, Math.round(total / wpf));
    const base = Math.floor(total / n);
    const rem = total % n;
    let cursor = 0;

    for (let i = 0; i < n; i++) {
      const wordCount = base + (i < rem ? 1 : 0);
      const wordStartIndex = cursor;
      const wordEndIndex = wordStartIndex + wordCount - 1;
      table.push({
        globalFloor,
        cefr,
        floorInCefr: i + 1,
        totalFloorsInCefr: n,
        wordStartIndex,
        wordEndIndex,
        wordCount,
      });
      cursor += wordCount;
      globalFloor += 1;
    }
  }

  return table;
}

function getBiomeIdForCefr(cefr, cfg) {
  const stages = (cfg && Array.isArray(cfg.CEFR_STAGES)) ? cfg.CEFR_STAGES : DEFAULT_CEFR_STAGES;
  for (let i = 0; i < stages.length; i++) {
    if (stages[i] && stages[i].cefr === cefr && stages[i].biomeId) {
      return stages[i].biomeId;
    }
  }
  return CEFR_BIOME_MAP[cefr] || 'forest_a1';
}

function getSegmentForFloor(cefr, floorInCefr, cfg) {
  const stages = (cfg && Array.isArray(cfg.CEFR_STAGES)) ? cfg.CEFR_STAGES : DEFAULT_CEFR_STAGES;
  for (let i = 0; i < stages.length; i++) {
    const st = stages[i];
    if (st && st.cefr === cefr && Array.isArray(st.segments) && st.segments.length > 0) {
      let acc = 0;
      for (let s = 0; s < st.segments.length; s++) {
        acc += st.segments[s];
        if (floorInCefr <= acc) return s + 1;
      }
      return st.segments.length;
    }
  }
  return 1;
}

function resolveFloorInfo(globalFloor, stages, wordsPerFloor) {
  const wpf = Math.max(1, Number(wordsPerFloor) || WORDS_PER_FLOOR || 100);
  const src = Array.isArray(stages) && stages.length > 0 ? stages : DEFAULT_CEFR_STAGES;
  const computed = [];
  let cursor = 1;
  for (let i = 0; i < src.length; i++) {
    const st = src[i];
    const totalFloorsInCefr = st.totalFloorsInCefr
      ? Math.max(1, st.totalFloorsInCefr)
      : Math.max(1, Math.round((Number(st.totalWords) || wpf) / wpf));
    computed.push({
      cefr: st.cefr,
      biomeId: st.biomeId || CEFR_BIOME_MAP[st.cefr] || 'forest_a1',
      segments: Array.isArray(st.segments) ? st.segments : null,
      totalFloorsInCefr,
      startFloor: cursor,
      endFloor: cursor + totalFloorsInCefr - 1,
    });
    cursor += totalFloorsInCefr;
  }
  const totalGlobalFloors = cursor - 1;
  const gf = Math.max(1, Math.floor(Number(globalFloor) || 1));

  let chosen = computed[computed.length - 1];
  let floorInCefr;
  if (gf <= totalGlobalFloors) {
    for (let i = 0; i < computed.length; i++) {
      if (gf >= computed[i].startFloor && gf <= computed[i].endFloor) {
        chosen = computed[i];
        break;
      }
    }
    floorInCefr = gf - chosen.startFloor + 1;
  } else {
    floorInCefr = ((gf - chosen.startFloor) % chosen.totalFloorsInCefr) + 1;
  }

  let segment = 1;
  if (chosen.segments && chosen.segments.length > 0) {
    let acc = 0;
    segment = chosen.segments.length;
    for (let s = 0; s < chosen.segments.length; s++) {
      acc += chosen.segments[s];
      if (floorInCefr <= acc) {
        segment = s + 1;
        break;
      }
    }
  }

  return {
    cefr: chosen.cefr,
    floorInCefr,
    totalFloorsInCefr: chosen.totalFloorsInCefr,
    globalFloor: gf,
    biomeId: chosen.biomeId,
    segment,
    totalGlobalFloors,
  };
}

function tierFromMastery(mastery, learned) {
  if (!learned) return 'wall';
  if (mastery >= 3) return 'red';
  if (mastery === 2) return 'orange';
  return 'green';
}

function masteryFromTier(slimeTier) {
  if (slimeTier === 'red') return 3;
  if (slimeTier === 'orange') return 2;
  return 1;
}

function toLowerCharSet(excludeFirstChars) {
  const out = new Set();
  if (!excludeFirstChars) return out;
  if (typeof excludeFirstChars[Symbol.iterator] === 'function' && typeof excludeFirstChars !== 'string') {
    for (const ch of excludeFirstChars) {
      if (ch) out.add(String(ch).toLowerCase()[0]);
    }
  } else if (typeof excludeFirstChars === 'string') {
    for (let i = 0; i < excludeFirstChars.length; i++) {
      out.add(excludeFirstChars[i].toLowerCase());
    }
  }
  return out;
}

function parseCsvRows(csvText, cefr) {
  const lines = String(csvText || '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  const parsed = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 2) continue;
    if (i === 0 && /^(term|en|word|english)$/i.test(cols[0])) continue;
    const en = cols[0].toLowerCase().trim();
    const viFull = cols[1].trim();
    const vi = cleanShortVi(viFull);
    const pos = cols[2] ? cols[2].trim() : 'Từ vựng';
    const pattern = cols[3] ? cols[3].trim() : '';
    const sentenceEn = cols[4] ? pickBestExample(cols[4], en) : '';
    const ipa = cols[6] ? cleanIpa(cols[6]) : '';
    if (en && vi) {
      parsed.push({
        id: en,
        cefr: cefr || 'A1',
        en,
        vi,
        viFull,
        pos,
        ipa,
        pattern,
        sentenceEn,
      });
    }
  }
  return parsed;
}

// 100 từ mẫu thực tế trích từ bộ CSV chuẩn, phủ kín toàn bộ 26 chữ cái đầu a–z
// Phân bố: 30 green (mastery 1, learned true) · 30 orange (mastery 2, learned true)
//          20 red (mastery 3, learned true) · 20 wall (mastery 1, learned false)
export const SAMPLE_100_WORDS = [
  {
    "id": "about",
    "cefr": "A1",
    "en": "about",
    "vi": "về",
    "mastery": 1,
    "learned": true,
    "viFull": "về, liên quan đến",
    "pos": "Giới từ",
    "ipa": "",
    "pattern": "giới từ chỉ chủ đề; cũng có nghĩa khoảng chừng",
    "sentenceEn": "This book is about animals.",
    "clozeEasy": "This book is ___ wild animals.",
    "clozeHard": "She told us ___ her long trip."
  },
  {
    "id": "baby",
    "cefr": "A1",
    "en": "baby",
    "vi": "em bé",
    "mastery": 1,
    "learned": false,
    "viFull": "em bé",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được; số nhiều là babies",
    "sentenceEn": "The baby is sleeping.",
    "clozeEasy": "The little ___ is sleeping now.",
    "clozeHard": "We bought milk for the hungry ___."
  },
  {
    "id": "cafe",
    "cefr": "A1",
    "en": "cafe",
    "vi": "quán cà phê",
    "mastery": 3,
    "learned": true,
    "viFull": "quán cà phê",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được",
    "sentenceEn": "Let's meet at the cafe near the station.",
    "clozeEasy": "Let us meet at the ___.",
    "clozeHard": "They drank warm tea inside that ___."
  },
  {
    "id": "dad",
    "cefr": "A1",
    "en": "dad",
    "vi": "bố",
    "mastery": 2,
    "learned": true,
    "viFull": "bố, ba",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ (thân mật): my dad",
    "sentenceEn": "My dad works in a bank.",
    "clozeEasy": "My ___ works at the bank.",
    "clozeHard": "I helped my ___ wash his car."
  },
  {
    "id": "each",
    "cefr": "A1",
    "en": "each",
    "vi": "mỗi",
    "mastery": 1,
    "learned": true,
    "viFull": "mỗi",
    "pos": "Từ hạn định",
    "ipa": "",
    "pattern": "hạn định từ; each + danh từ số ít",
    "sentenceEn": "Each student has a book.",
    "clozeEasy": "___ student received a new notebook.",
    "clozeHard": "Give one ticket to ___ guest here."
  },
  {
    "id": "face",
    "cefr": "A1",
    "en": "face",
    "vi": "khuôn mặt",
    "mastery": 2,
    "learned": true,
    "viFull": "khuôn mặt",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; cũng là động từ (đối mặt)",
    "sentenceEn": "He has a happy face.",
    "clozeEasy": "He washed his ___ with cold water.",
    "clozeHard": "A bright smile covered her tired ___."
  },
  {
    "id": "game",
    "cefr": "A1",
    "en": "game",
    "vi": "trò chơi",
    "mastery": 3,
    "learned": true,
    "viFull": "trò chơi, trận đấu",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; play a game",
    "sentenceEn": "Let's play a game together.",
    "clozeEasy": "Let us play a fun ___.",
    "clozeHard": "Our team won the final ___ yesterday."
  },
  {
    "id": "hair",
    "cefr": "A1",
    "en": "hair",
    "vi": "tóc",
    "mastery": 1,
    "learned": false,
    "viFull": "tóc; lông",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "thường là danh từ không đếm được",
    "sentenceEn": "She has long black hair.",
    "clozeEasy": "She brushed her long black ___.",
    "clozeHard": "The wind blew across his dark ___."
  },
  {
    "id": "ice",
    "cefr": "A1",
    "en": "ice",
    "vi": "nước đá",
    "mastery": 1,
    "learned": true,
    "viFull": "nước đá, băng",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ không đếm được",
    "sentenceEn": "I want some ice in my drink.",
    "clozeEasy": "I want cold ___ in my drink.",
    "clozeHard": "Thin ___ covered the quiet winter lake."
  },
  {
    "id": "jacket",
    "cefr": "A1",
    "en": "jacket",
    "vi": "áo khoác ngắn",
    "mastery": 2,
    "learned": true,
    "viFull": "áo khoác ngắn",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được; áo khoác ngắn",
    "sentenceEn": "Put on your jacket, it is cold.",
    "clozeEasy": "Wear your warm ___ outside today.",
    "clozeHard": "He zipped up his thick brown ___."
  },
  {
    "id": "keep",
    "cefr": "A1",
    "en": "keep",
    "vi": "giữ",
    "mastery": 3,
    "learned": true,
    "viFull": "giữ, giữ lại",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ; keep sth, keep doing sth",
    "sentenceEn": "Please keep this book for me.",
    "clozeEasy": "Please ___ this secret safe today.",
    "clozeHard": "You should ___ your desk very clean."
  },
  {
    "id": "land",
    "cefr": "A1",
    "en": "land",
    "vi": "đất",
    "mastery": 2,
    "learned": true,
    "viFull": "đất, đất liền",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; thường không đếm được",
    "sentenceEn": "The farmer owns a lot of land.",
    "clozeEasy": "The farmer owns wide green ___.",
    "clozeHard": "Birds returned to dry ___ after storms."
  },
  {
    "id": "machine",
    "cefr": "A1",
    "en": "machine",
    "vi": "máy",
    "mastery": 1,
    "learned": true,
    "viFull": "máy, máy móc",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "washing machine: máy giặt; coffee machine",
    "sentenceEn": "This machine makes coffee.",
    "clozeEasy": "This silver ___ makes hot coffee.",
    "clozeHard": "The noisy factory ___ stopped working suddenly."
  },
  {
    "id": "name",
    "cefr": "A1",
    "en": "name",
    "vi": "tên",
    "mastery": 1,
    "learned": false,
    "viFull": "tên",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; first name tên, last name họ",
    "sentenceEn": "What is your name?",
    "clozeEasy": "Please write your full ___ here.",
    "clozeHard": "Nobody remembered the old traveler's real ___."
  },
  {
    "id": "object",
    "cefr": "A1",
    "en": "object",
    "vi": "đồ vật",
    "mastery": 1,
    "learned": true,
    "viFull": "đồ vật, vật thể",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ chỉ một vật cụ thể",
    "sentenceEn": "What is this object on the floor?",
    "clozeEasy": "What is that round ___ there?",
    "clozeHard": "She picked up a shiny metal ___."
  },
  {
    "id": "page",
    "cefr": "A1",
    "en": "page",
    "vi": "trang",
    "mastery": 2,
    "learned": true,
    "viFull": "trang",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ chỉ trang sách hay vở",
    "sentenceEn": "Open your book to page ten.",
    "clozeEasy": "Turn your book to ___ ten.",
    "clozeHard": "He read every single ___ before sleeping."
  },
  {
    "id": "quarter",
    "cefr": "A1",
    "en": "quarter",
    "vi": "một phần tư",
    "mastery": 3,
    "learned": true,
    "viFull": "một phần tư; 15 phút",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "a quarter past/to khi nói giờ; cũng nghĩa quý (ba tháng)",
    "sentenceEn": "It is a quarter past six.",
    "clozeEasy": "It is a ___ past six.",
    "clozeHard": "She saved a ___ of her pay."
  },
  {
    "id": "radio",
    "cefr": "A1",
    "en": "radio",
    "vi": "đài",
    "mastery": 1,
    "learned": false,
    "viFull": "đài, radio",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "listen to the radio; on the radio",
    "sentenceEn": "I listen to the radio in the morning.",
    "clozeEasy": "We heard news on the ___.",
    "clozeHard": "Soft music played from the kitchen ___."
  },
  {
    "id": "sad",
    "cefr": "A1",
    "en": "sad",
    "vi": "buồn",
    "mastery": 1,
    "learned": true,
    "viFull": "buồn, buồn bã",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "feel sad; trái nghĩa happy",
    "sentenceEn": "She feels sad today.",
    "clozeEasy": "The boy looked very ___ today.",
    "clozeHard": "Leaving old friends always feels deeply ___."
  },
  {
    "id": "table",
    "cefr": "A1",
    "en": "table",
    "vi": "cái bàn",
    "mastery": 2,
    "learned": true,
    "viFull": "cái bàn",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "on the table, at the table (ngồi vào bàn)",
    "sentenceEn": "Put the plates on the table.",
    "clozeEasy": "Put the dinner plates on the ___.",
    "clozeHard": "Everyone sat quietly around the wooden ___."
  },
  {
    "id": "umbrella",
    "cefr": "A1",
    "en": "umbrella",
    "vi": "cái ô",
    "mastery": 1,
    "learned": true,
    "viFull": "cái ô, cây dù",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "open/close an umbrella",
    "sentenceEn": "Take an umbrella; it's raining.",
    "clozeEasy": "Take your blue ___ in the rain.",
    "clozeHard": "She opened an ___ against the storm."
  },
  {
    "id": "vacation",
    "cefr": "A1",
    "en": "vacation",
    "vi": "kỳ nghỉ",
    "mastery": 1,
    "learned": false,
    "viFull": "kỳ nghỉ",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "Anh Mỹ; Anh Anh là holiday; on vacation = đang đi nghỉ",
    "sentenceEn": "We are on vacation in Da Nang.",
    "clozeEasy": "They are on ___ this week.",
    "clozeHard": "Our family planned a relaxing summer ___."
  },
  {
    "id": "wait",
    "cefr": "A1",
    "en": "wait",
    "vi": "đợi",
    "mastery": 3,
    "learned": true,
    "viFull": "đợi, chờ",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "wait for someone hoặc something",
    "sentenceEn": "Please wait for me at the door.",
    "clozeEasy": "Please ___ by the front door.",
    "clozeHard": "We had to ___ for the train."
  },
  {
    "id": "xenophobia",
    "cefr": "C2",
    "en": "xenophobia",
    "vi": "chứng bài ngoại",
    "mastery": 2,
    "learned": true,
    "viFull": "chứng bài ngoại, sự sợ hãi và căm ghét người nước ngoài hoặc người lạ",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "Gốc Hy Lạp xenos (người lạ) và phobos (sợ); tính từ xenophobic; đề tài chính trị xã hội; liên quan racism nhưng nhấn vào yếu tố ngoại quốc.",
    "sentenceEn": "The campaign deliberately stoked xenophobia to win votes in uncertain times.",
    "clozeEasy": "Fear of outsiders can fuel ___.",
    "clozeHard": "Education helps communities overcome harmful ___."
  },
  {
    "id": "yeah",
    "cefr": "A1",
    "en": "yeah",
    "vi": "ừ, vâng",
    "mastery": 1,
    "learned": true,
    "viFull": "ừ, vâng (thân mật)",
    "pos": "Thán từ",
    "ipa": "",
    "pattern": "yeah = yes nhưng thân mật",
    "sentenceEn": "Yeah, I agree.",
    "clozeEasy": "___, that plan sounds really good.",
    "clozeHard": "___, we can leave right after lunch."
  },
  {
    "id": "zero",
    "cefr": "A1",
    "en": "zero",
    "vi": "số không",
    "mastery": 2,
    "learned": true,
    "viFull": "số không",
    "pos": "Số từ",
    "ipa": "",
    "pattern": "số từ; nhiệt độ hoặc điểm số",
    "sentenceEn": "The temperature fell to zero.",
    "clozeEasy": "The night temperature dropped to ___.",
    "clozeHard": "Their final score remained stuck at ___."
  },
  {
    "id": "above",
    "cefr": "A1",
    "en": "above",
    "vi": "ở trên",
    "mastery": 3,
    "learned": true,
    "viFull": "ở trên, phía trên",
    "pos": "Giới từ",
    "ipa": "",
    "pattern": "giới từ chỉ vị trí cao hơn, trái nghĩa với below",
    "sentenceEn": "The lamp is above the table.",
    "clozeEasy": "The bright lamp hangs ___ us.",
    "clozeHard": "Dark clouds drifted high ___ the mountains."
  },
  {
    "id": "back",
    "cefr": "A1",
    "en": "back",
    "vi": "trở lại",
    "mastery": 2,
    "learned": true,
    "viFull": "trở lại, về lại; (danh từ) lưng, phía sau",
    "pos": "Trạng từ",
    "ipa": "",
    "pattern": "trạng từ: come back, go back; cũng là danh từ chỉ lưng",
    "sentenceEn": "Please come back soon.",
    "clozeEasy": "Please come ___ before it rains.",
    "clozeHard": "We hurried ___ home after the show."
  },
  {
    "id": "cake",
    "cefr": "A1",
    "en": "cake",
    "vi": "bánh ngọt",
    "mastery": 1,
    "learned": false,
    "viFull": "bánh ngọt, bánh kem",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; a piece of cake: một miếng bánh",
    "sentenceEn": "She made a delicious chocolate cake.",
    "clozeEasy": "She baked a sweet chocolate ___.",
    "clozeHard": "They shared slices of warm birthday ___."
  },
  {
    "id": "dance",
    "cefr": "A1",
    "en": "dance",
    "vi": "nhảy",
    "mastery": 1,
    "learned": true,
    "viFull": "nhảy, khiêu vũ; (danh từ) điệu nhảy",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ: dance with sb; cũng là danh từ",
    "sentenceEn": "Let's dance together.",
    "clozeEasy": "Let us ___ to this song.",
    "clozeHard": "The guests began to ___ all night."
  },
  {
    "id": "ear",
    "cefr": "A1",
    "en": "ear",
    "vi": "cái tai",
    "mastery": 3,
    "learned": true,
    "viFull": "cái tai",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; bộ phận cơ thể",
    "sentenceEn": "She has a pain in her left ear.",
    "clozeEasy": "His left ___ hurts a bit.",
    "clozeHard": "She whispered the secret near his ___."
  },
  {
    "id": "fact",
    "cefr": "A1",
    "en": "fact",
    "vi": "sự thật",
    "mastery": 1,
    "learned": false,
    "viFull": "sự thật, sự việc",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; in fact = thực ra",
    "sentenceEn": "It is a fact that water is wet.",
    "clozeEasy": "It is a known scientific ___.",
    "clozeHard": "Nobody can deny this clear simple ___."
  },
  {
    "id": "garden",
    "cefr": "A1",
    "en": "garden",
    "vi": "vườn",
    "mastery": 1,
    "learned": true,
    "viFull": "vườn, khu vườn",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; in the garden",
    "sentenceEn": "We grow flowers in our garden.",
    "clozeEasy": "We planted roses in the ___.",
    "clozeHard": "Fresh tomatoes grow behind our quiet ___."
  },
  {
    "id": "half",
    "cefr": "A1",
    "en": "half",
    "vi": "một nửa",
    "mastery": 2,
    "learned": true,
    "viFull": "một nửa",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "số nhiều là halves; half of something",
    "sentenceEn": "I ate half of the cake.",
    "clozeEasy": "He ate ___ of the apple.",
    "clozeHard": "Only ___ the team arrived on time."
  },
  {
    "id": "idea",
    "cefr": "A1",
    "en": "idea",
    "vi": "ý tưởng",
    "mastery": 2,
    "learned": true,
    "viFull": "ý tưởng, ý kiến",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được; a good idea",
    "sentenceEn": "That is a good idea.",
    "clozeEasy": "That sounds like a clever ___.",
    "clozeHard": "She shared a bold new project ___."
  },
  {
    "id": "jeans",
    "cefr": "A1",
    "en": "jeans",
    "vi": "quần bò",
    "mastery": 1,
    "learned": true,
    "viFull": "quần bò, quần jean",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ số nhiều; a pair of jeans",
    "sentenceEn": "She is wearing blue jeans.",
    "clozeEasy": "He wears dark blue ___ daily.",
    "clozeHard": "She bought a comfortable pair of ___."
  },
  {
    "id": "key",
    "cefr": "A1",
    "en": "key",
    "vi": "chìa khóa",
    "mastery": 1,
    "learned": false,
    "viFull": "chìa khóa",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; the key to the door",
    "sentenceEn": "I cannot find my car key.",
    "clozeEasy": "I lost my front door ___.",
    "clozeHard": "Without the brass ___, nobody can enter."
  },
  {
    "id": "language",
    "cefr": "A1",
    "en": "language",
    "vi": "ngôn ngữ",
    "mastery": 3,
    "learned": true,
    "viFull": "ngôn ngữ, tiếng",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; speak a language",
    "sentenceEn": "English is a very useful language.",
    "clozeEasy": "English is a useful global ___.",
    "clozeHard": "Learning a second ___ opens many doors."
  },
  {
    "id": "magazine",
    "cefr": "A1",
    "en": "magazine",
    "vi": "tạp chí",
    "mastery": 2,
    "learned": true,
    "viFull": "tạp chí",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được: a magazine",
    "sentenceEn": "She reads a fashion magazine every week.",
    "clozeEasy": "She reads a travel ___ weekly.",
    "clozeHard": "His photo appeared inside that famous ___."
  },
  {
    "id": "natural",
    "cefr": "A1",
    "en": "natural",
    "vi": "tự nhiên",
    "mastery": 1,
    "learned": true,
    "viFull": "tự nhiên",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ; trái nghĩa với artificial",
    "sentenceEn": "I like natural food.",
    "clozeEasy": "I prefer fresh ___ fruit juice.",
    "clozeHard": "Her calm smile looked warm and ___."
  },
  {
    "id": "off",
    "cefr": "A1",
    "en": "off",
    "vi": "tắt",
    "mastery": 2,
    "learned": true,
    "viFull": "tắt; rời khỏi",
    "pos": "Trạng từ",
    "ipa": "",
    "pattern": "trạng từ; turn off = tắt",
    "sentenceEn": "Please turn off the lights.",
    "clozeEasy": "Please turn ___ the bedroom light.",
    "clozeHard": "Always switch ___ machines before going home."
  },
  {
    "id": "paint",
    "cefr": "A1",
    "en": "paint",
    "vi": "sơn",
    "mastery": 1,
    "learned": false,
    "viFull": "sơn; vẽ",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ; paint a wall = sơn tường, paint a picture = vẽ tranh",
    "sentenceEn": "They want to paint the wall blue.",
    "clozeEasy": "They plan to ___ the wall.",
    "clozeHard": "We bought blue brushes to ___ doors."
  },
  {
    "id": "question",
    "cefr": "A1",
    "en": "question",
    "vi": "câu hỏi",
    "mastery": 1,
    "learned": true,
    "viFull": "câu hỏi",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "ask a question: đặt câu hỏi",
    "sentenceEn": "Can I ask a question?",
    "clozeEasy": "May I ask one quick ___?",
    "clozeHard": "The teacher answered every hard student ___."
  },
  {
    "id": "rain",
    "cefr": "A1",
    "en": "rain",
    "vi": "mưa",
    "mastery": 3,
    "learned": true,
    "viFull": "mưa (danh từ)",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "cũng là động từ: it is raining (trời đang mưa)",
    "sentenceEn": "I don't like the rain.",
    "clozeEasy": "I forgot my coat in the ___.",
    "clozeHard": "Heavy autumn ___ soaked the narrow street."
  },
  {
    "id": "salad",
    "cefr": "A1",
    "en": "salad",
    "vi": "món xà lách",
    "mastery": 2,
    "learned": true,
    "viFull": "món xà lách, rau trộn",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ không đếm được; a bowl of salad",
    "sentenceEn": "I eat a green salad for lunch.",
    "clozeEasy": "She ordered a fresh green ___.",
    "clozeHard": "He mixed crisp vegetables into a ___."
  },
  {
    "id": "take",
    "cefr": "A1",
    "en": "take",
    "vi": "lấy",
    "mastery": 1,
    "learned": true,
    "viFull": "lấy, cầm",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "nhiều nghĩa; take a bus, take a photo",
    "sentenceEn": "Please take this bag.",
    "clozeEasy": "Please ___ this heavy bag home.",
    "clozeHard": "Remember to ___ your medicine after meals."
  },
  {
    "id": "uncle",
    "cefr": "A1",
    "en": "uncle",
    "vi": "chú",
    "mastery": 3,
    "learned": true,
    "viFull": "chú, bác, cậu",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "anh hoặc em của bố mẹ; aunt and uncle",
    "sentenceEn": "My uncle lives in Hanoi.",
    "clozeEasy": "My kind ___ lives in Hanoi.",
    "clozeHard": "Every summer we visit our cheerful ___."
  },
  {
    "id": "vegetable",
    "cefr": "A1",
    "en": "vegetable",
    "vi": "rau",
    "mastery": 2,
    "learned": true,
    "viFull": "rau, rau củ",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "thường dùng số nhiều vegetables; eat vegetables",
    "sentenceEn": "Carrots are my favourite vegetable.",
    "clozeEasy": "Carrots are my favorite orange ___.",
    "clozeHard": "Add one chopped fresh ___ to soup."
  },
  {
    "id": "waiter",
    "cefr": "A1",
    "en": "waiter",
    "vi": "bồi bàn",
    "mastery": 1,
    "learned": false,
    "viFull": "bồi bàn, phục vụ",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "the waiter brings the food",
    "sentenceEn": "The waiter gave us the menu.",
    "clozeEasy": "The friendly ___ brought our menu.",
    "clozeHard": "We thanked the busy ___ after dinner."
  },
  {
    "id": "year",
    "cefr": "A1",
    "en": "year",
    "vi": "năm",
    "mastery": 1,
    "learned": false,
    "viFull": "năm (mười hai tháng)",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "this year; every year: mỗi năm",
    "sentenceEn": "We meet once a year.",
    "clozeEasy": "We visit them once every ___.",
    "clozeHard": "She finished her difficult degree last ___."
  },
  {
    "id": "zone",
    "cefr": "A1",
    "en": "zone",
    "vi": "khu vực",
    "mastery": 1,
    "learned": true,
    "viFull": "khu vực, vùng (được phân định theo mục đích hay đặc điểm)",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "'a no-parking/danger/war/time zone'. Nghĩa bóng 'comfort zone' = vùng an toàn, 'in the zone' = nhập tâm, tập trung cao độ.",
    "sentenceEn": "Cars are not allowed in the pedestrian zone of the old town.",
    "clozeEasy": "Stay inside the safe ___.",
    "clozeHard": "No cars enter the quiet walking ___."
  },
  {
    "id": "across",
    "cefr": "A1",
    "en": "across",
    "vi": "qua",
    "mastery": 2,
    "learned": true,
    "viFull": "qua, băng qua, bên kia",
    "pos": "Giới từ",
    "ipa": "",
    "pattern": "giới từ chỉ chuyển động từ bên này sang bên kia",
    "sentenceEn": "We walked across the street.",
    "clozeEasy": "We walked ___ the narrow bridge.",
    "clozeHard": "She ran quickly ___ the busy road."
  },
  {
    "id": "bad",
    "cefr": "A1",
    "en": "bad",
    "vi": "xấu",
    "mastery": 1,
    "learned": true,
    "viFull": "xấu, tệ, dở",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ; so sánh bad, worse, worst",
    "sentenceEn": "The weather is bad today.",
    "clozeEasy": "The weather is very ___ today.",
    "clozeHard": "Skipping sleep is ___ for your focus."
  },
  {
    "id": "call",
    "cefr": "A1",
    "en": "call",
    "vi": "gọi",
    "mastery": 1,
    "learned": true,
    "viFull": "gọi, gọi điện",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ; call sb: gọi điện cho ai",
    "sentenceEn": "I will call you tonight.",
    "clozeEasy": "I will ___ you after dinner.",
    "clozeHard": "Please ___ the office if plans change."
  },
  {
    "id": "dancer",
    "cefr": "A1",
    "en": "dancer",
    "vi": "vũ công",
    "mastery": 3,
    "learned": true,
    "viFull": "vũ công, người nhảy",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ chỉ người: a good dancer",
    "sentenceEn": "She is a famous dancer.",
    "clozeEasy": "She is a graceful stage ___.",
    "clozeHard": "Every young ___ practiced for hours daily."
  },
  {
    "id": "early",
    "cefr": "A1",
    "en": "early",
    "vi": "sớm",
    "mastery": 2,
    "learned": true,
    "viFull": "sớm",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ hoặc trạng từ; trái nghĩa với late",
    "sentenceEn": "We had an early breakfast.",
    "clozeEasy": "We woke up ___ this morning.",
    "clozeHard": "Arriving ___ helps avoid long ticket lines."
  },
  {
    "id": "fall",
    "cefr": "A1",
    "en": "fall",
    "vi": "rơi",
    "mastery": 3,
    "learned": true,
    "viFull": "rơi, ngã",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ bất quy tắc: fall, fell, fallen",
    "sentenceEn": "Be careful, don't fall!",
    "clozeEasy": "Watch your step and do not ___.",
    "clozeHard": "Dry leaves slowly ___ from tall trees."
  },
  {
    "id": "geography",
    "cefr": "A1",
    "en": "geography",
    "vi": "môn địa lý",
    "mastery": 1,
    "learned": false,
    "viFull": "môn địa lý",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ không đếm được; môn học",
    "sentenceEn": "Geography is my favourite subject.",
    "clozeEasy": "___ is my favorite school subject.",
    "clozeHard": "Studying ___ helps explain maps and rivers."
  },
  {
    "id": "hand",
    "cefr": "A1",
    "en": "hand",
    "vi": "bàn tay",
    "mastery": 1,
    "learned": true,
    "viFull": "bàn tay",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được; bộ phận cơ thể",
    "sentenceEn": "She has a pen in her hand.",
    "clozeEasy": "She held a pen in her ___.",
    "clozeHard": "Raise your right ___ to answer now."
  },
  {
    "id": "imagine",
    "cefr": "A1",
    "en": "imagine",
    "vi": "tưởng tượng",
    "mastery": 3,
    "learned": true,
    "viFull": "tưởng tượng",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ; imagine doing something",
    "sentenceEn": "Imagine a world without cars.",
    "clozeEasy": "___ a peaceful world without cars.",
    "clozeHard": "Can you ___ living near the ocean?"
  },
  {
    "id": "job",
    "cefr": "A1",
    "en": "job",
    "vi": "công việc",
    "mastery": 1,
    "learned": false,
    "viFull": "công việc, việc làm",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; have/get a job",
    "sentenceEn": "He has a good job in a bank.",
    "clozeEasy": "He started a new ___ yesterday.",
    "clozeHard": "Finding a steady ___ takes real patience."
  },
  {
    "id": "kilometre",
    "cefr": "A1",
    "en": "kilometre",
    "vi": "ki lô mét",
    "mastery": 2,
    "learned": true,
    "viFull": "ki lô mét (km)",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; đơn vị đo khoảng cách",
    "sentenceEn": "The school is two kilometres from my house.",
    "clozeEasy": "My school is one ___ away.",
    "clozeHard": "We walked another ___ toward the river."
  },
  {
    "id": "large",
    "cefr": "A1",
    "en": "large",
    "vi": "lớn",
    "mastery": 1,
    "learned": true,
    "viFull": "lớn, to",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ; large + danh từ",
    "sentenceEn": "They live in a large house.",
    "clozeEasy": "They live in a ___ house.",
    "clozeHard": "A ___ crowd waited outside the gate."
  },
  {
    "id": "main",
    "cefr": "A1",
    "en": "main",
    "vi": "chính",
    "mastery": 3,
    "learned": true,
    "viFull": "chính, chủ yếu",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "luôn đứng trước danh từ: main road, main idea",
    "sentenceEn": "The main street is very busy.",
    "clozeEasy": "The ___ street is very busy.",
    "clozeHard": "Please write down the ___ idea clearly."
  },
  {
    "id": "near",
    "cefr": "A1",
    "en": "near",
    "vi": "gần",
    "mastery": 2,
    "learned": true,
    "viFull": "gần",
    "pos": "Giới từ",
    "ipa": "",
    "pattern": "giới từ chỉ vị trí gần",
    "sentenceEn": "The shop is near my house.",
    "clozeEasy": "The bakery stands ___ our school.",
    "clozeHard": "We found a quiet bench ___ water."
  },
  {
    "id": "office",
    "cefr": "A1",
    "en": "office",
    "vi": "văn phòng",
    "mastery": 1,
    "learned": false,
    "viFull": "văn phòng",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ chỉ nơi làm việc",
    "sentenceEn": "My father works in an office.",
    "clozeEasy": "My mother works in an ___.",
    "clozeHard": "Everyone left the bright ___ at five."
  },
  {
    "id": "painting",
    "cefr": "A1",
    "en": "painting",
    "vi": "bức tranh",
    "mastery": 1,
    "learned": true,
    "viFull": "bức tranh",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ chỉ tranh vẽ",
    "sentenceEn": "There is a beautiful painting on the wall.",
    "clozeEasy": "That colorful ___ hangs in the hall.",
    "clozeHard": "Artists spent months finishing this oil ___."
  },
  {
    "id": "quick",
    "cefr": "A1",
    "en": "quick",
    "vi": "nhanh",
    "mastery": 2,
    "learned": true,
    "viFull": "nhanh, nhanh chóng (trong thời gian ngắn)",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "quick là tính từ, quickly là trạng từ",
    "sentenceEn": "He is a quick runner.",
    "clozeEasy": "He is a very ___ runner.",
    "clozeHard": "Let us take a ___ lunch break."
  },
  {
    "id": "read",
    "cefr": "A1",
    "en": "read",
    "vi": "đọc",
    "mastery": 1,
    "learned": true,
    "viFull": "đọc",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "quá khứ viết là read nhưng đọc là /red/",
    "sentenceEn": "I read a book every night.",
    "clozeEasy": "I ___ one chapter every night.",
    "clozeHard": "Please ___ the instructions carefully before starting."
  },
  {
    "id": "salt",
    "cefr": "A1",
    "en": "salt",
    "vi": "muối",
    "mastery": 1,
    "learned": false,
    "viFull": "muối",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ không đếm được; salt and pepper",
    "sentenceEn": "Please pass the salt.",
    "clozeEasy": "Please pass me the white ___.",
    "clozeHard": "Add a tiny pinch of ___ now."
  },
  {
    "id": "talk",
    "cefr": "A1",
    "en": "talk",
    "vi": "nói chuyện",
    "mastery": 3,
    "learned": true,
    "viFull": "nói chuyện",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "cũng là danh từ; talk to someone, talk about something",
    "sentenceEn": "I talk to my friend every day.",
    "clozeEasy": "I ___ with friends every day.",
    "clozeHard": "They sat quietly to ___ about plans."
  },
  {
    "id": "under",
    "cefr": "A1",
    "en": "under",
    "vi": "bên dưới",
    "mastery": 2,
    "learned": true,
    "viFull": "bên dưới",
    "pos": "Giới từ",
    "ipa": "",
    "pattern": "trái nghĩa over; under the table",
    "sentenceEn": "The cat is under the chair.",
    "clozeEasy": "The cat hid ___ the chair.",
    "clozeHard": "Children sheltered ___ a wide oak tree."
  },
  {
    "id": "very",
    "cefr": "A1",
    "en": "very",
    "vi": "rất",
    "mastery": 1,
    "learned": true,
    "viFull": "rất",
    "pos": "Trạng từ",
    "ipa": "",
    "pattern": "trạng từ chỉ mức độ; đứng trước tính từ hoặc trạng từ",
    "sentenceEn": "This soup is very hot.",
    "clozeEasy": "This hot soup tastes ___ good.",
    "clozeHard": "She felt ___ proud of her work."
  },
  {
    "id": "wake",
    "cefr": "A1",
    "en": "wake",
    "vi": "thức dậy",
    "mastery": 2,
    "learned": true,
    "viFull": "thức dậy",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "wake up in the morning",
    "sentenceEn": "I wake up at six o'clock.",
    "clozeEasy": "I ___ up at six daily.",
    "clozeHard": "Loud birds always ___ me before sunrise."
  },
  {
    "id": "yellow",
    "cefr": "A1",
    "en": "yellow",
    "vi": "màu vàng",
    "mastery": 2,
    "learned": true,
    "viFull": "màu vàng",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "chỉ màu sắc: màu vàng",
    "sentenceEn": "The sun is yellow.",
    "clozeEasy": "Bright ___ flowers filled the field.",
    "clozeHard": "She painted the wooden fence pale ___."
  },
  {
    "id": "zealotry",
    "cefr": "A1",
    "en": "zealotry",
    "vi": "sự cuồng tín",
    "mastery": 3,
    "learned": true,
    "viFull": "sự cuồng tín, hăng máu thái quá (về tôn giáo, chính trị, lý tưởng)",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "Sắc thái chê; chỉ lòng nhiệt thành đến mức mù quáng, cực đoan; người cuồng tín là zealot; đồng nghĩa fanaticism, extremism; trái với moderation.",
    "sentenceEn": "Religious zealotry drove the sect to cut itself off entirely from the outside world.",
    "clozeEasy": "Blind ___ often blocks peaceful debate.",
    "clozeHard": "History warns us against dangerous political ___."
  },
  {
    "id": "action",
    "cefr": "A1",
    "en": "action",
    "vi": "hành động",
    "mastery": 1,
    "learned": false,
    "viFull": "hành động, việc làm",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; take action nghĩa là bắt tay hành động",
    "sentenceEn": "We must take action now.",
    "clozeEasy": "We must take quick ___ now.",
    "clozeHard": "Good words mean little without bold ___."
  },
  {
    "id": "bag",
    "cefr": "A1",
    "en": "bag",
    "vi": "cái túi",
    "mastery": 3,
    "learned": true,
    "viFull": "cái túi, cái cặp",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được; a bag of something",
    "sentenceEn": "She put the apples in a bag.",
    "clozeEasy": "She placed apples inside a ___.",
    "clozeHard": "Carry your heavy ___ on both shoulders."
  },
  {
    "id": "camera",
    "cefr": "A1",
    "en": "camera",
    "vi": "máy ảnh",
    "mastery": 2,
    "learned": true,
    "viFull": "máy ảnh, máy quay",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được",
    "sentenceEn": "He took a photo with his new camera.",
    "clozeEasy": "He bought a digital travel ___.",
    "clozeHard": "Don't forget your ___ for sunset photos."
  },
  {
    "id": "dancing",
    "cefr": "A1",
    "en": "dancing",
    "vi": "việc nhảy múa",
    "mastery": 1,
    "learned": false,
    "viFull": "việc nhảy múa, khiêu vũ",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ không đếm được: go dancing",
    "sentenceEn": "I love dancing.",
    "clozeEasy": "She enjoys modern ___ on weekends.",
    "clozeHard": "Soft music filled the hall for ___."
  },
  {
    "id": "east",
    "cefr": "A1",
    "en": "east",
    "vi": "hướng đông",
    "mastery": 1,
    "learned": false,
    "viFull": "hướng đông, phía đông",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; the east, trái nghĩa với west",
    "sentenceEn": "The sun rises in the east.",
    "clozeEasy": "The bright sun rises in the ___.",
    "clozeHard": "Cold winds blew steadily from the ___."
  },
  {
    "id": "false",
    "cefr": "A1",
    "en": "false",
    "vi": "sai",
    "mastery": 1,
    "learned": true,
    "viFull": "sai, không đúng",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ; trái với true",
    "sentenceEn": "This answer is false.",
    "clozeEasy": "That quick answer is ___.",
    "clozeHard": "Reporters proved the viral rumor completely ___."
  },
  {
    "id": "get",
    "cefr": "A1",
    "en": "get",
    "vi": "nhận được",
    "mastery": 2,
    "learned": true,
    "viFull": "nhận được, lấy; trở nên",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "nhiều nghĩa; get + tính từ nghĩa là trở nên",
    "sentenceEn": "I get a lot of emails every day.",
    "clozeEasy": "I ___ many messages each day.",
    "clozeHard": "Leave early to ___ better seats."
  },
  {
    "id": "happen",
    "cefr": "A1",
    "en": "happen",
    "vi": "xảy ra",
    "mastery": 3,
    "learned": true,
    "viFull": "xảy ra",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "chủ ngữ là sự việc, không dùng với người làm chủ động",
    "sentenceEn": "Accidents can happen anywhere.",
    "clozeEasy": "Funny surprises can ___ every day.",
    "clozeHard": "Nobody expected the sudden storm to ___."
  },
  {
    "id": "important",
    "cefr": "A1",
    "en": "important",
    "vi": "quan trọng",
    "mastery": 1,
    "learned": false,
    "viFull": "quan trọng",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ; important for hoặc to sb",
    "sentenceEn": "Sleep is important for health.",
    "clozeEasy": "Good sleep is ___ for health.",
    "clozeHard": "She reminded us about one ___ rule."
  },
  {
    "id": "join",
    "cefr": "A1",
    "en": "join",
    "vi": "tham gia",
    "mastery": 3,
    "learned": true,
    "viFull": "tham gia, gia nhập",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ; join a club/group, join sb",
    "sentenceEn": "Do you want to join us for lunch?",
    "clozeEasy": "Will you ___ our study club?",
    "clozeHard": "More neighbors decided to ___ the cleanup."
  },
  {
    "id": "kind",
    "cefr": "A1",
    "en": "kind",
    "vi": "tử tế",
    "mastery": 1,
    "learned": true,
    "viFull": "tử tế, tốt bụng; loại",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ: tử tế; danh từ: loại, kind of",
    "sentenceEn": "She is very kind to everyone.",
    "clozeEasy": "She is very ___ to neighbors.",
    "clozeHard": "A ___ stranger helped carry my suitcase."
  },
  {
    "id": "last",
    "cefr": "A1",
    "en": "last",
    "vi": "cuối cùng",
    "mastery": 1,
    "learned": false,
    "viFull": "cuối cùng; vừa qua",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "tính từ/định từ; last week/year",
    "sentenceEn": "December is the last month of the year.",
    "clozeEasy": "This is the ___ page today.",
    "clozeHard": "We caught the ___ train home tonight."
  },
  {
    "id": "make",
    "cefr": "A1",
    "en": "make",
    "vi": "làm",
    "mastery": 1,
    "learned": true,
    "viFull": "làm, tạo ra, chế tạo",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "bất quy tắc: make, made, made",
    "sentenceEn": "I make breakfast every morning.",
    "clozeEasy": "I ___ warm breakfast each morning.",
    "clozeHard": "Hard practice can ___ hard skills easy."
  },
  {
    "id": "need",
    "cefr": "A1",
    "en": "need",
    "vi": "cần",
    "mastery": 3,
    "learned": true,
    "viFull": "cần",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "động từ; need to nghĩa là cần phải",
    "sentenceEn": "I need some help.",
    "clozeEasy": "I ___ a little help here.",
    "clozeHard": "Young plants ___ daily sunlight and water."
  },
  {
    "id": "often",
    "cefr": "A1",
    "en": "often",
    "vi": "thường",
    "mastery": 1,
    "learned": true,
    "viFull": "thường, thường xuyên",
    "pos": "Trạng từ",
    "ipa": "",
    "pattern": "trạng từ tần suất, đứng trước động từ chính",
    "sentenceEn": "I often walk to school.",
    "clozeEasy": "I ___ walk to school early.",
    "clozeHard": "We ___ cook fresh soup on Sundays."
  },
  {
    "id": "pair",
    "cefr": "A1",
    "en": "pair",
    "vi": "đôi",
    "mastery": 2,
    "learned": true,
    "viFull": "đôi, cặp",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ; a pair of = một đôi, một cặp",
    "sentenceEn": "I need a new pair of shoes.",
    "clozeEasy": "I bought a new ___ of shoes.",
    "clozeHard": "Pack an extra ___ of warm socks."
  },
  {
    "id": "reader",
    "cefr": "A1",
    "en": "reader",
    "vi": "người đọc",
    "mastery": 2,
    "learned": true,
    "viFull": "người đọc; sách đọc thêm",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "người đọc, hoặc sách luyện đọc cho học viên",
    "sentenceEn": "She is a fast reader.",
    "clozeEasy": "She is a very fast ___.",
    "clozeHard": "Every curious ___ enjoys a clever mystery."
  },
  {
    "id": "same",
    "cefr": "A1",
    "en": "same",
    "vi": "giống hệt",
    "mastery": 1,
    "learned": true,
    "viFull": "giống hệt, như nhau",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "the same as; khác similar (tương tự, hơi giống)",
    "sentenceEn": "We go to the same school.",
    "clozeEasy": "We study at the ___ school.",
    "clozeHard": "Both brothers wore the exact ___ coat."
  },
  {
    "id": "tall",
    "cefr": "A1",
    "en": "tall",
    "vi": "cao",
    "mastery": 1,
    "learned": true,
    "viFull": "cao (người, cây)",
    "pos": "Tính từ",
    "ipa": "",
    "pattern": "nói về người hoặc vật; a tall man, a tall tree",
    "sentenceEn": "He is a very tall boy.",
    "clozeEasy": "That green pine is very ___.",
    "clozeHard": "A ___ guard stood beside the door."
  },
  {
    "id": "understand",
    "cefr": "A1",
    "en": "understand",
    "vi": "hiểu",
    "mastery": 2,
    "learned": true,
    "viFull": "hiểu",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "quá khứ là understood; understand something",
    "sentenceEn": "I don't understand this word.",
    "clozeEasy": "I finally ___ this hard rule.",
    "clozeHard": "Read twice to fully ___ the story."
  },
  {
    "id": "video",
    "cefr": "A1",
    "en": "video",
    "vi": "đoạn video",
    "mastery": 1,
    "learned": true,
    "viFull": "đoạn video, video clip",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "watch a video; make a video",
    "sentenceEn": "I watch a video on my phone.",
    "clozeEasy": "I watched a short cooking ___.",
    "clozeHard": "She filmed a brief ___ for class."
  },
  {
    "id": "walk",
    "cefr": "A1",
    "en": "walk",
    "vi": "đi bộ",
    "mastery": 1,
    "learned": true,
    "viFull": "đi bộ",
    "pos": "Động từ",
    "ipa": "",
    "pattern": "go for a walk; walk to somewhere",
    "sentenceEn": "I walk to school every day.",
    "clozeEasy": "We ___ to the park daily.",
    "clozeHard": "Let us ___ along the river tonight."
  },
  {
    "id": "activity",
    "cefr": "A1",
    "en": "activity",
    "vi": "hoạt động",
    "mastery": 2,
    "learned": true,
    "viFull": "hoạt động",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "danh từ đếm được, số nhiều là activities",
    "sentenceEn": "Swimming is my favourite activity.",
    "clozeEasy": "Swimming is my favorite summer ___.",
    "clozeHard": "Art class remains a popular school ___."
  },
  {
    "id": "sandwich",
    "cefr": "A1",
    "en": "sandwich",
    "vi": "bánh mì kẹp",
    "mastery": 2,
    "learned": true,
    "viFull": "bánh mì kẹp",
    "pos": "Danh từ",
    "ipa": "",
    "pattern": "a cheese/ham sandwich",
    "sentenceEn": "I have a cheese sandwich.",
    "clozeEasy": "He ate a fresh cheese ___.",
    "clozeHard": "She packed a tuna ___ for lunch."
  }
];

// 300 từ A1 gốc giữ nguyên cho Phòng Học (StudyRoom) & Phòng Nghe (ListeningRoom)
const DEFAULT_WORDS = [{"id":"salad","en":"salad","vi":"món rau trộn","viFull":"món rau trộn, món trộn (xa lát)","pos":"Danh từ","ipa":"/ˈsæləd/","pattern":"Đếm được khi chỉ một món, một phần: a green salad, a fruit salad. Không đếm được khi nói chung: some salad.","sentenceEn":"I eat a green salad for lunch."},{"id":"table","en":"table","vi":"cái bàn","viFull":"cái bàn","pos":"Danh từ","ipa":"/ˈteɪbl/","pattern":"on the table, at the table (ngồi vào bàn)","sentenceEn":"Put the plates on the table."},{"id":"paper","en":"paper","vi":"giấy","viFull":"giấy; tờ báo","pos":"Danh từ","ipa":"/ˈpeɪpə/","pattern":"danh từ không đếm khi là giấy; đếm được khi là tờ báo","sentenceEn":"I need a piece of paper."},{"id":"beach","en":"beach","vi":"bãi biển","viFull":"bãi biển","pos":"Danh từ","ipa":"/biːtʃ/","pattern":"danh từ; on the beach, go to the beach","sentenceEn":"We spent the whole day at the beach."},{"id":"chair","en":"chair","vi":"cái ghế","viFull":"cái ghế","pos":"Danh từ","ipa":"/tʃeə/","pattern":"danh từ đếm được","sentenceEn":"Please sit on this chair."},{"id":"floor","en":"floor","vi":"sàn nhà","viFull":"sàn nhà, tầng","pos":"Danh từ","ipa":"/flɔː/","pattern":"danh từ; on the floor; the first floor","sentenceEn":"The children sat on the floor."},{"id":"march","en":"march","vi":"tháng Ba","viFull":"tháng Ba","pos":"Danh từ","ipa":"/mɑːtʃ/","pattern":"tên tháng, luôn viết hoa; in March","sentenceEn":"My birthday is in March."},{"id":"water","en":"water","vi":"nước","viFull":"nước","pos":"Danh từ","ipa":"/ˈwɔːtə/","pattern":"a glass of water; drink water","sentenceEn":"Can I have some water, please?"},{"id":"actor","en":"actor","vi":"diễn viên","viFull":"diễn viên","pos":"Danh từ","ipa":"/ˈæktə/","pattern":"Chỉ người diễn xuất, nam hay nữ đều được. Actress chỉ riêng diễn viên nữ; nhiều diễn viên nữ vẫn gọi mình là actor.","sentenceEn":"He is a famous actor."},{"id":"dress","en":"dress","vi":"váy","viFull":"váy, đầm","pos":"Danh từ","ipa":"/dres/","pattern":"danh từ; váy liền của nữ","sentenceEn":"She is wearing a beautiful red dress."},{"id":"sheep","en":"sheep","vi":"con cừu","viFull":"con cừu","pos":"Danh từ","ipa":"/ʃiːp/","pattern":"số nhiều của sheep vẫn là sheep","sentenceEn":"The farmer has ten sheep."},{"id":"thing","en":"thing","vi":"đồ vật","viFull":"đồ vật, thứ, điều","pos":"Danh từ","ipa":"/θɪŋ/","pattern":"something = điều gì đó; many things = nhiều thứ","sentenceEn":"What is this thing?"},{"id":"bread","en":"bread","vi":"bánh mì","viFull":"bánh mì","pos":"Danh từ","ipa":"/bred/","pattern":"danh từ không đếm được; a loaf of bread","sentenceEn":"I eat bread and eggs for breakfast."},{"id":"chart","en":"chart","vi":"biểu đồ","viFull":"biểu đồ, bảng","pos":"Danh từ","ipa":"/tʃɑːt/","pattern":"danh từ đếm được","sentenceEn":"The teacher drew a chart on the board."},{"id":"party","en":"party","vi":"bữa tiệc","viFull":"bữa tiệc","pos":"Danh từ","ipa":"/ˈpɑːti/","pattern":"buổi gặp gỡ vui chơi, ăn uống","sentenceEn":"We are having a party on Saturday."},{"id":"front","en":"front","vi":"phía trước","viFull":"phía trước, mặt trước","pos":"Danh từ","ipa":"/frʌnt/","pattern":"danh từ; in front of","sentenceEn":"There is a garden in front of the house."},{"id":"match","en":"match","vi":"trận đấu","viFull":"trận đấu; que diêm","pos":"Danh từ","ipa":"/mætʃ/","pattern":"football match; a box of matches","sentenceEn":"We watched a football match on TV."},{"id":"woman","en":"woman","vi":"người phụ nữ","viFull":"người phụ nữ","pos":"Danh từ","ipa":"/ˈwʊmən/","pattern":"số nhiều: women","sentenceEn":"The woman is reading a book."},{"id":"apple","en":"apple","vi":"quả táo","viFull":"quả táo","pos":"Danh từ","ipa":"/ˈæpl/","pattern":"danh từ đếm được, số nhiều là apples","sentenceEn":"I eat an apple every day."},{"id":"date","en":"date","vi":"ngày","viFull":"ngày (tháng); cuộc hẹn hò","pos":"Danh từ","ipa":"/deɪt/","pattern":"danh từ: What's the date today?","sentenceEn":"What is the date today?"},{"id":"shirt","en":"shirt","vi":"áo sơ mi","viFull":"áo sơ mi","pos":"Danh từ","ipa":"/ʃɜːt/","pattern":"wear a shirt; áo có cổ và cúc","sentenceEn":"He is wearing a white shirt."},{"id":"title","en":"title","vi":"tựa đề","viFull":"tựa đề, nhan đề","pos":"Danh từ","ipa":"/ˈtaɪtl/","pattern":"tên của sách, phim hoặc bài hát","sentenceEn":"What is the title of this book?"},{"id":"baby","en":"baby","vi":"em bé","viFull":"em bé","pos":"Danh từ","ipa":"/ˈbeɪbi/","pattern":"danh từ đếm được; số nhiều là babies","sentenceEn":"The baby is sleeping."},{"id":"child","en":"child","vi":"đứa trẻ","viFull":"đứa trẻ, con","pos":"Danh từ","ipa":"/tʃaɪld/","pattern":"danh từ đếm được; số nhiều là children","sentenceEn":"The child is playing in the garden."},{"id":"phone","en":"phone","vi":"điện thoại","viFull":"điện thoại (cách nói gọn)","pos":"Danh từ","ipa":"/fəʊn/","pattern":"Máy dùng để gọi và nhắn tin; dạng ngắn, thông dụng của telephone.","sentenceEn":"My phone is on the table."},{"id":"fruit","en":"fruit","vi":"trái cây","viFull":"trái cây, hoa quả","pos":"Danh từ","ipa":"/fruːt/","pattern":"danh từ thường không đếm được","sentenceEn":"I eat fruit every morning."},{"id":"model","en":"model","vi":"mô hình","viFull":"mô hình; mẫu, kiểu; người mẫu","pos":"Danh từ","ipa":"/ˈmɒdl/","pattern":"A model of a house: mô hình ngôi nhà; the newest model: mẫu mới nhất; a fashion model: người mẫu thời trang.","sentenceEn":"This is the newest model of the phone."},{"id":"world","en":"world","vi":"thế giới","viFull":"thế giới","pos":"Danh từ","ipa":"/wɜːld/","pattern":"around the world: khắp thế giới","sentenceEn":"English is spoken around the world."},{"id":"april","en":"april","vi":"tháng Tư","viFull":"tháng Tư","pos":"Danh từ","ipa":"/ˈeɪprəl/","pattern":"danh từ riêng chỉ tháng, luôn viết hoa; nói in April","sentenceEn":"My birthday is in April."},{"id":"desk","en":"desk","vi":"bàn làm việc","viFull":"bàn làm việc, bàn học","pos":"Danh từ","ipa":"/desk/","pattern":"danh từ: at a desk","sentenceEn":"There are books on my desk."},{"id":"skill","en":"skill","vi":"kỹ năng","viFull":"kỹ năng","pos":"Danh từ","ipa":"/skɪl/","pattern":"danh từ đếm được; cooking skills = kỹ năng nấu ăn","sentenceEn":"Reading is a useful skill."},{"id":"tooth","en":"tooth","vi":"cái răng","viFull":"cái răng","pos":"Danh từ","ipa":"/tuːθ/","pattern":"số nhiều bất quy tắc: teeth","sentenceEn":"My tooth hurts."},{"id":"photo","en":"photo","vi":"bức ảnh","viFull":"bức ảnh (cách nói gọn)","pos":"Danh từ","ipa":"/ˈfəʊtəʊ/","pattern":"Ảnh chụp bằng máy ảnh, điện thoại; dạng ngắn, thông dụng trong giao tiếp của photograph. Picture rộng hơn, gồm cả tranh vẽ. Take a photo: chụp ảnh.","sentenceEn":"I took a photo of the mountain."},{"id":"ball","en":"ball","vi":"quả bóng","viFull":"quả bóng","pos":"Danh từ","ipa":"/bɔːl/","pattern":"danh từ đếm được; play with a ball, kick a ball","sentenceEn":"The children are playing with a ball."},{"id":"class","en":"class","vi":"lớp học","viFull":"lớp học; giờ học","pos":"Danh từ","ipa":"/klɑːs/","pattern":"danh từ đếm được","sentenceEn":"There are thirty students in my class."},{"id":"face","en":"face","vi":"khuôn mặt","viFull":"khuôn mặt","pos":"Danh từ","ipa":"/feɪs/","pattern":"danh từ; cũng là động từ (đối mặt)","sentenceEn":"He has a happy face."},{"id":"money","en":"money","vi":"tiền","viFull":"tiền","pos":"Danh từ","ipa":"/ˈmʌni/","pattern":"danh từ không đếm được; không có dạng số nhiều","sentenceEn":"I don't have much money."},{"id":"wall","en":"wall","vi":"bức tường","viFull":"bức tường","pos":"Danh từ","ipa":"/wɔːl/","pattern":"a picture on the wall","sentenceEn":"There is a clock on the wall."},{"id":"area","en":"area","vi":"khu vực","viFull":"khu vực, vùng, diện tích","pos":"Danh từ","ipa":"/ˈeəriə/","pattern":"danh từ đếm được chỉ không gian hoặc vùng","sentenceEn":"This is a quiet area of the city."},{"id":"diet","en":"diet","vi":"chế độ ăn","viFull":"chế độ ăn, ăn kiêng","pos":"Danh từ","ipa":"/ˈdaɪət/","pattern":"danh từ; be/go on a diet","sentenceEn":"A healthy diet has lots of vegetables."},{"id":"skirt","en":"skirt","vi":"váy","viFull":"váy, chân váy","pos":"Danh từ","ipa":"/skɜːt/","pattern":"wear a skirt = mặc váy; khác 'dress' (đầm, váy liền)","sentenceEn":"She wears a red skirt."},{"id":"topic","en":"topic","vi":"chủ đề","viFull":"chủ đề, đề tài","pos":"Danh từ","ipa":"/ˈtɒpɪk/","pattern":"the topic of the lesson; talk about a topic","sentenceEn":"Our topic today is food."},{"id":"piano","en":"piano","vi":"đàn dương cầm","viFull":"đàn dương cầm, đàn piano","pos":"Danh từ","ipa":"/piˈænəʊ/","pattern":"play the piano: chơi đàn piano","sentenceEn":"She plays the piano very well."},{"id":"band","en":"band","vi":"ban nhạc","viFull":"ban nhạc","pos":"Danh từ","ipa":"/bænd/","pattern":"danh từ đếm được; play in a band, a rock band","sentenceEn":"My brother plays in a band."},{"id":"clock","en":"clock","vi":"đồng hồ treo tường","viFull":"đồng hồ treo tường, để bàn","pos":"Danh từ","ipa":"/klɒk/","pattern":"danh từ đếm được","sentenceEn":"The clock on the wall is slow."},{"id":"fact","en":"fact","vi":"sự thật","viFull":"sự thật, sự việc","pos":"Danh từ","ipa":"/fækt/","pattern":"danh từ; in fact = thực ra","sentenceEn":"It is a fact that water is wet."},{"id":"month","en":"month","vi":"tháng","viFull":"tháng","pos":"Danh từ","ipa":"/mʌnθ/","pattern":"danh từ đếm được; next month tháng sau","sentenceEn":"I will see you next month."},{"id":"week","en":"week","vi":"tuần","viFull":"tuần, tuần lễ","pos":"Danh từ","ipa":"/wiːk/","pattern":"this week; next week","sentenceEn":"There are seven days in a week."},{"id":"aunt","en":"aunt","vi":"cô","viFull":"cô, dì, bác gái, thím, mợ","pos":"Danh từ","ipa":"/ɑːnt/","pattern":"Chị hoặc em gái của bố mẹ, hoặc vợ của chú, bác, cậu. Gọi kèm tên: Aunt Lan.","sentenceEn":"My aunt lives in London."},{"id":"hobby","en":"hobby","vi":"sở thích","viFull":"sở thích","pos":"Danh từ","ipa":"/ˈhɒbi/","pattern":"danh từ đếm được; số nhiều là hobbies","sentenceEn":"My hobby is painting."},{"id":"snake","en":"snake","vi":"con rắn","viFull":"con rắn","pos":"Danh từ","ipa":"/sneɪk/","pattern":"danh từ đếm được; chỉ con vật bò sát","sentenceEn":"The snake is long and green."},{"id":"train","en":"train","vi":"tàu hỏa","viFull":"tàu hỏa","pos":"Danh từ","ipa":"/treɪn/","pattern":"nghĩa chính là danh từ tàu hỏa; cũng là động từ luyện tập, huấn luyện","sentenceEn":"I go to work by train."},{"id":"bank","en":"bank","vi":"ngân hàng","viFull":"ngân hàng; bờ (sông)","pos":"Danh từ","ipa":"/bæŋk/","pattern":"danh từ; go to the bank; cũng chỉ bờ sông","sentenceEn":"I need to go to the bank today."},{"id":"cream","en":"cream","vi":"kem","viFull":"kem (váng sữa); màu kem","pos":"Danh từ","ipa":"/kriːm/","pattern":"danh từ không đếm được: cream in coffee","sentenceEn":"I like cream in my coffee."},{"id":"piece","en":"piece","vi":"mảnh","viFull":"mảnh, miếng, phần","pos":"Danh từ","ipa":"/piːs/","pattern":"a piece of: một miếng, một mảnh của cái gì","sentenceEn":"Can I have a piece of cake?"},{"id":"farm","en":"farm","vi":"nông trại","viFull":"nông trại, trang trại","pos":"Danh từ","ipa":"/fɑːm/","pattern":"danh từ; on a farm","sentenceEn":"They live on a farm."},{"id":"mouse","en":"mouse","vi":"con chuột","viFull":"con chuột; chuột máy tính","pos":"Danh từ","ipa":"/maʊs/","pattern":"danh từ; số nhiều bất quy tắc mice","sentenceEn":"The cat is chasing a mouse."},{"id":"west","en":"west","vi":"phía tây","viFull":"phía tây, hướng tây","pos":"Danh từ","ipa":"/west/","pattern":"in the west; to the west of","sentenceEn":"The sun goes down in the west."},{"id":"action","en":"action","vi":"hành động","viFull":"hành động, việc làm","pos":"Danh từ","ipa":"/ˈækʃn/","pattern":"danh từ; take action nghĩa là bắt tay hành động","sentenceEn":"We must take action now."},{"id":"dish","en":"dish","vi":"món ăn","viFull":"món ăn, cái đĩa","pos":"Danh từ","ipa":"/dɪʃ/","pattern":"danh từ; món ăn hoặc cái đĩa","sentenceEn":"This dish is my favourite."},{"id":"sound","en":"sound","vi":"âm thanh","viFull":"âm thanh","pos":"Danh từ","ipa":"/saʊnd/","pattern":"cũng là động từ: that sounds good = nghe hay đấy","sentenceEn":"I hear a strange sound."},{"id":"team","en":"team","vi":"đội","viFull":"đội, nhóm","pos":"Danh từ","ipa":"/tiːm/","pattern":"a football team; on a team (trong một đội)","sentenceEn":"Our team won the game."},{"id":"bath","en":"bath","vi":"sự tắm bồn","viFull":"sự tắm bồn, bồn tắm","pos":"Danh từ","ipa":"/bɑːθ/","pattern":"danh từ; have a bath, take a bath","sentenceEn":"I take a bath every evening."},{"id":"cafe","en":"cafe","vi":"quán cà phê","viFull":"quán cà phê","pos":"Danh từ","ipa":"/ˈkæfeɪ/","pattern":"danh từ đếm được","sentenceEn":"Let's meet at the cafe near the station."},{"id":"pizza","en":"pizza","vi":"bánh nướng đế dẹt kiểu Ý","viFull":"bánh nướng đế dẹt kiểu Ý, bánh pizza","pos":"Danh từ","ipa":"/ˈpiːtsə/","pattern":"món bánh dẹt của Ý có phô mai","sentenceEn":"We ate pizza for dinner."},{"id":"film","en":"film","vi":"phim","viFull":"phim (Anh-Anh)","pos":"Danh từ","ipa":"/fɪlm/","pattern":"Cách gọi ở Anh; ở Mỹ thường nói movie. Watch a film, see a film.","sentenceEn":"We watched a funny film last night."},{"id":"mouth","en":"mouth","vi":"miệng","viFull":"miệng","pos":"Danh từ","ipa":"/maʊθ/","pattern":"danh từ chỉ bộ phận cơ thể","sentenceEn":"Open your mouth and say ah."},{"id":"wife","en":"wife","vi":"vợ","viFull":"vợ","pos":"Danh từ","ipa":"/waɪf/","pattern":"số nhiều: wives","sentenceEn":"His wife is a teacher."},{"id":"advice","en":"advice","vi":"lời khuyên","viFull":"lời khuyên","pos":"Danh từ","ipa":"/ədˈvaɪs/","pattern":"danh từ không đếm được; nói a piece of advice","sentenceEn":"My father gave me good advice."},{"id":"door","en":"door","vi":"cái cửa","viFull":"cái cửa","pos":"Danh từ","ipa":"/dɔː/","pattern":"danh từ; open/close the door","sentenceEn":"The front door is locked."},{"id":"south","en":"south","vi":"phía nam","viFull":"phía nam, hướng nam","pos":"Danh từ","ipa":"/saʊθ/","pattern":"cũng dùng làm tính từ và trạng từ; trái nghĩa với north","sentenceEn":"The birds fly to the south in winter."},{"id":"test","en":"test","vi":"bài kiểm tra","viFull":"bài kiểm tra, bài thi","pos":"Danh từ","ipa":"/test/","pattern":"làm bài: take a test; đỗ/trượt: pass/fail a test","sentenceEn":"I have a test tomorrow."},{"id":"place","en":"place","vi":"nơi","viFull":"nơi, địa điểm","pos":"Danh từ","ipa":"/pleɪs/","pattern":"chỗ để ở, đến hoặc làm gì đó","sentenceEn":"This is a nice place to eat."},{"id":"beer","en":"beer","vi":"bia","viFull":"bia","pos":"Danh từ","ipa":"/bɪə/","pattern":"danh từ; thường không đếm được, a beer là một cốc hoặc chai bia","sentenceEn":"He drank a cold beer."},{"id":"cake","en":"cake","vi":"bánh ngọt","viFull":"bánh ngọt, bánh kem","pos":"Danh từ","ipa":"/keɪk/","pattern":"danh từ; a piece of cake: một miếng bánh","sentenceEn":"She made a delicious chocolate cake."},{"id":"fire","en":"fire","vi":"lửa","viFull":"lửa, đám cháy","pos":"Danh từ","ipa":"/ˈfaɪə/","pattern":"danh từ; make a fire","sentenceEn":"We sat by the fire to keep warm."},{"id":"movie","en":"movie","vi":"phim","viFull":"phim (Anh-Mỹ)","pos":"Danh từ","ipa":"/ˈmuːvi/","pattern":"Cách gọi ở Mỹ; ở Anh thường nói film. Go to the movies: đi xem phim.","sentenceEn":"Let's watch a movie tonight."},{"id":"wine","en":"wine","vi":"rượu vang","viFull":"rượu vang","pos":"Danh từ","ipa":"/waɪn/","pattern":"a glass of wine: một ly rượu vang","sentenceEn":"She likes red wine."},{"id":"animal","en":"animal","vi":"con vật","viFull":"con vật, động vật","pos":"Danh từ","ipa":"/ˈænɪml/","pattern":"danh từ đếm được, số nhiều là animals","sentenceEn":"The lion is a wild animal."},{"id":"horse","en":"horse","vi":"con ngựa","viFull":"con ngựa","pos":"Danh từ","ipa":"/hɔːs/","pattern":"danh từ đếm được; ride a horse: cưỡi ngựa","sentenceEn":"The horse runs very fast."},{"id":"space","en":"space","vi":"không gian","viFull":"không gian; vũ trụ","pos":"Danh từ","ipa":"/speɪs/","pattern":"outer space = vũ trụ; cũng có nghĩa là khoảng trống","sentenceEn":"There is no space in my bag."},{"id":"text","en":"text","vi":"tin nhắn","viFull":"tin nhắn; văn bản","pos":"Danh từ","ipa":"/tekst/","pattern":"gửi tin nhắn: send a text; cũng nghĩa là đoạn văn bản","sentenceEn":"I got a text from my mom."},{"id":"plane","en":"plane","vi":"máy bay","viFull":"máy bay","pos":"Danh từ","ipa":"/pleɪn/","pattern":"by plane: đi bằng máy bay","sentenceEn":"The plane leaves at six o'clock."},{"id":"bike","en":"bike","vi":"xe đạp","viFull":"xe đạp (cách nói tắt)","pos":"Danh từ","ipa":"/baɪk/","pattern":"danh từ; ride a bike: đi xe đạp","sentenceEn":"I ride my bike to school every day."},{"id":"card","en":"card","vi":"tấm thẻ","viFull":"tấm thẻ, tấm thiệp","pos":"Danh từ","ipa":"/kɑːd/","pattern":"danh từ đếm được","sentenceEn":"She sent me a birthday card."},{"id":"fish","en":"fish","vi":"cá","viFull":"cá","pos":"Danh từ","ipa":"/fɪʃ/","pattern":"danh từ; số nhiều thường giữ nguyên","sentenceEn":"I had fish for dinner."},{"id":"music","en":"music","vi":"âm nhạc","viFull":"âm nhạc","pos":"Danh từ","ipa":"/ˈmjuːzɪk/","pattern":"danh từ không đếm được","sentenceEn":"I love listening to music."},{"id":"word","en":"word","vi":"từ","viFull":"từ, từ ngữ","pos":"Danh từ","ipa":"/wɜːd/","pattern":"a new word; in other words: nói cách khác","sentenceEn":"This word is difficult."},{"id":"answer","en":"answer","vi":"câu trả lời","viFull":"câu trả lời; trả lời","pos":"Danh từ","ipa":"/ˈɑːnsə/","pattern":"danh từ, cũng dùng như động từ: answer a question","sentenceEn":"I don't know the answer."},{"id":"dancer","en":"dancer","vi":"vũ công","viFull":"vũ công, người nhảy","pos":"Danh từ","ipa":"/ˈdɑːnsə/","pattern":"danh từ chỉ người: a good dancer","sentenceEn":"She is a famous dancer."},{"id":"sport","en":"sport","vi":"thể thao","viFull":"thể thao, môn thể thao","pos":"Danh từ","ipa":"/spɔːt/","pattern":"play a sport; đếm được khi chỉ một môn cụ thể","sentenceEn":"Football is my favorite sport."},{"id":"time","en":"time","vi":"thời gian","viFull":"thời gian; giờ","pos":"Danh từ","ipa":"/taɪm/","pattern":"What time is it? = mấy giờ rồi; on time = đúng giờ","sentenceEn":"What time is it now?"},{"id":"bill","en":"bill","vi":"hóa đơn","viFull":"hóa đơn, giấy tính tiền","pos":"Danh từ","ipa":"/bɪl/","pattern":"danh từ; pay the bill: thanh toán hóa đơn","sentenceEn":"Can I have the bill, please?"},{"id":"cent","en":"cent","vi":"xu","viFull":"xu, đơn vị tiền nhỏ","pos":"Danh từ","ipa":"/sent/","pattern":"danh từ; 100 cents bằng 1 dollar","sentenceEn":"I don't have a single cent left."},{"id":"plant","en":"plant","vi":"cây","viFull":"cây, trồng","pos":"Danh từ","ipa":"/plɑːnt/","pattern":"danh từ: cây cối; động từ: trồng","sentenceEn":"We plant trees every spring."},{"id":"flat","en":"flat","vi":"căn hộ","viFull":"căn hộ (Anh-Anh)","pos":"Danh từ","ipa":"/flæt/","pattern":"Căn hộ, cách gọi ở Anh; ở Mỹ gọi là apartment. Hai từ cùng nghĩa: live in a flat.","sentenceEn":"They live in a small flat in London."},{"id":"meal","en":"meal","vi":"bữa ăn","viFull":"bữa ăn","pos":"Danh từ","ipa":"/miːl/","pattern":"a big meal; three meals a day","sentenceEn":"Dinner is my favourite meal of the day."},{"id":"waiter","en":"waiter","vi":"bồi bàn","viFull":"bồi bàn, phục vụ","pos":"Danh từ","ipa":"/ˈweɪtə/","pattern":"the waiter brings the food","sentenceEn":"The waiter gave us the menu."},{"id":"august","en":"august","vi":"tháng Tám","viFull":"tháng Tám","pos":"Danh từ","ipa":"/ˈɔːɡəst/","pattern":"danh từ riêng, luôn viết hoa; in August","sentenceEn":"My birthday is in August."},{"id":"hotel","en":"hotel","vi":"khách sạn","viFull":"khách sạn","pos":"Danh từ","ipa":"/həʊˈtel/","pattern":"danh từ đếm được; stay at a hotel","sentenceEn":"We stay at a small hotel."},{"id":"story","en":"story","vi":"câu chuyện","viFull":"câu chuyện","pos":"Danh từ","ipa":"/ˈstɔːri/","pattern":"cụm hay gặp: tell a story, read a story","sentenceEn":"My mother tells me a story at night."},{"id":"town","en":"town","vi":"thị trấn","viFull":"thị trấn","pos":"Danh từ","ipa":"/taʊn/","pattern":"nhỏ hơn thành phố (city); in town = trong phố","sentenceEn":"My town has only one school."},{"id":"point","en":"point","vi":"điểm","viFull":"điểm (số); ý, luận điểm","pos":"Danh từ","ipa":"/pɔɪnt/","pattern":"Danh từ: điểm số (ten points), ý kiến (a good point). Động từ point at: chỉ tay vào.","sentenceEn":"That is a good point."},{"id":"bird","en":"bird","vi":"con chim","viFull":"con chim","pos":"Danh từ","ipa":"/bɜːd/","pattern":"danh từ đếm được","sentenceEn":"A small bird is singing in the tree."},{"id":"city","en":"city","vi":"thành phố","viFull":"thành phố","pos":"Danh từ","ipa":"/ˈsɪti/","pattern":"danh từ đếm được","sentenceEn":"New York is a very big city."},{"id":"food","en":"food","vi":"thức ăn","viFull":"thức ăn, đồ ăn","pos":"Danh từ","ipa":"/fuːd/","pattern":"danh từ không đếm được","sentenceEn":"The food at this café is very good."},{"id":"meat","en":"meat","vi":"thịt","viFull":"thịt","pos":"Danh từ","ipa":"/miːt/","pattern":"danh từ không đếm được","sentenceEn":"My brother doesn't eat meat."},{"id":"window","en":"window","vi":"cửa sổ","viFull":"cửa sổ","pos":"Danh từ","ipa":"/ˈwɪndəʊ/","pattern":"open/close the window","sentenceEn":"Please open the window."},{"id":"autumn","en":"autumn","vi":"mùa thu","viFull":"mùa thu","pos":"Danh từ","ipa":"/ˈɔːtəm/","pattern":"danh từ; in autumn; tiếng Anh-Mỹ dùng fall","sentenceEn":"The leaves fall in autumn."},{"id":"design","en":"design","vi":"thiết kế","viFull":"thiết kế, kiểu dáng; (động từ) thiết kế","pos":"Danh từ","ipa":"/dɪˈzaɪn/","pattern":"danh từ và động từ: a new design; design sth","sentenceEn":"I like the design of this phone."},{"id":"style","en":"style","vi":"phong cách","viFull":"phong cách","pos":"Danh từ","ipa":"/staɪl/","pattern":"cụm hay gặp: a new style, in style","sentenceEn":"I like her style of dress."},{"id":"tree","en":"tree","vi":"cây","viFull":"cây, cái cây","pos":"Danh từ","ipa":"/triː/","pattern":"climb a tree = trèo cây","sentenceEn":"A bird is in the tree."},{"id":"pound","en":"pound","vi":"đồng bảng Anh","viFull":"đồng bảng Anh; đơn vị cân (pound)","pos":"Danh từ","ipa":"/paʊnd/","pattern":"ký hiệu tiền là £; cũng là đơn vị khối lượng (lb)","sentenceEn":"I bought a pound of apples."},{"id":"blog","en":"blog","vi":"nhật ký mạng","viFull":"nhật ký mạng, trang blog","pos":"Danh từ","ipa":"/blɒɡ/","pattern":"danh từ; write a blog: viết blog","sentenceEn":"She writes a blog about cooking."},{"id":"club","en":"club","vi":"câu lạc bộ","viFull":"câu lạc bộ","pos":"Danh từ","ipa":"/klʌb/","pattern":"danh từ đếm được","sentenceEn":"He joined the football club."},{"id":"foot","en":"foot","vi":"bàn chân","viFull":"bàn chân","pos":"Danh từ","ipa":"/fʊt/","pattern":"danh từ; số nhiều: feet","sentenceEn":"My foot hurts after the long walk."},{"id":"menu","en":"menu","vi":"thực đơn","viFull":"thực đơn","pos":"Danh từ","ipa":"/ˈmenjuː/","pattern":"on the menu: trong thực đơn","sentenceEn":"Can I see the menu, please?"},{"id":"winter","en":"winter","vi":"mùa đông","viFull":"mùa đông","pos":"Danh từ","ipa":"/ˈwɪntə/","pattern":"in winter: vào mùa đông","sentenceEn":"It is cold in winter."},{"id":"house","en":"house","vi":"ngôi nhà","viFull":"ngôi nhà","pos":"Danh từ","ipa":"/haʊs/","pattern":"Ngôi nhà xét như một công trình để ở, đếm được: a big house. Home là nơi mình sống, tổ ấm (có thể là căn hộ). Nói go to my house nhưng go home.","sentenceEn":"Their house is very old."},{"id":"age","en":"age","vi":"tuổi","viFull":"tuổi","pos":"Danh từ","ipa":"/eɪdʒ/","pattern":"danh từ; at the age of nghĩa là vào độ tuổi","sentenceEn":"What is your age?"},{"id":"sugar","en":"sugar","vi":"đường","viFull":"đường (gia vị)","pos":"Danh từ","ipa":"/ˈʃʊɡə/","pattern":"danh từ không đếm được; a spoon of sugar","sentenceEn":"I put sugar in my tea."},{"id":"trip","en":"trip","vi":"chuyến đi","viFull":"chuyến đi","pos":"Danh từ","ipa":"/trɪp/","pattern":"Một chuyến đi rồi về, thường ngắn, để chơi hoặc vì công việc: a trip to Hue, go on a trip. Journey nhấn quãng đường di chuyển; travel là việc đi...","sentenceEn":"We went on a trip to the beach."},{"id":"boat","en":"boat","vi":"chiếc thuyền","viFull":"chiếc thuyền, tàu nhỏ","pos":"Danh từ","ipa":"/bəʊt/","pattern":"danh từ; by boat: bằng thuyền","sentenceEn":"We crossed the lake by boat."},{"id":"coat","en":"coat","vi":"áo khoác","viFull":"áo khoác","pos":"Danh từ","ipa":"/kəʊt/","pattern":"danh từ đếm được","sentenceEn":"Put on your coat; it is cold outside."},{"id":"price","en":"price","vi":"giá","viFull":"giá, giá cả","pos":"Danh từ","ipa":"/praɪs/","pattern":"the price of something: giá của cái gì","sentenceEn":"What is the price of this bag?"},{"id":"form","en":"form","vi":"mẫu đơn","viFull":"mẫu đơn, biểu mẫu","pos":"Danh từ","ipa":"/fɔːm/","pattern":"danh từ; fill in a form","sentenceEn":"Please fill in this form."},{"id":"milk","en":"milk","vi":"sữa","viFull":"sữa","pos":"Danh từ","ipa":"/mɪlk/","pattern":"danh từ không đếm được; a glass of milk","sentenceEn":"I drink a glass of milk every morning."},{"id":"detail","en":"detail","vi":"chi tiết","viFull":"chi tiết","pos":"Danh từ","ipa":"/ˈdiːteɪl/","pattern":"danh từ: in detail","sentenceEn":"Tell me every detail."},{"id":"hair","en":"hair","vi":"tóc","viFull":"tóc; lông","pos":"Danh từ","ipa":"/heə/","pattern":"thường là danh từ không đếm được","sentenceEn":"She has long black hair."},{"id":"worker","en":"worker","vi":"công nhân","viFull":"công nhân, người lao động","pos":"Danh từ","ipa":"/ˈwɜːkə/","pattern":"factory worker: công nhân nhà máy","sentenceEn":"He is a factory worker."},{"id":"salt","en":"salt","vi":"muối","viFull":"muối","pos":"Danh từ","ipa":"/sɒlt/","pattern":"danh từ không đếm được; salt and pepper","sentenceEn":"Please pass the salt."},{"id":"type","en":"type","vi":"kiểu","viFull":"kiểu, loại","pos":"Danh từ","ipa":"/taɪp/","pattern":"nghĩa chính là danh từ kiểu, loại; cũng là động từ đánh máy; a type of","sentenceEn":"What type of music do you like?"},{"id":"body","en":"body","vi":"cơ thể","viFull":"cơ thể, thân thể","pos":"Danh từ","ipa":"/ˈbɒdi/","pattern":"danh từ; the human body","sentenceEn":"Exercise is good for your body."},{"id":"camera","en":"camera","vi":"máy ảnh","viFull":"máy ảnh, máy quay","pos":"Danh từ","ipa":"/ˈkæmrə/","pattern":"danh từ đếm được","sentenceEn":"He took a photo with his new camera."},{"id":"page","en":"page","vi":"trang","viFull":"trang","pos":"Danh từ","ipa":"/peɪdʒ/","pattern":"danh từ chỉ trang sách hay vở","sentenceEn":"Open your book to page ten."},{"id":"family","en":"family","vi":"gia đình","viFull":"gia đình","pos":"Danh từ","ipa":"/ˈfæməli/","pattern":"danh từ; số nhiều families","sentenceEn":"I have a big family."},{"id":"market","en":"market","vi":"chợ","viFull":"chợ, thị trường","pos":"Danh từ","ipa":"/ˈmɑːkɪt/","pattern":"at the market: ở chợ","sentenceEn":"She buys fresh fruit at the market."},{"id":"writer","en":"writer","vi":"nhà văn","viFull":"nhà văn, người viết","pos":"Danh từ","ipa":"/ˈraɪtə/","pattern":"a famous writer: nhà văn nổi tiếng","sentenceEn":"She is a famous writer."},{"id":"air","en":"air","vi":"không khí","viFull":"không khí","pos":"Danh từ","ipa":"/eə/","pattern":"danh từ không đếm được","sentenceEn":"The air is fresh in the mountains."},{"id":"dinner","en":"dinner","vi":"bữa tối","viFull":"bữa tối","pos":"Danh từ","ipa":"/ˈdɪnə/","pattern":"danh từ; have/eat dinner","sentenceEn":"We have dinner at seven o'clock."},{"id":"shoe","en":"shoe","vi":"chiếc giày","viFull":"chiếc giày","pos":"Danh từ","ipa":"/ʃuː/","pattern":"a pair of shoes (một đôi giày)","sentenceEn":"My shoe is dirty."},{"id":"tennis","en":"tennis","vi":"quần vợt","viFull":"quần vợt","pos":"Danh từ","ipa":"/ˈtenɪs/","pattern":"play tennis; là một môn thể thao","sentenceEn":"I play tennis on Saturday."},{"id":"pair","en":"pair","vi":"đôi","viFull":"đôi, cặp","pos":"Danh từ","ipa":"/peə/","pattern":"danh từ; a pair of = một đôi, một cặp","sentenceEn":"I need a new pair of shoes."},{"id":"book","en":"book","vi":"quyển sách","viFull":"quyển sách, cuốn sách","pos":"Danh từ","ipa":"/bʊk/","pattern":"danh từ; cũng là động từ: đặt chỗ","sentenceEn":"I am reading an interesting book."},{"id":"career","en":"career","vi":"sự nghiệp","viFull":"sự nghiệp, nghề nghiệp","pos":"Danh từ","ipa":"/kəˈrɪə/","pattern":"danh từ; a career in + lĩnh vực","sentenceEn":"She wants a career in medicine."},{"id":"farmer","en":"farmer","vi":"nông dân","viFull":"nông dân","pos":"Danh từ","ipa":"/ˈfɑːmə/","pattern":"danh từ; người làm nông","sentenceEn":"My uncle is a farmer."},{"id":"member","en":"member","vi":"thành viên","viFull":"thành viên","pos":"Danh từ","ipa":"/ˈmembə/","pattern":"a member of: thành viên của","sentenceEn":"She is a member of the tennis club."},{"id":"email","en":"email","vi":"thư điện tử","viFull":"thư điện tử, email","pos":"Danh từ","ipa":"/ˈiːmeɪl/","pattern":"danh từ; send/get an email","sentenceEn":"She read my email this morning."},{"id":"half","en":"half","vi":"một nửa","viFull":"một nửa","pos":"Danh từ","ipa":"/hɑːf/","pattern":"số nhiều là halves; half of something","sentenceEn":"I ate half of the cake."},{"id":"way","en":"way","vi":"đường","viFull":"đường, lối; cách thức","pos":"Danh từ","ipa":"/weɪ/","pattern":"the way to somewhere","sentenceEn":"Can you show me the way to the station?"},{"id":"shop","en":"shop","vi":"cửa hàng","viFull":"cửa hàng (Anh-Anh)","pos":"Danh từ","ipa":"/ʃɒp/","pattern":"cũng là động từ nghĩa đi mua sắm; at the shop","sentenceEn":"There is a small shop near my house."},{"id":"ticket","en":"ticket","vi":"vé","viFull":"vé","pos":"Danh từ","ipa":"/ˈtɪkɪt/","pattern":"a bus ticket; buy a ticket = mua vé","sentenceEn":"I need a ticket for the bus."},{"id":"park","en":"park","vi":"công viên","viFull":"công viên","pos":"Danh từ","ipa":"/pɑːk/","pattern":"nơi công cộng có cây xanh để đi dạo, vui chơi","sentenceEn":"We walked in the park on Sunday."},{"id":"banana","en":"banana","vi":"quả chuối","viFull":"quả chuối","pos":"Danh từ","ipa":"/bəˈnɑːnə/","pattern":"danh từ đếm được; a banana, bananas","sentenceEn":"I eat a banana every morning."},{"id":"centre","en":"centre","vi":"trung tâm","viFull":"trung tâm, chính giữa","pos":"Danh từ","ipa":"/ˈsentə/","pattern":"Cách viết Anh Anh; Anh Mỹ viết center. In the centre of: ở chính giữa; shopping centre: trung tâm mua sắm.","sentenceEn":"There is a park in the centre of the city."},{"id":"father","en":"father","vi":"bố","viFull":"bố, cha","pos":"Danh từ","ipa":"/ˈfɑːðə/","pattern":"danh từ; thành viên gia đình","sentenceEn":"My father works in a bank."},{"id":"minute","en":"minute","vi":"phút","viFull":"phút","pos":"Danh từ","ipa":"/ˈmɪnɪt/","pattern":"wait a minute: đợi một chút; in ten minutes","sentenceEn":"Wait a minute, please."},{"id":"hand","en":"hand","vi":"bàn tay","viFull":"bàn tay","pos":"Danh từ","ipa":"/hænd/","pattern":"danh từ đếm được; bộ phận cơ thể","sentenceEn":"She has a pen in her hand."},{"id":"light","en":"light","vi":"ánh sáng","viFull":"ánh sáng; đèn","pos":"Danh từ","ipa":"/laɪt/","pattern":"danh từ: ánh sáng/đèn; cũng là tính từ: nhẹ","sentenceEn":"Please turn on the light."},{"id":"arm","en":"arm","vi":"cánh tay","viFull":"cánh tay","pos":"Danh từ","ipa":"/ɑːm/","pattern":"danh từ đếm được, bộ phận cơ thể; mỗi người có hai arms","sentenceEn":"She broke her arm last week."},{"id":"snow","en":"snow","vi":"tuyết","viFull":"tuyết","pos":"Danh từ","ipa":"/snəʊ/","pattern":"danh từ không đếm được; cũng là động từ: it snows","sentenceEn":"The snow is white and cold."},{"id":"toilet","en":"toilet","vi":"nhà vệ sinh","viFull":"nhà vệ sinh, toilet","pos":"Danh từ","ipa":"/ˈtɔɪlət/","pattern":"go to the toilet; Anh Mỹ hay dùng bathroom/restroom","sentenceEn":"Where is the toilet?"},{"id":"bottle","en":"bottle","vi":"cái chai","viFull":"cái chai, bình","pos":"Danh từ","ipa":"/ˈbɒtl/","pattern":"danh từ; a bottle of + đồ uống","sentenceEn":"She drank a whole bottle of water."},{"id":"cheese","en":"cheese","vi":"pho mát","viFull":"pho mát","pos":"Danh từ","ipa":"/tʃiːz/","pattern":"danh từ không đếm được","sentenceEn":"I like cheese on my pizza."},{"id":"part","en":"part","vi":"phần","viFull":"phần","pos":"Danh từ","ipa":"/pɑːt/","pattern":"một phần của tổng thể","sentenceEn":"This is the best part of the film."},{"id":"flight","en":"flight","vi":"chuyến bay","viFull":"chuyến bay","pos":"Danh từ","ipa":"/flaɪt/","pattern":"danh từ; a flight to somewhere","sentenceEn":"Our flight to Paris is at noon."},{"id":"moment","en":"moment","vi":"khoảnh khắc","viFull":"khoảnh khắc, chốc lát","pos":"Danh từ","ipa":"/ˈməʊmənt/","pattern":"danh từ; a moment nghĩa là một lát","sentenceEn":"Wait a moment, please."},{"id":"doctor","en":"doctor","vi":"bác sĩ","viFull":"bác sĩ","pos":"Danh từ","ipa":"/ˈdɒktə/","pattern":"danh từ; see/go to the doctor","sentenceEn":"You should see a doctor about your cough."},{"id":"event","en":"event","vi":"sự kiện","viFull":"sự kiện","pos":"Danh từ","ipa":"/ɪˈvent/","pattern":"danh từ; sự việc quan trọng","sentenceEn":"The wedding was a big event."},{"id":"art","en":"art","vi":"nghệ thuật","viFull":"nghệ thuật, mỹ thuật","pos":"Danh từ","ipa":"/ɑːt/","pattern":"danh từ không đếm được; cũng là môn học Art","sentenceEn":"She loves modern art."},{"id":"song","en":"song","vi":"bài hát","viFull":"bài hát","pos":"Danh từ","ipa":"/sɒŋ/","pattern":"danh từ của 'sing'; sing a song = hát một bài hát","sentenceEn":"They played my favourite song."},{"id":"tomato","en":"tomato","vi":"quả cà chua","viFull":"quả cà chua","pos":"Danh từ","ipa":"/təˈmɑːtəʊ/","pattern":"số nhiều là tomatoes (thêm -es)","sentenceEn":"I like tomato in my salad."},{"id":"butter","en":"butter","vi":"bơ","viFull":"bơ","pos":"Danh từ","ipa":"/ˈbʌtə/","pattern":"danh từ không đếm được","sentenceEn":"I put some butter on my bread."},{"id":"cinema","en":"cinema","vi":"rạp chiếu phim","viFull":"rạp chiếu phim","pos":"Danh từ","ipa":"/ˈsɪnəmə/","pattern":"danh từ; go to the cinema là đi xem phim","sentenceEn":"We went to the cinema last night."},{"id":"past","en":"past","vi":"quá khứ","viFull":"quá khứ","pos":"Danh từ","ipa":"/pɑːst/","pattern":"thời gian đã qua; cũng là giới từ nghĩa đi ngang qua","sentenceEn":"We should learn from the past."},{"id":"flower","en":"flower","vi":"hoa","viFull":"hoa, bông hoa","pos":"Danh từ","ipa":"/ˈflaʊə/","pattern":"danh từ đếm được","sentenceEn":"She gave me a beautiful flower."},{"id":"monday","en":"monday","vi":"thứ Hai","viFull":"thứ Hai (ngày trong tuần)","pos":"Danh từ","ipa":"/ˈmʌndeɪ/","pattern":"thứ trong tuần; luôn viết hoa, dùng on Monday","sentenceEn":"I go to school on Monday."},{"id":"weather","en":"weather","vi":"thời tiết","viFull":"thời tiết","pos":"Danh từ","ipa":"/ˈweðə/","pattern":"luôn ở số ít; How is the weather?","sentenceEn":"The weather is cold today."},{"id":"dollar","en":"dollar","vi":"đô la","viFull":"đô la","pos":"Danh từ","ipa":"/ˈdɒlə/","pattern":"danh từ; đơn vị tiền, ký hiệu $","sentenceEn":"He gave me a dollar."},{"id":"east","en":"east","vi":"hướng đông","viFull":"hướng đông, phía đông","pos":"Danh từ","ipa":"/iːst/","pattern":"danh từ; the east, trái nghĩa với west","sentenceEn":"The sun rises in the east."},{"id":"soup","en":"soup","vi":"súp","viFull":"súp, canh","pos":"Danh từ","ipa":"/suːp/","pattern":"danh từ không đếm được; a bowl of soup = một bát súp","sentenceEn":"The soup is hot."},{"id":"tea","en":"tea","vi":"trà","viFull":"trà","pos":"Danh từ","ipa":"/tiː/","pattern":"a cup of tea; danh từ không đếm được","sentenceEn":"I drink a cup of tea in the morning."},{"id":"plan","en":"plan","vi":"kế hoạch","viFull":"kế hoạch","pos":"Danh từ","ipa":"/plæn/","pattern":"điều đã định làm trước","sentenceEn":"What is your plan for the weekend?"},{"id":"bag","en":"bag","vi":"cái túi","viFull":"cái túi, cái cặp","pos":"Danh từ","ipa":"/bæɡ/","pattern":"danh từ đếm được; a bag of something","sentenceEn":"She put the apples in a bag."},{"id":"coffee","en":"coffee","vi":"cà phê","viFull":"cà phê","pos":"Danh từ","ipa":"/ˈkɒfi/","pattern":"danh từ; a cup of coffee là một tách cà phê","sentenceEn":"I drink coffee every morning."},{"id":"friday","en":"friday","vi":"thứ Sáu","viFull":"thứ Sáu (ngày trong tuần)","pos":"Danh từ","ipa":"/ˈfraɪdeɪ/","pattern":"danh từ; tên riêng, viết hoa; on Friday","sentenceEn":"We have a test on Friday."},{"id":"lunch","en":"lunch","vi":"bữa trưa","viFull":"bữa trưa","pos":"Danh từ","ipa":"/lʌntʃ/","pattern":"have lunch: ăn trưa; thường không có mạo từ","sentenceEn":"We have lunch at twelve o'clock."},{"id":"mother","en":"mother","vi":"mẹ","viFull":"mẹ","pos":"Danh từ","ipa":"/ˈmʌðə/","pattern":"danh từ chỉ người","sentenceEn":"My mother cooks dinner for us."},{"id":"head","en":"head","vi":"đầu","viFull":"đầu","pos":"Danh từ","ipa":"/hed/","pattern":"danh từ đếm được; bộ phận cơ thể","sentenceEn":"My head hurts."},{"id":"website","en":"website","vi":"trang web","viFull":"trang web","pos":"Danh từ","ipa":"/ˈwebsaɪt/","pattern":"visit a website","sentenceEn":"This website has many free lessons."},{"id":"school","en":"school","vi":"trường học","viFull":"trường học","pos":"Danh từ","ipa":"/skuːl/","pattern":"go to school; at school","sentenceEn":"I go to school at seven."},{"id":"teacher","en":"teacher","vi":"giáo viên","viFull":"giáo viên","pos":"Danh từ","ipa":"/ˈtiːtʃə/","pattern":"người dạy học; a teacher of English","sentenceEn":"My teacher is very kind."},{"id":"pool","en":"pool","vi":"bể bơi","viFull":"bể bơi, hồ bơi","pos":"Danh từ","ipa":"/puːl/","pattern":"swimming pool: hồ bơi","sentenceEn":"The children swim in the pool."},{"id":"bar","en":"bar","vi":"quầy rượu","viFull":"quầy rượu, quán bar; thanh, thỏi","pos":"Danh từ","ipa":"/bɑː/","pattern":"danh từ; a bar, a bar of chocolate","sentenceEn":"We met at a bar last night."},{"id":"colour","en":"colour","vi":"màu sắc","viFull":"màu sắc","pos":"Danh từ","ipa":"/ˈkʌlə/","pattern":"Cách viết Anh Anh; Anh Mỹ viết color. Hai cách viết đều đúng, chỉ cần dùng nhất quán trong một bài.","sentenceEn":"What is your favourite colour?"},{"id":"friend","en":"friend","vi":"bạn","viFull":"bạn, bạn bè","pos":"Danh từ","ipa":"/frend/","pattern":"danh từ; a friend of mine","sentenceEn":"My friend is very kind."},{"id":"exam","en":"exam","vi":"kỳ thi","viFull":"kỳ thi, bài thi","pos":"Danh từ","ipa":"/ɪɡˈzæm/","pattern":"danh từ; take/pass/fail an exam","sentenceEn":"I have an English exam tomorrow."},{"id":"home","en":"home","vi":"nhà","viFull":"nhà, tổ ấm","pos":"Danh từ","ipa":"/həʊm/","pattern":"Nơi mình sống, tổ ấm; căn hộ cũng là home. House chỉ ngôi nhà như một công trình. At home: ở nhà; go home: về nhà (không thêm to).","sentenceEn":"I stay at home on Sunday."},{"id":"land","en":"land","vi":"đất","viFull":"đất, đất liền","pos":"Danh từ","ipa":"/lænd/","pattern":"danh từ; thường không đếm được","sentenceEn":"The farmer owns a lot of land."},{"id":"museum","en":"museum","vi":"bảo tàng","viFull":"bảo tàng","pos":"Danh từ","ipa":"/mjuːˈziːəm/","pattern":"danh từ đếm được","sentenceEn":"We visited the art museum."},{"id":"shower","en":"shower","vi":"vòi sen","viFull":"vòi sen; việc tắm","pos":"Danh từ","ipa":"/ˈʃaʊə/","pattern":"take/have a shower (đi tắm vòi sen)","sentenceEn":"I take a shower every morning."},{"id":"theatre","en":"theatre","vi":"nhà hát","viFull":"nhà hát, rạp hát","pos":"Danh từ","ipa":"/ˈθɪətə/","pattern":"Cách viết Anh Anh; Anh Mỹ viết theater. Go to the theatre: đi xem kịch.","sentenceEn":"We went to the theatre last night."},{"id":"bed","en":"bed","vi":"cái giường","viFull":"cái giường","pos":"Danh từ","ipa":"/bed/","pattern":"danh từ; go to bed, in bed","sentenceEn":"I go to bed at ten o'clock."},{"id":"course","en":"course","vi":"khóa học","viFull":"khóa học","pos":"Danh từ","ipa":"/kɔːs/","pattern":"danh từ: an English course; of course nghĩa là tất nhiên","sentenceEn":"I am taking an English course."},{"id":"post","en":"post","vi":"thư từ","viFull":"thư từ, bưu phẩm, bài đăng","pos":"Danh từ","ipa":"/pəʊst/","pattern":"thư từ gửi qua bưu điện; cũng là bài đăng trên mạng","sentenceEn":"I sent the letter by post."},{"id":"future","en":"future","vi":"tương lai","viFull":"tương lai","pos":"Danh từ","ipa":"/ˈfjuːtʃə/","pattern":"danh từ; in the future","sentenceEn":"I want to be a teacher in the future."},{"id":"actress","en":"actress","vi":"diễn viên nữ","viFull":"diễn viên nữ","pos":"Danh từ","ipa":"/ˈæktrəs/","pattern":"danh từ chỉ người, nữ diễn viên","sentenceEn":"She wants to be an actress."},{"id":"driver","en":"driver","vi":"người lái xe","viFull":"người lái xe, tài xế","pos":"Danh từ","ipa":"/ˈdraɪvə/","pattern":"danh từ; bus/taxi driver","sentenceEn":"The bus driver was very friendly."},{"id":"ear","en":"ear","vi":"cái tai","viFull":"cái tai","pos":"Danh từ","ipa":"/ɪə/","pattern":"danh từ; bộ phận cơ thể","sentenceEn":"She has a pain in her left ear."},{"id":"hour","en":"hour","vi":"giờ","viFull":"giờ, tiếng đồng hồ","pos":"Danh từ","ipa":"/ˈaʊə/","pattern":"danh từ; âm h câm nên dùng an hour","sentenceEn":"I wait for an hour."},{"id":"singer","en":"singer","vi":"ca sĩ","viFull":"ca sĩ, người hát","pos":"Danh từ","ipa":"/ˈsɪŋə/","pattern":"Người hát, chuyên nghiệp hay không: a famous singer, a singer in the school choir. Danh từ của động từ sing.","sentenceEn":"That singer has a beautiful voice."},{"id":"tourist","en":"tourist","vi":"khách du lịch","viFull":"khách du lịch","pos":"Danh từ","ipa":"/ˈtʊərɪst/","pattern":"a tourist visits places; tourist attraction = điểm du lịch","sentenceEn":"The tourist took a lot of photos."},{"id":"box","en":"box","vi":"cái hộp","viFull":"cái hộp, thùng","pos":"Danh từ","ipa":"/bɒks/","pattern":"danh từ đếm được","sentenceEn":"He put the books in a big box."},{"id":"cousin","en":"cousin","vi":"anh chị em họ","viFull":"anh chị em họ","pos":"Danh từ","ipa":"/ˈkʌzn/","pattern":"danh từ: my cousin","sentenceEn":"My cousin lives in Hanoi."},{"id":"parent","en":"parent","vi":"cha mẹ","viFull":"cha mẹ, phụ huynh","pos":"Danh từ","ipa":"/ˈpeərənt/","pattern":"danh từ; số nhiều parents = bố mẹ","sentenceEn":"Each parent received a letter."},{"id":"fun","en":"fun","vi":"niềm vui","viFull":"niềm vui, sự vui vẻ","pos":"Danh từ","ipa":"/fʌn/","pattern":"Danh từ không đếm được: have fun; The game is fun. Vui, thích thú chứ không hẳn buồn cười; làm người ta bật cười thì dùng funny (a funny story).","sentenceEn":"We had a lot of fun at the party."},{"id":"weekend","en":"weekend","vi":"cuối tuần","viFull":"cuối tuần","pos":"Danh từ","ipa":"/ˌwiːkˈend/","pattern":"at the weekend (Anh), on the weekend (Mỹ)","sentenceEn":"We stay at home on the weekend."},{"id":"address","en":"address","vi":"địa chỉ","viFull":"địa chỉ","pos":"Danh từ","ipa":"/əˈdres/","pattern":"danh từ chỉ nơi ở hoặc địa chỉ email","sentenceEn":"What is your home address?"},{"id":"dad","en":"dad","vi":"bố","viFull":"bố, ba","pos":"Danh từ","ipa":"/dæd/","pattern":"danh từ (thân mật): my dad","sentenceEn":"My dad works in a bank."},{"id":"life","en":"life","vi":"cuộc sống","viFull":"cuộc sống, đời sống","pos":"Danh từ","ipa":"/laɪf/","pattern":"danh từ; số nhiều là lives","sentenceEn":"City life is very busy."},{"id":"sister","en":"sister","vi":"chị gái","viFull":"chị gái, em gái","pos":"Danh từ","ipa":"/ˈsɪstə/","pattern":"không phân biệt tuổi; thêm older/younger để rõ chị hay em","sentenceEn":"I have one sister."},{"id":"traffic","en":"traffic","vi":"giao thông","viFull":"giao thông, xe cộ","pos":"Danh từ","ipa":"/ˈtræfɪk/","pattern":"heavy traffic = đông xe; traffic jam = tắc đường","sentenceEn":"There is a lot of traffic today."},{"id":"pencil","en":"pencil","vi":"bút chì","viFull":"bút chì","pos":"Danh từ","ipa":"/ˈpensl/","pattern":"dụng cụ viết, vẽ bằng ruột chì","sentenceEn":"The child draws with a pencil."},{"id":"boy","en":"boy","vi":"cậu bé","viFull":"cậu bé, con trai","pos":"Danh từ","ipa":"/bɔɪ/","pattern":"danh từ đếm được","sentenceEn":"The boy is playing football."},{"id":"car","en":"car","vi":"xe hơi","viFull":"xe hơi, ô tô","pos":"Danh từ","ipa":"/kɑː/","pattern":"danh từ đếm được; by car nghĩa là bằng ô tô","sentenceEn":"My father drives a red car."},{"id":"feeling","en":"feeling","vi":"cảm giác","viFull":"cảm giác, cảm xúc","pos":"Danh từ","ipa":"/ˈfiːlɪŋ/","pattern":"danh từ; hurt sb's feelings","sentenceEn":"I have a good feeling about this."},{"id":"man","en":"man","vi":"người đàn ông","viFull":"người đàn ông","pos":"Danh từ","ipa":"/mæn/","pattern":"số nhiều bất quy tắc: men","sentenceEn":"The old man is sitting on the bench."},{"id":"line","en":"line","vi":"đường kẻ","viFull":"đường kẻ; hàng","pos":"Danh từ","ipa":"/laɪn/","pattern":"danh từ; stand in a line","sentenceEn":"Draw a straight line here."},{"id":"radio","en":"radio","vi":"máy thu thanh","viFull":"máy thu thanh, đài, radio","pos":"Danh từ","ipa":"/ˈreɪdiəʊ/","pattern":"listen to the radio; on the radio","sentenceEn":"I listen to the radio in the morning."},{"id":"writing","en":"writing","vi":"việc viết","viFull":"việc viết, bài viết","pos":"Danh từ","ipa":"/ˈraɪtɪŋ/","pattern":"practice writing: luyện viết","sentenceEn":"Her writing is very clear."},{"id":"spring","en":"spring","vi":"mùa xuân","viFull":"mùa xuân","pos":"Danh từ","ipa":"/sprɪŋ/","pattern":"một mùa trong năm; 'spring' còn có nghĩa là lò xo","sentenceEn":"Flowers bloom in spring."},{"id":"tuesday","en":"tuesday","vi":"thứ Ba","viFull":"thứ Ba (ngày trong tuần)","pos":"Danh từ","ipa":"/ˈtjuːzdeɪ/","pattern":"viết hoa; on Tuesday = vào thứ Ba","sentenceEn":"We have English on Tuesday."},{"id":"cat","en":"cat","vi":"con mèo","viFull":"con mèo","pos":"Danh từ","ipa":"/kæt/","pattern":"danh từ đếm được","sentenceEn":"The cat is sleeping on the sofa."},{"id":"people","en":"people","vi":"mọi người","viFull":"mọi người, con người","pos":"Danh từ","ipa":"/ˈpiːpl/","pattern":"danh từ số nhiều của person","sentenceEn":"Many people like music."},{"id":"bus","en":"bus","vi":"xe buýt","viFull":"xe buýt","pos":"Danh từ","ipa":"/bʌs/","pattern":"danh từ; by bus: bằng xe buýt","sentenceEn":"I go to work by bus."},{"id":"february","en":"february","vi":"tháng Hai","viFull":"tháng Hai","pos":"Danh từ","ipa":"/ˈfebruəri/","pattern":"danh từ; luôn viết hoa; in February","sentenceEn":"My birthday is in February."},{"id":"day","en":"day","vi":"ngày","viFull":"ngày","pos":"Danh từ","ipa":"/deɪ/","pattern":"danh từ: every day, one day","sentenceEn":"I go to school every day."},{"id":"end","en":"end","vi":"phần cuối","viFull":"phần cuối, kết thúc","pos":"Danh từ","ipa":"/end/","pattern":"danh từ; at the end of sth","sentenceEn":"The shop is at the end of the street."},{"id":"health","en":"health","vi":"sức khỏe","viFull":"sức khỏe","pos":"Danh từ","ipa":"/helθ/","pattern":"danh từ không đếm được","sentenceEn":"Smoking is bad for your health."},{"id":"map","en":"map","vi":"bản đồ","viFull":"bản đồ","pos":"Danh từ","ipa":"/mæp/","pattern":"on the map: trên bản đồ","sentenceEn":"We looked at the map to find the hotel."},{"id":"street","en":"street","vi":"đường phố","viFull":"đường phố","pos":"Danh từ","ipa":"/striːt/","pattern":"on the street hoặc in the street","sentenceEn":"There are many cars on the street."},{"id":"teenager","en":"teenager","vi":"thiếu niên","viFull":"thiếu niên","pos":"Danh từ","ipa":"/ˈtiːneɪdʒə/","pattern":"người từ 13 đến 19 tuổi","sentenceEn":"My brother is a teenager."},{"id":"bedroom","en":"bedroom","vi":"phòng ngủ","viFull":"phòng ngủ","pos":"Danh từ","ipa":"/ˈbedruːm/","pattern":"danh từ; in the bedroom","sentenceEn":"My bedroom is small but cosy."},{"id":"cow","en":"cow","vi":"con bò","viFull":"con bò (bò cái)","pos":"Danh từ","ipa":"/kaʊ/","pattern":"danh từ đếm được: a cow, cows","sentenceEn":"A cow is eating grass in the field."},{"id":"pepper","en":"pepper","vi":"hạt tiêu","viFull":"hạt tiêu, ớt chuông","pos":"Danh từ","ipa":"/ˈpepə/","pattern":"salt and pepper: muối và tiêu","sentenceEn":"Add some salt and pepper to the soup."},{"id":"festival","en":"festival","vi":"lễ hội","viFull":"lễ hội","pos":"Danh từ","ipa":"/ˈfestɪvl/","pattern":"danh từ; sự kiện văn hóa","sentenceEn":"Tet is an important festival in Vietnam."},{"id":"airport","en":"airport","vi":"sân bay","viFull":"sân bay","pos":"Danh từ","ipa":"/ˈeəpɔːt/","pattern":"danh từ; at the airport nghĩa là ở sân bay","sentenceEn":"We met her at the airport."},{"id":"wednesday","en":"wednesday","vi":"thứ Tư","viFull":"thứ Tư (ngày trong tuần)","pos":"Danh từ","ipa":"/ˈwenzdeɪ/","pattern":"luôn viết hoa; on Wednesday","sentenceEn":"We have English class on Wednesday."},{"id":"dog","en":"dog","vi":"con chó","viFull":"con chó","pos":"Danh từ","ipa":"/dɒɡ/","pattern":"danh từ; vật nuôi","sentenceEn":"They have a big black dog."},{"id":"evening","en":"evening","vi":"buổi tối","viFull":"buổi tối","pos":"Danh từ","ipa":"/ˈiːvnɪŋ/","pattern":"danh từ; in the evening = vào buổi tối","sentenceEn":"I watch TV in the evening."},{"id":"summer","en":"summer","vi":"mùa hè","viFull":"mùa hè","pos":"Danh từ","ipa":"/ˈsʌmə/","pattern":"in summer; summer holiday (kỳ nghỉ hè)","sentenceEn":"We go to the beach in summer."},{"id":"thursday","en":"thursday","vi":"thứ Năm","viFull":"thứ Năm (ngày trong tuần)","pos":"Danh từ","ipa":"/ˈθɜːzdeɪ/","pattern":"các ngày trong tuần luôn viết hoa; viết tắt Thu","sentenceEn":"I have a meeting on Thursday."},{"id":"period","en":"period","vi":"khoảng thời gian","viFull":"khoảng thời gian, thời kỳ","pos":"Danh từ","ipa":"/ˈpɪəriəd/","pattern":"một quãng thời gian nhất định","sentenceEn":"This was a happy period in my life."},{"id":"bicycle","en":"bicycle","vi":"xe đạp","viFull":"xe đạp (dạng đầy đủ)","pos":"Danh từ","ipa":"/ˈbaɪsɪkl/","pattern":"danh từ; ride a bicycle; nói tắt là bike","sentenceEn":"She rides her bicycle to school."},{"id":"cup","en":"cup","vi":"cái cốc","viFull":"cái cốc, tách; chén","pos":"Danh từ","ipa":"/kʌp/","pattern":"danh từ: a cup of tea/coffee","sentenceEn":"Can I have a cup of tea?"},{"id":"football","en":"football","vi":"bóng đá","viFull":"bóng đá, quả bóng đá","pos":"Danh từ","ipa":"/ˈfʊtbɔːl/","pattern":"Play football: chơi bóng đá. Ở Mỹ môn này gọi là soccer, còn football chỉ bóng bầu dục Mỹ. Cũng là quả bóng đá.","sentenceEn":"The boys play football after school."},{"id":"river","en":"river","vi":"dòng sông","viFull":"dòng sông, con sông","pos":"Danh từ","ipa":"/ˈrɪvə/","pattern":"river là sông, khác sea là biển","sentenceEn":"The river is very long."},{"id":"article","en":"article","vi":"bài báo","viFull":"bài báo, bài viết","pos":"Danh từ","ipa":"/ˈɑːtɪkl/","pattern":"danh từ đếm được; an article about something","sentenceEn":"I read an interesting article today."},{"id":"hat","en":"hat","vi":"mũ","viFull":"mũ, nón","pos":"Danh từ","ipa":"/hæt/","pattern":"đội mũ nói: wear a hat","sentenceEn":"She is wearing a red hat."},{"id":"lion","en":"lion","vi":"sư tử","viFull":"sư tử","pos":"Danh từ","ipa":"/ˈlaɪən/","pattern":"danh từ; tên con vật","sentenceEn":"The lion is a strong animal."},{"id":"sunday","en":"sunday","vi":"chủ Nhật","viFull":"chủ Nhật","pos":"Danh từ","ipa":"/ˈsʌndeɪ/","pattern":"viết hoa; on Sunday (vào chủ Nhật)","sentenceEn":"We visit grandma on Sunday."},{"id":"trousers","en":"trousers","vi":"cái quần","viFull":"cái quần","pos":"Danh từ","ipa":"/ˈtraʊzəz/","pattern":"Luôn số nhiều: These trousers are long; a pair of trousers. Cách gọi ở Anh; ở Mỹ gọi là pants (ở Anh pants là quần lót).","sentenceEn":"These trousers are too long."},{"id":"person","en":"person","vi":"người","viFull":"người","pos":"Danh từ","ipa":"/ˈpɜːsn/","pattern":"một con người riêng lẻ","sentenceEn":"She is a kind person."},{"id":"brother","en":"brother","vi":"anh trai","viFull":"anh trai, em trai","pos":"Danh từ","ipa":"/ˈbrʌðə/","pattern":"danh từ chỉ người thân","sentenceEn":"My brother is older than me."},{"id":"capital","en":"capital","vi":"thủ đô","viFull":"thủ đô","pos":"Danh từ","ipa":"/ˈkæpɪtl/","pattern":"danh từ; the capital of + tên nước","sentenceEn":"Hanoi is the capital of Vietnam."},{"id":"fall","en":"fall","vi":"rơi","viFull":"rơi, ngã","pos":"Động từ","ipa":"/fɔːl/","pattern":"động từ bất quy tắc: fall, fell, fallen","sentenceEn":"Be careful, don't fall!"},{"id":"may","en":"may","vi":"tháng Năm","viFull":"tháng Năm","pos":"Danh từ","ipa":"/meɪ/","pattern":"tên tháng, luôn viết hoa; in May","sentenceEn":"We often go on holiday in May."},{"id":"night","en":"night","vi":"đêm","viFull":"đêm, buổi tối","pos":"Danh từ","ipa":"/naɪt/","pattern":"danh từ; at night vào ban đêm","sentenceEn":"I sleep eight hours every night."},{"id":"history","en":"history","vi":"lịch sử","viFull":"lịch sử","pos":"Danh từ","ipa":"/ˈhɪstri/","pattern":"Không đếm được khi nói lịch sử nói chung hoặc môn Lịch sử. A history: lịch sử của một nơi, một sự việc (The city has a long history).","sentenceEn":"I like history at school."},{"id":"list","en":"list","vi":"danh sách","viFull":"danh sách","pos":"Danh từ","ipa":"/lɪst/","pattern":"danh từ; a list of sth, make a list","sentenceEn":"I made a list of things to buy."},{"id":"sea","en":"sea","vi":"biển","viFull":"biển","pos":"Danh từ","ipa":"/siː/","pattern":"at the sea; by the sea","sentenceEn":"We swim in the sea."},{"id":"telephone","en":"telephone","vi":"máy điện thoại","viFull":"máy điện thoại (dạng đầy đủ)","pos":"Danh từ","ipa":"/ˈtelɪfəʊn/","pattern":"on the telephone: đang nghe điện thoại. Trang trọng hơn; hằng ngày thường nói gọn là phone.","sentenceEn":"The telephone is ringing."},{"id":"bathroom","en":"bathroom","vi":"phòng tắm","viFull":"phòng tắm, nhà vệ sinh","pos":"Danh từ","ipa":"/ˈbɑːθruːm/","pattern":"danh từ; go to the bathroom, in the bathroom","sentenceEn":"The bathroom is upstairs."},{"id":"century","en":"century","vi":"thế kỷ","viFull":"thế kỷ, một trăm năm","pos":"Danh từ","ipa":"/ˈsentʃəri/","pattern":"danh từ đếm được","sentenceEn":"This church is over a century old."},{"id":"phrase","en":"phrase","vi":"cụm từ","viFull":"cụm từ","pos":"Danh từ","ipa":"/freɪz/","pattern":"nhóm vài từ đi với nhau","sentenceEn":"Thank you very much is a common phrase."},{"id":"feel","en":"feel","vi":"cảm thấy","viFull":"cảm thấy","pos":"Động từ","ipa":"/fiːl/","pattern":"động từ bất quy tắc: feel, felt, felt","sentenceEn":"I feel tired today."},{"id":"activity","en":"activity","vi":"hoạt động","viFull":"hoạt động","pos":"Danh từ","ipa":"/ækˈtɪvəti/","pattern":"danh từ đếm được, số nhiều là activities","sentenceEn":"Swimming is my favourite activity."},{"id":"dancing","en":"dancing","vi":"việc nhảy múa","viFull":"việc nhảy múa, khiêu vũ","pos":"Danh từ","ipa":"/ˈdɑːnsɪŋ/","pattern":"danh từ không đếm được: go dancing","sentenceEn":"I love dancing."},{"id":"example","en":"example","vi":"ví dụ","viFull":"ví dụ","pos":"Danh từ","ipa":"/ɪɡˈzɑːmpl/","pattern":"danh từ; for example = ví dụ","sentenceEn":"Can you give me an example?"},{"id":"mum","en":"mum","vi":"mẹ","viFull":"mẹ (cách gọi thân mật)","pos":"Danh từ","ipa":"/mʌm/","pattern":"Cách gọi mẹ thân mật ở Anh; ở Mỹ viết mom. Mother trang trọng hơn.","sentenceEn":"My mum makes great cakes."},{"id":"son","en":"son","vi":"con trai","viFull":"con trai","pos":"Danh từ","ipa":"/sʌn/","pattern":"con trai của cha mẹ; đọc giống 'sun' (mặt trời) nhưng khác nghĩa","sentenceEn":"They have one son."},{"id":"television","en":"television","vi":"ti vi","viFull":"ti vi, truyền hình","pos":"Danh từ","ipa":"/ˈtelɪvɪʒn/","pattern":"watch television; nói gọn là TV","sentenceEn":"We watch television after dinner."},{"id":"birthday","en":"birthday","vi":"sinh nhật","viFull":"sinh nhật","pos":"Danh từ","ipa":"/ˈbɜːθdeɪ/","pattern":"danh từ; Happy birthday!: chúc mừng sinh nhật","sentenceEn":"My birthday is in May."},{"id":"chicken","en":"chicken","vi":"con gà","viFull":"con gà; thịt gà","pos":"Danh từ","ipa":"/ˈtʃɪkɪn/","pattern":"danh từ; vừa chỉ con vật vừa chỉ món ăn","sentenceEn":"We have chicken for dinner tonight."},{"id":"player","en":"player","vi":"người chơi","viFull":"người chơi, cầu thủ","pos":"Danh từ","ipa":"/ˈpleɪə/","pattern":"người tham gia trò chơi hoặc thể thao","sentenceEn":"He is a good football player."},{"id":"fill","en":"fill","vi":"làm đầy","viFull":"làm đầy, đổ đầy","pos":"Động từ","ipa":"/fɪl/","pattern":"động từ; fill sth (with sth)","sentenceEn":"Can you fill the glass with water?"},{"id":"watch","en":"watch","vi":"xem","viFull":"xem, theo dõi; (danh từ) đồng hồ đeo tay","pos":"Động từ","ipa":"/wɒtʃ/","pattern":"Theo dõi thứ đang chuyển động, diễn ra: watch TV, watch a match. Look at là hướng mắt nhìn; see là nhìn thấy. Danh từ a watch: đồng hồ đeo tay.","sentenceEn":"They watch a football game on TV."},{"id":"north","en":"north","vi":"phía bắc","viFull":"phía bắc, hướng bắc","pos":"Danh từ","ipa":"/nɔːθ/","pattern":"danh từ chỉ phương hướng; the north","sentenceEn":"The birds fly to the north in summer."},{"id":"rain","en":"rain","vi":"mưa","viFull":"mưa (danh từ)","pos":"Danh từ","ipa":"/reɪn/","pattern":"cũng là động từ: it is raining (trời đang mưa)","sentenceEn":"I don't like the rain."},{"id":"afternoon","en":"afternoon","vi":"buổi chiều","viFull":"buổi chiều","pos":"Danh từ","ipa":"/ˌɑːftəˈnuːn/","pattern":"danh từ chỉ thời gian; nói in the afternoon","sentenceEn":"I have a class this afternoon."},{"id":"sun","en":"sun","vi":"mặt trời","viFull":"mặt trời","pos":"Danh từ","ipa":"/sʌn/","pattern":"Nói Mặt Trời thì dùng the sun. Sun còn chỉ ánh nắng: sit in the sun (ngồi ngoài nắng).","sentenceEn":"The sun is very bright today."},{"id":"thank","en":"thank","vi":"cảm ơn","viFull":"cảm ơn (động từ, cần tân ngữ)","pos":"Động từ","ipa":"/θæŋk/","pattern":"cấu trúc: thank someone for something","sentenceEn":"I want to thank you."},{"id":"police","en":"police","vi":"cảnh sát","viFull":"cảnh sát","pos":"Danh từ","ipa":"/pəˈliːs/","pattern":"luôn đi với động từ số nhiều","sentenceEn":"Call the police now."},{"id":"building","en":"building","vi":"tòa nhà","viFull":"tòa nhà, công trình","pos":"Danh từ","ipa":"/ˈbɪldɪŋ/","pattern":"danh từ đếm được","sentenceEn":"That tall building is a hospital."},{"id":"clothes","en":"clothes","vi":"quần áo","viFull":"quần áo","pos":"Danh từ","ipa":"/kləʊðz/","pattern":"Luôn ở dạng số nhiều, chỉ quần áo đang mặc lẫn chưa mặc: new clothes. Không nói a clothes; một món thì nói a shirt, a dress. Clothing trang trọng...","sentenceEn":"I need to buy some new clothes."},{"id":"find","en":"find","vi":"tìm thấy","viFull":"tìm thấy, tìm ra","pos":"Động từ","ipa":"/faɪnd/","pattern":"động từ bất quy tắc: find, found, found","sentenceEn":"I can't find my keys."},{"id":"machine","en":"machine","vi":"máy","viFull":"máy, máy móc","pos":"Danh từ","ipa":"/məˈʃiːn/","pattern":"washing machine: máy giặt; coffee machine","sentenceEn":"This machine makes coffee."},{"id":"nurse","en":"nurse","vi":"y tá","viFull":"y tá","pos":"Danh từ","ipa":"/nɜːs/","pattern":"danh từ chỉ nghề nghiệp","sentenceEn":"The nurse helped the sick child."},{"id":"rice","en":"rice","vi":"cơm","viFull":"cơm; gạo, lúa","pos":"Danh từ","ipa":"/raɪs/","pattern":"danh từ không đếm được: a bowl of rice","sentenceEn":"I eat rice every day."},{"id":"write","en":"write","vi":"viết","viFull":"viết","pos":"Động từ","ipa":"/raɪt/","pattern":"write a letter/email","sentenceEn":"I write a letter to my friend."}];

function letterSimilarity(a, b) {
  let score = 0;
  if (Math.abs(a.length - b.length) <= 1) score += 2;
  const setB = new Set(b.split(''));
  for (let i = 0; i < a.length; i++) {
    if (setB.has(a[i])) score += 1;
    if (b[i] === a[i]) score += 1.5;
  }
  return score;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function cleanShortVi(defn) {
  let s = String(defn || '').split(';')[0].trim();
  s = s.replace(/\s*\([^)]*\)/g, '').trim();
  if (s.includes(',')) {
    const first = s.split(',')[0].trim();
    if (first.length >= 2) s = first;
  }
  return s || String(defn || '').trim();
}

function cleanIpa(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!s.startsWith('/')) s = '/' + s;
  if (!s.endsWith('/')) s = s + '/';
  return s;
}

function pickBestExample(rawExamples, term) {
  const parts = String(rawExamples || '').split('|').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return '';
  const escTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('\\b' + escTerm + '\\b', 'i');
  for (const p of parts) {
    if (re.test(p)) return p;
  }
  return parts[0];
}

export class ArenaWordStore {
  constructor(cfg) {
    this.cfg = cfg || ArenaConfig || _global.ArenaConfig || {};
    this.wordsPerLesson = Math.max(4, this.cfg.newWordsPerLesson || 7);
    this.floorTable = buildFloorTable(CEFR_WORD_COUNTS, WORDS_PER_FLOOR);
    this.sampleWords = SAMPLE_100_WORDS.slice();
    this.words = [];
    this.wordById = {};
    this.cefrStages = null;
    this.recentIds = [];

    this.loadWordList(DEFAULT_WORDS);
    this.saveData = this._loadSave();
  }

  _freshSave() {
    return {
      version: 1,
      schemaVersion: SCHEMA_VERSION,
      currentLesson: 1,     // Bài học kế tiếp cần học (1-indexed)
      completedLessons: 0,  // Số bài đã mở khóa (>= 1★)
      bestFloor: 0,
      totalStudySec: 0,     // Tổng thời gian học tích lũy (giây)
      todayStudySec: 0,     // Thời gian học trong ngày hôm nay (giây)
      lastStudyDate: '',    // YYYY-MM-DD để theo dõi thời gian học trong ngày
      lessonStats: {},      // { "1": { attempts, bestPct, lastPct, lastTierLabel } }
      flashcardsDone: {},   // { "1": true, ... }
      lessonStars: {},      // { "1": 1|2|3, ... }
      wordProgress: {},     // { [wordId]: { learned, level, nextReviewAt, lastSeenAt, weakScore, cleanStreak } }
      weakWords: [],
      reviewDeck: [],       // Danh sách wordId người chơi chủ động đưa vào phần Ôn Tập
    };
  }

  _loadSave() {
    try {
      const storage = _global.localStorage;
      const raw = storage && storage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = this._freshSave();
        if (parsed && parsed.schemaVersion === SCHEMA_VERSION) {
          const normalizedProg = {};
          const rawProg = parsed.wordProgress || {};
          for (const [k, st] of Object.entries(rawProg)) {
            if (st && typeof st === 'object') {
              normalizedProg[k] = Object.assign(
                { learned: false, level: 0, nextReviewAt: 0, lastSeenAt: 0, weakScore: 0, cleanStreak: 0 },
                st
              );
            }
          }
          return Object.assign(def, parsed, {
            lessonStats: Object.assign({}, parsed.lessonStats || {}),
            flashcardsDone: Object.assign({}, parsed.flashcardsDone || {}),
            lessonStars: Object.assign({}, parsed.lessonStars || {}),
            wordProgress: normalizedProg,
            weakWords: Array.isArray(parsed.weakWords) ? parsed.weakWords.slice() : [],
            reviewDeck: Array.isArray(parsed.reviewDeck) ? parsed.reviewDeck.slice() : [],
          });
        }
        // Di chuyển an toàn từ bản lưu cũ: kế thừa đầy đủ tiến độ học và lọc các từ khớp id
        if (parsed && typeof parsed === 'object') {
          def.bestFloor = Number(parsed.bestFloor) || 0;
          def.currentLesson = Math.max(1, Number(parsed.currentLesson) || 1);
          def.completedLessons = Math.max(0, Number(parsed.completedLessons) || 0);
          def.totalStudySec = Math.max(0, Number(parsed.totalStudySec) || 0);
          def.todayStudySec = Math.max(0, Number(parsed.todayStudySec) || 0);
          def.lastStudyDate = typeof parsed.lastStudyDate === 'string' ? parsed.lastStudyDate : '';
          def.lessonStats = (parsed.lessonStats && typeof parsed.lessonStats === 'object') ? Object.assign({}, parsed.lessonStats) : {};
          def.flashcardsDone = (parsed.flashcardsDone && typeof parsed.flashcardsDone === 'object') ? Object.assign({}, parsed.flashcardsDone) : {};
          def.lessonStars = (parsed.lessonStars && typeof parsed.lessonStars === 'object') ? Object.assign({}, parsed.lessonStars) : {};
          def.reviewDeck = Array.isArray(parsed.reviewDeck) ? parsed.reviewDeck.filter((id) => Boolean(this.wordById[id])) : [];
          const oldProg = parsed.wordProgress || {};
          const weakIds = [];
          for (const [k, st] of Object.entries(oldProg)) {
            if (this.wordById[k] && st && typeof st === 'object') {
              const merged = Object.assign(
                { learned: false, level: 0, nextReviewAt: 0, lastSeenAt: 0, weakScore: 0, cleanStreak: 0 },
                st
              );
              def.wordProgress[k] = merged;
              if (merged.weakScore > 0) weakIds.push(k);
            }
          }
          def.weakWords = weakIds.length > 0
            ? weakIds
            : (Array.isArray(parsed.weakWords) ? parsed.weakWords.filter((id) => Boolean(this.wordById[id])) : []);
          return def;
        }
      }
    } catch (_) {}
    return this._freshSave();
  }

  save() {
    const weakIds = [];
    for (const [id, st] of Object.entries(this.saveData.wordProgress)) {
      if (st && st.weakScore > 0) weakIds.push(id);
    }
    this.saveData.weakWords = weakIds;
    this.saveData.schemaVersion = SCHEMA_VERSION;
    try {
      if (_global.localStorage) {
        _global.localStorage.setItem(SAVE_KEY, JSON.stringify(this.saveData));
      }
    } catch (_) {}
  }

  resetSave() {
    this.saveData = this._freshSave();
    this.save();
  }

  importSaveData(wordSave) {
    const src = (wordSave && typeof wordSave === 'object') ? wordSave : {};
    const def = this._freshSave();
    const nextProg = {};
    const srcProg = (src.wordProgress && typeof src.wordProgress === 'object') ? src.wordProgress : {};
    for (const [k, st] of Object.entries(srcProg)) {
      if (st && typeof st === 'object') {
        nextProg[k] = Object.assign(
          { learned: false, level: 0, nextReviewAt: 0, lastSeenAt: 0, weakScore: 0, cleanStreak: 0 },
          st
        );
      }
    }
    this.saveData = Object.assign(def, src, {
      lessonStats: Object.assign({}, src.lessonStats || {}),
      flashcardsDone: Object.assign({}, src.flashcardsDone || {}),
      lessonStars: Object.assign({}, src.lessonStars || {}),
      wordProgress: nextProg,
      reviewDeck: Array.isArray(src.reviewDeck) ? src.reviewDeck.slice() : [],
      weakWords: Array.isArray(src.weakWords) ? src.weakWords.slice() : [],
    });
    this.save();
  }

  // Nạp kho từ từ mảng [{ id?, cefr?, en, vi, mastery?, learned?, viFull?, pos?, ipa?, pattern?, sentenceEn?, rank?, floor? }]
  loadWordList(list, perLesson) {
    const n = Math.max(4, perLesson || this.wordsPerLesson);
    this.wordsPerLesson = n;
    const seen = new Set();
    const cleaned = [];
    for (let i = 0; i < (list || []).length; i++) {
      const item = list[i];
      if (!item) continue;
      const en = String(item.en || '').toLowerCase().trim();
      const vi = String(item.vi || '').trim();
      if (!en || !vi || !/^[a-z](?:[a-z -]{0,28}[a-z])?$/.test(en) || seen.has(en)) continue;
      seen.add(en);
      const idx = cleaned.length;

      const hasExplicitLearned = typeof item.learned === 'boolean';
      const hasExplicitMastery = item.mastery === 1 || item.mastery === 2 || item.mastery === 3;
      let demoTier;
      let mastery;
      let learned;
      if (hasExplicitLearned || hasExplicitMastery) {
        learned = hasExplicitLearned ? item.learned : true;
        mastery = hasExplicitMastery ? item.mastery : 1;
        demoTier = tierFromMastery(mastery, learned);
      } else if (idx < 120) {
        demoTier = STARTER_TIER_PATTERN[idx % STARTER_TIER_PATTERN.length];
        learned = demoTier !== 'wall';
        mastery = masteryFromTier(demoTier);
      } else {
        demoTier = 'wall';
        learned = false;
        mastery = 1;
      }

      cleaned.push({
        id: item.id || en,
        cefr: String(item.cefr || 'A1').toUpperCase().trim(),
        lesson: Math.floor(idx / n) + 1,
        ...(item.rank != null ? { rank: Number(item.rank) } : {}),
        ...(item.floor != null ? { floor: Number(item.floor) } : {}),
        en,
        vi,
        mastery,
        learned,
        _demoTier: demoTier,
        viFull: String(item.viFull || vi).trim(),
        pos: String(item.pos || 'Từ vựng').trim(),
        ipa: cleanIpa(item.ipa || ''),
        pattern: String(item.pattern || '').trim(),
        sentenceEn: String(item.sentenceEn || '').trim(),
        ...(typeof item.clozeEasy === 'string' ? { clozeEasy: item.clozeEasy.trim() } : {}),
        ...(typeof item.clozeHard === 'string' ? { clozeHard: item.clozeHard.trim() } : {}),
      });
    }
    this.words = cleaned;
    this.wordById = {};
    for (const w of this.words) this.wordById[w.id] = w;
    return this.words.length;
  }

  // Trả về FloorMeta khớp tầng từ this.floorTable (vượt quá tầng cuối -> lặp mượt trong C2)
  getFloorMeta(globalFloor) {
    const gf = Math.max(1, Math.floor(Number(globalFloor) || 1));
    const table = Array.isArray(this.floorTable) && this.floorTable.length > 0
      ? this.floorTable
      : buildFloorTable(CEFR_WORD_COUNTS, WORDS_PER_FLOOR);
    const totalGlobalFloors = table.length;

    let entry;
    if (gf <= totalGlobalFloors) {
      entry = table[gf - 1];
    } else {
      const lastCefr = table[table.length - 1].cefr;
      const tail = table.filter((row) => row.cefr === lastCefr);
      const loopIdx = (gf - totalGlobalFloors - 1) % tail.length;
      entry = tail[loopIdx];
    }

    return {
      globalFloor: gf,
      cefr: entry.cefr,
      floorInCefr: entry.floorInCefr,
      totalFloorsInCefr: entry.totalFloorsInCefr,
      wordStartIndex: entry.wordStartIndex,
      wordEndIndex: entry.wordEndIndex,
      wordCount: entry.wordCount,
      biomeId: getBiomeIdForCefr(entry.cefr, this.cfg),
      segment: getSegmentForFloor(entry.cefr, entry.floorInCefr, this.cfg),
      totalGlobalFloors,
    };
  }

  // Alias trả về FloorMeta kèm biomeId (hoặc từ cefrStages nếu đã nạp dataset động qua loadCefrDataset)
  getFloorInfo(globalFloor) {
    if (this.cefrStages && this.cefrStages.length > 0) {
      return resolveFloorInfo(globalFloor, this.cefrStages, this.cfg.wordsPerFloor || WORDS_PER_FLOOR);
    }
    return this.getFloorMeta(globalFloor);
  }

  // Chọn 1 từ sinh quái cho tầng và bậc slime chỉ định, ưu tiên tuyệt đối tránh trùng chữ cái đầu
  getWordForSpawn(floorMeta, excludeFirstChars, tier = 'green', opts = null) {
    const meta = (floorMeta && typeof floorMeta === 'object' && floorMeta.cefr)
      ? floorMeta
      : this.getFloorMeta(floorMeta || 1);
    const excludeSet = toLowerCharSet(excludeFirstChars);
    const slimeTier = VALID_SLIME_TIERS.has(tier) ? tier : 'green';
    const targetMastery = masteryFromTier(slimeTier);
    const requireCloze = Boolean(opts && opts.requireCloze);

    const realLearned = this.getLearnedWords();
    const hasRealLearned = realLearned.length > 0;

    // Xây dựng rổ kết hợp (ưu tiên wordProgress thật -> SAMPLE_100_WORDS -> this.words)
    const sampleByTier = this.sampleWords.filter((w) => tierFromMastery(w.mastery, w.learned) === slimeTier);

    const mergedByTier = [];
    const seenTierIds = new Set();
    for (const w of sampleByTier) {
      if (!seenTierIds.has(w.id)) {
        seenTierIds.add(w.id);
        mergedByTier.push(w);
      }
    }
    for (const w of this.words) {
      if (seenTierIds.has(w.id)) continue;
      if (slimeTier === 'wall') {
        if (!this.isLearned(w.id) && (w._demoTier === 'wall' || !w.learned)) {
          seenTierIds.add(w.id);
          mergedByTier.push(w);
        }
      } else {
        const wTier = hasRealLearned && this.isLearned(w.id)
          ? tierFromMastery(this.getWordMastery(w.id), true)
          : tierFromMastery(w.mastery, w.learned);
        if (wTier === slimeTier) {
          seenTierIds.add(w.id);
          mergedByTier.push(w);
        }
      }
    }

    const mergedAll = [];
    const seenAllIds = new Set();
    for (const w of this.sampleWords) {
      if (!seenAllIds.has(w.id)) {
        seenAllIds.add(w.id);
        mergedAll.push(w);
      }
    }
    for (const w of this.words) {
      if (!seenAllIds.has(w.id)) {
        seenAllIds.add(w.id);
        mergedAll.push(w);
      }
    }

    const candidateGroups = [];
    if (hasRealLearned) {
      if (slimeTier === 'wall') {
        const realUnlearnedCefr = this.words.filter((w) => w.cefr === meta.cefr && !this.isLearned(w.id));
        const realUnlearnedAll = this.words.filter((w) => !this.isLearned(w.id));
        if (realUnlearnedCefr.length > 0) candidateGroups.push(realUnlearnedCefr);
        if (realUnlearnedAll.length > 0) candidateGroups.push(realUnlearnedAll);
      } else {
        const realTierCefr = realLearned.filter(
          (w) => w.cefr === meta.cefr && this.getWordMastery(w.id) === targetMastery
        );
        const realTierAny = realLearned.filter((w) => this.getWordMastery(w.id) === targetMastery);
        if (realTierCefr.length > 0) candidateGroups.push(realTierCefr);
        if (realTierAny.length > 0) candidateGroups.push(realTierAny);
      }
    }

    if (sampleByTier.length > 0) candidateGroups.push(sampleByTier);
    if (mergedByTier.length > 0) candidateGroups.push(mergedByTier);
    candidateGroups.push(this.sampleWords);
    candidateGroups.push(mergedAll);

    let chosenPool = [];
    if (requireCloze) {
      for (const group of candidateGroups) {
        const filtered = group.filter(
          (w) => w && w.en && !excludeSet.has(w.en[0].toLowerCase()) && hasValidCloze(w)
        );
        if (filtered.length > 0) {
          chosenPool = filtered;
          break;
        }
      }
    }

    if (chosenPool.length === 0) {
      for (const group of candidateGroups) {
        const filtered = group.filter((w) => w && w.en && !excludeSet.has(w.en[0].toLowerCase()));
        if (filtered.length > 0) {
          chosenPool = filtered;
          break;
        }
      }
    }

    // Chỉ rơi về fallback khi toàn bộ 26 chữ cái đều bị exclude
    if (chosenPool.length === 0) {
      if (requireCloze) {
        const clozeSample = sampleByTier.filter(hasValidCloze);
        const clozeAll = this.sampleWords.filter(hasValidCloze);
        if (clozeSample.length > 0) chosenPool = clozeSample;
        else if (clozeAll.length > 0) chosenPool = clozeAll;
      }
      if (chosenPool.length === 0) {
        chosenPool = sampleByTier.length > 0
          ? sampleByTier
          : (this.sampleWords.length > 0 ? this.sampleWords : this.words);
      }
    }

    const nonRecent = chosenPool.filter((w) => !this.recentIds.includes(w.id));
    const finalPool = nonRecent.length > 0 ? nonRecent : chosenPool;
    const picked = finalPool[Math.floor(Math.random() * finalPool.length)];

    this.recentIds.push(picked.id);
    if (this.recentIds.length > 10) this.recentIds.shift();

    const learned = slimeTier !== 'wall';
    const mastery = masteryFromTier(slimeTier);
    const visible = this.buildMaskForTier(picked, slimeTier, false);

    let clozeEasy = typeof picked.clozeEasy === 'string' && picked.clozeEasy.includes('___') ? picked.clozeEasy : undefined;
    let clozeHard = typeof picked.clozeHard === 'string' && picked.clozeHard.includes('___') ? picked.clozeHard : undefined;
    if (requireCloze && (!clozeEasy || !clozeHard)) {
      const fallback = deriveClozeFallback(picked);
      if (!clozeEasy) clozeEasy = fallback.clozeEasy;
      if (!clozeHard) clozeHard = fallback.clozeHard;
    }

    const result = {
      id: picked.id,
      cefr: picked.cefr || meta.cefr || 'A1',
      en: picked.en,
      vi: picked.vi,
      viFull: picked.viFull || picked.vi,
      pos: picked.pos || 'Từ vựng',
      ipa: picked.ipa || '',
      sentenceEn: picked.sentenceEn || '',
      mastery,
      learned,
      slimeTier,
      visible,
      tabRevealed: {},
      antiStuckRevealed: {},
      isWeakWord: Boolean(learned && this.getState(picked.id).weakScore > 0),
      promptTop: picked.vi,
      targetText: picked.en,
    };
    if (clozeEasy) result.clozeEasy = clozeEasy;
    if (clozeHard) result.clozeHard = clozeHard;
    return result;
  }

  // Nạp dataset đa cấp CEFR ({ A1: csvTextOrArray, ... } hoặc định dạng gọn { fields, levels }) và tự chia tầng + xếp bài 7 từ/bài
  loadCefrDataset(datasetOrCsvByCefr, wordsPerFloor) {
    const wpf = Math.max(1, Number(wordsPerFloor) || (this.cfg && this.cfg.wordsPerFloor) || WORDS_PER_FLOOR);
    const baseStages = (this.cfg && Array.isArray(this.cfg.CEFR_STAGES) && this.cfg.CEFR_STAGES.length > 0)
      ? this.cfg.CEFR_STAGES
      : DEFAULT_CEFR_STAGES;
    const stageMetaByCefr = {};
    for (const st of baseStages) stageMetaByCefr[st.cefr] = st;

    const byCefr = {};
    if (Array.isArray(datasetOrCsvByCefr)) {
      for (const item of datasetOrCsvByCefr) {
        if (!item) continue;
        const level = String(item.cefr || 'A1').toUpperCase().trim();
        if (!byCefr[level]) byCefr[level] = [];
        byCefr[level].push(Object.assign({}, item, { cefr: level }));
      }
    } else if (
      datasetOrCsvByCefr &&
      typeof datasetOrCsvByCefr === 'object' &&
      datasetOrCsvByCefr.levels &&
      typeof datasetOrCsvByCefr.levels === 'object'
    ) {
      const fields = Array.isArray(datasetOrCsvByCefr.fields)
        ? datasetOrCsvByCefr.fields
        : ['en', 'vi', 'viFull', 'pos', 'ipa', 'pattern', 'sentenceEn'];
      for (const [rawKey, rows] of Object.entries(datasetOrCsvByCefr.levels)) {
        const level = String(rawKey || 'A1').toUpperCase().trim();
        if (!Array.isArray(rows)) continue;
        byCefr[level] = rows
          .map((row) => {
            if (!row) return null;
            if (Array.isArray(row)) {
              const obj = { cefr: level };
              for (let f = 0; f < fields.length; f++) {
                obj[fields[f]] = row[f] != null ? row[f] : '';
              }
              return obj;
            }
            return Object.assign({}, row, { cefr: level });
          })
          .filter(Boolean);
      }
    } else if (datasetOrCsvByCefr && typeof datasetOrCsvByCefr === 'object') {
      for (const [rawKey, payload] of Object.entries(datasetOrCsvByCefr)) {
        const level = String(rawKey || 'A1').toUpperCase().trim();
        if (typeof payload === 'string') {
          byCefr[level] = parseCsvRows(payload, level);
        } else if (Array.isArray(payload)) {
          byCefr[level] = payload.map((item) => (item ? Object.assign({}, item, { cefr: level }) : item)).filter(Boolean);
        }
      }
    }

    const orderedKeys = [];
    for (const st of baseStages) {
      if (byCefr[st.cefr] && byCefr[st.cefr].length > 0) orderedKeys.push(st.cefr);
    }
    for (const k of Object.keys(byCefr)) {
      if (!orderedKeys.includes(k) && byCefr[k] && byCefr[k].length > 0) orderedKeys.push(k);
    }

    const allWords = [];
    for (const level of orderedKeys) {
      for (const w of byCefr[level]) allWords.push(w);
    }

    this.loadWordList(allWords, this.wordsPerLesson);

    // Tính lại số lượng theo từng cấp từ this.words thực tế sau khi lọc trùng
    const countsByCefr = {};
    for (const w of this.words) {
      const level = String(w.cefr || 'A1').toUpperCase().trim();
      countsByCefr[level] = (countsByCefr[level] || 0) + 1;
    }

    const actualKeys = [];
    for (const st of baseStages) {
      if (countsByCefr[st.cefr] > 0) actualKeys.push(st.cefr);
    }
    for (const k of Object.keys(countsByCefr)) {
      if (!actualKeys.includes(k) && countsByCefr[k] > 0) actualKeys.push(k);
    }

    const nextStages = [];
    let cursor = 1;
    for (const level of actualKeys) {
      const total = countsByCefr[level];
      const meta = stageMetaByCefr[level] || { cefr: level, biomeId: CEFR_BIOME_MAP[level] || 'forest_a1' };
      const totalFloorsInCefr = Math.max(1, Math.round(total / wpf));
      nextStages.push({
        cefr: level,
        biomeId: meta.biomeId,
        segments: Array.isArray(meta.segments) ? meta.segments.slice() : null,
        totalWords: total,
        totalFloorsInCefr,
        startFloor: cursor,
        endFloor: cursor + totalFloorsInCefr - 1,
      });
      cursor += totalFloorsInCefr;
    }

    if (nextStages.length > 0) {
      this.cefrStages = nextStages;
      this.floorTable = buildFloorTable(countsByCefr, wpf);
    }

    const planned = planLessonsForWords(this.words, this.floorTable, this.wordsPerLesson);
    this.words = planned.words;
    this.wordById = {};
    for (const w of this.words) this.wordById[w.id] = w;

    return {
      totalWords: this.words.length,
      stages: this.cefrStages || [],
      floorTable: this.floorTable,
      totalLessons: planned.totalLessons,
      compliance: planned.compliance,
    };
  }

  // Nạp bất đồng bộ toàn bộ 4.922 từ thật từ data/cefr_vocab.json mà không làm mất tiến độ cũ
  async loadFullCefrVocab(url = CEFR_VOCAB_URL) {
    try {
      const res = await fetch(url);
      if (!res || !res.ok) {
        throw new Error(`HTTP ${res ? res.status : 'unknown'}`);
      }
      const data = await res.json();
      const wpf = (this.cfg && this.cfg.wordsPerFloor) || WORDS_PER_FLOOR;
      this.loadCefrDataset(data, wpf);

      if (this.saveData && typeof this.saveData === 'object') {
        const def = this._freshSave();
        const prevProg = this.saveData.wordProgress || {};
        const nextProg = {};
        for (const [k, st] of Object.entries(prevProg)) {
          if (st && typeof st === 'object') {
            nextProg[k] = Object.assign(
              { learned: false, level: 0, nextReviewAt: 0, lastSeenAt: 0, weakScore: 0, cleanStreak: 0 },
              st
            );
          }
        }
        this.saveData = Object.assign(def, this.saveData, {
          lessonStats: Object.assign({}, this.saveData.lessonStats || {}),
          flashcardsDone: Object.assign({}, this.saveData.flashcardsDone || {}),
          lessonStars: Object.assign({}, this.saveData.lessonStars || {}),
          wordProgress: nextProg,
          reviewDeck: Array.isArray(this.saveData.reviewDeck) ? this.saveData.reviewDeck.slice() : [],
          weakWords: Array.isArray(this.saveData.weakWords) ? this.saveData.weakWords.slice() : [],
        });
      }

      return { ok: true, totalWords: this.words.length, floors: this.floorTable.length };
    } catch (err) {
      return { ok: false, error: err ? String(err.message || err) : 'fetch_failed' };
    }
  }

  // Lấy toàn bộ từ thuộc 1 tầng cụ thể (ưu tiên w.floor từ bộ lập bài; fallback cắt theo CEFR)
  getFloorWords(globalFloor) {
    const info = this.getFloorMeta(globalFloor);
    const exact = this.words.filter((w) => w.floor === info.globalFloor);
    if (exact.length > 0) return exact;

    const cefrWords = this.words.filter((w) => w.cefr === info.cefr);
    if (cefrWords.length > 0) {
      const start = Math.max(0, Number(info.wordStartIndex) || 0);
      const end = Math.min(cefrWords.length, (Number(info.wordEndIndex) || 0) + 1);
      const slice = end > start ? cefrWords.slice(start, end) : [];
      return slice.length > 0 ? slice : cefrWords.slice(0, 100);
    }

    return this.words.slice(0, 100);
  }

  // Tiến độ cổng mở khóa tầng kế tiếp (75% từ trong tầng đạt cấp nhớ >= 2)
  getFloorMasteryProgress(globalFloor) {
    const info = this.getFloorMeta(globalFloor);
    const floorWords = this.getFloorWords(info.globalFloor);
    const totalWords = floorWords.length;
    let learnedCount = 0;
    let stage2Count = 0;

    for (let i = 0; i < totalWords; i++) {
      const st = this.getState(floorWords[i].id);
      if (st.learned) {
        learnedCount += 1;
        if ((st.level || 0) >= 2) {
          stage2Count += 1;
        }
      }
    }

    const ratio = totalWords > 0 ? stage2Count / totalWords : 1;
    const threshold = FLOOR_UNLOCK_MASTERY_RATIO;
    return {
      globalFloor: info.globalFloor,
      cefr: info.cefr,
      floorInCefr: info.floorInCefr,
      totalFloorsInCefr: info.totalFloorsInCefr,
      totalWords,
      learnedCount,
      stage2Count,
      ratio,
      pct: Math.floor(ratio * 100),
      threshold,
      thresholdPct: Math.round(threshold * 100),
      unlocked: ratio >= threshold,
      remainingToUnlock: Math.max(0, Math.ceil(totalWords * threshold) - stage2Count),
    };
  }

  // Nạp trực tiếp từ file CSV (hỗ trợ cả bản 7 cột chuẩn ForumFlash lẫn bản 2 cột en,vi)
  loadFromCsvText(csvText, perLesson) {
    return this.loadWordList(parseCsvRows(csvText, 'A1'), perLesson);
  }

  // Tạo câu điền khuyết sạch từ câu ví dụ thật
  makeClozeSentence(word) {
    if (!word || !word.en) return { clozeText: '_____', hasSentence: false };
    const sent = String(word.sentenceEn || '').trim();
    if (!sent) return { clozeText: '_____', hasSentence: false };
    const esc = word.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('\\b' + esc + '\\b', 'i');
    if (re.test(sent)) {
      return { clozeText: sent.replace(re, '_____'), hasSentence: true };
    }
    return { clozeText: sent, hasSentence: false };
  }

  getTotalLessons() {
    return Math.max(1, Math.ceil(this.words.length / this.wordsPerLesson));
  }

  getNextLessonNumber() {
    return Math.min(this.getTotalLessons(), (this.saveData.completedLessons || 0) + 1);
  }

  getLessonWords(lessonNum) {
    return this.words.filter((w) => w.lesson === lessonNum);
  }

  getWordById(id) {
    return this.wordById[id] || this.sampleWords.find((w) => w.id === id) || null;
  }

  isFlashcardsDone(lessonNum) {
    return Boolean(this.saveData.flashcardsDone && this.saveData.flashcardsDone[String(lessonNum)]);
  }

  markFlashcardsDone(lessonNum) {
    if (!this.saveData.flashcardsDone) this.saveData.flashcardsDone = {};
    this.saveData.flashcardsDone[String(lessonNum)] = true;
    this.save();
  }

  getLessonStars(lessonNum) {
    return (this.saveData.lessonStars && this.saveData.lessonStars[String(lessonNum)]) || 0;
  }

  getLessonStats(lessonNum) {
    return (this.saveData.lessonStats && this.saveData.lessonStats[String(lessonNum)]) || null;
  }

  recordLessonAttempt(lessonNum, tierLabel, pct) {
    if (!this.saveData.lessonStats) this.saveData.lessonStats = {};
    const key = String(lessonNum);
    const prev = this.saveData.lessonStats[key] || { attempts: 0, bestPct: 0, lastPct: 0, lastTierLabel: '' };
    this.saveData.lessonStats[key] = {
      attempts: (prev.attempts || 0) + 1,
      bestPct: Math.max(prev.bestPct || 0, pct || 0),
      lastPct: pct || 0,
      lastTierLabel: tierLabel || prev.lastTierLabel,
    };
    this.save();
  }

  _todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  addStudySeconds(sec) {
    const add = Math.max(0, Math.round(sec || 0));
    if (add <= 0) return;
    const today = this._todayKey();
    if (this.saveData.lastStudyDate !== today) {
      this.saveData.lastStudyDate = today;
      this.saveData.todayStudySec = 0;
    }
    this.saveData.todayStudySec = (this.saveData.todayStudySec || 0) + add;
    this.saveData.totalStudySec = (this.saveData.totalStudySec || 0) + add;
    this.save();
  }

  getTotalStudySeconds() {
    return this.saveData.totalStudySec || 0;
  }

  getTodayStudySeconds() {
    if (this.saveData.lastStudyDate !== this._todayKey()) return 0;
    return this.saveData.todayStudySec || 0;
  }

  getState(wordId) {
    const st = this.saveData.wordProgress[wordId];
    if (!st) {
      return { learned: false, level: 0, nextReviewAt: 0, lastSeenAt: 0, weakScore: 0, cleanStreak: 0 };
    }
    return st;
  }

  _ensureState(wordId) {
    if (!this.saveData.wordProgress[wordId]) {
      this.saveData.wordProgress[wordId] = {
        learned: false,
        level: 0,
        nextReviewAt: 0,
        lastSeenAt: 0,
        weakScore: 0,
        cleanStreak: 0,
      };
    } else if (typeof this.saveData.wordProgress[wordId].cleanStreak !== 'number') {
      this.saveData.wordProgress[wordId].cleanStreak = 0;
    }
    return this.saveData.wordProgress[wordId];
  }

  isLearned(wordId) {
    return Boolean(this.getState(wordId).learned);
  }

  getLearnedWords() {
    return this.words.filter((w) => this.isLearned(w.id));
  }

  getLearnedCount() {
    return this.getLearnedWords().length;
  }

  getBestFloor() {
    return this.saveData.bestFloor || 0;
  }

  recordBestFloor(floorNum) {
    if (floorNum > (this.saveData.bestFloor || 0)) {
      this.saveData.bestFloor = floorNum;
      this.save();
    }
  }

  getDueOrWeakWords(limit) {
    const now = Date.now();
    const learned = this.getLearnedWords();
    const scored = [];
    for (const w of learned) {
      const st = this.getState(w.id);
      const isWeak = st.weakScore > 0;
      const isDue = st.nextReviewAt > 0 && st.nextReviewAt <= now;
      if (!isWeak && !isDue) continue;
      scored.push({
        word: w,
        priority: (isWeak ? 1000 + st.weakScore * 50 : 0) + (isDue ? 300 : 0) - st.level * 10,
      });
    }
    scored.sort((a, b) => b.priority - a.priority);
    const maxN = limit || 10;
    return scored.slice(0, maxN).map((x) => x.word);
  }

  // Hoàn thành 1 cấp Bài Tập (1 = Dễ 1★, 2 = Vừa 2★, 3 = Khó 3★)
  completeLessonTier(lessonNum, tierNum, mistakeCounts) {
    const now = Date.now();
    const lessonWords = this.getLessonWords(lessonNum);
    const mistakes = mistakeCounts || {};
    const tier = Math.max(1, Math.min(3, tierNum || 1));

    this.saveData.flashcardsDone[String(lessonNum)] = true;

    for (const w of lessonWords) {
      const st = this._ensureState(w.id);
      const errs = mistakes[w.id] || 0;
      st.learned = true;
      const targetLv = tier === 3 ? 3 : tier === 2 ? 2 : (errs === 0 ? 2 : 1);
      st.level = Math.max(st.level || 0, targetLv);
      if (typeof st.cleanStreak !== 'number') st.cleanStreak = 0;
      st.lastSeenAt = now;
      st.nextReviewAt = now + REVIEW_INTERVALS_MS[Math.max(1, Math.min(5, st.level))];
      if (tier === 3) {
        st.weakScore = 0;
      } else if (tier === 2) {
        if (errs >= 2) st.weakScore = Math.min(8, (st.weakScore || 0) + 1);
      } else if (errs >= 1) {
        st.weakScore = Math.min(8, (st.weakScore || 0) + 1);
      }
    }

    const prevStars = this.saveData.lessonStars[String(lessonNum)] || 0;
    this.saveData.lessonStars[String(lessonNum)] = Math.max(prevStars, tier);
    if (lessonNum > (this.saveData.completedLessons || 0)) {
      this.saveData.completedLessons = lessonNum;
    }
    this.saveData.currentLesson = this.getNextLessonNumber();
    this.save();
  }

  // Giữ tương thích ngược nếu gọi trực tiếp
  completeLesson(lessonNum, stars, mistakeCounts) {
    this.completeLessonTier(lessonNum, stars || 1, mistakeCounts);
  }

  // Đánh giá 4 mức trong Ôn Nhanh chuẩn ForumFlash ('again' | 'hard' | 'good' | 'easy')
  rateWordReview(wordId, rating) {
    const st = this._ensureState(wordId);
    const now = Date.now();
    st.lastSeenAt = now;
    if (rating === 'again') {
      st.level = 1;
      st.weakScore = Math.min(8, (st.weakScore || 0) + 1);
      st.nextReviewAt = now + REVIEW_INTERVALS_MS[1];
    } else if (rating === 'hard') {
      st.level = Math.max(1, Math.min(2, st.level || 1));
      st.nextReviewAt = now + REVIEW_INTERVALS_MS[2];
    } else if (rating === 'easy') {
      st.level = Math.min(5, Math.max(3, (st.level || 1) + 2));
      st.weakScore = 0;
      st.nextReviewAt = now + REVIEW_INTERVALS_MS[Math.min(5, Math.max(4, st.level))];
    } else {
      // 'good' (Nhớ)
      st.level = Math.min(5, Math.max(2, (st.level || 1) + 1));
      if (st.weakScore > 0) st.weakScore = Math.max(0, st.weakScore - 1);
      st.nextReviewAt = now + REVIEW_INTERVALS_MS[Math.max(1, Math.min(5, st.level))];
    }
    this.save();
  }

  recordCombatSuccess(wordId, wasClean, usedTab, alreadyMarkedWeak = false) {
    const now = Date.now();
    const st = this._ensureState(wordId);
    const cleanPerfect = Boolean(wasClean && !usedTab);
    let wasRevenge = false;

    if (cleanPerfect) {
      if (!st.learned) {
        st.learned = true;
        st.level = 1;
        st.cleanStreak = 0;
        st.nextReviewAt = now + REVIEW_INTERVALS_MS[1];
      } else {
        if (st.weakScore > 0) {
          st.weakScore = Math.max(0, st.weakScore - 1);
          wasRevenge = true;
        }
        st.cleanStreak = (st.cleanStreak || 0) + 1;
        if (st.cleanStreak >= SRS_CLEAN_STREAK_FOR_PROMOTE) {
          st.level = Math.min(5, Math.max(1, (st.level || 1) + 1));
          st.cleanStreak = 0;
        }
        st.nextReviewAt = now + REVIEW_INTERVALS_MS[Math.max(1, Math.min(5, st.level || 1))];
      }
    } else {
      st.cleanStreak = 0;
      if (!alreadyMarkedWeak) {
        st.level = Math.max(1, (st.level || 1) - 1);
        st.weakScore = Math.min(8, (st.weakScore || 0) + 1);
      }
      st.nextReviewAt = now + REVIEW_INTERVALS_MS[1];
    }

    st.lastSeenAt = now;
    this.save();
    return { wasRevenge };
  }

  markWeak(wordId, amount) {
    const st = this._ensureState(wordId);
    const now = Date.now();
    st.weakScore = Math.min(8, (st.weakScore || 0) + (amount || 1));
    if (st.learned) {
      st.level = Math.max(1, (st.level || 1) - 1);
      st.nextReviewAt = now;
    }
    st.lastSeenAt = now;
    this.save();
  }

  recordQuickReviewSuccess(wordId) {
    this.rateWordReview(wordId, 'good');
  }

  // Trả về bậc thành thạo 1 | 2 | 3 (ưu tiên saveData.wordProgress thật, sau đó metadata của từ)
  getWordMastery(wordId) {
    const st = this.saveData && this.saveData.wordProgress && this.saveData.wordProgress[wordId];
    if (st && st.learned) {
      if ((st.level || 0) >= 3 && (st.weakScore || 0) === 0) return 3;
      if ((st.level || 0) === 2) return 2;
      return 1;
    }
    const w = this.wordById[wordId] || this.sampleWords.find((sw) => sw.id === wordId);
    if (w && (w.mastery === 1 || w.mastery === 2 || w.mastery === 3)) return w.mastery;
    return 1;
  }

  // Mặt nạ hiển thị chữ cái theo Contract B
  buildMaskForTier(word, slimeTier, keenEyeActive) {
    const en = typeof word === 'string' ? word : String((word && word.en) || '');
    const len = en.length;
    const visible = new Array(len).fill(false);
    if (len === 0) return visible;

    const tier = slimeTier || 'green';
    if (tier === 'wall' || tier === 'red') {
      return visible;
    }

    visible[0] = true;
    if (keenEyeActive && len >= 2) visible[len - 1] = true;

    if (tier === 'orange') {
      return visible;
    }

    // 'green': visible[0] = true + ~50% chữ cái lộ đều
    if (len >= 3) {
      const currentVisible = visible.reduce((acc, v) => acc + (v ? 1 : 0), 0);
      const targetVisible = Math.max(1, Math.round(len * 0.5));
      const remainingNeeded = Math.max(0, targetVisible - currentVisible);
      if (remainingNeeded > 0) {
        const available = [];
        for (let i = 1; i < len; i++) {
          if (!visible[i]) available.push(i);
        }
        for (let k = 0; k < remainingNeeded && k < available.length; k++) {
          const rawPos = Math.round(((k + 0.5) * available.length) / remainingNeeded - 0.5);
          const pos = Math.max(0, Math.min(available.length - 1, rawPos));
          visible[available[pos]] = true;
        }
      }
    }

    return visible;
  }

  // =========================================================================
  // BỘ TRỘN "RỔ TỪ VÀO TRẬN" THEO TẦNG & BẬC THÀNH THẠO (`buildCombatPool`)
  // =========================================================================
  buildCombatPool(floorInfo) {
    const now = Date.now();
    const info = (floorInfo && typeof floorInfo === 'object' && floorInfo.cefr)
      ? floorInfo
      : this.getFloorInfo(floorInfo || 1);
    const latestLesson = this.saveData.completedLessons || 0;
    const oldCap = this.cfg.oldWordsPoolMax || 20;
    const weakCap = this.cfg.maxWeakWordsInPool || 8;

    const floorWords = this.getFloorWords(info.globalFloor);
    const cefrWords = this.words.filter((w) => w.cefr === info.cefr);
    const stageWords = floorWords.length > 0 ? floorWords : (cefrWords.length > 0 ? cefrWords : this.words);
    const realLearnedAll = this.getLearnedWords();
    const hasRealLearned = realLearnedAll.length > 0;

    // Nhóm 1: 10 từ của bài mới hoàn thành gần nhất
    const newest = latestLesson > 0
      ? this.getLessonWords(latestLesson).filter((w) => this.isLearned(w.id))
      : [];
    const newestIds = new Set(newest.map((w) => w.id));

    // Nhóm 2: 15–20 từ cũ đã học (không trùng Nhóm 1), ưu tiên đến hạn -> cấp thấp -> lâu chưa gặp
    const earlierLearned = realLearnedAll.filter((w) => !newestIds.has(w.id));
    earlierLearned.sort((a, b) => {
      const sa = this.getState(a.id);
      const sb = this.getState(b.id);
      const dueA = sa.nextReviewAt > 0 && sa.nextReviewAt <= now ? 1 : 0;
      const dueB = sb.nextReviewAt > 0 && sb.nextReviewAt <= now ? 1 : 0;
      if (dueA !== dueB) return dueB - dueA;
      if (sa.level !== sb.level) return sa.level - sb.level;
      return (sa.lastSeenAt || 0) - (sb.lastSeenAt || 0);
    });
    const oldReview = earlierLearned.slice(0, oldCap);

    // Nhóm 3: Tối đa 8 từ yếu nhất (đã học) để phục thù
    const weak = realLearnedAll
      .filter((w) => this.getState(w.id).weakScore > 0)
      .sort((a, b) => this.getState(b.id).weakScore - this.getState(a.id).weakScore)
      .slice(0, weakCap);
    const weakIdSet = new Set(weak.map((w) => w.id));

    // Nhóm 4: Bức tường từ chưa học từ bài kế tiếp
    const nextLesson = this.getNextLessonNumber();
    let unlearnedWall = this.getLessonWords(nextLesson).filter((w) => !this.isLearned(w.id));
    if (unlearnedWall.length < 10 && nextLesson < this.getTotalLessons()) {
      unlearnedWall = unlearnedWall.concat(
        this.getLessonWords(nextLesson + 1).filter((w) => !this.isLearned(w.id))
      );
    }

    // Phân loại tier1 (green) / tier2 (orange) / tier3 (red) / wall
    const tier1 = [];
    const tier2 = [];
    const tier3 = [];
    const wall = [];

    if (hasRealLearned) {
      const stageIdSet = new Set(stageWords.map((w) => w.id));
      const floorLearned = realLearnedAll.filter((w) => stageIdSet.has(w.id));
      const cefrLearned = cefrWords.length > 0
        ? realLearnedAll.filter((w) => w.cefr === info.cefr)
        : realLearnedAll;
      const activeReal = floorLearned.length > 0 ? floorLearned : (cefrLearned.length > 0 ? cefrLearned : realLearnedAll);
      for (const w of activeReal) {
        const m = this.getWordMastery(w.id);
        if (m >= 3) tier3.push(w);
        else if (m === 2) tier2.push(w);
        else tier1.push(w);
      }
      for (const w of stageWords) {
        if (!this.isLearned(w.id)) wall.push(w);
      }
    }

    // Spillover: kéo tối đa 25 từ yếu / cấp thấp từ các tầng trước sang tầng hiện tại
    const spilloverWeak = [];
    if ((info.globalFloor || 1) > 1) {
      const scoredSpillover = [];
      for (let i = 0; i < this.words.length; i++) {
        const w = this.words[i];
        if (!w || !w.floor || w.floor >= info.globalFloor) continue;
        const st = this.getState(w.id);
        const isWeakOrLow = (st.weakScore || 0) > 0 || (st.learned && (st.level || 0) <= 1);
        if (!isWeakOrLow) continue;
        scoredSpillover.push({ w, weakScore: st.weakScore || 0, level: st.level || 0 });
      }
      scoredSpillover.sort((a, b) => {
        if (b.weakScore !== a.weakScore) return b.weakScore - a.weakScore;
        return a.level - b.level;
      });
      for (let i = 0; i < scoredSpillover.length && i < 25; i++) {
        spilloverWeak.push(scoredSpillover[i].w);
      }
    }

    // Fallback sang SAMPLE_100_WORDS (đủ 26 chữ cái) + metadata starter khi bucket trống
    const appendUnique = (arr, item) => {
      if (!item || !item.id) return;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].id === item.id) return;
      }
      arr.push(item);
    };

    if (tier1.length === 0) {
      for (const w of this.sampleWords) if (w.learned && w.mastery === 1) appendUnique(tier1, w);
      for (const w of stageWords) if (w._demoTier === 'green' || (w.learned && w.mastery === 1)) appendUnique(tier1, w);
    }
    if (tier2.length === 0) {
      for (const w of this.sampleWords) if (w.learned && w.mastery === 2) appendUnique(tier2, w);
      for (const w of stageWords) if (w._demoTier === 'orange' || (w.learned && w.mastery === 2)) appendUnique(tier2, w);
    }
    if (tier3.length === 0) {
      for (const w of this.sampleWords) if (w.learned && w.mastery >= 3) appendUnique(tier3, w);
      for (const w of stageWords) if (w._demoTier === 'red' || (w.learned && w.mastery >= 3)) appendUnique(tier3, w);
    }
    if (wall.length === 0) {
      for (const w of this.sampleWords) if (!w.learned) appendUnique(wall, w);
      for (const w of stageWords) if (w._demoTier === 'wall' || !w.learned) appendUnique(wall, w);
    }
    if (wall.length === 0 && unlearnedWall.length > 0) {
      for (const w of unlearnedWall) appendUnique(wall, w);
    }

    return {
      tier1,
      tier2,
      tier3,
      wall,
      spilloverWeak,
      newest,
      oldReview,
      weak,
      weakIdSet,
      unlearnedWall: unlearnedWall.length > 0 ? unlearnedWall : wall.slice(),
      nextLesson,
      hasAnyLearned: newest.length + oldReview.length + weak.length + tier1.length + tier2.length + tier3.length > 0,
      floorInfo: info,
    };
  }

  buildMaskForWord(word, keenEyeActive) {
    const st = this.getState(word.id);
    if (!st.learned) {
      return { learned: false, visible: this.buildMaskForTier(word, 'wall', keenEyeActive) };
    }
    const m = this.getWordMastery(word.id);
    const tier = tierFromMastery(m, true);
    return { learned: true, visible: this.buildMaskForTier(word, tier, keenEyeActive) };
  }

  pickCombatWord(pool, floor, avoidFirstLetters, keenEyeActive, forceUnlearned, activeFirstCounts, forcedTier) {
    const p = pool || this.buildCombatPool(floor);
    const floorNum = (floor && typeof floor === 'object') ? (floor.globalFloor || 1) : (Number(floor) || 1);
    const avoid = toLowerCharSet(avoidFirstLetters);
    const counts = activeFirstCounts || {};

    const hasForcedTier = typeof forcedTier === 'string' && VALID_SLIME_TIERS.has(forcedTier);
    let slimeTier = null;
    let wantUnlearned = Boolean(forceUnlearned);

    if (hasForcedTier) {
      slimeTier = forcedTier;
      wantUnlearned = forcedTier === 'wall';
    } else if (!p.hasAnyLearned) {
      wantUnlearned = true;
      slimeTier = 'wall';
    } else if (!forceUnlearned && floorNum >= 3 && ((p.wall && p.wall.length > 0) || p.unlearnedWall.length > 0)) {
      const wallChance = floorNum === 3 ? 0.22 : floorNum === 4 ? 0.40 : Math.min(0.78, 0.60 + (floorNum - 5) * 0.06);
      if (Math.random() < wallChance) {
        wantUnlearned = true;
        slimeTier = 'wall';
      }
    } else if (wantUnlearned) {
      slimeTier = 'wall';
    }

    const bucketForTier = (tier) => {
      if (tier === 'red') return p.tier3 || [];
      if (tier === 'orange') return p.tier2 || [];
      if (tier === 'green') return p.tier1 || [];
      return (p.wall && p.wall.length > 0) ? p.wall : (p.unlearnedWall || []);
    };

    const allTierLearned = [].concat(p.tier1 || [], p.tier2 || [], p.tier3 || []);
    const allLearnedInPool = p.newest.concat(p.oldReview, p.weak, allTierLearned);

    let primary = [];
    let isSpillover = false;
    const canSpillover = !wantUnlearned && slimeTier !== 'wall' && Array.isArray(p.spilloverWeak) && p.spilloverWeak.length > 0;
    if (canSpillover && Math.random() < SPILLOVER_WEAK_RATIO) {
      primary = p.spilloverWeak;
      isSpillover = true;
    } else if (hasForcedTier || wantUnlearned) {
      primary = bucketForTier(slimeTier);
    } else {
      const r = Math.random();
      if (p.weak.length > 0 && r < 0.24) {
        primary = p.weak;
      } else if (p.newest.length > 0 && (p.oldReview.length === 0 || r < (floorNum <= 2 ? 0.72 : 0.48))) {
        primary = p.newest;
      } else if (p.oldReview.length > 0) {
        primary = p.oldReview;
      } else if (allTierLearned.length > 0) {
        const rt = Math.random();
        if (rt < 0.46 && (p.tier1 || []).length > 0) {
          slimeTier = 'green';
          primary = p.tier1;
        } else if (rt < 0.82 && (p.tier2 || []).length > 0) {
          slimeTier = 'orange';
          primary = p.tier2;
        } else if ((p.tier3 || []).length > 0) {
          slimeTier = 'red';
          primary = p.tier3;
        } else {
          primary = allTierLearned;
        }
      } else {
        primary = (p.wall && p.wall.length > 0) ? p.wall : p.unlearnedWall;
        slimeTier = 'wall';
      }
    }

    if (!primary || primary.length === 0) {
      const fallbackOrder = [p.tier1, p.tier2, p.tier3, p.wall, p.newest, p.oldReview, p.unlearnedWall, this.sampleWords, this.words];
      for (const list of fallbackOrder) {
        if (Array.isArray(list) && list.length > 0) {
          primary = list;
          break;
        }
      }
    }

    let candidates = primary.filter((w) => !avoid.has(w.en[0].toLowerCase()));
    if (candidates.length === 0 && !hasForcedTier && !wantUnlearned) {
      candidates = allLearnedInPool.filter((w) => !avoid.has(w.en[0].toLowerCase()));
    }
    if (candidates.length === 0) {
      candidates = this.sampleWords.filter((w) => !avoid.has(w.en[0].toLowerCase()));
    }
    if (candidates.length === 0) {
      const fallbackSrc = primary.length > 0 ? primary : (allLearnedInPool.length > 0 ? allLearnedInPool : this.words);
      let minCnt = Infinity;
      for (const w of fallbackSrc) {
        const c0 = counts[w.en[0].toLowerCase()] || 0;
        if (c0 < minCnt) minCnt = c0;
      }
      candidates = fallbackSrc.filter((w) => (counts[w.en[0].toLowerCase()] || 0) === minCnt);
    }

    const nonRecent = candidates.filter((w) => !this.recentIds.includes(w.id));
    const finalPool = nonRecent.length > 0 ? nonRecent : candidates;
    const picked = finalPool[Math.floor(Math.random() * finalPool.length)];

    this.recentIds.push(picked.id);
    if (this.recentIds.length > 10) this.recentIds.shift();

    if (!slimeTier) {
      const realLearned = this.isLearned(picked.id);
      if (realLearned) {
        slimeTier = tierFromMastery(this.getWordMastery(picked.id), true);
      } else {
        slimeTier = tierFromMastery(picked.mastery || 1, Boolean(picked.learned));
      }
    }

    const learned = slimeTier !== 'wall';
    const mastery = masteryFromTier(slimeTier);
    const visible = this.buildMaskForTier(picked, slimeTier, keenEyeActive);
    const fromSpillover = Boolean(
      isSpillover && Array.isArray(p.spilloverWeak) && p.spilloverWeak.some((sw) => sw.id === picked.id)
    );

    return {
      id: picked.id,
      cefr: picked.cefr || 'A1',
      lesson: picked.lesson,
      en: picked.en,
      vi: picked.vi,
      viFull: picked.viFull || picked.vi,
      pos: picked.pos || 'Từ vựng',
      ipa: picked.ipa || '',
      pattern: picked.pattern || '',
      sentenceEn: picked.sentenceEn || '',
      slimeTier,
      mastery,
      learned,
      isWeakWord: Boolean(learned && (p.weakIdSet.has(picked.id) || this.getState(picked.id).weakScore > 0)),
      ...(fromSpillover ? { isSpillover: true } : {}),
      visible,
      antiStuckRevealed: {},
      tabRevealed: {},
      promptTop: picked.vi,
      targetText: picked.en,
    };
  }

  getReviewDeckIds() {
    const raw = Array.isArray(this.saveData.reviewDeck) ? this.saveData.reviewDeck : [];
    const seen = new Set();
    const out = [];
    for (const id of raw) {
      if (this.wordById[id] && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  getReviewDeckWords() {
    return this.getReviewDeckIds().map((id) => this.wordById[id]);
  }

  isInReviewDeck(wordId) {
    return Array.isArray(this.saveData.reviewDeck) && this.saveData.reviewDeck.includes(wordId);
  }

  addToReviewDeck(wordIds) {
    if (!Array.isArray(this.saveData.reviewDeck)) this.saveData.reviewDeck = [];
    const list = Array.isArray(wordIds) ? wordIds : [wordIds];
    const existing = new Set(this.saveData.reviewDeck);
    let added = 0;
    for (const id of list) {
      if (id && this.wordById[id] && !existing.has(id)) {
        existing.add(id);
        this.saveData.reviewDeck.push(id);
        added += 1;
      }
    }
    if (added > 0) this.save();
    return added;
  }

  removeFromReviewDeck(wordId) {
    if (!Array.isArray(this.saveData.reviewDeck)) return;
    const before = this.saveData.reviewDeck.length;
    this.saveData.reviewDeck = this.saveData.reviewDeck.filter((id) => id !== wordId);
    if (this.saveData.reviewDeck.length !== before) this.save();
  }

  toggleReviewDeck(wordId) {
    if (!this.wordById[wordId]) return false;
    if (this.isInReviewDeck(wordId)) {
      this.removeFromReviewDeck(wordId);
      return false;
    }
    this.addToReviewDeck(wordId);
    return true;
  }

  clearReviewDeck() {
    this.saveData.reviewDeck = [];
    this.save();
  }

  getWeakWords(limit) {
    const maxN = limit || 20;
    const out = [];
    for (const w of this.words) {
      const st = this.getState(w.id);
      if (st.weakScore > 0) {
        out.push({ word: w, score: st.weakScore });
      }
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, maxN).map((x) => x.word);
  }

  getPracticeWords(includeWeak = true) {
    const reviewWords = this.getReviewDeckWords();
    const reviewIds = new Set(reviewWords.map((w) => w.id));
    const weakList = includeWeak ? this.getWeakWords(20) : [];
    const weakIds = new Set(weakList.map((w) => w.id));

    const words = reviewWords.slice();
    for (const w of weakList) {
      if (!reviewIds.has(w.id)) {
        words.push(w);
      }
    }

    return {
      words,
      reviewIds,
      weakIds,
      reviewCount: reviewWords.length,
      weakCount: weakList.length,
    };
  }

  // Điểm gắn mở rộng dạng viết theo loài quái (hiện tại Slime chỉ dùng `translate_type`: Viết từ dịch nghĩa)
  buildEnemyPrompt(enemyKind, pool, floor, avoidFirstLetters, keenEyeActive, forceUnlearned, activeFirstCounts, forcedTier) {
    const kind = enemyKind || 'slime';
    const promptMode = ENEMY_PROMPT_MODES[kind] || 'translate_type';
    const w = this.pickCombatWord(pool, floor, avoidFirstLetters, keenEyeActive, forceUnlearned, activeFirstCounts, forcedTier);
    w.enemyKind = kind;
    w.promptMode = promptMode;
    w.promptTop = w.vi;
    w.targetText = w.en;
    return w;
  }

  buildPracticePrompt(practiceWords, avoidFirstLetters, keenEyeActive, activeFirstCounts) {
    const avoid = toLowerCharSet(avoidFirstLetters);
    const counts = activeFirstCounts || {};

    let source = Array.isArray(practiceWords) && practiceWords.length > 0
      ? practiceWords.filter((w) => w && w.en && w.vi)
      : [];
    if (source.length === 0) {
      const learned = this.getLearnedWords();
      source = learned.length > 0 ? learned : this.words.slice(0, 10);
    }

    let candidates = source.filter((w) => !avoid.has(w.en[0].toLowerCase()));
    if (candidates.length === 0) {
      let minCnt = Infinity;
      for (const w of source) {
        const c0 = counts[w.en[0].toLowerCase()] || 0;
        if (c0 < minCnt) minCnt = c0;
      }
      candidates = source.filter((w) => (counts[w.en[0].toLowerCase()] || 0) === minCnt);
    }

    let pickedPool = candidates;
    if (source.length > 1 && this.recentIds.length > 0) {
      const lastId = this.recentIds[this.recentIds.length - 1];
      const noRepeat = candidates.filter((w) => w.id !== lastId);
      if (noRepeat.length > 0) pickedPool = noRepeat;
    }

    const picked = pickedPool[Math.floor(Math.random() * pickedPool.length)];
    this.recentIds.push(picked.id);
    if (this.recentIds.length > 10) this.recentIds.shift();

    const visible = this.buildMaskForTier(picked, 'green', keenEyeActive);

    return {
      id: picked.id,
      cefr: picked.cefr || 'A1',
      lesson: picked.lesson,
      en: picked.en,
      vi: picked.vi,
      viFull: picked.viFull || picked.vi,
      pos: picked.pos || 'Từ vựng',
      ipa: picked.ipa || '',
      pattern: picked.pattern || '',
      sentenceEn: picked.sentenceEn || '',
      slimeTier: 'green',
      mastery: 1,
      learned: true,
      isWeakWord: Boolean(this.getState(picked.id).weakScore > 0),
      isReviewPractice: true,
      visible,
      antiStuckRevealed: {},
      tabRevealed: {},
      enemyKind: 'slime',
      promptMode: ENEMY_PROMPT_MODES.slime || 'translate_type',
      promptTop: picked.vi,
      targetText: picked.en,
    };
  }

  pickChestPuzzle(pool, avoidFirstLetters) {
    const p = pool || this.buildCombatPool();
    const avoid = toLowerCharSet(avoidFirstLetters);
    const basePool = p.weak.length > 0
      ? p.weak.concat(p.newest, p.oldReview)
      : (p.newest.length + p.oldReview.length > 0 ? p.newest.concat(p.oldReview) : this.words);

    const clean = basePool.filter((w) => !avoid.has(w.en[0].toLowerCase()));
    const targetPool = clean.length > 0 ? clean : basePool;
    const target = targetPool[Math.floor(Math.random() * targetPool.length)];

    const usedFirst = new Set(avoid);
    usedFirst.add(target.en[0].toLowerCase());

    const distractorPool = this.words.concat(this.sampleWords);
    const seenDist = new Set();
    const distractorCandidates = distractorPool
      .filter((w) => {
        if (!w || w.id === target.id || seenDist.has(w.id)) return false;
        seenDist.add(w.id);
        return !usedFirst.has(w.en[0].toLowerCase());
      })
      .map((w) => ({ w, sim: letterSimilarity(target.en, w.en) + Math.random() * 1.2 }))
      .sort((a, b) => b.sim - a.sim);

    const fakes = [];
    for (const cand of distractorCandidates) {
      if (fakes.length >= 2) break;
      const fc = cand.w.en[0].toLowerCase();
      if (usedFirst.has(fc)) continue;
      usedFirst.add(fc);
      fakes.push(cand.w);
    }

    const gems = [
      { wordId: target.id, en: target.en, isCorrect: true, typedIdx: 0, wrongFlash: 0 },
      ...fakes.map((f) => ({ wordId: f.id, en: f.en, isCorrect: false, typedIdx: 0, wrongFlash: 0 })),
    ];
    for (let i = gems.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = gems[i]; gems[i] = gems[j]; gems[j] = tmp;
    }

    return {
      targetWordId: target.id,
      meaningVi: target.vi,
      correctEn: target.en,
      gems,
    };
  }
}

export default ArenaWordStore;

if (typeof window !== 'undefined') {
  window.ArenaWordStore = ArenaWordStore;
  window.ENEMY_PROMPT_MODES = ENEMY_PROMPT_MODES;
  window.SAMPLE_100_WORDS = SAMPLE_100_WORDS;
  window.buildFloorTable = buildFloorTable;
  window.scrambleWord = scrambleWord;
}
