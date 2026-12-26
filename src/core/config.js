/* ============================================================================
   CẤU HÌNH CẢM GIÁC CHƠI, PHÒNG HỌC & LEO TẦNG
   Bạn có thể tự mở file này để chỉnh số từ mỗi bài, tốc độ, lực đẩy...
   ============================================================================ */

export const CEFR_WORD_COUNTS = { A1: 890, A2: 792, B1: 688, B2: 530, C1: 1300, C2: 722 };
export const WORDS_PER_FLOOR = 100;
export const FLOOR_UNLOCK_MASTERY_RATIO = 0.75;
export const SPILLOVER_WEAK_RATIO = 0.22;
export const SRS_CLEAN_STREAK_FOR_PROMOTE = 2;
export const CEFR_VOCAB_URL = './data/cefr_vocab.json';

export const WORLD_WIDTH = 2400;
export const WORLD_HEIGHT = 1600;
export const BASE_ROOM_ENEMIES = 24;
export const ENEMIES_PER_FLOOR_STEP = 3;
export const MAX_ROOM_ENEMIES = 40;
export const MAX_CONCURRENT_EARLY = 6;
export const MAX_CONCURRENT_LATE = 7;
export const SPAWN_DELAY_OPENING = 2.6;
export const SPAWN_DELAY_REFILL_MIN = 0.6;
export const SPAWN_DELAY_REFILL_MAX = 0.9;
export const SPAWN_DELAY_EMPTY = 0.35;
export const SOFT_SEPARATION_RADIUS = 72;
export const SOFT_SEPARATION_FORCE = 140;
export const FLOOR_TRANSITION_SEC = 1.5;
export const FLOOR_CLEAR_HEAL_HP = 20;

export const MAX_BATS_ON_SCREEN = 2;
export const MAX_MAGES_ON_SCREEN = 2;
export const MAX_WOLVES_ON_SCREEN = 2;
export const BAT_SPEAK_INTERVAL = 2.5;
export const BAT_PROJECTILE_SPEED = 175;
export const WOLF_CHARGE_TIME = 0.9;
export const WOLF_PILLAR_STUN = 0.8;
export const WOLF_COUNTER_RADIUS = 160;
export const MAGE_RING_DELAY = 1.35;
export const MAGE_CAST_INTERVAL = 4.2;
export const MAGE_RING_RADIUS = 62;

