# BÁO CÁO KIỂM TOÁN TOÀN DIỆN (`arena-60s/` + `art-studio/`)

- **Ngày kiểm toán:** `2026-12-26`
- **Phạm vi:** Chỉ đọc mã nguồn (không chỉnh sửa bất kỳ file code game nào).
- **Trạng thái QA trình duyệt Cửa 2:** Bị chặn kết nối Chrome (`Could not find DevToolsActivePort at C:\Users\Admin\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`). Kết quả hình ảnh bên dưới phân biệt rõ giữa **phiên hiện tại** (bị chặn) và **bằng chứng chụp thực tế ở các lượt QA webview trước (`1280×800`)**.

---

## 1. Bảng Tổng Quan Tiến Độ (Chặng 1 → Chặng 6)

| Chặng | Nội dung chính | % ước tính | Trạng thái thực tế | Ghi chú bằng chứng |
| :--- | :--- | :---: | :--- | :--- |
| **Chặng 1** | Cấu trúc 2 folder, `eventBus`, 49 tầng, `layoutLoader`, Wave Director, Slime 3 cấp + `?`, `skinRegistry` | **~85%** | Chạy được, còn lỗi tích hợp | Có đủ folder & module (`src/core/`, `data/`, `enemies/`, `visuals/`); còn lỗi rò rỉ `Tab` Slime Tím qua `memory_bell`, lệch neo `bottom-center`, `game.js` phình `3,697` dòng. |
| **Chặng 2** | 3 loài quái mới (`wolfAnagram`, `batDictation` + `dictationQueue`, `mageCloze`), `enemyBase`, `enemyRegistry` | **~90%** | Chạy ổn định | Đủ 3 archetype tách riêng + `dictationQueue` `≥ 2.5s`; còn lỗi knockback/separation đẩy Sói lúc đang `dash`/`telegraph` và `skills: []` chưa có bộ thực thi. |
| **Chặng 3** | Bản đồ rẽ nhánh 5 nấc, Tiền tệ kép, 8 Di vật & Thương Nhân, 3 Sự kiện, 3 Boss | **~85%** | Chạy được, còn bug P1 | Bản đồ 5 nấc đạt mọi bất biến; 3 Boss & 3 Sự kiện chạy được. Còn bug: hạ Boss reset sạch Vàng/Di vật/Máu, `frost_rune` làm quái nhanh hơn, `keen_eye` vô hiệu trên Slime Đỏ, `showShop` thiếu `isFullHp`. |
| **Chặng 4** | Khu Trại (3 nút + bánh răng Cài đặt), 5 Vũ Khí + VFX/nội tại, Phòng Tập 2 Pha (`65/35`, giáp bất tử, 5 tim, `+6%` tốc/30s) | **~10%** | `[CHƯA LÀM]` | Màn hình chính (`index.html:2031-2090`) chưa có Kho Vũ Khí, Cài đặt, hiển thị Tinh Thạch. Phòng Tập hiện 1 pha, trần `10` con, không có giáp bất tử. |
| **Chặng 5** | Nạp CSV thật ~4.922 từ (`A1→C2`), cổng lên tầng `75–80% stage ≥ 2`, spillover 20–25%, chia bài 7 từ + Luật "3 KHÔNG", SRS `1→3→7→14→30` ngày, Export/Import JSON | **~15%** | `[P0] [CHƯA LÀM]` | Mới đóng gói ~300 từ A1 + 100 từ mẫu (`0` từ A2–C2); `loadCefrDataset()` chưa được gọi; SRS đang `10m/6h/1d/3d/7d` & lên bậc sau 1 lần đúng; chưa có backup JSON. |
| **Chặng 6** | Tích hợp PNG thật từ `art-studio/`, gói 7 phòng `a1-meadow` (`walkablePolygon`, `zones`, `floor_tile`), tối ưu refactor | **~15%** | `[CHƯA LÀM]` | `arena-60s/assets/a1/manifest.json` rỗng (`{"files":{}}`); `art-studio/ready-assets/a1-meadow/manifest.json` lệch schema với `CONTRACT.md`. |

---

## 2. Ma Trận Đối Chiếu Thiết Kế vs Code Thực Tế

