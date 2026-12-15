# 🏟️ SportBooking — Hệ thống Đặt sân & Quản lý Cụm sân Thể thao

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![Supabase](https://img.shields.io/badge/PostgreSQL-Supabase-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Expo](https://img.shields.io/badge/Mobile-Expo_React_Native-000020?logo=expo&logoColor=white)](https://expo.dev/)

**SportBooking** là nền tảng đặt sân thể thao trực tuyến và quản lý vận hành cụm sân toàn diện (bóng đá mini, cầu lông, tennis, pickleball, bóng rổ, bóng chuyền). Hệ thống giúp khách hàng tìm và giữ sân tức thì không lo trùng lịch, đồng thời hỗ trợ chủ sân và lễ tân vận hành quầy, thu ngân, ví quyết toán và đối soát hoàn toàn tự động trên cả **Web App** và **Mobile App**.

> 🌐 **Live Demo:** [sport-booking-fe.vercel.app](https://sport-booking-fe.vercel.app)

[✨ Tính năng](#-tính-năng-chính) · [📸 Ảnh demo](#-ảnh-demo) · [⚙️ Cài đặt](#️-hướng-dẫn-cài-đặt) · [🚀 Cách sử dụng](#-cách-sử-dụng) · [🛠️ Công nghệ](#️-công-nghệ-sử-dụng) · [👨‍💻 Tác giả](#-thông-tin-tác-giả)

---

## ✨ Tính năng chính

Hệ thống phân tách **4 vai trò** độc lập với phân quyền chặt chẽ ở phía máy chủ:

- 🏃 **Khách hàng (`USER`):**
  - Tìm kiếm sân theo bộ môn, khu vực, khoảng giá, khoảng cách GPS và đánh giá thực tế.
  - Xem lịch trống realtime đến từng **sân con**; đặt đơn lẻ, nhiều khung giờ, nhiều ngày hoặc **đặt lặp hàng tuần**.
  - Áp dụng **voucher**, chọn dịch vụ đi kèm, thanh toán qua **VietQR / PayOS** (cọc hoặc trả đủ) hoặc thanh toán tại sân.
  - Tìm đồng đội & chat nhóm realtime, đăng ký giải đấu, đánh giá sân và trò chuyện với **AI Chatbot** đề xuất đặt sân.
- 🏢 **Đối tác / Chủ sân (`PARTNER`):**
  - Quản lý nhiều cụm sân, sân con, hình ảnh, giờ mở cửa và lịch khóa/bảo trì.
  - Cấu hình bảng giá theo ngày thường / cuối tuần / ngày lễ, **giá động (Dynamic Pricing)** và tỷ lệ cọc linh hoạt (`0%` – `<50%`).
  - Quản lý dịch vụ, tồn kho, nhập hàng, voucher, giải đấu, nhân viên lễ tân, xem **dự đoán nhu cầu kín sân**, ví doanh thu & rút tiền.
- 🧾 **Nhân viên quầy / Lễ tân (`RECIPIENT`):**
  - Quan sát bảng lịch sân realtime (hiển thị ngay ô **khách đang chọn khung giờ** trực tuyến).
  - Tạo đơn tại quầy (tiền mặt / QR), check-in, vào sớm, gia hạn giờ chơi, thêm dịch vụ vào **hóa đơn mở (Open Tab)** và check-out.
- 🛡️ **Quản trị viên (`ADMIN`):**
  - Kiểm duyệt đối tác, cụm sân, hình ảnh, bài viết, giải đấu và xử lý báo cáo vi phạm.
  - Quản lý người dùng, môn thể thao, ngày lễ, voucher toàn sàn, tỷ lệ hoa hồng, quyết toán, rút tiền và **Audit Log** chống sửa đổi.

### ⚡ Điểm nổi bật
- 🔒 **Chống đặt trùng tuyệt đối** qua transaction DB & giữ chỗ tạm thời (`slot holds`) đồng bộ giữa khách và quầy lễ tân.
- 📡 **Hybrid Realtime Sync** (Socket.IO + Supabase Realtime Broadcast + Live-Sync versioning) giúp cập nhật lịch sân, thanh toán, voucher và chat tức thì không cần tải lại trang.
- 🤖 **AI Chatbot & Dự đoán nhu cầu** hỗ trợ Gemini / Claude và dịch vụ ML dự đoán khung giờ cao điểm.

---

## 📸 Ảnh demo

| 🏠 Trang chủ & Khám phá sân | 📅 Lịch đặt sân, Giá động & Dự đoán kín sân |
|---|---|
| ![Trang chủ](docs/screenshots/k1-trang-chu.png) | ![Đặt sân](docs/screenshots/k4-dat-san.png) |
| 🤖 **Trợ lý AI Chatbot đặt sân** | 🧾 **Bảng lịch vận hành Lễ tân (Realtime)** |
| ![AI Chatbot](docs/screenshots/k8-chatbot.png) | ![Lịch lễ tân](docs/screenshots/n2-lich-don-dat.png) |
| 📊 **Bảng điều khiển Đối tác (Partner)** | 🛡️ **Bảng điều khiển Quản trị (Admin)** |
| ![Đối tác](docs/screenshots/d1-tong-quan.png) | ![Quản trị](docs/screenshots/a1-tong-quan.png) |

<details>
<summary>🖼️ Xem thêm màn hình Thu ngân, Ví đối tác, Dự đoán nhu cầu & Duyệt sân</summary>

| 💳 Thu ngân & Hóa đơn mở | 💰 Ví đối tác & Quyết toán |
|---|---|
| ![Thu ngân](docs/screenshots/d5-thu-ngan.png) | ![Ví đối tác](docs/screenshots/d7-vi.png) |
| 📈 **Dự đoán nhu cầu kín sân** | ✅ **Quản trị kiểm duyệt cụm sân** |
| ![Dự đoán nhu cầu](docs/screenshots/d8-du-doan-nhu-cau.png) | ![Duyệt sân](docs/screenshots/a2-duyet-san.png) |

</details>

---

## ⚙️ Hướng dẫn cài đặt

### 1. Yêu cầu môi trường
- **Node.js >= 20** và **npm**
- **PostgreSQL** (khuyến nghị [Supabase](https://supabase.com/))
- *(Tùy chọn)* **Python >= 3.9** nếu muốn chạy thêm dịch vụ ML dự đoán nhu cầu (`ml/`)

### 2. Clone mã nguồn
```bash
git clone https://github.com/bason812004/SportBooking.git
cd SportBooking/sports-booking-system
```

### 3. Khởi tạo cơ sở dữ liệu
1. Tạo database PostgreSQL trên Supabase và lấy chuỗi kết nối **Pooler (6543)** cho `DATABASE_URL` cùng **Direct (5432)** cho `DIRECT_URL`.
2. Chạy file khởi tạo bảng và dữ liệu mẫu trong thư mục `database/` (`00_schema_tables.sql` → `02_seed_data.sql` → `10_recipient_role_seed.sql` và các migration mới nhất theo [`database/README.md`](database/README.md)).

### 4. Cấu hình biến môi trường (`.env`)
Sao chép file mẫu `.env.example` thành `.env` ở từng phân hệ và điền thông tin của bạn:

```bash
# Backend (bắt buộc: DATABASE_URL, DIRECT_URL, JWT_SECRET; tùy chọn: PayOS, Google, Cloudinary, SMTP, Gemini, Supabase)
cp backend/.env.example backend/.env

# Frontend (VITE_API_BASE_URL=http://localhost:8080/api)
cp frontend/.env.example frontend/.env

# Mobile (EXPO_PUBLIC_API_URL=http://localhost:8080/api)
cp mobile/.env.example mobile/.env
```

### 5. Cài đặt thư viện
```bash
# Backend
cd backend && npm install && npx prisma generate && cd ..

# Frontend Web
cd frontend && npm install && cd ..

# Mobile App (tùy chọn)
cd mobile && npm install && cd ..
```

---

## 🚀 Cách sử dụng

### 1. Khởi chạy hệ thống cục bộ
Mở từng terminal tương ứng trong thư mục `sports-booking-system/`:

```bash
# Terminal 1 — Backend API (http://localhost:8080 | Swagger: /api/docs)
cd backend && npm run dev

# Terminal 2 — Web App (http://localhost:5173)
cd frontend && npm run dev

# Terminal 3 — Mobile App (tùy chọn)
cd mobile && npm run dev
```

### 2. Tài khoản trải nghiệm nhanh (Demo)
Sau khi seed dữ liệu mẫu, có thể đăng nhập ngay với mật khẩu mặc định **`123456`**:

| Vai trò | Email | Quyền trải nghiệm |
|---|---|---|
| 🛡️ Quản trị viên (`ADMIN`) | `admin@sportsbooking.com` | Duyệt sân/đối tác, voucher sàn, quyết toán, rút tiền |
| 🏢 Đối tác (`PARTNER`) | `partner1@sportsbooking.com` | Quản lý sân, bảng giá, dịch vụ, tồn kho, ví |
| 🧾 Lễ tân (`RECIPIENT`) | `partner1+recipient@sportsbooking.com` | Lịch sân tại quầy, check-in, thu ngân, check-out |
| 🏃 Khách hàng (`USER`) | `user1@sportsbooking.com` | Tìm sân, đặt lịch, thanh toán QR, tìm đồng đội, AI Chat |

> ⚠️ **Lưu ý:** Khi triển khai thực tế, hãy đổi mật khẩu `admin@sportsbooking.com`, tắt các tài khoản demo và đặt `NODE_ENV=production`.

### 3. Kiểm thử & Build kiểm chứng
```bash
# Backend: kiểm tra TypeScript, build & chạy 815 unit test
cd backend && npm run typecheck && npm run build && npm test

# Frontend: kiểm tra TypeScript & build production
cd frontend && npm run build

# Mobile: kiểm tra TypeScript
cd mobile && npm run typecheck
```

📚 Xem thêm tài liệu chi tiết tại: [Kiến trúc hệ thống](docs/ARCHITECTURE.md) · [Tài liệu API](docs/API.md) · [Hướng dẫn triển khai Production](docs/DEPLOYMENT.md)

---

## 🛠️ Công nghệ sử dụng

| Phân hệ | Công nghệ & Thư viện |
|---|---|
| 🌐 **Web Frontend** | React 19, Vite 6, TypeScript, Tailwind CSS, TanStack Query, React Router 7, React Hook Form, Zod, Chart.js, Framer Motion, Socket.IO Client, i18next |
| 📱 **Mobile App** | React Native, Expo, Expo Router, TypeScript, TanStack Query, Zustand |
| ⚡ **Backend API** | Node.js 20+, Express 4, TypeScript, Prisma ORM 6, Zod, JWT, bcryptjs, Socket.IO, Helmet, Swagger, ExcelJS, pdfmake |
| 🗄️ **Cơ sở dữ liệu** | PostgreSQL (Supabase), Supabase Realtime Broadcast |
| 🤖 **AI & ML** | Google Gemini API, Anthropic Claude API, Python FastAPI + scikit-learn (tùy chọn) |
| 🔌 **Tích hợp ngoài** | PayOS (VietQR & Webhook), Google OAuth 2.0, Cloudinary, Gmail SMTP, OpenStreetMap Nominatim |

---

## 👨‍💻 Thông tin tác giả

Dự án đồ án tốt nghiệp được phát triển bởi nhóm sinh viên thực hiện **SportBooking**:

- **Nguyễn Bá Sơn** — GitHub: [@bason812004](https://github.com/bason812004) · Email: `22668921.son@student.iuh.edu.vn`
- **Hồ Văn Sang** — GitHub: [@HoVanSang22636671](https://github.com/HoVanSang22636671)
- 🔗 **Repository:** [github.com/bason812004/SportBooking](https://github.com/bason812004/SportBooking)

⭐ Nếu bạn thấy dự án hữu ích, hãy để lại một **Star** cho repository nhé!
