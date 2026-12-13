# Sports Booking System — Hệ thống Đặt sân & Quản lý Cụm sân Thể thao

Nền tảng đặt sân thể thao trực tuyến và quản lý vận hành cụm sân toàn diện, hỗ trợ đa môn thể thao (bóng đá mini, cầu lông, tennis, pickleball, bóng rổ, bóng chuyền) với hệ sinh thái gồm **Web App**, **Mobile App**, **Backend API**, **Thanh toán QR (PayOS)**, **Realtime** và **Trợ lý AI Chatbot**.

---

## 1. Tính năng chính theo vai trò

### Khách hàng (User)
- Tìm kiếm sân theo bộ môn, khu vực, khoảng giá, khoảng cách bản đồ và đánh giá.
- Xem lịch trống theo tuần/ngày đến từng **sân con**, giá theo khung giờ, giá động cao điểm và chính sách cọc của từng sân.
- Đặt 1 khung giờ, nhiều khung giờ, nhiều ngày hoặc **đặt lịch lặp hàng tuần**; chọn kèm dịch vụ/đồ uống (hoặc bỏ qua nếu không dùng) và áp dụng voucher giảm giá.
- Thanh toán qua mã **VietQR / PayOS** (đặt cọc hoặc trả đủ tiền sân) hoặc thanh toán tại sân đối với các sân không yêu cầu cọc.
- Theo dõi hóa đơn trực tiếp, hủy lịch theo chính sách, đánh giá sau khi hoàn thành, tìm đồng đội, đăng ký giải đấu và trò chuyện với **AI Chatbot** hỗ trợ tìm sân & đề xuất đặt lịch.

### Đối tác / Chủ sân (Partner)
- Đăng ký hồ sơ đối tác, tạo và quản lý nhiều cụm sân, sân con, hình ảnh, giờ hoạt động và lịch nghỉ/bảo trì.
- Thiết lập bảng giá theo ngày thường / cuối tuần / ngày lễ, quy tắc **giá động**, chính sách **đặt cọc giữ sân (`0%` – dưới `50%`)**, chính sách **check-in sớm & gia hạn giờ chơi**.
- Quản lý danh mục dịch vụ, tồn kho hàng hóa, nhập hàng, voucher khuyến mãi, giải đấu, bài viết và tài khoản nhân viên quầy.
- Theo dõi dự đoán nhu cầu kín sân theo khung giờ, báo cáo doanh thu, quyết toán, ví đối tác và tạo yêu cầu rút tiền về tài khoản ngân hàng.

### Nhân viên quầy / Lễ tân (Recipient)
- Vận hành trực tiếp trên cụm sân được phân công với bảng lịch sân trực quan theo thời gian thực (hiển thị cả trạng thái **khách đang chọn khung giờ** trực tuyến).
- Tạo đơn đặt sân tại quầy (đơn lẻ, nhiều khung giờ, lịch lặp tuần) với tiền mặt hoặc mã QR.
- Thực hiện check-in, check-in sớm, gia hạn giờ chơi, thêm dịch vụ vào hóa đơn mở (Open Tab), thu ngân và check-out trả sân.

### Quản trị viên (Admin)
- Kiểm duyệt hồ sơ đối tác, cụm sân, hình ảnh sân, giải đấu, bài viết và xử lý báo cáo vi phạm.
- Quản lý người dùng, khóa/mở khóa tài khoản, khóa cụm sân vi phạm và quản lý danh mục môn thể thao, ngày lễ, voucher toàn hệ thống.
- Cấu hình tỷ lệ hoa hồng mặc định hoặc riêng theo từng đối tác; quản lý quyết toán, công nợ hoa hồng, duyệt lệnh rút tiền và xử lý hoàn tiền cho khách.
- Tra cứu báo cáo tài chính tổng hợp và **nhật ký kiểm toán (Audit Log)** chống chỉnh sửa.

---

## 2. Quy tắc quản lý & nghiệp vụ cốt lõi

