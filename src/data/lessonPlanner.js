/* ============================================================================
   BỘ XẾP BÀI 7 TỪ/BÀI THEO LUẬT "3 KHÔNG" (`src/data/lessonPlanner.js`)
   - Module lá (0 import).
   - Trong từng tầng của floorTable, xếp các bài (mặc định 7 từ/bài) sao cho:
     1) KHÔNG trùng chữ cái đầu trong cùng bài.
     2) KHÔNG trùng nghĩa Việt chính trong cùng bài (tránh đồng nghĩa gần).
     3) KHÔNG dồn quá 3 từ cùng loại từ (POS) trong cùng bài.
   - Đồng thời gán `rank` (1..N trong từng cấp CEFR), `floor` (1..49), `lesson`.
   ============================================================================ */

export function normalizePrimaryVi(vi) {
  const s = String(vi || '').trim().toLowerCase();
  if (!s) return '';
  return s
    .split(/[;,(\/]/)[0]
    .replace(/[!?.:"'“”‘’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePosKey(pos) {
  const s = String(pos || '').trim().toLowerCase();
  if (!s) return 'other';
  if (s.includes('danh')) return 'noun';
  if (s.includes('động') && !s.includes('trạng')) return 'verb';
  if (s.includes('tính')) return 'adj';
  if (s.includes('trạng')) return 'adv';
  if (s.includes('giới')) return 'prep';
  if (s.includes('đại')) return 'pron';
  if (s.includes('liên')) return 'conj';
  if (s.includes('mạo') || s.includes('từ hạn định')) return 'det';
  return s.split(/[;,\/]/)[0].trim() || 'other';
}

function getFirstChar(en) {
  const s = String(en || '').trim().toLowerCase();
  return s ? s[0] : '';
}

function canPlace(group, word, strictLevel) {
  const ch = getFirstChar(word.en);
  const viKey = normalizePrimaryVi(word.vi || word.viFull);
  const posKey = normalizePosKey(word.pos);

  let posCount = 0;
  for (let i = 0; i < group.length; i++) {
    const item = group[i];
    if (strictLevel >= 1 && ch && getFirstChar(item.en) === ch) return false;
    if (strictLevel >= 2 && viKey && normalizePrimaryVi(item.vi || item.viFull) === viKey) return false;
    if (strictLevel >= 3 && normalizePosKey(item.pos) === posKey) {
      posCount += 1;
      if (posCount >= 3) return false;
    }
  }
  return true;
}

function packFloorWords(floorWords, perLesson) {
  const n = Math.max(4, Math.floor(Number(perLesson) || 7));
  const remaining = floorWords.slice();
  const groups = [];

  while (remaining.length > 0) {
    const targetSize = Math.min(n, remaining.length);
    const group = [];

    for (let slot = 0; slot < targetSize; slot++) {
      let pickIdx = -1;
      // Ưu tiên: 3 = đủ 3 luật -> 2 = nới POS -> 1 = nới nghĩa -> 0 = bắt buộc lấy phần dư
      for (const strict of [3, 2, 1, 0]) {
        for (let i = 0; i < remaining.length; i++) {
          if (canPlace(group, remaining[i], strict)) {
            pickIdx = i;
            break;
          }
        }
        if (pickIdx >= 0) break;
      }
      if (pickIdx < 0) pickIdx = 0;
      group.push(remaining.splice(pickIdx, 1)[0]);
    }

    groups.push(group);
  }

  return groups;
}

function interleaveByFirstChar(cefrWords) {
  // Phân bổ tỷ lệ đều theo chữ cái đầu trên toàn cấp CEFR (định sẵn, không ngẫu nhiên)
  // vì các CSV nguồn A1/A2/B1/C2 xếp A→Z và mỗi chữ phổ biến (s, c, p...) chiếm ~10–12%.
  const buckets = new Map();
  for (let i = 0; i < cefrWords.length; i++) {
    const w = cefrWords[i];
    const ch = getFirstChar(w.en) || '_';
    if (!buckets.has(ch)) buckets.set(ch, []);
    buckets.get(ch).push(w);
  }
  const scored = [];
  let charOrder = 0;
  const sortedKeys = Array.from(buckets.keys()).sort();
  for (const ch of sortedKeys) {
    const arr = buckets.get(ch);
    const len = arr.length;
    for (let k = 0; k < len; k++) {
      // Vị trí chuẩn hóa (0..1) trải đều từ đầu đến cuối cấp CEFR
      scored.push({ pos: (k + 0.5) / len, charOrder, idx: k, word: arr[k] });
    }
    charOrder += 1;
  }
  scored.sort((a, b) => a.pos - b.pos || a.charOrder - b.charOrder || a.idx - b.idx);
  return scored.map((item) => item.word);
}

export function planLessonsForWords(words, floorTable, perLesson = 7) {
  const list = Array.isArray(words) ? words : [];
  const n = Math.max(4, Math.floor(Number(perLesson) || 7));

  if (list.length === 0) {
    return { words: [], totalLessons: 0, compliance: evaluateThreeNoCompliance([]) };
  }

  // Gom từ theo cấp CEFR, đan xen đều chữ cái đầu để mỗi tầng 100 từ đủ đa dạng a–z, rồi gán `rank` 1..N
  const byCefr = new Map();
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (!w) continue;
    const cefr = String(w.cefr || 'A1').toUpperCase().trim();
    if (!byCefr.has(cefr)) byCefr.set(cefr, []);
    byCefr.get(cefr).push(w);
  }
  for (const [cefr, arr] of byCefr.entries()) {
    const balanced = interleaveByFirstChar(arr);
    for (let i = 0; i < balanced.length; i++) {
      balanced[i].rank = i + 1;
    }
    byCefr.set(cefr, balanced);
  }

  const assigned = [];
  let lessonCursor = 1;
  const usedIds = new Set();

  if (Array.isArray(floorTable) && floorTable.length > 0) {
    for (let fi = 0; fi < floorTable.length; fi++) {
      const row = floorTable[fi];
      const cefr = String(row.cefr || 'A1').toUpperCase().trim();
      const cefrWords = byCefr.get(cefr) || [];
      const start = Math.max(0, Number(row.wordStartIndex) || 0);
      const end = Math.min(cefrWords.length - 1, Number(row.wordEndIndex));
      if (cefrWords.length === 0 || end < start) continue;

      const slice = cefrWords.slice(start, end + 1).filter((w) => {
        const key = w.id || w.en;
        if (usedIds.has(key)) return false;
        usedIds.add(key);
        return true;
      });
      if (slice.length === 0) continue;

      const groups = packFloorWords(slice, n);
      for (const grp of groups) {
        for (const w of grp) {
          w.floor = row.globalFloor;
          w.lesson = lessonCursor;
          assigned.push(w);
        }
        lessonCursor += 1;
      }
    }
  }

  // Phần từ còn sót (nếu có) vẫn được xếp bài sạch để không mất từ nào
  const leftovers = [];
  for (const w of list) {
    const key = w.id || w.en;
    if (!usedIds.has(key)) {
      usedIds.add(key);
      leftovers.push(w);
    }
  }
  if (leftovers.length > 0) {
    const groups = packFloorWords(leftovers, n);
    for (const grp of groups) {
      for (const w of grp) {
        if (!w.floor) w.floor = 1;
        w.lesson = lessonCursor;
        assigned.push(w);
      }
      lessonCursor += 1;
    }
  }

  return {
    words: assigned,
    totalLessons: Math.max(0, lessonCursor - 1),
    compliance: evaluateThreeNoCompliance(assigned),
  };
}

export function evaluateThreeNoCompliance(words) {
  const byLesson = new Map();
  for (const w of words || []) {
    if (!w) continue;
    const ls = Number(w.lesson) || 1;
    if (!byLesson.has(ls)) byLesson.set(ls, []);
    byLesson.get(ls).push(w);
  }

  let dupFirstCharLessons = 0;
  let dupMeaningLessons = 0;
  let posOverflowLessons = 0;
  const totalLessons = byLesson.size;

  for (const [, grp] of byLesson.entries()) {
    const chars = new Set();
    const meanings = new Set();
    const posCounts = new Map();
    let hasDupChar = false;
    let hasDupVi = false;
    let hasPosOverflow = false;

    for (const w of grp) {
      const ch = getFirstChar(w.en);
      if (ch) {
        if (chars.has(ch)) hasDupChar = true;
        chars.add(ch);
      }
      const mk = normalizePrimaryVi(w.vi || w.viFull);
      if (mk) {
        if (meanings.has(mk)) hasDupVi = true;
        meanings.add(mk);
      }
      const pk = normalizePosKey(w.pos);
      const next = (posCounts.get(pk) || 0) + 1;
      posCounts.set(pk, next);
      if (next > 3) hasPosOverflow = true;
    }

    if (hasDupChar) dupFirstCharLessons += 1;
    if (hasDupVi) dupMeaningLessons += 1;
    if (hasPosOverflow) posOverflowLessons += 1;
  }

  return {
    totalLessons,
    dupFirstCharLessons,
    dupMeaningLessons,
    posOverflowLessons,
  };
}

if (typeof window !== 'undefined') {
  window.ArenaLessonPlanner = {
    normalizePrimaryVi,
    normalizePosKey,
    planLessonsForWords,
    evaluateThreeNoCompliance,
  };
}

export default {
  normalizePrimaryVi,
  normalizePosKey,
  planLessonsForWords,
  evaluateThreeNoCompliance,
};