### 2.1. Auditor 1 — Điều Khiển, Vòng Lặp, Camera, Audio/TTS & Hiệu Năng

| Tính năng | Trạng thái | Bằng chứng (`path:line` & hằng/hàm) | Ghi chú cụ thể |
| :--- | :---: | :--- | :--- |
| `event.code` chống Unikey | **ĐẠT** | `src/core/input.js:8-9,101,157-170`; `src/studyRoom.js:875,941-945,1044-1048`; `src/listeningRoom.js:502,568-572`; `src/visuals/mapOverlay.js:215-219`; `index.html:2407,2416-2419` | Toàn bộ đọc `e.code`. |
| `Tab`, `Esc`, `Backspace`, đổi mục tiêu | **LỆCH / CHƯA LÀM** `[P2]` | `src/core/input.js:104-170`; `src/core/game.js:1608-1611,1656-1752,1791-1850` | `Tab` gợi ý/nghe lại; `Esc` bỏ khóa (không có pause); chưa có `Backspace` trong chiến đấu; không nhận số/`-`/`Space` (`input.js:157`). |
| `Space + WASD` (`grace = 70ms`) | **ĐẠT / LỆCH NHẸ** `[P2]` | `src/core/config.js:131` (`spaceGraceMs: 70`); `src/core/input.js:13,164-166,178`; `src/core/game.js:2767-2775` | Trong `70ms` chỉ chặn `WASD`, phím chữ khác vẫn gõ được; `hitstopMs: 45` tạm dừng `input.step(dt)` kéo dài grace tối đa thêm `45ms`. |
| `Shift` Smart Auto-Evade | **LỖI** `[P1]` | `src/core/config.js:123-128`; `src/core/game.js:2255-2296` (`_chooseSmartEvadeAngle`) | Bỏ sót hoàn toàn `enemyProjectiles` (Dơi), `anagramOrbs` (Dơi Chúa), `dashLine` (Sói), `activeBoss.slamRing` (Slime Vua). |
| Va chạm khi lướt Dash | **LỆCH** `[P2]` | `src/core/game.js:2820-2828,2868,2871-2899` (`_resolveObstacleSliding`) | Không check `bossPillars`; khi cộng dồn `wind_step` + `phantom_step` (~`1192px/s` × `dt=0.05` = `59.6px/frame`) có thể xuyên trụ `r=40..42`. |
| Viewport Targeting & Mũi tên ngoài màn | **LỆCH** `[P2]` | `src/core/game.js:1624-1628` (`+24`); `src/visuals/renderer.js:1172,1240,1428` (`±60/±80`), `1767-1851` (`margin=22`) | Culling bảng từ rộng hơn `_isInViewport()`; mũi tên ngoài màn có thể đè HUD trên cùng và rung theo `shake`. |
| Micro-Knockback & Đạn homing | **LỆCH** `[P2]` | `src/core/config.js:136-137` (`knockbackPx: 7`, `finisherKnockback: 185`, `boltSpeed: 1320`); `src/core/game.js:3517-3540` | Ở `dt=0.05`, đạn bay `66px/frame` nhưng ngưỡng chạm cố định `d < 24` → dễ overshoot. |
| Hitstop | **ĐẠT** | `src/core/config.js:138` (`hitstopMs: 45`); `src/core/game.js:2003,2026,2057,2112,2767-2770` | Hoạt động đúng. |
| Camera Shake | **LỖI** `[P1]` | `src/core/game.js:697,2734-2743,3652-3655` (`_triggerShake`); `src/core/config.js:140` (`shakeDuration: 0.16`) | Không reset `this.shakeAmp = 0` khi hết rung; chia cố định cho `0.16s` khiến cú rung Boss (`14, 0.35s`) vọt lên `~30.6px`. |
| Camera Lerp | **ĐẠT / LỆCH** `[P2]` | `src/core/config.js:98` (`cameraLerp: 7.5`); `src/core/game.js:2799-2801` | Dùng `Math.min(1, dt * lerp)` phụ thuộc FPS (nên dùng `1 - Math.exp(-lerp * dt)`). |
| Web Audio SFX & `SmartTTS` | **LỖI** `[P1]` | `src/core/audio.js:22,40-57,98-120` | `speechSynthesis.speak(u)` chạy trong `setTimeout` **ngoài** `try/catch`, thiếu `u.onerror`, listener `voiceschanged` không gỡ được; `_noise()` tạo mới `AudioBuffer` mỗi lần gọi. |
| `rAF`, `dt` clamp, render nền | **ĐẠT / LỆCH** `[P2]` | `src/core/game.js:2714,2717`; `index.html:220` | Clamp `rawDt` `[0.001..0.05]` tốt; vẫn render canvas 60fps phía sau overlay toàn màn có `backdrop-filter: blur(3px)`. |
| Cleanup / Leak listener & timer | **LỖI** `[P1]` | `index.html:2453,2466-2477` (`hideOverlays`); `src/core/game.js:246-290` (`destroy`); `src/studyRoom.js:168`; `src/listeningRoom.js:125` | `hideOverlays()` **không gọi `studyRoom.close()`** → kẹt `isModalTyping() === true` và chạy ngầm timer! `game.destroy()` thiếu `tts.stop()` & `cleanupBat()`. `StudyRoom`/`ListeningRoom` thiếu `destroy()`. |
| `onEnter` màn `ENDED` | **LỆCH** `[P2]` | `src/core/game.js:1612`; `src/core/input.js:104-109` | Nhấn `Enter` sau Practice vẫn gọi `startRun()`; thiếu guard `!e.repeat`. |
| `ctx.shadowBlur` | **ĐẠT** | `src/visuals/renderer.js` (2002d), `src/visuals/skinRegistry.js` (1735d) | **0** lệnh `ctx.shadowBlur` thực thi. Vignette gradient tạo lại mỗi frame (`renderer.js:672-676`). |

