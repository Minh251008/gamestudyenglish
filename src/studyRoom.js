/* ============================================================================
   PHÒNG HỌC CHUẨN THE FORUM (`src/studyRoom.js`)
   2 giai đoạn học sâu + Đồng hồ thời gian học + Ôn nhanh 4 mức:
   - ĐỒNG HỒ THỜI GIAN HỌC THỰC TẾ:
       + Đếm thời gian học từng giây xuyên suốt Học Thẻ / Bài Tập / Ôn Nhanh
       + Lưu tích lũy thời gian học theo ngày và tổng thời gian vào wordStore
   - GIAI ĐOẠN 1 — HỌC THẺ CHỦ ĐỘNG (10 từ/bài):
       + Đổi chiều mặt trước: Anh | Việt
       + Mặt sau: gõ chủ động từ tiếng Anh (event.code chống Unikey), che mờ ví dụ
         & khóa âm thanh cho tới khi trả lời, gợi ý từng chữ tăng dần (`Gợi ý` -> `Thêm một chữ`)
       + Khóa chặt `1 · ↺ Cần ôn` (đẩy về cuối hàng đợi) & `2 · ✓ Đã nhớ` -> đủ 10/10 mở Giai đoạn 2
   - GIAI ĐOẠN 2 — BÀI TẬP 3 CẤP CHUẨN THE FORUM (TRỘN NGẪU NHIÊN 8 DẠNG + ĐẾM NGƯỢC TỪNG CÂU):
       + ⭐ Cấp Dễ (16 câu, đạt >= 75%, 35–60s/câu): Đúng/Sai, Trắc nghiệm Anh-Việt & Việt-Anh,
         Trắc nghiệm điền câu, Nghe phát âm, Ghép đôi 4 cặp (không tính giờ), Điền câu (có gạt Gợi ý nghĩa)
       + ⭐⭐ Cấp Vừa (16 câu, đạt >= 80%, 25–45s/câu): Trộn đủ cả 8 dạng + 2 bảng Ghép đôi + Gõ từ dịch nghĩa
       + ⭐⭐⭐ Cấp Khó (10 câu, chuẩn 100%, 20–30s/câu): Phần lớn Tự gõ KHÔNG gợi ý nghĩa + Ghép đôi +
         Trắc nghiệm tốc độ — sai 1 câu hoặc hết giờ hiện GIẢI THÍCH đỏ & nút `Ôn lại thẻ học →` dừng ngay!
       + Phản hồi tức thì kèm hộp `GIẢI THÍCH` + nút `Câu tiếp theo →` (Enter), tổng kết `Xem lại câu sai`!
   - ÔN NHANH 4 MỨC: 1 Chưa nhớ (10 phút) · 2 Khó (6 giờ) · 3 Nhớ (1 ngày) · 4 Dễ (3 ngày)
   ============================================================================ */