export const ArenaConfig = {
  // --- Hệ thống CEFR & Chia Tầng Theo Số Từ (Contract A) ---
  wordsPerFloor: WORDS_PER_FLOOR, // Trung bình mỗi tầng gồm ~100 từ (tổng 49 tầng A1..C2)
  CEFR_STAGES: [
    { cefr: 'A1', totalWords: CEFR_WORD_COUNTS.A1, biomeId: 'forest_a1' },
    { cefr: 'A2', totalWords: CEFR_WORD_COUNTS.A2, biomeId: 'meadow_a2' },
    { cefr: 'B1', totalWords: CEFR_WORD_COUNTS.B1, biomeId: 'ruins_b1' },
    { cefr: 'B2', totalWords: CEFR_WORD_COUNTS.B2, biomeId: 'citadel_b2' },
    { cefr: 'C1', totalWords: CEFR_WORD_COUNTS.C1, biomeId: 'abyss_c1', segments: [7, 6] },
    { cefr: 'C2', totalWords: CEFR_WORD_COUNTS.C2, biomeId: 'sanctum_c2' },
  ],

  // --- Cấu hình Phòng Học (chuẩn The Forum) & Rổ Từ ---
  newWordsPerLesson: 7,    // Số từ mới mỗi bài học (7 từ/bài theo Luật "3 KHÔNG")
  floorUnlockMasteryRatio: FLOOR_UNLOCK_MASTERY_RATIO,
  spilloverWeakRatio: SPILLOVER_WEAK_RATIO,
  srsCleanStreakForPromote: SRS_CLEAN_STREAK_FOR_PROMOTE,
  cefrVocabUrl: CEFR_VOCAB_URL,
  oldWordsPoolMin: 15,     // Số từ cũ tối thiểu mục tiêu trong rổ từ vào trận
  oldWordsPoolMax: 20,     // Số từ cũ tối đa đưa vào rổ từ vào trận
  maxWeakWordsInPool: 8,   // Tối đa số từ yếu / phục thù trong rổ từ
  quickReviewSeconds: 15,  // Thời gian gợi ý ôn nhanh sau ván thua (giây)
  exerciseTiers: {
    1: {
      count: 16,
      passPct: 75,
      strict: false,
      allowMeaningHint: true,
      timers: { tf: 35, mcq: 45, mcq_cloze: 45, cloze: 60, write_en: 60, match: 0 },
    },
    2: {
      count: 18,
      passPct: 80,
      strict: false,
      allowMeaningHint: true,
      timers: { tf: 25, mcq: 30, mcq_cloze: 30, cloze: 45, write_en: 45, match: 0 },
    },
    3: {
      count: 12,
      passPct: 100,
      strict: true,
      allowMeaningHint: false,
      timers: { tf: 15, mcq: 20, mcq_cloze: 20, cloze: 30, write_en: 30, match: 0 },
    },
  },

  // --- Cấu hình Mục Luyện Nghe Riêng (tách biệt để dễ mở rộng sau) ---
  listening: {
    defaultRate: 1.0,
    rates: [
      { value: 0.75, label: '0.75× Chậm' },
      { value: 1.0,  label: '1.0× Chuẩn' },
      { value: 1.15, label: '1.15× Nhanh' },
    ],
    modes: {
      listen_mcq:  { count: 8,  timerSec: 35, maxReplays: 99 },
      listen_type: { count: 8,  timerSec: 30, maxReplays: 3  },
      listen_mix:  { count: 10, timerSec: 30, maxReplays: 2  },
    },
  },

  // --- Bản đồ rộng 2400×1600 & Biên an toàn ---
  worldWidth: WORLD_WIDTH,   // Chiều rộng bản đồ
  worldHeight: WORLD_HEIGHT, // Chiều cao bản đồ
  worldMargin: 110,        // Viền rừng cổ thụ bao quanh biên bản đồ
  cameraLerp: 7.5,         // Độ mượt camera bám theo Hiệp Sĩ

  // 6 trụ đá / tàn tích cổ đặt rải rác (để trống vùng trung tâm xuất phát)
  obstacles: [
    { x: 740,  y: 520,  r: 44, kind: 'pillar' },
    { x: 1660, y: 510,  r: 46, kind: 'ruin' },
    { x: 640,  y: 1090, r: 46, kind: 'ruin' },
    { x: 1740, y: 1100, r: 44, kind: 'pillar' },
    { x: 1200, y: 340,  r: 40, kind: 'stone' },
    { x: 1200, y: 1265, r: 42, kind: 'stone' },
  ],

  // --- Nhân vật Hiệp Sĩ & Vật lý di chuyển ---
  playerMaxHp: 100,        // Máu tối đa khởi đầu (dạng thanh, sẵn sàng nâng cấp sau)
  slimeDamage: 18,         // Sát thương Slime thường nhảy dậm
  bigSlimeDamage: 26,      // Sát thương Slime To nhảy dậm
  kingSlimeDamage: 34,     // Sát thương Slime Vua nhảy dậm
  playerVisualRadius: 19,  // Kích thước hiển thị Hiệp Sĩ
  hitboxRatio: 0.72,       // Tỷ lệ hitbox công bằng dưới chân
  playerSpeed: 265,        // Tốc độ chạy tối đa (px/giây)
  accel: 0.08,             // Thời gian tăng tốc đạt đỉnh (giây)
  friction: 0.10,          // Thời gian phanh dừng mượt (giây)
  maxRunTiltDeg: 6,        // Độ nghiêng thân khi chạy ngang (độ)

  // --- Lướt Né Thông Minh (Shift) ---
  dashSpeed: 690,          // Tốc độ lướt Dash (px/giây)
  dashDuration: 0.22,      // Thời lượng 1 cú lướt (giây)
  dashCooldown: 2.0,       // Hồi chiêu lướt (giây)
  dashIFrames: 0.28,       // Thời gian bất tử khi lướt (giây)
  dashInputBuffer: 0.15,   // Đệm phím Shift trước khi hồi xong (giây)
  dashAfterimages: 3,      // Số bóng mờ dư ảnh

  // --- Chống bấm nhầm giữa Space + WASD và Gõ A–Z ---
  spaceGraceMs: 70,        // Thời gian ân hạn sau khi nhả Space (ms)

  // --- Combat Juice (Phản hồi đánh từng chữ & kết liễu) ---
  boltSpeed: 1320,         // Tốc độ tia Đạn Cổ Ngữ (px/giây)
  hitFlashMs: 65,          // Thời gian Slime nháy trắng khi trúng chữ (ms)
  knockbackPx: 7,          // Lực đẩy lùi Slime sau MỖI chữ gõ đúng (px)
  finisherKnockback: 185,  // Lực hất mạnh khi hoàn thành trọn từ
  hitstopMs: 45,           // Khựng khung hình khi hoàn thành từ (ms)
  shakeIntensity: 7.5,     // Độ rung camera khi kết liễu (px)
  shakeDuration: 0.16,     // Thời gian tắt rung camera (giây)
  wrongFlashMs: 150,       // Thời gian bảng từ rung & nháy đỏ khi sai (ms)
  playerInvulnHit: 0.95,   // Bất tử ngắn sau khi mất Tim (giây)

  // --- Wave Director 3 Pha & Đàn Slime Trên Bản Đồ Rộng ---
  baseFloorEnemies: BASE_ROOM_ENEMIES,           // Tổng số Slime của Tầng 1 (24 con)
  enemiesPerFloorStep: ENEMIES_PER_FLOOR_STEP,   // Mỗi tầng sau tăng thêm 3 quái (27, 30, 33...)
  maxFloorEnemies: MAX_ROOM_ENEMIES,             // Trần tổng quái mỗi tầng ở các tầng sâu
  startConcurrent: 2,                            // Số quái xuất hiện mở màn ở Pha 1 (2 con)
  maxConcurrentEarly: MAX_CONCURRENT_EARLY,      // Giới hạn quái cùng lúc Tầng 1–2
  maxConcurrentLate: MAX_CONCURRENT_LATE,        // Giới hạn quái cùng lúc Tầng 3+
  midConcurrentBase: 4,                          // Giữ tương thích: giới hạn quái cùng lúc ở Pha 2
  peakConcurrentBase: 6,                         // Giữ tương thích: giới hạn quái cùng lúc ở Pha 3
  maxPeakConcurrent: MAX_CONCURRENT_LATE,        // Trần tối đa quái sống cùng lúc để giữ mượt 60fps & dễ đọc chữ
  maxActiveOnMap: 12,                            // Giới hạn chung cho Sân Luyện Tập / Slime Vua gọi đàn
  spawnIntervalStart: SPAWN_DELAY_OPENING,       // Nhịp sinh quái ở đầu tầng (giây)
  spawnIntervalPeak: 0.9,                        // Nhịp sinh nhanh nhất ở cao trào cuối tầng (giây)
  refillDelayMin: SPAWN_DELAY_REFILL_MIN,        // Trễ tối thiểu gọi quái bù khi vừa tiêu diệt (giây)
  refillDelayMax: SPAWN_DELAY_REFILL_MAX,        // Trễ tối đa gọi quái bù khi vừa tiêu diệt (giây)
  emptyArenaRespawnDelay: SPAWN_DELAY_EMPTY,     // Chống trống sân: hết quái sống -> gọi đợt mới sau 0.35s
  slimeSeparationRadius: SOFT_SEPARATION_RADIUS, // Khoảng cách đẩy giãn mềm giữa các Slime (px)
  slimeSeparationForce: SOFT_SEPARATION_FORCE,   // Lực đẩy giãn mềm (px/giây) để đàn Slime tản vòng cung
  floorTransitionSec: FLOOR_TRANSITION_SEC,      // Thời gian chuyển cảnh mượt khi sang tầng mới (giây)
  floorClearHealHp: FLOOR_CLEAR_HEAL_HP,         // Lượng máu hồi khi quét sạch 1 tầng
  slimeSpeedBase: 66,        // Tốc độ cơ bản Slime thường
  slimeSpeedPerFloor: 3.4, // Tốc độ tăng dần theo từng tầng
  slimeAttackRange: 94,    // Khoảng cách Slime dừng lại gồng nhảy dậm
  slimeWindupSec: 0.56,    // Thời gian báo vòng đỏ trước khi dậm (giây)
  slimeJumpRadius: 58,     // Bán kính vòng đỏ nhảy dậm
  slimeAttackCd: 2.4,      // Thời gian nghỉ giữa 2 lần nhảy dậm

  // --- Quái Chặng 2: Dơi (Nghe), Sói (Đảo Chữ), Pháp Sư (Điền Chỗ Trống) ---
  maxBatsOnScreen: MAX_BATS_ON_SCREEN,
  maxMagesOnScreen: MAX_MAGES_ON_SCREEN,
  maxWolvesOnScreen: MAX_WOLVES_ON_SCREEN,
  batSpeakInterval: BAT_SPEAK_INTERVAL,
  batProjectileSpeed: BAT_PROJECTILE_SPEED,
  wolfChargeTime: WOLF_CHARGE_TIME,
  wolfPillarStun: WOLF_PILLAR_STUN,
  wolfCounterRadius: WOLF_COUNTER_RADIUS,
  mageRingDelay: MAGE_RING_DELAY,
  mageCastInterval: MAGE_CAST_INTERVAL,
  mageRingRadius: MAGE_RING_RADIUS,

  // --- Rương Cổ Ngữ ---
  chestActivateRadius: 130,// Bán kính vòng sáng quanh rương để mở 3 viên ngọc

  // --- Chọn Thẻ Nâng Cấp giữa tầng ---
  cardLockSec: 0.4,        // Khóa bấm nhầm 0.4s khi bảng 3 thẻ vừa mở

  // --- 5 Thẻ Rương Cổ Ngữ (không trùng 8 Di vật ở relics.js) ---
  UPGRADE_CARDS: [
    {
      id: 'wind_step',
      icon: '💨',
      name: 'Bước Chân Gió',
      desc: 'Lướt né bằng phím Shift hồi nhanh hơn và vượt quãng đường xa hơn.',
    },
    {
      id: 'rune_push',
      icon: '💥',
      name: 'Lực Đẩy Cổ Ngữ',
      desc: 'Đẩy lùi Slime văng xa hơn sau mỗi chữ cái bạn gõ đúng.',
    },
    {
      id: 'floor_shield',
      icon: '🛡️',
      name: 'Khiên Tầng Mới',
      desc: 'Mỗi khi bước sang tầng mới nhận ngay một lớp khiên chắn miễn phí một đòn.',
    },
    {
      id: 'vitality_heart',
      icon: '❤️',
      name: 'Hồi Sinh Lực',
      desc: 'Hồi ngay 35 máu, hoặc tăng thêm 20 máu tối đa nếu thanh máu đang đầy.',
    },
    {
      id: 'armor_pierce',
      icon: '✨',
      name: 'Đạn Xuyên Giáp',
      desc: 'Đòn hoàn thành từ đánh thấm hơn, rút gọn số từ cần gõ trên Slime To và Slime Vua.',
    },
  ],

  /**
   * Trả về thông tin tầng theo Contract A:
   * { cefr, floorInCefr, totalFloorsInCefr, globalFloor, biomeId, segment, totalGlobalFloors: 49, wordsInFloor, wordOffset }
   */
  getFloorInfo(globalFloor) {
    const cfg = this && Array.isArray(this.CEFR_STAGES) ? this : ArenaConfig;
    const wpf = Math.max(1, Number(cfg.wordsPerFloor) || WORDS_PER_FLOOR);
    const stages = Array.isArray(cfg.CEFR_STAGES) && cfg.CEFR_STAGES.length > 0
      ? cfg.CEFR_STAGES
      : [
          { cefr: 'A1', totalWords: CEFR_WORD_COUNTS.A1, biomeId: 'forest_a1' },
          { cefr: 'A2', totalWords: CEFR_WORD_COUNTS.A2, biomeId: 'meadow_a2' },
          { cefr: 'B1', totalWords: CEFR_WORD_COUNTS.B1, biomeId: 'ruins_b1' },
          { cefr: 'B2', totalWords: CEFR_WORD_COUNTS.B2, biomeId: 'citadel_b2' },
          { cefr: 'C1', totalWords: CEFR_WORD_COUNTS.C1, biomeId: 'abyss_c1', segments: [7, 6] },
          { cefr: 'C2', totalWords: CEFR_WORD_COUNTS.C2, biomeId: 'sanctum_c2' },
        ];

    const computed = [];
    let cursor = 1;
    for (let i = 0; i < stages.length; i++) {
      const st = stages[i];
      const totalFloorsInCefr = Math.max(1, Math.round(st.totalWords / wpf));
      computed.push({
        cefr: st.cefr,
        totalWords: st.totalWords,
        biomeId: st.biomeId,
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
      // Vượt quá tầng cuối -> lặp mượt trong C2
      floorInCefr = ((gf - chosen.startFloor) % chosen.totalFloorsInCefr) + 1;
    }

    // Phân bổ đều phần dư số từ trên các tầng trong cùng bậc CEFR
    const baseWords = Math.floor(chosen.totalWords / chosen.totalFloorsInCefr);
    const remainder = chosen.totalWords % chosen.totalFloorsInCefr;
    const wordsInFloor = baseWords + (floorInCefr <= remainder ? 1 : 0);
    const wordOffset = (floorInCefr - 1) * baseWords + Math.min(floorInCefr - 1, remainder);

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
      wordsInFloor,
      wordOffset,
    };
  },
};

if (typeof window !== 'undefined') {
  window.ArenaConfig = ArenaConfig;
}

export default ArenaConfig;