### 2.2. Auditor 2 — Kho Từ Vựng, 49 Tầng, Thuật Toán Học & Lưu Trữ

| Tính năng | Trạng thái | Bằng chứng (`path:line` & hằng/hàm) | Ghi chú cụ thể |
| :--- | :---: | :--- | :--- |
| Công thức 49 tầng (`4.922` từ) | **ĐẠT** | `src/core/config.js:6-7,246-324`; `src/data/wordStore.js:153-200` (`buildFloorTable`) | `9+8+7+5+13+7 = 49` tầng, tổng `4.922`, chia đều phần dư không mất từ. |
| Số từ thật đang đóng gói | **LỖI / CHƯA LÀM** `[P0]` | `src/data/wordStore.js:351-1855,1928,2265,2335`; `src/core/game.js:103` | Chỉ có **300 từ A1** (`DEFAULT_WORDS`) + **100 từ mẫu** (`SAMPLE_100_WORDS`). **0 từ A2–C2**. `loadCefrDataset()` / `loadFromCsvText()` không hề được gọi. |
| Chất lượng dữ liệu mẫu & `wordStartIndex` | **LỆCH** `[P1]` | `src/data/wordStore.js:53-57,228-287,349-350,698-711,2017,2030-2038,2082-2102,2306-2326` | `"xenophobia"` gắn `cefr: "A1"`; 120 từ đầu gán `learned: true` giả qua `STARTER_TIER_PATTERN`; không cắt từ theo `wordStartIndex..wordEndIndex`; regex `/^[a-z]{2,14}$/` cắt bỏ từ dài/cụm từ. |
| Cổng lên tầng `75–80% stage ≥ 2` & spillover `20–25%` | **CHƯA LÀM** `[P0]` | `src/core/game.js:668-708,2761,3406-3462`; `src/core/runState.js:66-73` | Không tồn tại. Dọn hết quái là mở bản đồ; hạ Boss là sang tầng mới vô điều kiện. |
| Chia bài 7 từ + `rank` + Luật "3 KHÔNG" | **CHƯA LÀM** `[P1]` | `src/core/config.js:50` (`newWordsPerLesson: 10`); `src/data/wordStore.js:317-346,1855,2007-2062,2360-2362` | Đang chia **10 từ/bài**, không có `rank`, không lọc trùng chữ đầu/đồng nghĩa (`film`/`movie`, `house`/`home`, `skirt`/`dress`)/POS trong bài học. |
| SRS 5 nấc (`stage 0→5`) & Lịch ôn `1→3→7→14→30d` | **LỆCH** `[P1]` | `src/data/wordStore.js:17-24` (`REVIEW_INTERVALS_MS`), `2436-2442,2502,2536-2590`; `src/studyRoom.js:20,1239-1250` | Đang dùng **`10 phút → 6 giờ → 1 ngày → 3 ngày → 7 ngày`**; chỉ cần **1 lần** gõ sạch không `Tab` là thăng hạng (chưa có `cleanStreak` 2 lần). |
| Double-penalty & lỗi `completeLessonTier` | **LỖI** `[P2]` | `src/core/game.js:1874-1877,1902,2094`; `src/data/wordStore.js:2502,2536-2548` | Sai 1 ký tự gọi `markWeak`, xong từ lại giảm bậc & tăng `weakScore` lần 2; nhánh `tier === 2` giống hệt `tier === 1`; `rateWordReview('good')` với `level=1` nhảy hẹn 1 ngày. |
| Rổ trận `combatPool` & Cooldown 3–4 quái | **LỖI** `[P1]` | `src/core/game.js:489,542,626,872,922,1169,1322,2611,2649,2924`; `src/data/wordStore.js:2178,2226,2877,3044-3052` | `game.js` dựng `this.combatPool` nhưng **không bao giờ gọi `pickCombatWord()`** (mọi spawn đi qua `getWordForSpawn()` ưu tiên `SAMPLE_100_WORDS`). `recentIds` = `10`; `buildPracticePrompt()` chỉ né `1` từ cuối. |
| Phòng Học 4 bước & Phòng Nghe | **LỆCH** `[P1]` | `src/studyRoom.js:3,138,451,474-505,1103-1110`; `src/listeningRoom.js:2-4,432-459` | Thực tế là **2 giai đoạn khóa** (*Học Thẻ* + *Bài Tập 3 cấp 16/18/12 câu*). `listeningRoom.js` tách riêng và **không ghi SRS/weakScore**. |
| Phòng Tập 2 Pha (`65/35`, giáp bất tử, 5 tim, `+6%/30s`) | **CHƯA LÀM** `[P1]` | `src/core/game.js:1232-1281,2441,2636,3326-3340,3465-3501`; `src/data/wordStore.js:2987-3007` | Chỉ 1 pha thuần Slime `green` từ `reviewDeck` + weak; không có giáp bất tử hay pha 2 tăng tốc; **trần 10 con** (vi phạm luật `4–5` con trong `AGENTS.md`). |
| Lưu trữ (`localStorage` vs `IndexedDB`), Backup JSON & Migration | **LỖI / CHƯA LÀM** `[P0]`/`[P1]` | `src/data/wordStore.js:13-14,1928-1999,2915-2926`; `src/core/runState.js:9,21-52` | Chỉ `localStorage` đồng bộ (2 key `'arena_endless_v1'`, `'arena_meta_v1'`), **chưa có Export/Import JSON**. Migration khi đổi `schemaVersion` âm thầm **xóa sạch** `completedLessons`, `totalStudySec`, `lessonStats`, `lessonStars`, `reviewDeck`. |

