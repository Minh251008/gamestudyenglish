# CODEX BRIEF — KIẾN TRÚC, BUG P0/P1 & NỢ KỸ THUẬT (`arena-60s/`)

Tài liệu kỹ thuật súc tích dành cho **ChatGPT Codex** rà soát, vá lỗi và tái cấu trúc an toàn `d:\gamestudy\arena-60s\`.
**Mọi phát hiện đều trích dẫn trực tiếp `path:line` từ mã nguồn hiện tại (chưa chỉnh sửa).**

---

## 1. Sơ Đồ Kiến Trúc & Dòng Chảy Dữ Liệu

```text
index.html (<script type="module"> + classic studyRoom.js / listeningRoom.js)
  ├── InputController (src/core/input.js, 193d)       [event.code, Space+WASD 70ms, Shift, Tab, Esc]
  ├── ArenaConfig (src/core/config.js, 331d)          [CEFR_WORD_COUNTS, Wave Director, enemy/relic consts]
  ├── ArenaWordStore (src/data/wordStore.js, 3,142d)  [buildFloorTable, SAMPLE_100_WORDS, DEFAULT_WORDS, SRS]
  ├── RunState (src/core/runState.js, 210d)           [gold reset/run, shards in localStorage, map nodes]
  ├── MapGenerator (src/data/mapGenerator.js, 485d)   [5-tier planar DAG, Mulberry32]
  ├── Relics / Shop / SpecialRooms                    [relics.js (90d), shopSystem.js (125d), specialRooms.js (354d)]
  ├── LayoutLoader (src/data/layoutLoader.js, 127d)   [data/layouts/a1_default.json -> x/y pixels + fallback]
  ├── Enemy Archetypes + Registry                     [enemyBase.js (149d), slimeSystem.js (359d), wolfAnagram.js (415d),
  │                                                    batDictation.js (177d), mageCloze.js (251d), enemyRegistry.js (94d)]
  ├── Bosses                                          [bosses/index.js (61d), kingSlime.js (385d), batLord.js (363d), archMage.js (395d)]
  ├── DictationQueue (src/core/dictationQueue.js, 134d) & ArenaAudio/SmartTTS (src/core/audio.js, 195d)
  ├── EventBus (src/core/eventBus.js, 62d)            [on / off / emit + EVENTS]
  └── ArenaGame (src/core/game.js, 3,697d)            [rAF loop, Wave Director, combat, projectiles, coins, relics, bosses]
        ├── ArenaRenderer (src/visuals/renderer.js, 2,002d)  -> SkinRegistry (src/visuals/skinRegistry.js, 1,735d)
        ├── MapOverlay (src/visuals/mapOverlay.js, 249d)
        └── ShopOverlay (src/visuals/shopOverlay.js, 284d)