(function (global) {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D'];

  const MODE_LABELS = {
    tf: 'Đúng hay sai?',
    mcq_en_vi: 'Trắc nghiệm · Anh → Việt',
    mcq_vi_en: 'Trắc nghiệm · Việt → Anh',
    mcq_cloze: 'Trắc nghiệm điền câu',
    listen_mcq: '🔊 Nghe phát âm',
    listen_type: '🎧 Nghe viết',
    match: 'Ghép đôi 4 cặp',
    cloze: 'Điền từ vào câu',
    write_en: 'Gõ từ tiếng Anh',
  };

  const TIER_META = {
    1: {
      num: 1,
      name: 'Cấp Dễ',
      roman: 'I',
      stars: '★☆☆',
      starsSolid: '⭐',
      summary: '16 câu trộn 8 dạng: Đúng/Sai, Trắc nghiệm 2 chiều, Điền câu trắc nghiệm, Nghe chọn, Nghe viết (3 lượt nghe), Ghép đôi & Điền câu tự gõ.',
      goal: 'Đạt từ 75% (12/16) để nhận 1★ và mở khóa 10 từ mang vào Leo Tầng · 30–60s/câu',
    },
    2: {
      num: 2,
      name: 'Cấp Vừa',
      roman: 'II',
      stars: '★★☆',
      starsSolid: '⭐⭐',
      summary: '18 câu trộn đủ cả 9 dạng (2 bảng Ghép đôi 4 cặp, Nghe viết 2 lượt nghe, Điền câu & Gõ từ dịch nghĩa).',
      goal: 'Đạt từ 80% (15/18) để nhận 2★ · Thời gian siết chặt hơn (20–45s/câu)',
    },
    3: {
      num: 3,
      name: 'Cấp Khó',
      roman: 'III',
      stars: '★★★',
      starsSolid: '⭐⭐⭐',
      summary: '12 câu tốc độ cao: Nghe viết (1 lượt nghe, 20s), Điền câu KHÔNG gợi ý, Gõ từ dịch nghĩa, Ghép đôi & Trắc nghiệm 20s.',
      goal: 'Chuẩn 100% — sai 1 câu hoặc hết giờ sẽ dừng ngay để ôn lại thẻ! Nhận 3★',
    },
  };

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function formatMMSS(totalSec) {
    const s = Math.max(0, Math.floor(totalSec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function highlightWordInSentence(sentence, wordEn) {
    const s = String(sentence || '');
    if (!s || !wordEn) return esc(s);
    const escaped = wordEn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('(\\b' + escaped + '\\b)', 'gi');
    return esc(s).replace(re, '<mark class="ff-mark">$1</mark>');
  }

  function formatHintPattern(en, revealCount) {
    const chars = [];
    for (let i = 0; i < en.length; i++) {
      chars.push(i < revealCount ? en[i] : '•');
    }
    return chars.join(' ');
  }

  // Trộn ngẫu nhiên các dạng câu hỏi, tránh 2 câu Ghép đôi nằm sát nhau và hạn chế lặp dạng liên tiếp
  function mixModes(modes) {
    let best = shuffle(modes);
    for (let attempt = 0; attempt < 24; attempt++) {
      const cand = shuffle(modes);
      let penalty = 0;
      for (let i = 1; i < cand.length; i++) {
        if (cand[i] === 'match' && cand[i - 1] === 'match') penalty += 100;
        if (cand[i] === cand[i - 1]) penalty += 3;
      }
      if (penalty === 0) return cand;
      if (attempt === 0 || penalty < best._pen) {
        best = cand;
        best._pen = penalty;
      }
    }
    return best;
  }

  class ArenaStudyRoom {
    constructor(opts) {
      this.hostEl = opts.hostEl;
      this.wordStore = opts.wordStore;
      this.audio = opts.audio;
      this.cfg = (opts.wordStore && opts.wordStore.cfg) || global.ArenaConfig || {};
      this.onFinishToCombat = opts.onFinishToCombat;
      this.onCloseToHome = opts.onCloseToHome;
      this.onStartPractice = opts.onStartPractice;

      this.open = false;
      this.mode = 'lesson';        // 'lesson' | 'review'
      this.view = 'flashcards';    // 'flashcards' | 'exercise_select' | 'exercise' | 'exercise_result' | 'review_done'
      this.lessonNum = 1;
      this.words = [];

      // Đồng hồ thời gian học thực tế (đếm giây trong phiên & lưu tích lũy)
      this.sessionStudySec = 0;
      this.unsavedStudySec = 0;
      this.studyClockId = null;

      // Trạng thái Học Thẻ & Ôn Nhanh
      this.direction = 'en';       // 'en' | 'vi'
      this.queue = [];
      this.masteredIds = new Set();
      this.cardState = null;
      this.bannerMsg = '';

      // Trạng thái Bài Tập 3 Cấp
      this.tierNum = 1;
      this.exQuestions = [];
      this.exIdx = 0;
      this.exCorrect = 0;
      this.exMistakes = {};
      this.exWrongLog = [];        // Danh sách câu sai chi tiết cho "Xem lại X câu sai"
      this.exState = null;
      this.exResult = null;
      this.exElapsedSec = 0;
      this.qTimeLeft = 0;
      this.qTimerId = null;

      this._onKeyDown = this._handleKeyDown.bind(this);
      global.addEventListener('keydown', this._onKeyDown);
    }

    _getTierCfg(tierNum) {
      const tMap = (this.cfg && this.cfg.exerciseTiers) || {};
      const defaults = {
        1: { count: 16, passPct: 75, strict: false, allowMeaningHint: true, listenReplays: 3, timers: { tf: 35, mcq: 45, mcq_cloze: 45, listen_mcq: 45, listen_type: 30, cloze: 60, write_en: 60, match: 0 } },
        2: { count: 18, passPct: 80, strict: false, allowMeaningHint: true, listenReplays: 2, timers: { tf: 25, mcq: 30, mcq_cloze: 30, listen_mcq: 30, listen_type: 20, cloze: 45, write_en: 45, match: 0 } },
        3: { count: 12, passPct: 100, strict: true, allowMeaningHint: false, listenReplays: 1, timers: { tf: 15, mcq: 20, mcq_cloze: 20, listen_mcq: 20, listen_type: 20, cloze: 30, write_en: 30, match: 0 } },
      };
      return Object.assign({}, TIER_META[tierNum], defaults[tierNum], tMap[tierNum] || {});
    }

    _startStudyClock() {
      this._stopStudyClock(false);
      this.studyClockId = setInterval(() => {
        if (!this.open) return;
        this.sessionStudySec += 1;
        this.unsavedStudySec += 1;
        if (this.view === 'exercise' && this.exState && !this.exState.locked) {
          this.exElapsedSec += 1;
        }
        const clk = this.hostEl.querySelector('#ff-study-clock');
        if (clk) clk.textContent = `🕒 ${formatMMSS(this.sessionStudySec)}`;
        if (this.unsavedStudySec >= 10) {
          this.wordStore.addStudySeconds(this.unsavedStudySec);
          this.unsavedStudySec = 0;
        }
      }, 1000);
    }

    _stopStudyClock(flush) {
      if (this.studyClockId) {
        clearInterval(this.studyClockId);
        this.studyClockId = null;
      }
      if (flush && this.unsavedStudySec > 0) {
        this.wordStore.addStudySeconds(this.unsavedStudySec);
        this.unsavedStudySec = 0;
      }
    }

    _clearQuestionTimer() {
      if (this.qTimerId) {
        clearInterval(this.qTimerId);
        this.qTimerId = null;
      }
    }

    _startQuestionTimer(seconds) {
      this._clearQuestionTimer();
      this.qTimeLeft = seconds || 0;
      if (this.qTimeLeft <= 0) return;
      this.qTimerId = setInterval(() => {
        if (!this.open || this.view !== 'exercise' || !this.exState || this.exState.locked) {
          this._clearQuestionTimer();
          return;
        }
        this.qTimeLeft = Math.max(0, this.qTimeLeft - 1);
        const badge = this.hostEl.querySelector('#ex-q-timer');
        if (badge) {
          badge.textContent = `⏱ ${formatMMSS(this.qTimeLeft)}`;
          badge.classList.toggle('urgent', this.qTimeLeft <= 10);
        }
        if (this.qTimeLeft <= 0) {
          this._clearQuestionTimer();
          this._handleQuestionTimeout();
        }
      }, 1000);
    }

    startLesson(lessonNum) {
      this.audio.unlock();
      this._clearQuestionTimer();
      this.mode = 'lesson';
      this.lessonNum = lessonNum || this.wordStore.getNextLessonNumber();
      this.words = this.wordStore.getLessonWords(this.lessonNum);
      if (this.words.length === 0) return;

      this.open = true;
      this.sessionStudySec = 0;
      this.unsavedStudySec = 0;
      this.bannerMsg = '';
      this.exResult = null;
      this._startStudyClock();

      if (this.wordStore.isFlashcardsDone(this.lessonNum)) {
        this.masteredIds = new Set(this.words.map((w) => w.id));
        this.queue = [];
        this.view = 'exercise_select';
      } else {
        this._initFlashcards(false);
      }

      this._render();
      this.hostEl.classList.remove('hidden');
      if (this.view === 'flashcards' && this.direction === 'en' && this.queue[0]) {
        this.audio.speakWord(this.queue[0].en);
      }
    }

    startQuickReview(words) {
      this.audio.unlock();
      this._clearQuestionTimer();
      if (!words || words.length === 0) return;

      this.mode = 'review';
      this.words = words.slice();
      this.open = true;
      this.sessionStudySec = 0;
      this.unsavedStudySec = 0;
      this.bannerMsg = '';
      this.view = 'flashcards';
      this.queue = shuffle(this.words);
      this.masteredIds = new Set();
      this._startStudyClock();
      this._resetCardState(true);
      this._render();
      this.hostEl.classList.remove('hidden');
    }

    close() {
      this.open = false;
      this._clearQuestionTimer();
      this._stopStudyClock(true);
      this.audio.tts.stop();
      this.hostEl.classList.add('hidden');
      this.hostEl.innerHTML = '';
    }

    // =========================================================================
    // GIAI ĐOẠN 1: HỌC THẺ CHỦ ĐỘNG (FLASHCARDS KIỂU THE FORUM)
    // =========================================================================
    _initFlashcards(shuffled) {
      this._clearQuestionTimer();
      this.view = 'flashcards';
      this.queue = shuffled ? shuffle(this.words) : this.words.slice();
      this.masteredIds = new Set();
      this._resetCardState(this.direction === 'vi');
    }

    _resetCardState(startOnRecall) {
      this.cardState = {
        face: startOnRecall ? 'back' : 'front',
        typedBuf: '',
        hintCount: 0,
        usedHint: false,
        hadMistake: false,
        answered: false,
        revealed: false,
        wrongShake: false,
        feedback: '',
      };
    }

    _flipToRecall() {
      if (!this.cardState) return;
      this.cardState.face = 'back';
      this.cardState.wrongShake = false;
      this.cardState.feedback = '';
      this._render();
    }

    _retryCardTyping() {
      if (!this.cardState) return;
      this.cardState.typedBuf = '';
      this.cardState.answered = false;
      this.cardState.revealed = false;
      this.cardState.wrongShake = false;
      this.cardState.feedback = 'Hãy tự gõ lại từ tiếng Anh để chắc chắn bạn đã thuộc!';
      this._render();
    }

    _triggerCardHint() {
      const cur = this.queue[0];
      const cs = this.cardState;
      if (!cur || !cs || cs.answered || cs.revealed) return;
      cs.usedHint = true;
      cs.hintCount = Math.min(Math.max(1, cur.en.length - 1), cs.hintCount + 1);
      cs.wrongShake = false;
      cs.feedback = '';
      this.audio.playHintChime();
      this._render();
    }

    _revealCardAnswer() {
      const cur = this.queue[0];
      const cs = this.cardState;
      if (!cur || !cs || cs.answered || cs.revealed) return;
      cs.revealed = true;
      cs.wrongShake = false;
      cs.feedback = '';
      this.audio.playHintChime();
      this.audio.speakWord(cur.en);
      this._render();
    }

    _submitCardTyping() {
      const cur = this.queue[0];
      const cs = this.cardState;
      if (!cur || !cs || cs.answered || cs.revealed) return;
      const attempt = cs.typedBuf.trim().toLowerCase();
      if (!attempt) return;

      if (attempt === cur.en) {
        cs.answered = true;
        cs.wrongShake = false;
        cs.feedback = '';
        this.audio.playWordFinisher(true);
        this.audio.speakWord(cur.en);
        this._render();
      } else {
        cs.hadMistake = true;
        cs.wrongShake = true;
        cs.feedback = 'Chưa đúng — hãy thử gõ lại hoặc bấm Gợi ý!';
        this.audio.playWrongKey();
        this._render();
      }
    }

    _rateFlashcardLesson(known) {
      const cur = this.queue[0];
      const cs = this.cardState;
      if (!cur || !cs || (!cs.answered && !cs.revealed)) return;
      if (known && cs.revealed && !cs.answered) return;

      const card = this.queue.shift();
      if (known) {
        this.masteredIds.add(card.id);
        this.audio.playCardPick();
      } else {
        this.queue.push(card);
        this.audio.playHintChime();
      }

      if (this.queue.length === 0) {
        this.wordStore.markFlashcardsDone(this.lessonNum);
        this.wordStore.addStudySeconds(this.unsavedStudySec);
        this.unsavedStudySec = 0;
        this.audio.playChestReward();
        this.bannerMsg = `🎉 Đã nhớ trọn ${this.words.length}/${this.words.length} thẻ Bài ${this.lessonNum}! Chọn Bài Tập để mở khóa mang từ vào Leo Tầng.`;
        this.view = 'exercise_select';
        this._render();
        return;
      }

      this._resetCardState(this.direction === 'vi');
      this._render();
      if (this.direction === 'en' && this.queue[0]) {
        this.audio.speakWord(this.queue[0].en);
      }
    }

    _rateQuickReviewCard(rating) {
      const cur = this.queue[0];
      const cs = this.cardState;
      if (!cur || !cs || (!cs.answered && !cs.revealed)) return;

      const card = this.queue.shift();
      this.wordStore.rateWordReview(card.id, rating);

      if (rating === 'again') {
        this.queue.push(card);
        this.audio.playWrongKey();
      } else {
        this.masteredIds.add(card.id);
        this.audio.playCardPick();
      }

      if (this.queue.length === 0) {
        this.wordStore.addStudySeconds(this.unsavedStudySec);
        this.unsavedStudySec = 0;
        this.audio.playChestReward();
        this.view = 'review_done';
        this._render();
        return;
      }

      this._resetCardState(true);
      this._render();
    }

    // =========================================================================
    // GIAI ĐOẠN 2: BÀI TẬP 3 CẤP TRỘN ĐA DẠNG CHUẨN THE FORUM (16 / 16 / 10 CÂU)
    // =========================================================================
    _startExerciseTier(tierNum) {
      this._clearQuestionTimer();
      this.tierNum = tierNum;
      this.exQuestions = this._buildTierQuestions(tierNum);
      this.exIdx = 0;
      this.exCorrect = 0;
      this.exMistakes = {};
      this.exWrongLog = [];
      this.exElapsedSec = 0;
      this.exResult = null;
      this.bannerMsg = '';
      this.view = 'exercise';
      this._prepareExerciseQuestion();
      this._render();
    }

    _buildTierQuestions(tierNum) {
      const tCfg = this._getTierCfg(tierNum);
      const timers = tCfg.timers;

      // Danh sách dạng trộn ngẫu nhiên theo đúng chuẩn The Forum!
      let rawModes;
      if (tierNum === 1) {
        // Dễ — 16 câu trộn 8 dạng
        rawModes = [
          'tf', 'tf', 'tf',
          'mcq_en_vi', 'mcq_en_vi', 'mcq_en_vi',
          'mcq_vi_en', 'mcq_vi_en',
          'mcq_cloze', 'mcq_cloze',
          'listen_mcq', 'listen_mcq',
          'listen_type',
          'match',
          'cloze', 'cloze',
        ];
      } else if (tierNum === 2) {
        // Vừa — 18 câu trộn đủ cả 9 dạng
        rawModes = [
          'tf', 'tf',
          'mcq_en_vi', 'mcq_en_vi',
          'mcq_vi_en', 'mcq_vi_en',
          'mcq_cloze', 'mcq_cloze',
          'listen_mcq', 'listen_mcq',
          'listen_type', 'listen_type',
          'match', 'match',
          'cloze', 'cloze',
          'write_en', 'write_en',
        ];
      } else {
        // Khó — 12 câu tốc độ cao, nặng tự gõ KHÔNG gợi ý, nghe viết & ghép đôi
        rawModes = [
          'mcq_en_vi',
          'mcq_cloze',
          'listen_type', 'listen_type',
          'match', 'match',
          'cloze', 'cloze', 'cloze',
          'write_en', 'write_en', 'write_en',
        ];
      }

      const modes = mixModes(rawModes);

      // Rải đều toàn bộ 10 từ của bài qua các câu hỏi (mỗi từ xuất hiện ít nhất 1 lần trước khi lặp ở dạng khác!)
      const wordDeck = shuffle(this.words).concat(shuffle(this.words));
      let deckPtr = 0;
      const nextWord = () => wordDeck[deckPtr++ % wordDeck.length];

      const getDistractors = (word, count) => {
        const sameLesson = this.words.filter((o) => o.id !== word.id && o.vi !== word.vi);
        const pool = sameLesson.length >= count
          ? sameLesson
          : this.wordStore.words.filter((o) => o.id !== word.id && o.vi !== word.vi);
        return shuffle(pool).slice(0, count);
      };

      const buildOne = (mode) => {
        if (mode === 'match') {
          const group = shuffle(this.words).slice(0, 4);
          return {
            type: 'match',
            modeLabel: MODE_LABELS.match,
            timerSec: timers.match || 0,
            words: group,
            left: shuffle(group.map((w) => ({ id: w.id, en: w.en, word: w }))),
            right: shuffle(group.map((w) => ({ id: w.id, vi: w.vi, word: w }))),
            correctSummary: 'Ghép đúng cả 4 cặp',
            explanation: group.map((w) => `“${w.en}” = ${w.vi}`).join(' · '),
          };
        }

        const w = nextWord();
        const baseExpl = `“${w.en}” (${w.pos}) = ${w.viFull || w.vi}.${w.sentenceEn ? ` Ví dụ: ${w.sentenceEn}` : ''}`;

        if (mode === 'tf') {
          const isTrue = Math.random() < 0.5;
          const fake = getDistractors(w, 1)[0];
          const shownVi = isTrue || !fake ? w.vi : fake.vi;
          return {
            type: 'tf',
            modeLabel: MODE_LABELS.tf,
            timerSec: timers.tf || 35,
            word: w,
            shownVi,
            isTrue: shownVi === w.vi,
            promptText: `“${w.en}” có nghĩa là “${shownVi}”. Đúng hay sai?`,
            correctText: shownVi === w.vi ? 'Đúng' : `Sai (nghĩa đúng: ${w.vi})`,
            explanation: baseExpl,
          };
        }

        if (mode === 'mcq_en_vi') {
          const dists = getDistractors(w, 3);
          const choices = shuffle([
            { label: w.vi, isCorrect: true },
            ...dists.map((d) => ({ label: d.vi, isCorrect: false })),
          ]);
          return {
            type: 'mcq_en_vi',
            modeLabel: MODE_LABELS.mcq_en_vi,
            timerSec: timers.mcq || 45,
            word: w,
            choices,
            promptText: `“${w.en}” có nghĩa là gì?`,
            correctText: w.vi,
            explanation: baseExpl,
          };
        }

        if (mode === 'mcq_vi_en') {
          const dists = getDistractors(w, 3);
          const choices = shuffle([
            { label: w.en, isCorrect: true },
            ...dists.map((d) => ({ label: d.en, isCorrect: false })),
          ]);
          return {
            type: 'mcq_vi_en',
            modeLabel: MODE_LABELS.mcq_vi_en,
            timerSec: timers.mcq || 45,
            word: w,
            choices,
            promptText: `Mục từ nào tương ứng với “${w.vi}”?`,
            correctText: w.en,
            explanation: baseExpl,
          };
        }

        if (mode === 'mcq_cloze') {
          const dists = getDistractors(w, 3);
          const cloze = this.wordStore.makeClozeSentence(w);
          const choices = shuffle([
            { label: w.en, isCorrect: true },
            ...dists.map((d) => ({ label: d.en, isCorrect: false })),
          ]);
          return {
            type: 'mcq_cloze',
            modeLabel: MODE_LABELS.mcq_cloze,
            timerSec: timers.mcq_cloze || 45,
            word: w,
            clozeText: cloze.clozeText,
            choices,
            promptText: `Chọn từ mang ý “${w.vi}” để hoàn thành câu:`,
            correctText: w.en,
            explanation: baseExpl,
          };
        }

        if (mode === 'listen_mcq') {
          const dists = getDistractors(w, 3);
          const choices = shuffle([
            { label: `${w.en} — ${w.vi}`, isCorrect: true },
            ...dists.map((d) => ({ label: `${d.en} — ${d.vi}`, isCorrect: false })),
          ]);
          return {
            type: 'listen_mcq',
            modeLabel: MODE_LABELS.listen_mcq,
            timerSec: timers.listen_mcq || 45,
            word: w,
            choices,
            promptText: 'Nghe phát âm tiếng Anh và chọn đúng từ bạn nghe được:',
            correctText: `${w.en} (${w.vi})`,
            explanation: baseExpl,
          };
        }

        if (mode === 'listen_type') {
          return {
            type: 'listen_type',
            modeLabel: MODE_LABELS.listen_type,
            timerSec: timers.listen_type || 20,
            maxReplays: tCfg.listenReplays != null ? tCfg.listenReplays : 2,
            word: w,
            promptText: 'Nghe phát âm tiếng Anh và gõ lại đúng từ bạn nghe được',
            correctText: `${w.en} (${w.vi})`,
            explanation: baseExpl,
          };
        }

        if (mode === 'cloze') {
          const cloze = this.wordStore.makeClozeSentence(w);
          return {
            type: 'cloze',
            modeLabel: MODE_LABELS.cloze,
            timerSec: timers.cloze || 60,
            word: w,
            clozeText: cloze.clozeText,
            allowHintToggle: Boolean(tCfg.allowMeaningHint),
            promptText: `Điền từ còn thiếu: ${cloze.clozeText}`,
            correctText: w.en,
            explanation: baseExpl,
          };
        }

        // 'write_en' — KHÔNG tự phát âm lộ đáp án trước khi trả lời!
        return {
          type: 'write_en',
          modeLabel: MODE_LABELS.write_en,
          timerSec: timers.write_en || 45,
          word: w,
          allowAudio: false,
          allowLenHint: tierNum < 3,
          promptText: `Gõ từ tiếng Anh có nghĩa là “${w.vi}”`,
          correctText: w.en,
          explanation: baseExpl,
        };
      };

      return modes.map(buildOne);
    }

    _prepareExerciseQuestion() {
      this._clearQuestionTimer();
      const q = this.exQuestions[this.exIdx];
      if (!q) return;
      const tCfg = this._getTierCfg(this.tierNum);

      this.exState = {
        locked: false,
        picked: -1,
        wasCorrect: null,
        timedOut: false,
        hardFailed: false,
        typedBuf: '',
        wrongShake: false,
        showMeaningHint: Boolean(tCfg.allowMeaningHint),
        replaysLeft: q.maxReplays != null ? q.maxReplays : 99,
        // Ghép đôi 4 cặp kiểu lồng nghĩa chuẩn The Forum
        selectedLeftId: null,
        matchPairs: {}, // { [leftWordId]: rightWordId }
      };

      this._startQuestionTimer(q.timerSec || 0);

      // Chỉ tự phát âm ở các dạng KHÔNG lộ đáp án (không tự đọc ở write_en!)
      if ((q.type === 'listen_mcq' || q.type === 'listen_type' || q.type === 'tf' || q.type === 'mcq_en_vi') && q.word) {
        this.audio.speakWord(q.word.en);
      }
    }

    _recordExMistake(word, userAnswerText, question) {
      if (word) {
        this.exMistakes[word.id] = (this.exMistakes[word.id] || 0) + 1;
      }
      this.exWrongLog.push({
        num: this.exIdx + 1,
        modeLabel: question.modeLabel,
        prompt: question.promptText || (question.type === 'match' ? 'Ghép đôi 4 cặp từ' : ''),
        userAnswer: userAnswerText || '(Chưa trả lời)',
        correctText: question.correctText || question.correctSummary || '',
        explanation: question.explanation || '',
        word: word || (question.words && question.words[0]) || null,
      });
    }

    _finalizeQuestionResult(isCorrect, userAnswerText, primaryWord, timedOut) {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      const tCfg = this._getTierCfg(this.tierNum);
      if (!q || !es || es.locked) return;

      this._clearQuestionTimer();
      es.locked = true;
      es.wasCorrect = isCorrect;
      es.timedOut = Boolean(timedOut);

      if (isCorrect) {
        this.exCorrect += 1;
        this.audio.playWordFinisher(true);
      } else {
        es.wrongShake = true;
        this.audio.playWrongKey();
        this._recordExMistake(primaryWord || q.word, userAnswerText, q);
        if (tCfg.strict) {
          es.hardFailed = true;
        }
      }
      if (q.word) this.audio.speakWord(q.word.en);
      this._render();
    }

    _handleQuestionTimeout() {
      const q = this.exQuestions[this.exIdx];
      if (!q || !this.exState || this.exState.locked) return;
      this._finalizeQuestionResult(false, '(Hết giờ)', q.word, true);
    }

    _answerChoice(idx) {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      if (!q || !es || es.locked) return;

      if (q.type === 'tf') {
        if (idx !== 0 && idx !== 1) return;
        es.picked = idx;
        const ok = (idx === 0) === q.isTrue;
        this._finalizeQuestionResult(ok, idx === 0 ? 'Đúng' : 'Sai', q.word, false);
        return;
      }

      if (q.choices && q.choices[idx]) {
        const ch = q.choices[idx];
        es.picked = idx;
        this._finalizeQuestionResult(Boolean(ch.isCorrect), ch.label, q.word, false);
      }
    }

    _submitExTyping() {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      if (!q || !es || es.locked) return;
      if (q.type !== 'cloze' && q.type !== 'write_en' && q.type !== 'listen_type') return;

      const attempt = es.typedBuf.trim().toLowerCase();
      if (!attempt) return;
      const ok = attempt === q.word.en;
      this._finalizeQuestionResult(ok, attempt, q.word, false);
    }

    _replayExerciseAudio() {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      if (!q || !es || !q.word) return;
      if (q.type === 'listen_type' && !es.locked) {
        if (es.replaysLeft <= 0) return;
        es.replaysLeft -= 1;
        this.audio.speakWord(q.word.en);
        this._render();
        return;
      }
      if (q.type === 'listen_mcq' || q.type === 'tf' || q.type === 'mcq_en_vi' || es.locked) {
        this.audio.speakWord(q.word.en);
      }
    }

    // Ghép đôi 4 cặp chuẩn The Forum: bấm trái -> bấm phải (lồng nghĩa dưới mục từ), bấm lại trái để tháo, đủ 4 cặp mới bấm Kiểm tra!
    _clickMatchLeft(wordId) {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      if (!q || q.type !== 'match' || !es || es.locked) return;

      if (es.matchPairs[wordId]) {
        delete es.matchPairs[wordId];
        es.selectedLeftId = wordId;
      } else {
        es.selectedLeftId = es.selectedLeftId === wordId ? null : wordId;
      }
      const leftItem = q.left.find((x) => x.id === wordId);
      if (leftItem) this.audio.speakWord(leftItem.en);
      this._render();
    }

    _clickMatchRight(rightId) {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      if (!q || q.type !== 'match' || !es || es.locked) return;

      const usedRights = new Set(Object.values(es.matchPairs));
      if (usedRights.has(rightId)) return;

      const targetLeftId = es.selectedLeftId || (q.left.find((l) => !es.matchPairs[l.id]) || {}).id;
      if (!targetLeftId) return;

      es.matchPairs[targetLeftId] = rightId;
      es.selectedLeftId = null;
      this.audio.playKeyHit(Object.keys(es.matchPairs).length, 2);
      this._render();
    }

    _submitMatchCheck() {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      if (!q || q.type !== 'match' || !es || es.locked) return;
      if (Object.keys(es.matchPairs).length < q.left.length) return;

      let wrongWord = null;
      for (const item of q.left) {
        if (es.matchPairs[item.id] !== item.id) {
          wrongWord = item.word;
          break;
        }
      }
      const allRight = !wrongWord;
      this._finalizeQuestionResult(
        allRight,
        allRight ? 'Ghép đúng cả 4 cặp' : 'Có cặp ghép chưa đúng',
        wrongWord || q.words[0],
        false
      );
    }

    _proceedAfterQuestion() {
      const es = this.exState;
      if (!es || !es.locked) return;

      if (es.hardFailed) {
        const lastLog = this.exWrongLog[this.exWrongLog.length - 1];
        this._finishExercise(false, lastLog ? lastLog.word : null);
        return;
      }

      this.exIdx += 1;
      if (this.exIdx >= this.exQuestions.length) {
        const tCfg = this._getTierCfg(this.tierNum);
        const pct = Math.round((this.exCorrect / Math.max(1, this.exQuestions.length)) * 100);
        this._finishExercise(pct >= tCfg.passPct, null);
        return;
      }

      this._prepareExerciseQuestion();
      this._render();
    }

    _finishExercise(passed, instantFailedWord) {
      this._clearQuestionTimer();
      this.wordStore.addStudySeconds(this.unsavedStudySec);
      this.unsavedStudySec = 0;

      const total = this.exQuestions.length;
      const pct = Math.round((this.exCorrect / Math.max(1, total)) * 100);
      const tCfg = this._getTierCfg(this.tierNum);
      const ok = Boolean(passed && pct >= tCfg.passPct);

      this.wordStore.recordLessonAttempt(this.lessonNum, tCfg.name, pct);
      if (ok) {
        this.wordStore.completeLessonTier(this.lessonNum, this.tierNum, this.exMistakes);
        this.audio.playChestReward();
      } else {
        this.audio.playRoundEnd();
      }

      this.exResult = {
        passed: ok,
        tierNum: this.tierNum,
        correct: this.exCorrect,
        wrong: total - this.exCorrect,
        total,
        pct,
        elapsedSec: this.exElapsedSec,
        instantFail: Boolean(instantFailedWord),
        failedWord: instantFailedWord || null,
        failedQuestionNum: this.exIdx + 1,
        wrongLog: this.exWrongLog.slice(),
      };
      this.view = 'exercise_result';
      this._render();
    }

    // =========================================================================
    // XỬ LÝ PHÍM (`event.code` — CHỐNG UNIKEY 100%)
    // =========================================================================
    _handleKeyDown(e) {
      if (!this.open) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const code = e.code || '';

      if (code === 'Escape') {
        e.preventDefault();
        this.close();
        if (this.onCloseToHome) this.onCloseToHome();
        return;
      }

      if (this.view === 'flashcards') {
        this._handleFlashcardKey(e, code);
        return;
      }

      if (this.view === 'exercise') {
        this._handleExerciseKey(e, code);
        return;
      }

      if (this.view === 'exercise_result' || this.view === 'review_done') {
        if (code === 'Enter' && !e.repeat) {
          e.preventDefault();
          if (this.view === 'review_done' || (this.exResult && this.exResult.passed)) {
            this._launchCombatNow();
          } else if (this.exResult) {
            this._startExerciseTier(this.exResult.tierNum);
          }
        }
      }
    }

    _handleFlashcardKey(e, code) {
      const cur = this.queue[0];
      const cs = this.cardState;
      if (!cur || !cs) return;

      if (cs.face === 'front') {
        if ((code === 'Space' || code === 'Enter') && !e.repeat) {
          e.preventDefault();
          this._flipToRecall();
        } else if (code === 'Tab') {
          e.preventDefault();
          this.audio.speakWord(cur.en);
        }
        return;
      }

      if (!cs.answered && !cs.revealed) {
        if (code === 'Backspace') {
          e.preventDefault();
          if (cs.typedBuf.length > 0) {
            cs.typedBuf = cs.typedBuf.slice(0, -1);
            cs.wrongShake = false;
            this._render();
          }
          return;
        }
        if (code === 'Enter' && !e.repeat) {
          e.preventDefault();
          this._submitCardTyping();
          return;
        }
        if (code === 'Space') {
          e.preventDefault();
          return;
        }
        if (!e.repeat && code.length === 4 && code.startsWith('Key')) {
          e.preventDefault();
          e.stopPropagation();
          if (cs.typedBuf.length < 18) {
            cs.typedBuf += code.charAt(3).toLowerCase();
            cs.wrongShake = false;
            cs.feedback = '';
            this.audio.playKeyHit(cs.typedBuf.length - 1, 1);
            this._render();
          }
        }
        return;
      }

      if (code === 'Tab') {
        e.preventDefault();
        this.audio.speakWord(cur.en);
        return;
      }
      if (e.repeat) return;

      if (this.mode === 'review') {
        if (code === 'Digit1') { e.preventDefault(); this._rateQuickReviewCard('again'); }
        else if (code === 'Digit2') { e.preventDefault(); this._rateQuickReviewCard('hard'); }
        else if (code === 'Digit3') { e.preventDefault(); this._rateQuickReviewCard('good'); }
        else if (code === 'Digit4') { e.preventDefault(); this._rateQuickReviewCard('easy'); }
        return;
      }

      // Quy tắc The Forum: có gợi ý hoặc xem đáp án -> Enter mặc định sang "Cần ôn"; tự gõ sạch -> Enter sang "Đã nhớ"!
      if (code === 'Digit1') {
        e.preventDefault();
        this._rateFlashcardLesson(false);
      } else if (code === 'Digit2') {
        e.preventDefault();
        if (cs.answered) this._rateFlashcardLesson(true);
      } else if (code === 'Enter') {
        e.preventDefault();
        if (cs.answered && !cs.usedHint && !cs.hadMistake) this._rateFlashcardLesson(true);
        else this._rateFlashcardLesson(false);
      }
    }

    _handleExerciseKey(e, code) {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      if (!q || !es) return;

      if (code === 'Tab') {
        e.preventDefault();
        this._replayExerciseAudio();
        return;
      }

      if (es.locked) {
        if (code === 'Enter' && !e.repeat) {
          e.preventDefault();
          this._proceedAfterQuestion();
        }
        return;
      }

      if (q.type === 'tf' && !e.repeat) {
        if (code === 'Digit1' || code === 'KeyA') { e.preventDefault(); this._answerChoice(0); }
        else if (code === 'Digit2' || code === 'KeyB') { e.preventDefault(); this._answerChoice(1); }
        return;
      }

      if ((q.type === 'mcq_en_vi' || q.type === 'mcq_vi_en' || q.type === 'mcq_cloze' || q.type === 'listen_mcq') && !e.repeat) {
        const idxMap = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3 };
        if (code in idxMap) {
          e.preventDefault();
          this._answerChoice(idxMap[code]);
        }
        return;
      }

      if (q.type === 'match' && code === 'Enter' && !e.repeat) {
        if (Object.keys(es.matchPairs).length >= q.left.length) {
          e.preventDefault();
          this._submitMatchCheck();
        }
        return;
      }

      if (q.type === 'cloze' || q.type === 'write_en' || q.type === 'listen_type') {
        if (code === 'Backspace') {
          e.preventDefault();
          if (es.typedBuf.length > 0) {
            es.typedBuf = es.typedBuf.slice(0, -1);
            this._render();
          }
          return;
        }
        if (code === 'Enter' && !e.repeat) {
          e.preventDefault();
          this._submitExTyping();
          return;
        }
        if (code === 'Space') {
          e.preventDefault();
          return;
        }
        if (!e.repeat && code.length === 4 && code.startsWith('Key')) {
          e.preventDefault();
          e.stopPropagation();
          if (es.typedBuf.length < 18) {
            es.typedBuf += code.charAt(3).toLowerCase();
            this.audio.playKeyHit(es.typedBuf.length - 1, 1);
            this._render();
          }
        }
      }
    }

    _launchCombatNow() {
      this.close();
      if (this.onFinishToCombat) this.onFinishToCombat();
    }

    // =========================================================================
    // RENDER GIAO DIỆN PHÒNG HỌC
    // =========================================================================
    _renderHeaderAndTabs() {
      const clockPill = `<span id="ff-study-clock" class="ff-clock-pill" title="Thời gian học phiên hiện tại">🕒 ${formatMMSS(this.sessionStudySec)}</span>`;
      const sfxMuted = Boolean(this.audio && this.audio.sfxMuted);
      const bellBtn = `<button type="button" id="ff-sfx-toggle" class="sr-close-btn ff-bell-btn${sfxMuted ? ' muted' : ''}" title="${sfxMuted ? 'Bật âm báo đúng/sai' : 'Tắt âm báo đúng/sai'}">${sfxMuted ? '🔕' : '🔔'}</button>`;

      if (this.mode === 'review') {
        const total = this.words.length;
        const done = this.masteredIds.size;
        return `
          <div class="sr-head">
            <span class="sr-kicker">🔁 ÔN NHANH TỪ HAY QUÊN · ĐÃ ÔN ${done}/${total}</span>
            <div class="sr-head-right">
              ${clockPill}
              ${bellBtn}
              <button type="button" id="sr-close" class="sr-close-btn">Thoát</button>
            </div>
          </div>
        `;
      }

      const stars = this.wordStore.getLessonStars(this.lessonNum);
      const starBadge = stars > 0 ? ` · ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}` : '';
      const fcUnlocked = this.wordStore.isFlashcardsDone(this.lessonNum);
      const masteredCount = fcUnlocked && this.view !== 'flashcards'
        ? this.words.length
        : this.masteredIds.size;

      const tab1Cls = this.view === 'flashcards' ? 'ff-tab active' : 'ff-tab';
      const tab2Cls = this.view !== 'flashcards' ? 'ff-tab active' : fcUnlocked ? 'ff-tab' : 'ff-tab locked';

      return `
        <div class="sr-head">
          <span class="sr-kicker">📚 BÀI ${this.lessonNum} · ${this.words.length} TỪ MỚI${starBadge}</span>
          <div class="sr-head-right">
            ${clockPill}
            ${bellBtn}
            <button type="button" id="sr-close" class="sr-close-btn">Thoát</button>
          </div>
        </div>
        <div class="ff-tabs">
          <button type="button" id="ff-tab-cards" class="${tab1Cls}">
            1. Học Thẻ (${masteredCount}/${this.words.length})
          </button>
          <button type="button" id="ff-tab-ex" class="${tab2Cls}" ${fcUnlocked ? '' : 'disabled'}>
            ${fcUnlocked ? '2. Bài Tập 3 Cấp' : '🔒 2. Bài Tập 3 Cấp (Xong Học Thẻ)'}
          </button>
        </div>
      `;
    }

    _renderFlashcardBody() {
      const cur = this.queue[0];
      const cs = this.cardState;
      if (!cur || !cs) return '';

      const total = this.words.length;
      const done = this.masteredIds.size;
      const pct = Math.round((done / Math.max(1, total)) * 100);
      const unlocked = cs.answered || cs.revealed;

      const dirToggle = this.mode === 'lesson'
        ? `<div class="ff-dir-toggle" role="group" aria-label="Chiều mặt thẻ">
            <span>Mặt trước:</span>
            <button type="button" data-dir="en" class="ff-dir-btn${this.direction === 'en' ? ' active' : ''}">Anh</button>
            <button type="button" data-dir="vi" class="ff-dir-btn${this.direction === 'vi' ? ' active' : ''}">Việt</button>
          </div>`
        : '<span class="ff-dir-note">Ôn chủ động 4 mức nhớ</span>';

      const toolbar = `
        <div class="ff-subbar">
          <div class="ff-prog-wrap">
            <div class="ff-prog-txt">Đã nhớ <b>${done}/${total}</b> · Còn ${this.queue.length} thẻ</div>
            <div class="ff-prog-track"><div class="ff-prog-fill" style="width:${pct}%"></div></div>
          </div>
          ${dirToggle}
        </div>
      `;

      if (cs.face === 'front') {
        const inDeck = this.mode === 'lesson' && this.wordStore.isInReviewDeck(cur.id);
        const pinBtn = this.mode === 'lesson'
          ? `<button type="button" id="ff-toggle-review" class="ff-pin-btn${inDeck ? ' pinned' : ''}">${inDeck ? '📌 Đã trong Ôn tập' : '📌 + Ôn tập'}</button>`
          : '';
        return `
          ${toolbar}
          <div id="ff-front-card" class="ff-card front" tabindex="0">
            <div class="ff-pos-badge">${esc(cur.pos)}</div>
            <div class="ff-front-word">${esc(cur.en)}</div>
            ${cur.ipa ? `<div class="ff-ipa">${esc(cur.ipa)}</div>` : ''}
            <div class="ff-front-actions">
              <button type="button" id="ff-spk-word" class="sr-spk-btn">🔊 Nghe phát âm (Tab)</button>
              ${pinBtn}
            </div>
            <div class="ff-flip-cta">Nhấn vào thẻ hoặc bấm <kbd>Space</kbd> để lật mặt sau tự gõ</div>
          </div>
          ${this.mode === 'lesson' ? this._renderReviewDock() : ''}
        `;
      }

      let typingArea = '';
      if (!unlocked) {
        const hintLine = cs.hintCount > 0
          ? `<div class="ff-hint-strip">
              <span class="ff-hint-dots">${esc(formatHintPattern(cur.en, cs.hintCount))}</span>
              <span class="ff-hint-len">${cur.en.length} chữ cái</span>
            </div>`
          : '';
        const hintLabel = cs.hintCount === 0 ? '💡 Gợi ý' : '💡 Thêm một chữ';
        const hintDisabled = cs.hintCount >= Math.max(1, cur.en.length - 1);

        typingArea = `
          ${hintLine}
          <div class="ff-input-box${cs.wrongShake ? ' shake' : ''}">
            <span class="ff-typed">${esc(cs.typedBuf)}</span><span class="ff-caret"></span>
            ${cs.typedBuf.length === 0 ? '<span class="ff-placeholder">Gõ từ tiếng Anh...</span>' : ''}
          </div>
          <div class="ff-input-actions">
            <button type="button" id="ff-check" class="ff-btn-check">Kiểm tra (Enter)</button>
            <button type="button" id="ff-hint" class="ff-btn-util" ${hintDisabled ? 'disabled' : ''}>${hintLabel}</button>
            <button type="button" id="ff-reveal" class="ff-btn-util warn">👁 Xem đáp án</button>
          </div>
          <div class="ff-feedback${cs.wrongShake ? ' err' : ''}">
            ${esc(cs.feedback || 'Gõ chữ A–Z rồi nhấn Enter để kiểm tra · Backspace xóa chữ')}
          </div>
        `;
      } else {
        const statusCls = cs.answered
          ? (cs.usedHint || cs.hadMistake ? 'ff-status warn' : 'ff-status ok')
          : 'ff-status reveal';
        const statusText = cs.answered
          ? (cs.usedHint || cs.hadMistake
            ? `✓ Đúng: ${cur.en} (có gợi ý) — nhấn Enter để chuyển sang Cần ôn!`
            : `✓ Chính xác: ${cur.en} — nhấn Enter để đánh dấu Đã nhớ!`)
          : 'Đã mở đáp án — hãy chọn Cần ôn hoặc bấm Gõ lại để tự nhớ.';

        typingArea = `
          <div class="${statusCls}">${esc(statusText)}</div>
          <div class="ff-answer-row">
            <div class="ff-answer-word">${esc(cur.en)}</div>
            ${cur.ipa ? `<span class="ff-ipa inline">${esc(cur.ipa)}</span>` : ''}
            <button type="button" id="ff-spk-word" class="sr-spk-btn">🔊 Từ</button>
            <button type="button" id="ff-retry" class="ff-btn-util">↺ Gõ lại</button>
          </div>
        `;
      }

      let contextBox = '';
      if (!unlocked) {
        contextBox = `
          <div class="ff-context locked">
            <div class="ff-blur-lines" aria-hidden="true">
              <div>• • • • • • • • • • • • • • • •</div>
              <div>• • • • • • • • • • • •</div>
            </div>
            <div class="ff-lock-note">🔒 Gõ đúng từ để mở câu ví dụ, cách dùng & phát âm</div>
          </div>
        `;
      } else {
        contextBox = `
          <div class="ff-context open">
            ${cur.sentenceEn ? `
              <div class="ff-ex-row">
                <div class="ff-ex-sent">“${highlightWordInSentence(cur.sentenceEn, cur.en)}”</div>
                <button type="button" id="ff-spk-sent" class="sr-spk-btn sm">🔊 Nghe câu</button>
              </div>
            ` : ''}
            ${cur.pattern ? `<div class="ff-pattern"><b>Cách dùng:</b> ${esc(cur.pattern)}</div>` : ''}
          </div>
        `;
      }

      let rateBar = '';
      if (this.mode === 'review') {
        rateBar = `
          <div class="ff-rate-grid four${unlocked ? '' : ' locked'}">
            <button type="button" data-rev="again" class="ff-rate-btn again" ${unlocked ? '' : 'disabled'}>
              <kbd>1</kbd><b>Chưa nhớ</b><small>10 phút</small>
            </button>
            <button type="button" data-rev="hard" class="ff-rate-btn hard" ${unlocked ? '' : 'disabled'}>
              <kbd>2</kbd><b>Khó</b><small>6 giờ</small>
            </button>
            <button type="button" data-rev="good" class="ff-rate-btn good" ${unlocked ? '' : 'disabled'}>
              <kbd>3</kbd><b>Nhớ</b><small>1 ngày</small>
            </button>
            <button type="button" data-rev="easy" class="ff-rate-btn easy" ${unlocked ? '' : 'disabled'}>
              <kbd>4</kbd><b>Dễ</b><small>3 ngày</small>
            </button>
          </div>
        `;
      } else {
        const canMarkKnown = unlocked && cs.answered;
        const recReview = unlocked && (cs.revealed || cs.usedHint || cs.hadMistake);
        rateBar = `
          <div class="ff-rate-grid two${unlocked ? '' : ' locked'}">
            <button type="button" id="ff-mark-review" class="ff-rate-btn again${recReview ? ' rec' : ''}" ${unlocked ? '' : 'disabled'}>
              <kbd>1</kbd><b>↺ Cần ôn</b><small>Đẩy về cuối phiên</small>
            </button>
            <button type="button" id="ff-mark-known" class="ff-rate-btn good${canMarkKnown && !recReview ? ' rec' : ''}" ${canMarkKnown ? '' : 'disabled'}>
              <kbd>2</kbd><b>✓ Đã nhớ</b><small>${cs.revealed && !cs.answered ? 'Hãy bấm Gõ lại' : 'Qua thẻ tiếp'}</small>
            </button>
          </div>
        `;
      }

      const inDeckBack = this.mode === 'lesson' && this.wordStore.isInReviewDeck(cur.id);
      const pinBtnBack = this.mode === 'lesson'
        ? `<button type="button" id="ff-toggle-review" class="ff-pin-btn sm${inDeckBack ? ' pinned' : ''}">${inDeckBack ? '📌 Đã trong Ôn tập' : '📌 + Ôn tập'}</button>`
        : '';

      return `
        ${toolbar}
        <div class="ff-card back">
          <div class="ff-back-top">
            <span class="ff-pos-badge">${esc(cur.pos)}</span>
            <div class="ff-back-top-right">
              ${pinBtnBack}
              ${this.mode === 'lesson' && this.direction === 'en' && unlocked
                ? '<button type="button" id="ff-flip-front" class="ff-mini-link">↺ Xem mặt trước</button>'
                : ''}
            </div>
          </div>
          <div class="ff-meaning-main">${esc(cur.viFull || cur.vi)}</div>
          ${typingArea}
          ${contextBox}
        </div>
        ${rateBar}
        ${this.mode === 'lesson' ? this._renderReviewDock() : ''}
      `;
    }

    _renderReviewDock() {
      const practice = this.wordStore.getPracticeWords(true);
      const deckWords = this.wordStore.getReviewDeckWords();
      const weakOnlyCount = Math.max(0, practice.words.length - deckWords.length);
      const practiceTotal = practice.words.length;

      const bodyHtml = deckWords.length > 0
        ? `<div class="ff-rev-chips">
            ${deckWords.map((w) => `
              <span class="ff-rev-chip">
                <b>${esc(w.en)}</b> · ${esc(w.vi)}
                <button type="button" class="ff-rev-rm" data-rm-review="${esc(w.id)}" title="Xóa khỏi Ôn tập">×</button>
              </span>
            `).join('')}
          </div>`
        : `<div class="ff-rev-empty">Bấm «+ Ôn tập» ở từ đang học để gom vào luyện riêng với Slime.</div>`;

      const ctaHtml = practiceTotal > 0
        ? `<button type="button" id="ff-go-practice" class="ff-rev-go-btn">🎯 Vào Sân Luyện Tập (${practiceTotal} từ)</button>`
        : '';

      return `
        <div class="ff-review-dock">
          <div class="ff-rev-head">
            <div class="ff-rev-title">
              📌 TỪ CẦN ÔN TẬP (${deckWords.length})
              ${weakOnlyCount > 0 ? `<span class="ff-rev-weak-badge">+ ${weakOnlyCount} từ yếu</span>` : ''}
            </div>
            ${ctaHtml}
          </div>
          ${bodyHtml}
        </div>
      `;
    }

    _renderExerciseSelectBody() {
      const stars = this.wordStore.getLessonStars(this.lessonNum);
      const stats = this.wordStore.getLessonStats(this.lessonNum);
      const todaySec = this.wordStore.getTodayStudySeconds() + this.unsavedStudySec;
      const totalSec = this.wordStore.getTotalStudySeconds() + this.unsavedStudySec;
      const banner = this.bannerMsg
        ? `<div class="ff-banner">${esc(this.bannerMsg)}</div>`
        : '';

      const statsParts = [
        `<span>Hôm nay: <b>${formatMMSS(todaySec)}</b></span>`,
        `<span>Tổng học: <b>${formatMMSS(totalSec)}</b></span>`,
      ];
      if (stats) {
        statsParts.unshift(
          `<span>Gần nhất: <b>${stats.lastPct}%</b> (${esc(stats.lastTierLabel)})</span>`,
          `<span>Cao nhất: <b>${stats.bestPct}%</b></span>`,
          `<span>Lần làm: <b>${stats.attempts}</b></span>`
        );
      }
      const statsStrip = `<div class="ff-stats-strip">${statsParts.join('')}</div>`;

      const cardsHtml = [1, 2, 3].map((t) => {
        const cfg = this._getTierCfg(t);
        const done = stars >= t;
        return `
          <button type="button" class="ff-tier-card${done ? ' passed' : ''}${t === 3 ? ' hard' : ''}" data-tier="${t}">
            <div class="ff-tier-top">
              <span class="ff-tier-stars">${cfg.stars}</span>
              <span class="ff-tier-name">${cfg.name}</span>
              <span class="ff-tier-count">${cfg.count} câu</span>
              ${done ? '<span class="ff-tier-badge">✓ Đạt</span>' : ''}
            </div>
            <div class="ff-tier-sum">${cfg.summary}</div>
            <div class="ff-tier-goal">${cfg.goal}</div>
          </button>
        `;
      }).join('');

      const combatCta = stars >= 1
        ? `<div class="ff-select-footer">
            <button type="button" id="sr-go-combat" class="btn-primary">⚔️ Mang ${this.words.length} từ Bài ${this.lessonNum} vào Leo Tầng ngay!</button>
          </div>`
        : `<div class="sr-sub-note">Hoàn thành Cấp Dễ (16 câu, ≥ 75%) để mở khóa 10 từ Bài ${this.lessonNum} mang vào Leo Tầng!</div>`;

      return `
        ${banner}
        ${statsStrip}
        <div class="ff-tier-list">${cardsHtml}</div>
        ${combatCta}
      `;
    }

    _renderExerciseBody() {
      const q = this.exQuestions[this.exIdx];
      const es = this.exState;
      const tCfg = this._getTierCfg(this.tierNum);
      if (!q || !es) return '';

      const pct = Math.round(((this.exIdx + (es.locked ? 1 : 0)) / Math.max(1, this.exQuestions.length)) * 100);
      const timerHtml = q.timerSec > 0
        ? `<span id="ex-q-timer" class="ff-q-timer${this.qTimeLeft <= 10 ? ' urgent' : ''}">⏱ ${formatMMSS(this.qTimeLeft)}</span>`
        : `<span class="ff-q-timer inf">∞ Không tính giờ</span>`;

      const header = `
        <div class="ff-subbar">
          <div class="ff-prog-wrap">
            <div class="ff-prog-txt">
              <b>${tCfg.stars} ${tCfg.name}</b> · CÂU ${this.exIdx + 1}/${this.exQuestions.length} · Đúng ${this.exCorrect}
            </div>
            <div class="ff-prog-track"><div class="ff-prog-fill" style="width:${pct}%"></div></div>
          </div>
          <div class="ff-ex-badges">
            <span class="ff-mode-pill">${esc(q.modeLabel)}</span>
            ${timerHtml}
          </div>
        </div>
      `;

      let qBody = '';

      if (q.type === 'tf') {
        const cls0 = es.locked ? (q.isTrue ? ' right' : es.picked === 0 ? ' wrong' : '') : '';
        const cls1 = es.locked ? (!q.isTrue ? ' right' : es.picked === 1 ? ' wrong' : '') : '';
        qBody = `
          <div class="ff-ex-card">
            <div class="ff-front-word sm">${esc(q.word.en)}</div>
            ${q.word.ipa ? `<div class="ff-ipa">${esc(q.word.ipa)}</div>` : ''}
            <div class="ff-tf-meaning">có nghĩa là: <b>“${esc(q.shownVi)}”</b> · Đúng hay sai?</div>
            <button type="button" id="ex-spk" class="sr-spk-btn">🔊 Nghe lại (Tab)</button>
          </div>
          <div class="sr-mcq-grid">
            <button type="button" class="sr-mcq-btn${cls0}" data-choice="0" ${es.locked ? 'disabled' : ''}><kbd>A</kbd><span>✓ Đúng</span></button>
            <button type="button" class="sr-mcq-btn${cls1}" data-choice="1" ${es.locked ? 'disabled' : ''}><kbd>B</kbd><span>✕ Sai</span></button>
          </div>
          ${!es.locked ? '<div class="sr-sub-note">Chọn đáp án hoặc bấm phím 1–2 / A–B</div>' : ''}
        `;
      } else if (q.type === 'mcq_en_vi' || q.type === 'mcq_vi_en' || q.type === 'mcq_cloze' || q.type === 'listen_mcq') {
        let promptHtml = '';
        if (q.type === 'mcq_en_vi') {
          promptHtml = `
            <div class="ff-front-word sm">${esc(q.word.en)}</div>
            ${q.word.ipa ? `<div class="ff-ipa">${esc(q.word.ipa)}</div>` : ''}
            <div class="ff-tf-meaning">Từ này có nghĩa là gì?</div>
            <button type="button" id="ex-spk" class="sr-spk-btn">🔊 Nghe lại (Tab)</button>
          `;
        } else if (q.type === 'mcq_vi_en') {
          promptHtml = `
            <div class="ff-pos-badge">${esc(q.word.pos)}</div>
            <div class="ff-meaning-main">“${esc(q.word.viFull || q.word.vi)}”</div>
            <div class="sr-sub-note">Chọn từ tiếng Anh tương ứng</div>
          `;
        } else if (q.type === 'mcq_cloze') {
          const sentHtml = es.locked
            ? esc(q.clozeText).replace('_____', `<span class="ff-inline-ans ${es.wasCorrect ? 'ok' : 'err'}">${esc(q.word.en)}</span>`)
            : esc(q.clozeText).replace('_____', '<span class="ff-inline-blank">_____</span>');
          promptHtml = `
            <div class="ff-cloze-sent">${sentHtml}</div>
            <div class="ff-cloze-hint">Chọn từ mang nghĩa: <b>“${esc(q.word.vi)}”</b></div>
          `;
        } else {
          // listen_mcq
          promptHtml = `
            <div class="ff-listen-icon">🔊</div>
            <div class="ff-tf-meaning">Nghe phát âm và chọn đúng từ bạn vừa nghe</div>
            <button type="button" id="ex-spk" class="btn-secondary ff-listen-btn">🔊 Nghe lại phát âm (Tab)</button>
          `;
        }

        qBody = `
          <div class="ff-ex-card">${promptHtml}</div>
          <div class="sr-mcq-grid">
            ${q.choices.map((c, i) => {
              let cls = 'sr-mcq-btn';
              if (es.locked) {
                if (c.isCorrect) cls += ' right';
                else if (i === es.picked) cls += ' wrong';
              }
              return `<button type="button" class="${cls}" data-choice="${i}" ${es.locked ? 'disabled' : ''}>
                <kbd>${LETTERS[i]}</kbd><span>${esc(c.label)}</span>
              </button>`;
            }).join('')}
          </div>
          ${!es.locked ? '<div class="sr-sub-note">Chọn đáp án hoặc bấm phím 1–4 / A–D</div>' : ''}
        `;
      } else if (q.type === 'match') {
        const pairedCount = Object.keys(es.matchPairs).length;
        const usedRightIds = new Set(Object.values(es.matchPairs));

        const leftHtml = q.left.map((item) => {
          const rightId = es.matchPairs[item.id];
          const rightObj = rightId ? q.right.find((r) => r.id === rightId) : null;
          let cls = 'ff-match-btn nested';
          if (es.selectedLeftId === item.id) cls += ' sel';
          if (rightObj) cls += ' paired';
          if (es.locked) {
            cls += rightId === item.id ? ' matched' : ' bad';
          }
          return `<button type="button" class="${cls}" data-mleft="${esc(item.id)}" ${es.locked ? 'disabled' : ''}>
            <span class="ff-m-term">${esc(item.en)}</span>
            ${rightObj ? `<span class="ff-m-nested">↳ ${esc(rightObj.vi)}</span>` : ''}
          </button>`;
        }).join('');

        const rightHtml = q.right.map((item) => {
          const used = usedRightIds.has(item.id);
          return `<button type="button" class="ff-match-btn vi${used ? ' used' : ''}" data-mright="${esc(item.id)}" ${es.locked || used ? 'disabled' : ''}>
            ${esc(item.vi)}
          </button>`;
        }).join('');

        const checkRow = !es.locked
          ? (pairedCount >= q.left.length
            ? `<div class="ff-input-actions"><button type="button" id="ex-match-check" class="ff-btn-check">Kiểm tra 4 cặp (Enter)</button></div>`
            : `<div class="sr-sub-note">Bấm 1 từ bên trái rồi bấm nghĩa bên phải (${pairedCount}/4) · Bấm lại cặp đã nối để tháo ra</div>`)
          : '';

        qBody = `
          <div class="ff-ex-card compact">
            <div class="ff-tf-meaning">Nối mỗi từ tiếng Anh với nghĩa tiếng Việt tương ứng</div>
          </div>
          <div class="ff-match-grid">
            <div class="ff-match-col">${leftHtml}</div>
            <div class="ff-match-col">${rightHtml}</div>
          </div>
          ${checkRow}
        `;
      } else if (q.type === 'cloze' || q.type === 'write_en' || q.type === 'listen_type') {
        const isCloze = q.type === 'cloze';
        const isListenType = q.type === 'listen_type';
        let promptHtml = '';
        if (isCloze) {
          const sentHtml = es.locked
            ? esc(q.clozeText).replace('_____', `<span class="ff-inline-ans ${es.wasCorrect ? 'ok' : 'err'}">${esc(q.word.en)}</span>`)
            : esc(q.clozeText).replace('_____', '<span class="ff-inline-blank">_____</span>');
          const hintRow = q.allowHintToggle
            ? `<div class="ff-hint-toggle-row">
                <button type="button" id="ex-toggle-hint" class="ff-switch-btn${es.showMeaningHint ? ' on' : ''}">
                  ${es.showMeaningHint ? '● Gợi ý nghĩa: BẬT' : '○ Gợi ý nghĩa: TẮT'}
                </button>
                ${es.showMeaningHint ? `<span class="ff-cloze-hint">Nghĩa: <b>${esc(q.word.viFull || q.word.vi)}</b> (${esc(q.word.pos)})</span>` : ''}
              </div>`
            : `<div class="ff-cloze-hint hard">Cấp Khó · Tự nhớ từ theo ngữ cảnh câu (không gợi ý nghĩa)</div>`;
          promptHtml = `
            <div class="ff-cloze-sent">${sentHtml}</div>
            ${hintRow}
          `;
        } else if (isListenType) {
          const replayLabel = es.locked
            ? '🔊 Nghe lại (Tab)'
            : es.replaysLeft > 0
              ? `🔊 Nghe lại (còn ${es.replaysLeft} lượt · Tab)`
              : '🔇 Đã hết lượt nghe lại';
          promptHtml = `
            <div class="ff-listen-icon">🎧</div>
            <div class="ff-tf-meaning">Nghe phát âm và gõ lại đúng từ tiếng Anh</div>
            <button type="button" id="ex-spk" class="btn-secondary ff-listen-btn" ${!es.locked && es.replaysLeft <= 0 ? 'disabled' : ''}>${replayLabel}</button>
          `;
        } else {
          promptHtml = `
            <div class="ff-pos-badge">${esc(q.word.pos)}</div>
            <div class="ff-meaning-main">${esc(q.word.viFull || q.word.vi)}</div>
            ${q.allowLenHint ? `<div class="ff-cloze-hint">${q.word.en.length} chữ cái · bắt đầu bằng <b>${q.word.en[0].toUpperCase()}</b></div>` : '<div class="ff-cloze-hint hard">Cấp Khó · Tự nhớ chính tả không gợi ý</div>'}
          `;
        }

        qBody = `
          <div class="ff-ex-card">${promptHtml}</div>
          <div class="ff-input-box${es.wrongShake ? ' shake' : ''}${es.locked ? (es.wasCorrect ? ' ok' : ' err') : ''}">
            <span class="ff-typed">${esc(es.typedBuf)}</span>${es.locked ? '' : '<span class="ff-caret"></span>'}
            ${es.typedBuf.length === 0 && !es.locked ? '<span class="ff-placeholder">Gõ từ tiếng Anh rồi nhấn Enter...</span>' : ''}
          </div>
          ${!es.locked ? `<div class="ff-input-actions"><button type="button" id="ex-submit" class="ff-btn-check">Kiểm tra (Enter)</button></div>` : ''}
        `;
      }

      // Hộp GIẢI THÍCH tức thì & nút Câu tiếp theo → (hoặc Ôn lại thẻ học → ở Cấp Khó!)
      let explainBox = '';
      if (es.locked) {
        const isOk = es.wasCorrect;
        const headText = isOk
          ? '✓ Chính xác!'
          : es.timedOut
            ? `⏱ Hết giờ! Đáp án đúng: ${q.correctText || q.correctSummary}`
            : `✕ Chưa đúng! Đáp án đúng: ${q.correctText || q.correctSummary}`;
        const nextLabel = es.hardFailed
          ? 'Ôn lại thẻ học → (Enter)'
          : this.exIdx + 1 >= this.exQuestions.length
            ? 'Xem kết quả → (Enter)'
            : 'Câu tiếp theo → (Enter)';
        const explAudioBtn = q.word
          ? '<button type="button" id="expl-spk" class="sr-spk-btn sm">🔊 Nghe</button>'
          : '';
        explainBox = `
          <div class="ff-explain-box ${isOk ? 'ok' : 'err'}">
            <div class="ff-explain-head-row">
              <div class="ff-explain-head">${esc(headText)}</div>
              ${explAudioBtn}
            </div>
            <div class="ff-explain-body"><b>GIẢI THÍCH:</b> ${esc(q.explanation)}</div>
          </div>
          <div class="ff-next-row">
            <button type="button" id="ex-next" class="${es.hardFailed ? 'btn-secondary' : 'btn-primary'} ff-next-btn">${nextLabel}</button>
          </div>
        `;
      }

      return `${header}${qBody}${explainBox}`;
    }

    _renderExerciseResultBody() {
      const r = this.exResult;
      if (!r) return '';
      const tCfg = this._getTierCfg(r.tierNum);

      const unpinnedWrongIds = [];
      const seenWrongIds = new Set();
      for (const item of r.wrongLog) {
        if (item.word && item.word.id && !seenWrongIds.has(item.word.id)) {
          seenWrongIds.add(item.word.id);
          if (!this.wordStore.isInReviewDeck(item.word.id)) unpinnedWrongIds.push(item.word.id);
        }
      }

      const wrongListHtml = r.wrongLog.length > 0
        ? `<div class="ff-wrong-review">
            <div class="ff-wrong-head-row">
              <div class="ff-wrong-title">Xem lại ${r.wrongLog.length} câu chưa đúng</div>
              ${unpinnedWrongIds.length > 0
                ? `<button type="button" id="ff-add-all-wrong" class="ff-pin-btn sm">📌 Cho toàn bộ câu sai vào Ôn tập (${unpinnedWrongIds.length})</button>`
                : `<span class="ff-all-pinned-note">✓ Đã có trong Ôn tập</span>`}
            </div>
            ${r.wrongLog.map((item, wi) => {
              const inDeck = item.word && this.wordStore.isInReviewDeck(item.word.id);
              const pinBtn = item.word
                ? `<button type="button" class="ff-pin-btn sm${inDeck ? ' pinned' : ''}" data-wtoggle="${esc(item.word.id)}">${inDeck ? '✓ Trong Ôn tập' : '📌 + Ôn tập'}</button>`
                : '';
              return `
                <div class="ff-wrong-item">
                  <div class="ff-wrong-q-row">
                    <div class="ff-wrong-q"><b>Câu ${item.num}</b> · ${esc(item.modeLabel)}</div>
                    <div class="ff-wrong-q-actions">
                      ${pinBtn}
                      ${item.word ? `<button type="button" class="sr-spk-btn sm" data-wspk="${wi}">🔊 Nghe</button>` : ''}
                    </div>
                  </div>
                  <div class="ff-wrong-meta">
                    <span class="bad">Bạn chọn: ${esc(item.userAnswer)}</span>
                    <span class="good">Đáp án: ${esc(item.correctText)}</span>
                  </div>
                  <div class="ff-wrong-expl">${esc(item.explanation)}</div>
                </div>
              `;
            }).join('')}
          </div>`
        : `<div class="ff-perfect-note">✨ Không sai câu nào! Giữ vững phong độ cho cấp tiếp theo.</div>`;

      if (r.passed) {
        const nextTier = r.tierNum < 3 ? this._getTierCfg(r.tierNum + 1) : null;
        return `
          <div class="ff-result-box">
            <div class="ff-res-roman">${tCfg.roman} · ĐÃ QUA MÀN</div>
            <div class="sr-stars">${tCfg.stars}</div>
            <h2 class="sr-done-title">Đạt ${tCfg.name} — Bài ${this.lessonNum}!</h2>
            <div class="ff-res-metrics">
              <div><strong>${r.correct}/${r.total}</strong><span>Câu đúng (${r.pct}%)</span></div>
              <div><strong>${r.wrong}</strong><span>Câu sai</span></div>
              <div><strong>${formatMMSS(r.elapsedSec)}</strong><span>Thời gian</span></div>
            </div>
            ${wrongListHtml}
            <div class="sr-done-actions">
              <button type="button" id="sr-go-combat" class="btn-primary">⚔️ Mang ${this.words.length} từ Bài ${this.lessonNum} vào Leo Tầng ngay!</button>
              ${nextTier ? `<button type="button" id="ex-next-tier" class="btn-secondary">${nextTier.stars} Thử thách ${nextTier.name} (${nextTier.count} câu)</button>` : ''}
              <button type="button" id="sr-go-home" class="btn-ghost">Về màn hình chính</button>
            </div>
          </div>
        `;
      }

      const fw = r.failedWord;
      const failCard = fw
        ? `<div class="ff-fail-word">
            <div class="ff-fail-label">${r.instantFail ? `Dừng ngay tại câu ${r.failedQuestionNum}/${r.total} (Cấp Khó chuẩn 100%)` : 'Từ cần ôn lại'}</div>
            <div class="ff-answer-row">
              <div class="ff-answer-word">${esc(fw.en)}</div>
              ${fw.ipa ? `<span class="ff-ipa inline">${esc(fw.ipa)}</span>` : ''}
              <button type="button" id="res-spk" class="sr-spk-btn">🔊 Nghe</button>
            </div>
            <div class="ff-fail-vi">${esc(fw.viFull || fw.vi)}</div>
            ${fw.sentenceEn ? `<div class="ff-ex-sent">“${highlightWordInSentence(fw.sentenceEn, fw.en)}”</div>` : ''}
          </div>`
        : '';

      return `
        <div class="ff-result-box">
          <div class="sr-stars">${r.instantFail ? '⚡' : '📖'}</div>
          <h2 class="sr-done-title">${r.instantFail ? 'Cấp Khó Dừng Ngay!' : `Chưa đạt ${tCfg.name}`}</h2>
          <div class="ff-res-metrics">
            <div><strong>${r.correct}/${r.total}</strong><span>Câu đúng (${r.pct}%)</span></div>
            <div><strong>${tCfg.passPct}%</strong><span>Mức yêu cầu</span></div>
            <div><strong>${formatMMSS(r.elapsedSec)}</strong><span>Thời gian</span></div>
          </div>
          ${failCard}
          ${!r.instantFail ? wrongListHtml : ''}
          <div class="sr-done-actions">
            <button type="button" id="ex-back-cards" class="btn-primary">📚 Ôn lại Học Thẻ</button>
            <button type="button" id="ex-retry" class="btn-secondary">↺ Làm lại ${tCfg.name}</button>
            <button type="button" id="ex-back-tiers" class="btn-ghost">Chọn cấp khác</button>
          </div>
        </div>
      `;
    }

    _renderReviewDoneBody() {
      const wordsPreview = this.words.map((w) =>
        `<span class="sr-word-pill"><b>${esc(w.en)}</b> · ${esc(w.vi)}</span>`
      ).join('');
      return `
        <div class="ff-result-box">
          <div class="sr-stars">✨</div>
          <h2 class="sr-done-title">Ôn Tập Hoàn Tất!</h2>
          <div class="ff-res-score">Đã củng cố xong <b>${this.words.length}</b> từ hay quên trong <b>${formatMMSS(this.sessionStudySec)}</b></div>
          <div class="sr-word-grid">${wordsPreview}</div>
          <div class="sr-done-actions">
            <button type="button" id="sr-go-combat" class="btn-primary">⚔️ Vào Leo Tầng Ngay!</button>
            <button type="button" id="sr-go-home" class="btn-ghost">Về màn hình chính</button>
          </div>
        </div>
      `;
    }

    _render() {
      let body = '';
      if (this.view === 'flashcards') body = this._renderFlashcardBody();
      else if (this.view === 'exercise_select') body = this._renderExerciseSelectBody();
      else if (this.view === 'exercise') body = this._renderExerciseBody();
      else if (this.view === 'exercise_result') body = this._renderExerciseResultBody();
      else if (this.view === 'review_done') body = this._renderReviewDoneBody();

      this.hostEl.innerHTML = `
        <div class="pill sr-card ff-shell">
          ${this._renderHeaderAndTabs()}
          ${body}
        </div>
      `;

      this._bindDomEvents();
    }

    _bindDomEvents() {
      const q = (sel) => this.hostEl.querySelector(sel);

      const bellBtn = q('#ff-sfx-toggle');
      if (bellBtn && this.audio && typeof this.audio.toggleSfxMute === 'function') {
        bellBtn.addEventListener('click', () => {
          this.audio.toggleSfxMute();
          bellBtn.blur();
          this._render();
        });
      }

      const closeBtn = q('#sr-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => {
          this.close();
          if (this.onCloseToHome) this.onCloseToHome();
        });
      }

      const tabCards = q('#ff-tab-cards');
      if (tabCards) {
        tabCards.addEventListener('click', () => {
          if (this.view !== 'flashcards') {
            this._initFlashcards(false);
            this._render();
            if (this.direction === 'en' && this.queue[0]) this.audio.speakWord(this.queue[0].en);
          }
        });
      }

      const tabEx = q('#ff-tab-ex');
      if (tabEx && !tabEx.disabled) {
        tabEx.addEventListener('click', () => {
          this._clearQuestionTimer();
          this.view = 'exercise_select';
          this._render();
        });
      }

      // --- Flashcards ---
      this.hostEl.querySelectorAll('[data-dir]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const dir = btn.dataset.dir;
          if (dir !== this.direction) {
            this.direction = dir;
            this._resetCardState(dir === 'vi');
            this._render();
            if (dir === 'en' && this.queue[0]) this.audio.speakWord(this.queue[0].en);
          }
        });
      });

      const frontCard = q('#ff-front-card');
      if (frontCard) {
        frontCard.addEventListener('click', (ev) => {
          if (ev.target.closest('#ff-spk-word, #ff-toggle-review')) return;
          this._flipToRecall();
        });
      }

      const toggleReviewBtn = q('#ff-toggle-review');
      if (toggleReviewBtn && this.queue[0]) {
        toggleReviewBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          toggleReviewBtn.blur();
          this.wordStore.toggleReviewDeck(this.queue[0].id);
          this.audio.playCardPick();
          this._render();
        });
      }

      this.hostEl.querySelectorAll('[data-rm-review]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this.wordStore.removeFromReviewDeck(btn.dataset.rmReview);
          this._render();
        });
      });

      const goPracticeBtn = q('#ff-go-practice');
      if (goPracticeBtn) {
        goPracticeBtn.addEventListener('click', () => {
          goPracticeBtn.blur();
          this.close();
          if (this.onStartPractice) this.onStartPractice();
        });
      }

      const spkWord = q('#ff-spk-word');
      if (spkWord && this.queue[0]) {
        spkWord.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.audio.speakWord(this.queue[0].en);
          spkWord.blur();
        });
      }

      const spkSent = q('#ff-spk-sent');
      if (spkSent && this.queue[0] && this.queue[0].sentenceEn) {
        spkSent.addEventListener('click', () => {
          this.audio.speakWord(this.queue[0].sentenceEn);
          spkSent.blur();
        });
      }

      const flipFront = q('#ff-flip-front');
      if (flipFront && this.cardState) {
        flipFront.addEventListener('click', () => {
          this.cardState.face = 'front';
          this._render();
        });
      }

      const checkBtn = q('#ff-check');
      if (checkBtn) checkBtn.addEventListener('click', () => { checkBtn.blur(); this._submitCardTyping(); });

      const hintBtn = q('#ff-hint');
      if (hintBtn) hintBtn.addEventListener('click', () => { hintBtn.blur(); this._triggerCardHint(); });

      const revealBtn = q('#ff-reveal');
      if (revealBtn) revealBtn.addEventListener('click', () => { revealBtn.blur(); this._revealCardAnswer(); });

      const retryBtn = q('#ff-retry');
      if (retryBtn) retryBtn.addEventListener('click', () => { retryBtn.blur(); this._retryCardTyping(); });

      const markRev = q('#ff-mark-review');
      if (markRev) markRev.addEventListener('click', () => { markRev.blur(); this._rateFlashcardLesson(false); });

      const markKnown = q('#ff-mark-known');
      if (markKnown) markKnown.addEventListener('click', () => { markKnown.blur(); this._rateFlashcardLesson(true); });

      this.hostEl.querySelectorAll('[data-rev]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._rateQuickReviewCard(btn.dataset.rev);
        });
      });

      // --- Bài Tập 3 Cấp ---
      this.hostEl.querySelectorAll('[data-tier]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._startExerciseTier(parseInt(btn.dataset.tier, 10));
        });
      });

      const exSpk = q('#ex-spk');
      if (exSpk && this.exQuestions[this.exIdx] && this.exQuestions[this.exIdx].word) {
        exSpk.addEventListener('click', () => {
          exSpk.blur();
          this._replayExerciseAudio();
        });
      }

      const explSpk = q('#expl-spk');
      if (explSpk && this.exQuestions[this.exIdx] && this.exQuestions[this.exIdx].word) {
        explSpk.addEventListener('click', () => {
          this.audio.speakWord(this.exQuestions[this.exIdx].word.en);
          explSpk.blur();
        });
      }

      this.hostEl.querySelectorAll('[data-wspk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.dataset.wspk, 10);
          const item = this.exResult && this.exResult.wrongLog && this.exResult.wrongLog[idx];
          if (item && item.word) this.audio.speakWord(item.word.en);
          btn.blur();
        });
      });

      this.hostEl.querySelectorAll('[data-wtoggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this.wordStore.toggleReviewDeck(btn.dataset.wtoggle);
          this.audio.playCardPick();
          this._render();
        });
      });

      const addAllWrongBtn = q('#ff-add-all-wrong');
      if (addAllWrongBtn && this.exResult && Array.isArray(this.exResult.wrongLog)) {
        addAllWrongBtn.addEventListener('click', () => {
          addAllWrongBtn.blur();
          const ids = this.exResult.wrongLog
            .map((item) => item.word && item.word.id)
            .filter(Boolean);
          this.wordStore.addToReviewDeck(ids);
          this.audio.playCardPick();
          this._render();
        });
      }

      this.hostEl.querySelectorAll('[data-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._answerChoice(parseInt(btn.dataset.choice, 10));
        });
      });

      this.hostEl.querySelectorAll('[data-mleft]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._clickMatchLeft(btn.dataset.mleft);
        });
      });

      this.hostEl.querySelectorAll('[data-mright]').forEach((btn) => {
        btn.addEventListener('click', () => {
          btn.blur();
          this._clickMatchRight(btn.dataset.mright);
        });
      });

      const matchCheck = q('#ex-match-check');
      if (matchCheck) matchCheck.addEventListener('click', () => { matchCheck.blur(); this._submitMatchCheck(); });

      const toggleHint = q('#ex-toggle-hint');
      if (toggleHint && this.exState && !this.exState.locked) {
        toggleHint.addEventListener('click', () => {
          toggleHint.blur();
          this.exState.showMeaningHint = !this.exState.showMeaningHint;
          this._render();
        });
      }

      const exSubmit = q('#ex-submit');
      if (exSubmit) exSubmit.addEventListener('click', () => { exSubmit.blur(); this._submitExTyping(); });

      const exNext = q('#ex-next');
      if (exNext) exNext.addEventListener('click', () => { exNext.blur(); this._proceedAfterQuestion(); });

      // --- Result / CTA ---
      const goCombat = q('#sr-go-combat');
      if (goCombat) goCombat.addEventListener('click', () => this._launchCombatNow());

      const goHome = q('#sr-go-home');
      if (goHome) {
        goHome.addEventListener('click', () => {
          this.close();
          if (this.onCloseToHome) this.onCloseToHome();
        });
      }

      const nextTierBtn = q('#ex-next-tier');
      if (nextTierBtn && this.exResult) {
        nextTierBtn.addEventListener('click', () => this._startExerciseTier(this.exResult.tierNum + 1));
      }

      const retryTier = q('#ex-retry');
      if (retryTier && this.exResult) {
        retryTier.addEventListener('click', () => this._startExerciseTier(this.exResult.tierNum));
      }

      const backCards = q('#ex-back-cards');
      if (backCards) {
        backCards.addEventListener('click', () => {
          this._initFlashcards(false);
          this._render();
          if (this.direction === 'en' && this.queue[0]) this.audio.speakWord(this.queue[0].en);
        });
      }

      const backTiers = q('#ex-back-tiers');
      if (backTiers) {
        backTiers.addEventListener('click', () => {
          this.view = 'exercise_select';
          this._render();
        });
      }

      const resSpk = q('#res-spk');
      if (resSpk && this.exResult && this.exResult.failedWord) {
        resSpk.addEventListener('click', () => {
          this.audio.speakWord(this.exResult.failedWord.en);
          resSpk.blur();
        });
      }
    }
  }

  global.ArenaStudyRoom = ArenaStudyRoom;
})(window);