### 2.3. Auditor 3 — Wave Director & 4 Dòng Quái Học Tập

| Tính năng | Trạng thái | Bằng chứng (`path:line` & hằng/hàm) | Ghi chú cụ thể |
| :--- | :---: | :--- | :--- |
| Wave Director 3 Pha (`0–15/15–65/65–100%`) | **ĐẠT** | `src/core/config.js:14-19`; `src/core/game.js:750-752,2347-2390,3368-3399` | Opening `2` (`2.6s`) → Phase 2 (`3–5`) → Phase 3 trần cứng `6` (F1–2) / `7` (F3+), refill `0.6–0.9s`, trống sân `0.35s`. |
| Trần quái ở Phòng Tập | **LỖI** `[P1]` | `src/core/game.js:3326-3339`; `src/core/config.js:154` | `practiceMaxActive = Math.min(10, c.maxActiveOnMap)` = **10 con** (vượt trần `6/7` và `4–5` con). |
| Soft Separation & Label Repulsion | **LỆCH** `[P2]` | `src/core/config.js:20-21`; `src/core/game.js:3045,3184-3199`; `src/visuals/renderer.js:1162-1305,1517-1543` | Bảng từ quái chính không lật xuống chân. Nhưng Soft Separation vẫn đẩy Sói lúc đang `telegraph`; `_drawBossExtraPlates` thiếu repulsion. |
| Luật cấm trùng chữ cái đầu | **LỆCH** `[P1]` | `src/core/game.js:2301-2345,2924`; `src/data/wordStore.js:2866,3037` | Rương đã tạo `puzzle` nhưng đi xa (`!this.activeChest`) không còn giữ chỗ chữ đầu; `counts[w.en[0]]` thiếu `.toLowerCase()`. |
| Mảng `skills: []` mở rộng | **CHƯA LÀM** | `src/enemies/enemyBase.js:13,40,72,122-125` | Đã chuẩn hóa field ở cả 4 archetype nhưng chưa có code thực thi. |
| Slime 3 cấp + Red `shellCracked` | **LỖI** `[P1]` | `src/enemies/slimeSystem.js:153-175,301-308,344-347`; `src/core/game.js:1849,1885-1890` | Tỷ lệ F1 `45/40/15` đúng. Lỗi: `game.js:1849` **reset `wrongFirstCharCount = 0`** mỗi khi khóa lại; `game.js:1887` đếm nhầm lỗi giữa từ (`typedIdx > 0`). |
| Slime Tím `?` HARD `Tab` lock | **LỖI NGHIÊM TRỌNG** `[P0]` | `src/core/game.js:1696-1713` (`_handleTabHint`); `src/enemies/slimeSystem.js:224-238,293-295` | Khi có di vật **`memory_bell`**, nhánh `game.js:1696` không chặn Slime Tím `?` / Đỏ chưa nứt → gọi `_revealFreeHintLetter()` và **đọc to từ bí mật qua `speakWord()`**! |
| Sói Đảo Chữ (`wolfAnagram`) | **LỖI** `[P1]` | `src/data/wordStore.js:119-145`; `src/enemies/wolfAnagram.js:178-292,396-408`; `src/core/game.js:369-403,3045,3519-3526` | State machine, Counter-Break `160px`, choáng trụ `0.8s` đúng. Lỗi: đạn knockback vẫn đẩy Sói lúc đang `dash`/`telegraph`; Soft Separation đẩy Sói lúc `telegraph`. |
| Dơi Sóng Âm (`batDictation` + `dictationQueue`) | **ĐẠT** | `src/core/dictationQueue.js:11,20,75-125`; `src/enemies/batDictation.js:48,74-76,162-170`; `src/core/game.js:1683-1693,2123-2124,3216-3224` | Spacing `≥ 2.5s` round-robin, đạn bị cột chặn, `Tab` nghe lại miễn phí giữ Combo, dọn queue sạch khi chết (gọi đúp `cleanupBat` vô hại ở `:2124`). |
| Pháp Sư Cổ Ngữ (`mageCloze`) | **ĐẠT / LỆCH** `[P2]` | `src/enemies/mageCloze.js:56-78,133-198`; `src/core/game.js:343-354,3242-3265,3311-3321`; `src/visuals/renderer.js:1854-1951` | Cap `1/2`, ring `1.35s / 62px`, banner cố định trên cùng đúng. Nhỏ: vòng vẫn nổ dù Mage đã chết; style banner không đổi màu khi `hard`; `key` thiếu `sentence`. |
| Boss nằm chung `this.slimes` | **LỖI** `[P1]` | `src/core/game.js:1212,2197-2211` (`_triggerChainLightning`) | Sét Lan của thẻ trừ thẳng `boss.wordsLeft` mà không cập nhật `currentBar`/`barProgress`. |