### Phân quyền & bảo mật
- Hệ thống phân tách rõ 4 vai trò: **Khách hàng**, **Đối tác**, **Nhân viên quầy** và **Quản trị viên**.
- Toàn bộ phép tính giá, voucher, tiền cọc, quyền sở hữu và xác nhận thu tiền được kiểm soát tập trung ở phía máy chủ; khách hàng chỉ xem hóa đơn, không thể tự đánh dấu đã thanh toán.
- Tài khoản bị khóa hoặc thu hồi phiên mất quyền truy cập ngay lập tức.
- Khi đối tác thay đổi tài khoản ngân hàng nhận tiền, hệ thống yêu cầu xác thực mật khẩu hiện tại, gửi thông báo bảo mật và áp dụng thời gian chờ **24 giờ** trước khi cho phép rút tiền.

### Kiểm duyệt đối tác, sân & nội dung
- Hồ sơ đối tác phải được quản trị viên duyệt trước khi cụm sân của đối tác được duyệt hiển thị.
- Sân chỉ hiển thị công khai khi đồng thời ở trạng thái **Đã duyệt**, **Đang hoạt động** và tài khoản đối tác không bị khóa.
- Sau khi sân đã duyệt, chỉ việc chỉnh sửa thông tin định danh (**tên sân, địa chỉ, môn thể thao**) mới cần gửi duyệt lại; các cấu hình vận hành (mô tả, giờ mở/đóng cửa, bảng giá, mức cọc, chính sách vào sớm/gia hạn, sân con) có hiệu lực ngay lập tức.
- Khi đổi giờ hoạt động hoặc tạm ngưng sân, hệ thống cảnh báo danh sách đơn sắp tới bị ảnh hưởng và thông báo tới khách hàng.
- Sân bị quản trị viên khóa thì đối tác không thể tự mở lại. Mỗi đơn hoàn thành chỉ được đánh giá **1 lần**.

### Đặt sân, bảng giá & đặt cọc
- Đặt sân trực tuyến theo khung giờ chẵn trong giờ hoạt động, không thể đặt khung giờ đã bắt đầu (tính theo múi giờ Việt Nam `UTC+7`) và chống trùng lịch ở mức giao dịch cơ sở dữ liệu.
- Giá tiền được tính theo từng giờ (ưu tiên khung giá hẹp nhất; thứ tự ưu tiên: ngày lễ → cuối tuần / ngày thường), kết hợp quy tắc giá động có giới hạn trần/sàn. Khung giờ chưa cài giá sẽ không thể đặt.
- **Quy tắc đặt cọc:**
  - Đối tác tự cấu hình tỷ lệ cọc từ **`0%` đến dưới `50%`** (nhập `0` nếu không yêu cầu cọc).
  - Sân để `0%`: khách được chọn **Thanh toán tại sân** hoặc **Trả đủ tiền sân** (không hiện tùy chọn đặt cọc).
  - Sân đặt cọc `> 0%`: khách bắt buộc chọn **Đặt cọc** hoặc **Trả đủ tiền sân** qua QR (không hỗ trợ thanh toán tại sân).
  - **Lịch lặp hàng tuần** luôn yêu cầu thanh toán trước qua QR.
  - **Hóa đơn mở (Open Tabs):** Tiền cọc và trả trước chỉ tính trên **tiền sân sau khi trừ voucher**; dịch vụ và đồ uống đi kèm được cộng vào hóa đơn để thanh toán tại quầy.

### Thanh toán QR, hủy sân & hoàn tiền
- Mã QR giữ chỗ có thời hạn mặc định **15 phút**; quá hạn chưa thanh toán, hệ thống tự động hủy đơn và nhả khung giờ.
- Thanh toán trực tuyến chỉ được xác nhận qua tín hiệu đối soát chính thức từ cổng thanh toán (chống ghi nhận trùng). Nếu tiền về sau khi đơn đã hết hạn/hủy hoặc chuyển sai số tiền, hệ thống không khôi phục lịch (tránh đè lịch mới) và tạo yêu cầu để quản trị viên hoàn tiền.
- **Chính sách hủy của khách hàng:**
  - Chỉ được hủy trước giờ chơi ít nhất **2 giờ**.
  - Hủy **trước 24 giờ**: hoàn **100%** số tiền đã thanh toán trực tuyến.
  - Hủy **dưới 24 giờ (từ 2 giờ đến dưới 24 giờ)**: không hoàn tiền; khoản đã trả trực tuyến chuyển thành phí hủy cho chủ sân.
  - Lịch lặp đang chờ thanh toán QR không hủy lẻ từng buổi.
