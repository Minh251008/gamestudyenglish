/* ============================================================================
   CẤU HÌNH CẢM GIÁC CHƠI, PHÒNG HỌC & LEO TẦNG
   Bạn có thể tự mở file này để chỉnh số từ mỗi bài, tốc độ, lực đẩy...
   ============================================================================ */
window.ArenaConfig = {
  // --- Cấu hình Phòng Học (chuẩn The Forum) & Rổ Từ ---
  newWordsPerLesson: 10,   // Số từ mới mỗi bài học (10 từ/bài chuẩn The Forum)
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
      listenReplays: 3,
      timers: { tf: 35, mcq: 45, mcq_cloze: 45, listen_mcq: 45, listen_type: 30, cloze: 60, write_en: 60, match: 0 },
    },
    2: {
      count: 18,
      passPct: 80,
      strict: false,
      allowMeaningHint: true,
      listenReplays: 2,
      timers: { tf: 25, mcq: 30, mcq_cloze: 30, listen_mcq: 30, listen_type: 20, cloze: 45, write_en: 45, match: 0 },
    },
    3: {
      count: 12,
      passPct: 100,
      strict: true,
      allowMeaningHint: false,
      listenReplays: 1,
      timers: { tf: 15, mcq: 20, mcq_cloze: 20, listen_mcq: 20, listen_type: 20, cloze: 30, write_en: 30, match: 0 },
    },
  },

  // --- Bản đồ rộng 2400×1600 & Biên an toàn ---
  worldWidth: 2400,        // Chiều rộng bản đồ
  worldHeight: 1600,       // Chiều cao bản đồ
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
  baseFloorEnemies: 18,      // Tổng số Slime của Tầng 1 (18 con)
  enemiesPerFloorStep: 6,    // Mỗi tầng sau tăng thêm 6 quái (24, 30, 36...)
  maxFloorEnemies: 60,       // Trần tổng quái mỗi tầng ở các tầng sâu
  startConcurrent: 2,        // Số quái xuất hiện mở màn ở Pha 1 (1–2 con)
  midConcurrentBase: 4,      // Giới hạn quái cùng lúc ở Pha 2 (tăng theo tầng)
  peakConcurrentBase: 6,     // Giới hạn quái cùng lúc ở Pha 3 cao trào (tăng theo tầng)
  maxPeakConcurrent: 12,     // Trần tối đa quái sống cùng lúc để giữ mượt 60fps & dễ đọc chữ
  maxActiveOnMap: 12,        // Giới hạn chung cho Sân Luyện Tập / Slime Vua gọi đàn
  spawnIntervalStart: 2.6,   // Nhịp sinh quái ở đầu tầng (giây)
  spawnIntervalPeak: 0.9,    // Nhịp sinh nhanh nhất ở cao trào cuối tầng (giây)
  emptyArenaRespawnDelay: 0.35, // Chống trống sân: hết quái sống -> gọi đợt mới sau 0.35s
  slimeSeparationRadius: 68, // Khoảng cách đẩy giãn mềm giữa các Slime (px)
  slimeSeparationForce: 140, // Lực đẩy giãn mềm (px/giây) để đàn Slime tản vòng cung
  slimeSpeedBase: 66,        // Tốc độ cơ bản Slime thường
  slimeSpeedPerFloor: 3.4, // Tốc độ tăng dần theo từng tầng
  slimeAttackRange: 94,    // Khoảng cách Slime dừng lại gồng nhảy dậm
  slimeWindupSec: 0.56,    // Thời gian báo vòng đỏ trước khi dậm (giây)
  slimeJumpRadius: 58,     // Bán kính vòng đỏ nhảy dậm
  slimeAttackCd: 2.4,      // Thời gian nghỉ giữa 2 lần nhảy dậm

  // --- Rương Cổ Ngữ ---
  chestActivateRadius: 130,// Bán kính vòng sáng quanh rương để mở 3 viên ngọc

  // --- Chọn Thẻ Nâng Cấp giữa tầng ---
  cardLockSec: 0.4,        // Khóa bấm nhầm 0.4s khi bảng 3 thẻ vừa mở

  // --- 8 Thẻ Nâng Cấp Roguelite (đúng 1 câu tiếng Việt tự nhiên) ---
  UPGRADE_CARDS: [
    {
      id: 'chain_lightning',
      icon: '⚡',
      name: 'Sét Lan',
      desc: 'Hoàn thành từ giật tia sét làm suy yếu một Slime gần bên để bạn dễ dứt điểm.',
    },
    {
      id: 'frost_bolts',
      icon: '❄️',
      name: 'Đạn Băng',
      desc: 'Mỗi chữ gõ đúng phủ băng làm chậm bước nhảy của Slime mục tiêu rõ rệt.',
    },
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
    {
      id: 'keen_eye',
      icon: '👁️',
      name: 'Mắt Tinh Tường',
      desc: 'Với các từ đã học đang bị ẩn chữ, tự động hé lộ thêm chữ cái cuối cùng.',
    },
  ],
};