### 2.4. Auditor 4 — Bản Đồ 5 Nấc, Kinh Tế, Di Vật, Sự Kiện, 3 Boss & Khu Trại

| Tính năng | Trạng thái | Bằng chứng (`path:line` & hằng/hàm) | Ghi chú cụ thể |
| :--- | :---: | :--- | :--- |
| Bản đồ Rẽ nhánh 5 nấc + `mapOverlay` | **ĐẠT** | `src/data/mapGenerator.js:26,85-90,105-256,274-481`; `src/visuals/mapOverlay.js:206-225` | Đủ mọi bất biến (`0` ngõ cụt, `0` `elite→elite`, `0` `shop→shop`, `0` cắt chéo, Nấc 4 có `shop`, Nấc 5 hội tụ `boss`). Hỗ trợ click & `Digit1/2/3`. |
| Kinh tế 2 tiền tệ (`gold` / `shards`) | **ĐẠT / LỖI** `[P1]` | `src/core/runState.js:9,21-64,86-87`; `src/core/game.js:657-677,837-885,2756-2762` | Reset `gold = 0` đúng, lưu `shards` bền đúng. **LỖI:** Hạ Boss gọi `startRun(this.floor + 1)` → **xóa sạch `gold`, `activeRelics`, `cards`, reset HP/maxHp/shield về 100/100/0**; 5 xu rơi khi vỡ thanh Boss bị xóa sau `1.5s` trước khi hút hết. |
| 8 Di vật chức năng | **LỖI** `[P1]` | `src/data/relics.js:7-72`; `src/core/game.js:461,792-794,1138-1144,1696-1713,2229,2989,3143,3506,3527`; `src/enemies/slimeSystem.js:89-91,224-238` | `0` di vật tự giết không gõ. **3 bug P1:** (1) **`frost_rune`** đặt `slowFactor = 0.70` trong khi mặc định là `0.62` (mua xong quái đi *nhanh* hơn!); (2) **`keen_eye`** vô tác dụng trên Slime Đỏ chưa nứt (đúng là không đụng Slime Tím); (3) **`memory_bell`** đốt lượt vô ích & đọc to từ của Slime Tím/Đỏ chưa nứt. |
| Thương Nhân (`shopSystem` + `shopOverlay`) | **LỖI** `[P2]` | `src/core/game.js:1039-1071`; `src/visuals/shopOverlay.js:32-42,96`; `src/core/shopSystem.js:75-77` | `game.js` không truyền `player`/`isFullHp` vào `showShop()` → nút Hồi `+1 Tim` vẫn bật sáng khi đầy `100/100` HP rồi báo lỗi khi bấm. |
| 3 Sự kiện (`?`) | **ĐẠT / LỆCH** `[P2]` | `src/rooms/specialRooms.js:85-340`; `src/core/game.js:977-1024,2640-2649,3412-3419` | Khóa `resolved = true` chống nhận thưởng kép. Nhỏ: *Đền Phục Thù* gọi `buildPracticePrompt()` ép mọi quái về `'green'` và có thể lặp từ thay vì chạy đúng 8 từ yếu. |
| 3 Boss (`kingSlime`, `batLord`, `archMage`) | **ĐẠT / LỆCH** `[P1]`/`[P2]` | `src/enemies/bosses/kingSlime.js:11-378`; `batLord.js:16-357`; `archMage.js:59-384`; `game.js:1228,1648-1652,1715-1723`; `renderer.js:1191` | Cả 3 Boss hoạt động đúng luồng. Nhỏ ở *Đại Pháp Sư*: frame 0 nháy Cloze banner trước `update()`; `Tab` trên Trụ có thể lộ chữ cuối vốn đang hiển thị sẵn; `memory_bell` không bật `clozeHintVisible` ở Pha 3. |
| Khu Trại (3 nút + Cài đặt) & 5 Vũ Khí | **CHƯA LÀM** | `index.html:2031-2090` | Chưa có nút *Vào Hầm Ngục*, *Kho Vũ Khí*, bánh răng *Cài đặt*, hiển thị *Tinh Thạch* ngoài màn chính, và hệ thống 5 Vũ Khí + VFX. |