- **Khi chủ sân/nhân viên hủy đơn:** Khoản thu trực tuyến sẽ được chuyển sang hàng đợi để quản trị viên hoàn cho khách; khoản thu trực tiếp tại quầy được sân hoàn ngay tại chỗ.

### Vận hành tại quầy, thu ngân & tự động chốt đơn
- Đơn chỉ được chuyển sang **Hoàn thành** khi số dư phải thu bằng `0`. Nếu phát sinh thêm dịch vụ sau khi đã hoàn thành, hóa đơn tự động mở lại để thu phần chênh lệch.
- Chính sách check-in sớm và gia hạn giờ chơi tính theo cài đặt riêng của từng sân trên mức giá giờ thực tế.
- **Tự động chốt đơn quá giờ:** Sau khi qua giờ chơi, đơn đã check-in hoặc đã thanh toán đủ tiền sân trực tuyến được tự động chuyển **Hoàn thành**; đơn chưa check-in và chưa trả đủ trực tuyến được chuyển **Không đến sân (No-show)** để không tính hoa hồng phần tiền chưa thu. Đối tác có **7 ngày** để đính chính đơn tự động chuyển No-show sang Hoàn thành nếu khách có chơi.

### Hoa hồng, quyết toán, ví & rút tiền
- Tỷ lệ hoa hồng mặc định là **10%** (quản trị viên có thể điều chỉnh toàn hệ thống hoặc đặt riêng cho từng đối tác).
- Hoa hồng chỉ tính trên **tiền giờ sân sau voucher** (gồm vào sớm/gia hạn), **không tính hoa hồng trên dịch vụ bán tại quầy**.
- Quyết toán tách bạch theo nguồn thu:
  - **Thu trực tuyến qua nền tảng:** Sau khi đơn kết thúc, số tiền thực nhận sau trừ hoa hồng được cộng vào số dư khả dụng trong ví đối tác.
  - **Thu trực tiếp tại quầy:** Khi đơn hoàn thành, hoa hồng được khấu trừ từ số dư ví; nếu không đủ sẽ ghi nhận vào **công nợ hoa hồng** và tự động bù trừ từ doanh thu trực tuyến tiếp theo (hoặc khi đối tác chuyển khoản thanh toán công nợ).
- **Rút tiền đối tác:** Tối thiểu **50.000 VND**, bị chặn nếu còn công nợ hoa hồng hoặc đang trong 24 giờ chờ sau khi đổi tài khoản ngân hàng.

### Kiểm toán hệ thống
- Các thao tác quản trị quan trọng (duyệt đối tác/sân, thay đổi hoa hồng, quyết toán, rút tiền, hoàn tiền, khóa tài khoản, chốt đơn tự động) được lưu vào **nhật ký kiểm toán dạng chuỗi băm SHA-256 liên kết** nhằm đảm bảo tính toàn vẹn dữ liệu.

---

## 3. Công nghệ sử dụng

| Thành phần | Công nghệ chính |
|---|---|
| **Web Frontend** | React 19, Vite, TypeScript, Tailwind CSS, TanStack Query, React Router, React Hook Form, Zod, Chart.js, Socket.IO Client, i18next |
| **Mobile App** | React Native, Expo, Expo Router, TypeScript, TanStack Query, Zustand |
| **Backend API** | Node.js, Express, TypeScript, Prisma ORM, Zod, JWT, bcryptjs, Socket.IO, Swagger/OpenAPI |
| **Cơ sở dữ liệu** | PostgreSQL (Supabase) |
| **Dịch vụ tích hợp** | PayOS (VietQR & Webhook), Google OAuth, Cloudinary (ảnh & tài liệu), Gmail SMTP (OTP & thông báo), Gemini / Anthropic (AI Chatbot) |

---

## 4. Cấu trúc dự án

```text
sports-booking-system/
├── frontend/    # Ứng dụng web (Khách hàng, Đối tác, Lễ tân, Quản trị viên)
├── backend/     # REST API, xử lý nghiệp vụ, Socket.IO, thanh toán & tài chính
├── mobile/      # Ứng dụng di động React Native / Expo dùng chung Backend API
├── database/    # Kịch bản khởi tạo schema, dữ liệu mẫu và migration SQL
├── ml/          # Pipeline thử nghiệm dự đoán nhu cầu (tùy chọn)
└── docs/        # Tài liệu kiến trúc, API, triển khai và sơ đồ hệ thống
```

