# Exploding Kittens Online

Web game **Exploding Kittens (Original Edition)** chơi multiplayer trực tuyến theo thời gian thực dành cho **2–9 người** (2–5 người dùng 1 bộ 56 lá, 6–9 người tự động kết hợp 2 bộ 112 lá). Không cần đăng ký tài khoản — chỉ cần nhập tên và chia sẻ mã/link phòng.

---

## 1. Chạy phát triển cục bộ (Dev)

Yêu cầu: **Node.js ≥ 22**.

```bash
npm install
npm run dev
```

- Giao diện Web (Vite): `http://localhost:5173`
- Server API + Socket.IO: `http://localhost:3001`

Các lệnh kiểm tra:
```bash
npm run typecheck   # Kiểm tra TypeScript cả 4 workspace
npm test            # Chạy unit test engine + server + live E2E
npm run build       # Build bản production cho web
```

---

## 2. Hướng dẫn tự host cho bạn bè tham gia

### Cách 1: Tự host trên máy cá nhân bằng Docker

Phù hợp để mở nhanh một buổi chơi cùng bạn bè mà không cần cài Node.js hay cơ sở dữ liệu.

**Bước 1 — Build và chạy container:**
```bash
docker build -t ek-online .
docker run -p 3001:3001 ek-online
```

Mở `http://localhost:3001` trên máy host để tạo phòng.

**Bước 2 — Cho bạn bè kết nối:**

- **Chơi cùng Wi-Fi / mạng LAN:**
  1. Xem địa chỉ IP nội bộ của máy host (Windows: chạy `ipconfig`, xem mục `IPv4 Address`, ví dụ `192.168.1.10`).
  2. Cho phép cổng `3001` qua tường lửa (Windows Firewall) nếu bị chặn.
  3. Gửi bạn bè truy cập `http://<IP-máy-host>:3001` (hoặc gửi trực tiếp link mời copy trong phòng chờ).

- **Chơi khác mạng (qua Internet):**
  - **Nhanh nhất (miễn phí, không cần cấu hình router):** dùng **Cloudflare Tunnel**:
    ```bash
    cloudflared tunnel --url http://localhost:3001
    ```
    Cloudflare sẽ trả về một đường dẫn `https://xxxx.trycloudflare.com`. Bạn mở đường dẫn đó, tạo phòng và copy link mời gửi cho bạn bè (nút **Copy link** trong game tự động lấy đúng địa chỉ đang mở).
  - **Hoặc mở cổng (Port Forwarding):** chuyển tiếp cổng `3001` trên router về máy host và dùng IP public / DDNS.

> **Lưu ý:** Mặc định khi không cấu hình `DATABASE_URL`, dữ liệu phòng chạy trên RAM (tắt container sẽ xóa phòng cũ).

---

### Cách 2: Deploy lên Cloud (chạy 24/7, không cần treo máy)

Dự án đã đóng gói sẵn 1 container duy nhất ([Dockerfile](./Dockerfile)) phục vụ cả giao diện tĩnh, REST API và Socket.IO trên cùng một tên miền, kèm cấu hình mẫu [fly.toml](./fly.toml) cho **Fly.io** (cũng tương thích với Railway / Render).

**Triển khai nhanh trên Fly.io:**
```bash
fly launch --copy-config
fly secrets set PUBLIC_ORIGIN=https://<ten-app>.fly.dev
fly deploy
```

**Tùy chọn lưu dữ liệu với PostgreSQL (Neon / Supabase / Postgres):**
1. Truyền chuỗi kết nối qua biến môi trường `DATABASE_URL` (xem [.env.example](./.env.example)):
   ```bash
   fly secrets set DATABASE_URL="postgresql://user:password@host:5432/ek_online?sslmode=require"
   ```
2. Đẩy schema 8 bảng lên DB:
   ```bash
   npm --workspace @ek/server run db:push
   ```

---

## 3. Cấu trúc dự án

```text
apps/
  web/          React 19 + Vite + Zustand + Motion (UI & bộ ảnh 56 lá bài)
  server/       Fastify + Socket.IO 4 + RoomActor + Drizzle/PostgreSQL
packages/
  engine/       Game rules engine thuần TypeScript + projector + Vitest
  protocol/     Zod schemas & contracts dùng chung giữa client và server
tools/
  asset-extract Script Python (PyMuPDF + Pillow) trích xuất lá bài từ PDF
docs/           Đặc tả luật chơi, kiến trúc M3 và báo cáo asset
```