```

### Quy tắc phụ thuộc hiện tại
- **0 circular dependencies** trong toàn bộ đồ thị ESM (`game.js` là orchestrator cuối).
- **0 lệnh `ctx.shadowBlur` thực thi** trong `renderer.js` và `skinRegistry.js`.

### Top 7 File Lớn Nhất (Cần Ưu Tiên Tách Module)
1. `src/core/game.js` — **3,697 dòng** (130 KB) — `_finishWordOnSlime` (~208d), `_spawnSlimeFromMapEdge` (~205d), boss/relic/event/coin/wave đều dồn chung.
2. `src/data/wordStore.js` — **3,142 dòng** (166 KB) — chứa cứng `SAMPLE_100_WORDS` + `DEFAULT_WORDS` chung với logic SRS/CSV/pool.
3. `index.html` — **2,618 dòng** (94 KB) — CSS + DOM + bootstrap + End Drill + Review Picker chung 1 file.
4. `src/studyRoom.js` — **2,002 dòng** (78 KB) — classic script, `_bindDomEvents` (~280d).
5. `src/visuals/renderer.js` — **2,002 dòng** (72 KB) — `render` (~397d), `_drawWordPlates` (~272d).
6. `src/visuals/skinRegistry.js` — **1,735 dòng** (54 KB) — `drawFallbackSlime` (~404d).
7. `src/listeningRoom.js` — **1,009 dòng** (36 KB) — classic script, trùng helper với `studyRoom.js`.

---

## 2. Danh Sách Bug & Edge-Case Cần Vá (P0 & P1)

### P0-1. Rò rỉ khóa cứng `Tab` của Slime Tím `?` (và Đỏ chưa nứt) qua `memory_bell`
- **File:** `src/core/game.js:1696-1713` (đối chiếu `src/enemies/slimeSystem.js:224-238, 293-295`).
- **Logic lỗi:**
  ```js
  if (this.memoryBellRemaining > 0 && !(target.species === 'boss_arch_mage' && target.invulnerable)) {
    const revealed = this._revealFreeHintLetter(target);
    if (revealed || target.word.en) {
      this.memoryBellRemaining -= 1;
      ...
      this.audio.speakWord(target.word.en);
  ```
- **Nguyên nhân gốc:** Nhánh `memory_bell` chạy trước `handleSlimeHint(target)` mà không chặn `wall` (`!learned`) hoặc `red` chưa nứt, lại còn fallback `|| target.word.en` nên luôn tốn 1 lượt kể cả khi `revealed === false`, rồi **đọc to từ bí mật**.
- **Hành vi kỳ vọng:** Chặn sớm `wall` / `!word.learned` / `red` chưa nứt (để `handleSlimeHint` xử lý nứt vỏ Đỏ hoặc từ chối Tím `?`); chỉ trừ `memoryBellRemaining` khi `revealed === true`.

### P0-2. Chưa nạp dữ liệu thật 4.922 từ (`A1–C2`), thiếu Export/Import JSON & cổng lên tầng
- **File:** `src/data/wordStore.js:1854-1855, 1951-2004, 2265, 2335`; `src/core/game.js:103, 668-708, 3406-3462`.
- **Nguyên nhân gốc:** Mới nhúng 300 từ A1 (`DEFAULT_WORDS`) + 100 từ mẫu (`SAMPLE_100_WORDS`, trong đó `"xenophobia"` bị gắn `"cefr": "A1"` ở `wordStore.js:349-350,698-711`). `loadCefrDataset()` không bao giờ được gọi; chưa có xuất/nhập JSON backup; chưa có điều kiện `75–80%` từ đạt `stage >= 2` mở Boss hay spillover `20–25%`.
- **Hành vi kỳ vọng:** Nạp bộ từ thật A1–C2 (Chặng 5), sửa regex `/^[a-z]{2,14}$/` (`wordStore.js:2017`) nếu cần giữ từ dài/cụm từ, tính lại `countsByCefr` sau khi lọc (`wordStore.js:2306-2326`), thêm Export/Import JSON an toàn, và chốt lại rule cổng lên tầng với chủ dự án.

### P1-1. Hạ Boss gọi `startRun(this.floor + 1)` xóa sạch tiến trình ván chơi
- **File:** `src/core/game.js:657-677, 837-885, 2752-2764, 3144`.
- **Nguyên nhân gốc:** Sau `1.5s` kể từ `BOSS_DEFEATED`, `_step()` gọi `this.startRun(this.floor + 1)` khiến `cards = {}`, `activeRelics = []`, `gold = 0`, `shopRerollCount = 0`, `hp/maxHp/shield` reset về `100/100/0`. Ngoài ra 5 đồng vàng văng ra khi vỡ thanh Boss (`game.js:657-659`) không được bật `magnetRadius = 9999` và bị xóa mất sau `1.5s`.
- **Hành vi kỳ vọng:** Quyết định rõ giữa *Reset mỗi tầng (tặng Tinh Thạch)* vs *Giữ Di vật/HP sang tầng sau* (hiện đang lẫn cả 2); đồng thời luôn auto-vacuum sạch vàng trước khi đóng phòng Boss.

### P1-2. Di vật `frost_rune` (50g) làm quái đi NHANH HƠN mặc định
- **File:** `src/core/game.js:2989` (so với `src/data/relics.js:16-23`, `kingSlime.js:191`, `batLord.js:285`, `archMage.js:199`).
- **Logic lỗi:**
  ```js
  const slowFactor = (this.runState && hasRelic(this.runState, 'frost_rune')) ? 0.70 : 0.62;
  ```
- **Hành vi kỳ vọng:** Mặc định không có di vật không nên làm chậm mạnh hơn `frost_rune` (hoặc `frost_rune` phải mạnh hơn `0.62`, ví dụ `0.55` / hoặc tách rõ `slowTimer` thường vs `frost_rune` = `0.70` / không di vật = `0.85`).

### P1-3. Di vật `keen_eye` (60g) vô hiệu trên Slime Đỏ chưa nứt (và Card `keen_eye` vô hiệu trên Cam)
- **File:** `src/enemies/slimeSystem.js:84-91, 224-238` vs `src/core/game.js:788-794, 1139-1144, 2164-2166, 2652-2654`.
- **Nguyên nhân gốc:** `game.js` ghi `word.visible[0] = true` (cho Red) và `visible[len - 1] = true` (cho Card), nhưng `getSlimePrompt()` return sớm `chars: []`, `showLine2: typedIdx > 0` khi `tier === 'red' && !cracked`, còn `getBaseVisibleMask()` bỏ qua `word.visible` của `orange`.
- **Hành vi kỳ vọng:** Khi có Relic `keen_eye`, cho phép `getSlimePrompt()` hiện đúng 1 chữ cái đầu (`visible[0]`) trên Slime Đỏ chưa nứt — **giữ nguyên ẩn hoàn toàn trên Slime Tím `?` (`wall`)**.

### P1-4. `Camera Shake` không reset `shakeAmp` & nhân sai biên độ (`30.6px`)
- **File:** `src/core/game.js:697, 2734-2743, 3652-3655`, `src/core/config.js:140`.
- **Nguyên nhân gốc:** `_step()` chia `this.shakeTimer / this.cfg.shakeDuration` (`0.16s` cố định) thay vì lưu `this.shakeDurationCur = dur`; và khi `shakeTimer <= 0`, không reset `this.shakeAmp = 0`.
- **Hành vi kỳ vọng:** Lưu `this.shakeDurationCur = Math.max(0.01, dur)` và reset `this.shakeAmp = 0` trong nhánh `else`.

### P1-5. `hideOverlays()` thiếu `studyRoom.close()` → kẹt toàn bộ bàn phím & chạy ngầm timer
- **File:** `index.html:2453, 2466-2477`.
- **Nguyên nhân gốc:** `hideOverlays()` gọi `listeningRoom.close()` nhưng chỉ gọi `studyOverlay.classList.add('hidden')` mà quên `studyRoom.close()`, khiến `studyRoom.open === true` mãi và `isModalTyping()` khóa chết mọi phím.
- **Hành vi kỳ vọng:** Gọi `if (typeof studyRoom !== 'undefined' && studyRoom.open) studyRoom.close();`.

### P1-6. `SmartTTS.speak()` gọi `speechSynthesis.speak()` ngoài `try/catch` + thiếu `onerror`
- **File:** `src/core/audio.js:22, 40-57`.
- **Hành vi kỳ vọng:** Đưa nội dung trong callback `setTimeout` vào `try/catch`, thêm `u.onerror = () => {}`, gán `this.timer = null` trong `stop()`, và giữ reference handler `voiceschanged` để gỡ khi `destroy()`.

### P1-7. `_chooseSmartEvadeAngle()` bỏ sót đạn Dơi, Cầu Chữ Xáo, vạch lao Sói & vòng dậm Boss
- **File:** `src/core/game.js:2255-2296`.
- **Hành vi kỳ vọng:** Tính thêm điểm phạt cho đoạn giao/khoảng cách với `this.enemyProjectiles`, `this.anagramOrbs`, `s.dashLine`, và `this.activeBoss.slamRing`; kiểm tra ray/step thay vì chỉ kiểm tra điểm cuối để tránh lướt xuyên trụ.

### P1-8. Knockback đạn & Soft Separation làm lệch Sói lúc `dash` / `telegraph`
- **File:** `src/core/game.js:3045, 3519-3526`; `src/enemies/wolfAnagram.js:75-76, 218`.
- **Hành vi kỳ vọng:** Bỏ qua knockback đạn khi `wolf.state === 'dash' || wolf.state === 'telegraph'` và bỏ qua Soft Separation khi `wolf.state === 'telegraph'` để hành lang báo đỏ không trượt ngang.

### P1-9. `activeBoss` nằm chung `this.slimes` → `chain_lightning` trừ thẳng `boss.wordsLeft`
- **File:** `src/core/game.js:461-485, 1212, 2197-2211`.
- **Hành vi kỳ vọng:** Loại trừ `s.isBoss` trong `_triggerChainLightning` (chỉ stun nhẹ nếu muốn) và gộp chung `_triggerChainLightning` với `_triggerRelicChainLightning`.

### P1-10. `showShop()` không truyền `isFullHp` / `player`
- **File:** `src/core/game.js:1039-1071`; `src/visuals/shopOverlay.js:32-42, 96`.
- **Hành vi kỳ vọng:** Truyền `player: this.player` (hoặc `isFullHp: this.player.hp >= this.player.maxHp`) để nút Hồi `+1 Tim` tự disable khi máu đầy `100/100`.

### P1-11. Migration `schemaVersion` làm mất sạch thống kê học & `reviewDeck`
- **File:** `src/data/wordStore.js:1928-1984`.
- **Nguyên nhân gốc:** Nhánh migration chỉ copy `bestFloor` và `wordProgress` khớp `this.wordById` (mà lúc đó chỉ mới có `DEFAULT_WORDS`), làm rớt sạch `completedLessons`, `totalStudySec`, `todayStudySec`, `lessonStats`, `flashcardsDone`, `lessonStars`, `reviewDeck`.
- **Hành vi kỳ vọng:** Giữ nguyên mọi trường người dùng khi migrate & chạy lọc `wordById` sau khi đã nạp đủ từ; thêm cảnh báo/backup trước khi reset khi `JSON.parse` lỗi.

### P1-12. `Slime Đỏ` reset `wrongFirstCharCount` khi khóa lại & đếm sai lỗi giữa từ
- **File:** `src/core/game.js:1849, 1885-1890`.
- **Hành vi kỳ vọng:** Không reset `best.wrongFirstCharCount = 0` khi re-lock; chỉ gọi `handleWrongFirstChar(target)` khi `target.typedIdx === 0`.

### P1-13. `combatPool` bị bỏ quên & Phòng Tập vượt trần `4–5` con + lệch SRS
- **File:** `src/core/game.js:2649, 2924, 3327`; `src/data/wordStore.js:17-24, 2552-2578, 3054-3067`.
- **Chi tiết:** Toàn bộ spawn thường đi qua `getWordForSpawn()` bỏ qua `this.combatPool`; `practiceMaxActive = Math.min(10, 12)` = **10 con** (vi phạm `AGENTS.md`: `4–5` con); `REVIEW_INTERVALS_MS` là `10m/6h/1d/3d/7d` (chưa phải `1/3/7/14/30d`), thăng hạng sau `1` lần sạch (chưa phải `2` lần).

### P1-14. Lệch Hợp Đồng `art-studio/CONTRACT.md` (Manifest, Schema phòng & Anchor `bottom-center`)
- **File:** `art-studio/CONTRACT.md:14, 29`; `art-studio/ready-assets/a1-meadow/manifest.json:1-183`; `src/data/layoutLoader.js:42-104`; `src/visuals/skinRegistry.js:10-20, 1713-1714`.
- **Chi tiết:** Tách rõ *sprite manifest* (`files`) vs *room-pack manifest* (`rooms[]`); bổ sung `floor_tile` vào `SKIN_KEYS`; giữ `walkablePolygon`/`paths`/`playerSpawn`/`zones` trong `resolveLayout()`; đồng bộ điểm neo `bottom-center` giữa PNG và `fallbackDraw` (hiện fallback vẽ tâm quanh `(x, y)`).

### P1-15. Bug nhỏ Boss 3 (`archMage`) & `UPGRADE_CARDS` vs `RELICS`
- `src/core/game.js:1228` gọi `_syncClozeBanner()` trước `archMage.update()` đầu tiên (nháy banner frame 0).
- `src/core/game.js:1715-1723` vs `src/visuals/renderer.js:1191`: `Tab` trên Trụ Cổ Ngữ có thể mở đúng chữ cuối vốn đang hiển thị sẵn.
- `src/core/game.js:2115-2118`: trùng ID `chain_lightning`/`keen_eye` & công dụng `frost_bolts`/`frost_rune` gây bắn đúp.

---

## 3. Nợ Kỹ Thuật & Điểm Cần Refactor (P2)

- **Tách `src/core/game.js` (3,697d):** Tách `combatResolver.js`, `bossArenaDirector.js`, `goldSystem.js`, `waveDirector.js`, và di chuyển AI Slime inline (`game.js:2961-3035`) vào `slimeSystem.js` / `enemyRegistry.js` (xóa stub rỗng ở `enemyRegistry.js:51-53`).
- **Tách dữ liệu khỏi logic trong `src/data/wordStore.js` (3,142d):** Chuyển `SAMPLE_100_WORDS` và `DEFAULT_WORDS` ra file JSON/JS dữ liệu riêng.
- **Gom helper trùng lặp về `src/utils/`:** `esc`, `shuffle`, `formatMMSS`, `highlightWordInSentence`, `formatHintPattern` (`studyRoom.js` + `listeningRoom.js`); `renderRelicStrip` (`mapOverlay.js` + `shopOverlay.js`); `roundRectPath` (`renderer.js` + `skinRegistry.js`); `ensureTabRevealed`, `computeEvenMask`, `isLetterChar` (`slimeSystem.js`, `wolfAnagram.js`, `mageCloze.js`, `kingSlime.js`, `archMage.js`).
- **Dọn dead code & biến thừa:** `_openCardDraft()` / `#draft-overlay` / `CARD_PICK` (đã thay bằng `MapOverlay`); field `state.lockedPillar` / `state.lockedOrb` không tồn tại trong `game.js` (`renderer.js:526,1108,1178,1254`); double-call `cleanupBat` (`game.js:2124`); `window.*` globals trùng/thiếu tiền tố (`wordStore.js:3138-3141`).
- **Hiệu năng & Cleanup:**
  - Cache `AudioBuffer` cho `_noise()` (`audio.js:98-106`) và cache vignette `createRadialGradient` trong `renderer.resize()` (`renderer.js:672-676`).
  - Dùng `1 - Math.exp(-lerp * dt)` cho camera lerp (`game.js:2799`).
  - Chặn đạn overshoot: `d <= Math.max(24, c.boltSpeed * dt)` (`game.js:3517`).
  - Tạm dừng render Canvas 60fps phía sau overlay toàn màn (`READY`/`MAP`/`SHOP`/`STUDY`/`ENDED`).
  - Bổ sung `destroy()` cho `StudyRoom`, `ListeningRoom`, `SmartTTS`, và gọi `tts.stop()` + `cleanupBat()` trong `game.destroy()`.
  - Xóa 1 trong 2 vòng khiên vẽ trùng quanh Hiệp Sĩ (`skinRegistry.js:118-128` vs `renderer.js:529-531`).
- **Sửa UX nhỏ:**
  - `_drawBossExtraPlates` (`renderer.js:1162-1305`) cần repulsion; `_drawClozeBanner` đổi style phân biệt `cb.hard`; `_syncClozeBanner` key thêm `payload.sentence`.
  - `_drawOffscreenIndicators` (`renderer.js:1767-1851`) kẹp dưới HUD `.hud-tc` và không cộng `shake`.
  - `hazardRings` nên hủy khi Mage chủ chết (`game.js:3242-3265`).
  - Đền Phục Thù (`game.js:2640-2649`) nên phát đủ 8 từ yếu không lặp thay vì `buildPracticePrompt()`.
  - Boss 3 (`?boss=3`) spawn thấp xuống chút để mũ không chạm mép dưới thanh máu Boss.
  - Việt hóa nốt `"COMBO"`, `"Boss"` / `"BOSS"` nếu muốn thuần Việt 100%.

---

## 4. Checklist Bảo Toàn (Cấm Phá Khi Codex Sửa)

- [ ] Giữ nguyên đọc phím **`event.code`** (chống lỗi gõ tiếng Việt Unikey/EVKey) ở cả chiến đấu, `StudyRoom`, `ListeningRoom`, `MapOverlay`, và End Drill.
- [ ] Giữ nguyên cơ chế **giữ `Space + WASD`** kèm bộ đệm nhả phím `70ms` (`spaceGraceMs: 70`) và **`Shift` Smart Auto-Evade**.
- [ ] Giữ nguyên **bảng từ cố định trên đầu quái** (không tự lật xuống chân) và trần cứng **`6` con (Tầng 1–2) → `7` con (Tầng 3+)**.
- [ ] Giữ nguyên **0 lệnh `ctx.shadowBlur`** trong vòng lặp render 60fps & offscreen cache nền tĩnh.
- [ ] Giữ nguyên **0 circular dependencies** trong đồ thị ESM.
- [ ] Giữ nguyên toàn bộ bất biến của **`mapGenerator.js`** (5 nấc, 0 ngõ cụt, 0 `elite→elite`, 0 `shop→shop`, 0 cắt chéo, Nấc 4 có `shop`, Nấc 5 hội tụ `boss`).
- [ ] Giữ nguyên **`dictationQueue`** giãn cách `≥ 2.5s`, round-robin 2 Dơi, `Tab` nghe lại miễn phí giữ Combo, và dọn sạch queue khi Dơi chết.
- [ ] Giữ nguyên **tách biệt 2 tiền tệ** (`gold` reset `0` mỗi ván, `shards` Tinh Thạch lưu bền `localStorage`) và `0` di vật tự giết quái không gõ chữ.
- [ ] Giữ nguyên **0 từ kỹ thuật cấm** (`FPS`, `WPM`, `CSV`, `SRS`, `hitbox`, `AoE`, `px`, `debug`, `JSON`, `Stage`, `Cooldown`) trên UI.
- [ ] Giữ nguyên tách riêng **Phòng Luyện Nghe** (`src/listeningRoom.js`) khỏi Bài Tập 3 Cấp (`src/studyRoom.js`).