---

## 5. Cài đặt & chạy cục bộ

### Yêu cầu môi trường
- Node.js >= 20 và npm
- Cơ sở dữ liệu PostgreSQL (khuyến nghị Supabase)
- Tài khoản dịch vụ (tùy tính năng cần bật): Cloudinary, PayOS, Google OAuth, Gmail SMTP, Gemini API

### Bước 1: Chuẩn bị cơ sở dữ liệu
1. Tạo project PostgreSQL trên Supabase.
2. Chạy các script khởi tạo schema (và dữ liệu mẫu nếu cần) trong thư mục `database/` theo hướng dẫn trong thư mục đó.

### Bước 2: Cấu hình biến môi trường

**Backend** (tạo tệp `.env` trong `backend/`):

```env
NODE_ENV=development
PORT=8080
DATABASE_URL=postgresql://...
DIRECT_URL=postgresql://...

JWT_SECRET=your-secret-key-at-least-24-characters
JWT_EXPIRES_IN=7d
BCRYPT_SALT_ROUNDS=10

FRONTEND_URL=http://localhost:5173
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com

CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
CLOUDINARY_FOLDER=sports-booking

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-gmail-app-password
MAIL_FROM_NAME=Sports Booking System
MAIL_FROM_ADDRESS=your-email@gmail.com

PAYMENT_PROVIDER=PAYOS
PAYMENT_API_KEY=your-payos-client-id
PAYMENT_SECRET_KEY=your-payos-api-key
PAYMENT_WEBHOOK_SECRET=your-payos-checksum-key
PAYMENT_RETURN_URL=http://localhost:5173/user/bookings
PAYMENT_QR_EXPIRES_MINUTES=15

CHATBOT_LLM_PROVIDER=gemini
GEMINI_API_KEY=your-gemini-api-key
```

**Frontend** (tạo tệp `.env` trong `frontend/`):

```env
VITE_API_BASE_URL=http://localhost:8080/api
VITE_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
```

### Bước 3: Chạy Backend & Frontend

```bash
# Chạy Backend (http://localhost:8080 — Swagger Docs tại /api/docs)
cd backend
npm install
npx prisma generate
npm run dev

# Chạy Frontend ở terminal khác (http://localhost:5173)
cd frontend
npm install
npm run dev
```

### Chạy Mobile App (tùy chọn)

```bash
cd mobile
npm install
npm run dev
```

### Kiểm tra build & kiểm thử

```bash
# Kiểm tra Backend
cd backend
npm run build
npm test

# Kiểm tra Frontend
cd frontend
npm run build
```

---

## 6. Tài khoản mẫu (khi chạy dữ liệu seed)

Mật khẩu mặc định của các tài khoản demo: `123456`

| Vai trò | Email |
|---|---|
| Quản trị viên (Admin) | `admin@sportsbooking.com` |
| Đối tác (Partner 1) | `partner1@sportsbooking.com` |
| Đối tác (Partner 2) | `partner2@sportsbooking.com` |
| Nhân viên quầy (Recipient) | `partner1+recipient@sportsbooking.com` |
| Khách hàng (User) | `user1@sportsbooking.com` |

> Lưu ý: Khi triển khai thực tế, cần đổi ngay mật khẩu quản trị viên và cấu hình đầy đủ biến môi trường bảo mật.

---

## 7. Triển khai (Production)

- **Frontend (Vercel):** Đặt Root Directory là `sports-booking-system/frontend`, lệnh build `npm run build`, thư mục đầu ra `dist`, cấu hình `VITE_API_BASE_URL` và `VITE_GOOGLE_CLIENT_ID`.
- **Backend (Vercel / Render / Railway):** Đặt Root Directory là `sports-booking-system/backend`, cấu hình toàn bộ biến môi trường (ưu tiên đặt region gần cơ sở dữ liệu Supabase để giảm độ trễ), thiết lập `FRONTEND_URL` khớp domain frontend.
- **Google OAuth:** Thêm domain frontend vào *Authorized JavaScript origins* trên Google Cloud Console.
- **PayOS Webhook:** Đăng ký URL `https://<backend-domain>/api/payments/webhook/payos` trong trang quản trị PayOS.