### 2.5. Auditor 5 — Kiến Trúc (`eventBus` + `CONTRACT.md`), Săn Bug Ẩn & UI Sạch

| Tính năng | Trạng thái | Bằng chứng (`path:line` & hằng/hàm) | Ghi chú cụ thể |
| :--- | :---: | :--- | :--- |
| Circular dependency & `shadowBlur` | **ĐẠT** | Toàn bộ cây `src/` | **0** circular dependency; **0** `ctx.shadowBlur` thực thi. |
| Hợp đồng `CONTRACT.md` (Manifest & Layout) | **LỆCH** `[P1]` | `arena-60s/assets/a1/manifest.json:1-3`; `art-studio/ready-assets/a1-meadow/manifest.json:1-183`; `src/data/layoutLoader.js:42-104`; `src/core/game.js:2894-2898` | `arena-60s/assets/a1/manifest.json` rỗng; `art-studio/ready-assets/a1-meadow/manifest.json` là manifest gói 7 phòng (`rooms[]`), không có `"files"`. `resolveLayout()` bỏ rơi `walkablePolygon`, `paths`, `playerSpawn`, `zones` (raw ratio). `game.js` vẫn kẹp hình chữ nhật `2400×1600`. |
| Hợp đồng `CONTRACT.md` (Anchor & `floor_tile`) | **LỆCH** `[P1]` | `art-studio/CONTRACT.md:14,29`; `src/visuals/skinRegistry.js:10-20,93,153,286,370,689,886,1114,1353,1713-1714`; `src/visuals/renderer.js:248` | Nhánh PNG neo `bottom-center`, nhưng toàn bộ `fallbackDraw` vẽ tâm quanh `(x, y)` (chân tràn xuống `+6..+15px`). Thiếu key `'floor_tile'`. Mọi `obs.kind` đều bị ép vẽ `'pillar'`. |
| Chồng chéo `UPGRADE_CARDS` vs `RELICS` & Dead code | **LỖI** `[P1]`/`[P2]` | `src/core/config.js:191-240`; `src/data/relics.js:7-72`; `src/core/game.js:1442-1463,2115-2118` | Trùng ID `chain_lightning`, `keen_eye` & công dụng `frost_bolts`/`frost_rune` (kích hoạt kép khi kết liễu). `_openCardDraft()` / `CARD_PICK` là dead code nhưng `UPGRADE_CARDS` vẫn còn dùng ở Rương Cổ Ngữ. |
| Luật CẤM chữ kỹ thuật trên UI | **ĐẠT (0 từ cấm cứng)** | Toàn bộ file UI | **0** hit `FPS`, `WPM`, `CSV`, `SRS`, `hitbox`, `AoE`, `px`, `debug`, `JSON`, `Stage`, `Cooldown` trên màn chơi. Một vài từ tiếng Anh game thô nên Việt hóa sau: `"COMBO"` (`index.html:1796`), `"Boss"`/`"BOSS"` (`mapOverlay.js:17`, `game.js:649,665,700,1432,2035`, `renderer.js:1337`). |
| Vẽ trùng khiên, event mồ côi & 28 `window.*` | **CHƯA TỐI ƯU** `[P2]` | `skinRegistry.js:118-128` + `renderer.js:529-531`; `eventBus.js:10,13,18,19`; `wordStore.js:3138-3141` | Vẽ 2 vòng khiên chồng lên Hiệp Sĩ; 4 event `GOLD_COLLECTED`, `RELIC_ACQUIRED`, `CLOZE_BANNER_SET`, `FLOOR_CLEARED` chưa có subscriber; 28 global gắn lên `window.*` (4 biến không có tiền tố `Arena*`). |

