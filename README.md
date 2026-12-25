# Tháp Rừng Cổ Ngữ — Action-Typing RPG 2.5D

Game hành động gõ từ tiếng Anh góc nhìn từ trên xuống 2.5D, xây dựng bằng **HTML5 Canvas 2D + Web Audio API** thuần (không cần bundler, chạy mượt 60fps trên trình duyệt).

## Tính năng nổi bật

- **Bản đồ rộng `2400×1600`** với nền rừng cổ tích vẽ sẵn (Offscreen Canvas), camera mượt, vật cản đá cổ có trượt va chạm, Rương Cổ Ngữ và mũi tên chỉ hướng ngoài khung hình.
- **Leo Tầng Vô Hạn & Wave Director 3 pha**: quái ra tăng dần từ 1–2 con khởi động lên cao trào đợt tràn, kèm Boss **Slime Vua** ở các tầng 5, 10, 15... và lực đẩy giãn đàn quái để hạn chế chồng chữ.
- **Điều khiển chống xung đột & chống lỗi Unikey**:
  - Đọc phím trực tiếp qua `event.code` (an toàn khi bật Unikey/EVKey).
  - Gõ `A–Z` để khóa mục tiêu & bắn phép tiêu diệt quái ngay trên màn hình (không bật popup dừng trận).
  - Giữ `Space` + `WASD` để di chuyển (kèm bộ đệm nhả phím `70ms` tránh gõ nhầm).
  - `Shift` để lướt né thông minh.
- **Phòng Học 2 chặng (300 từ A1 chia 30 bài)**:
  - Chặng 1: Học thẻ chủ động (gõ lại từ, gợi ý từng bước, phát âm `SmartTTS`, ghim vào phần ôn tập).
  - Chặng 2: Bài tập 3 cấp (`Dễ / Vừa / Khó`) trộn 9 dạng câu hỏi, có đồng hồ đếm ngược, giải thích ngay và xem lại câu sai.
- **Phần Ôn Tập & Sân Luyện Tập liên tục**: ghim từ cần ôn hoặc chọn lọc từ yếu sau trận để luyện riêng liên tục không ảnh hưởng kỷ lục tầng.
- **Âm thanh Web Audio + `SmartTTS`**: âm gõ ngũ cung và phát âm tiếng Anh chống chồng tiếng.

## Cách chạy

### Cách 1: Chạy trực tiếp trên máy (local)

Mở terminal tại thư mục gốc của repo và chạy:

```bash
python -m http.server 4173
```

Sau đó mở trình duyệt tại `http://127.0.0.1:4173/`.

### Cách 2: Chơi online qua GitHub Pages

Vì `index.html` nằm ngay thư mục gốc, bạn có thể bật **Settings → Pages → Deploy from a branch (`main` / root)** để chơi trực tiếp trên trình duyệt.

## Cấu trúc mã nguồn

```text
.
├── index.html          # Khung trang, HUD & giao diện chính
└── src/
    ├── config.js       # Hằng số tinh chỉnh gameplay & Wave Director
    ├── wordStore.js    # Kho 300 từ A1 (30 bài), tiến độ & danh sách ôn tập
    ├── audio.js        # Bộ tổng hợp Web Audio & SmartTTS
    ├── renderer.js     # Renderer Canvas 2D High-DPI & Offscreen Cache
    ├── studyRoom.js    # Phòng học thẻ chủ động & bài tập 3 cấp
    └── game.js         # Vòng lặp 60fps, điều khiển, Wave Director & Luyện tập
```