---

## 3. Kết Quả Chạy Thật Trình Duyệt (`1280×800`)

- **Phiên kiểm toán hiện tại (`fd7646e8`):** **Bị chặn** do Chrome chưa bật remote debugging (`DevToolsActivePort` ENOENT tại `C:\Users\Admin\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`). Không thể tự đo lại FPS hay mở thêm Shop/Event/Map trong phiên này.
- **Đối chiếu bằng chứng ảnh chụp thật đã xác thực ở các lượt QA webview trước (`1280×800`, 0 Console Error):**
  - Trang chủ & vào Nấc 1: HUD `A1 · Tầng 1/9 · Còn 24 quái` → `Còn 22 quái`, nhặt Vàng `🪙 0 → 🪙 16`, `×2 COMBO`, trượt cột đá góc trên trái mượt (`cf406832`).
  - Slime Đỏ nứt vỏ bằng `Tab`: hiện vết nứt trắng răng cưa rõ nét, bảng vàng `💥 biểu đồ` / `c _ a _ t`, chữ nổi dời xuống dưới chân nhưng **mờ nhanh sau `0.4s`** trên nền đá xám (`07e96820`).
  - Boss 1 (`?boss=1`): thanh máu 3 đoạn *Slime Vua Nuốt Chữ* + vòng đỏ `130px`.
  - Boss 2 (`?boss=2`): thanh máu 3 đoạn *Dơi Chúa Hắc Âm* + Cầu Đảo Chữ `[ c · h · i · r · a ]`.
  - Boss 3 (`?boss=3`): thanh máu 3 đoạn *Đại Pháp Sư Cổ Ngữ* kèm `🛡️ Khiên`, 2 Trụ Bảo Vệ nối tia vàng. **Lỗi bố cục thực tế:** Ở khung hình xuất phát, mũ/đầu Đại Pháp Sư **hơi chạm mép dưới thanh máu Boss** (ảnh `final_step_25.png`).
- **Hạng mục chưa kiểm chứng trực tiếp trên trình duyệt trong phiên này:** Luồng đầy đủ `Map 5 nấc → Event → Shop → Boss defeat → F5 giữ Tinh Thạch`, Sói húc cột & Dơi 2 con cùng đọc trên trình duyệt thật (đã kiểm chứng ở unit test Node ESM trước đó).

---

## 4. Top 10 Vấn Đề Quan Trọng Nhất (Xếp theo `P0 → P1 → P2`)

1. **`[P0]` Kho từ thực tế mới chỉ có 300 từ A1 + 100 từ mẫu (0 từ A2–C2)** — `src/data/wordStore.js:1854-1855, 2265, 2335`.
2. **`[P0]` Rò rỉ khóa `Tab` của Slime Tím `?` (và đọc to từ bí mật) qua `memory_bell`** — `src/core/game.js:1696-1713`.
3. **`[P0]` Thiếu cổng lên tầng `75–80% stage ≥ 2` & spillover `20–25%` từ yếu** — `src/core/game.js:668-708, 3406-3462`.
4. **`[P0]` Chưa có Export/Import JSON sao lưu tiến độ học** — `src/data/wordStore.js:1951-2004`.
5. **`[P1]` Hạ Boss gọi `startRun(floor + 1)` xóa sạch Vàng, Di vật, Thẻ, Máu & Khiên** — `src/core/game.js:2756-2762, 837-885`.
6. **`[P1]` Di vật `frost_rune` làm quái đi nhanh hơn (`0.70` vs `0.62` mặc định)** — `src/core/game.js:2989`.
7. **`[P1]` Di vật `keen_eye` vô hiệu trên Slime Đỏ chưa nứt & `memory_bell` đốt lượt vô ích** — `src/enemies/slimeSystem.js:224-238`, `src/core/game.js:792-794, 1696-1713`.
8. **`[P1]` `Camera Shake` không reset `shakeAmp` & nhân sai tỷ lệ (`30.6px`), `hideOverlays()` thiếu `studyRoom.close()`, `SmartTTS.speak()` ngoài `try/catch`** — `src/core/game.js:2734-2743, 3652-3655`, `index.html:2466-2471`, `src/core/audio.js:40-50`.
9. **`[P1]` `combatPool` bị bỏ quên khi spawn, migration `schemaVersion` xóa thống kê học/reviewDeck, `showShop()` thiếu `isFullHp`, Sói bị đẩy lúc `dash`/`telegraph`, `chain_lightning` trừ thẳng `boss.wordsLeft`, `_chooseSmartEvadeAngle()` bỏ sót đạn/cầu/dash/slam** — xem `CODEX_BRIEF.md`.
10. **`[P1/P2]` Lệch hợp đồng `art-studio/CONTRACT.md` (manifest, `walkablePolygon`, anchor `bottom-center` fallback vs PNG, thiếu `floor_tile`), chồng chéo `UPGRADE_CARDS` vs `RELICS`, và `game.js` phình `3,697` dòng.**
