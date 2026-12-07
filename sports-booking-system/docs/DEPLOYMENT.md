# Triển khai (Deployment)

Frontend chạy trên Vercel, backend chạy trên Render hoặc Railway, database là project Supabase hiện có.
Làm theo thứ tự: chuẩn bị bảo mật, backend, frontend, rồi kiểm tra sau khi deploy.

## 1. Trước khi deploy: bảo mật

- **Đổi các khoá đã từng nằm trong Git.** `backend/.env` từng được commit (tháng 6/2026) và
  `backend/.env.gmail-payos.example` từng chứa khoá thật (từ 09/10/2026). Xoá file khỏi Git không xoá được lịch
  sử, nên phải đổi khoá ở nơi cấp:
  - Mật khẩu database Supabase (Project Settings > Database > Reset password), rồi cập nhật `DATABASE_URL` và `DIRECT_URL`.
  - Cloudinary API secret (Settings > API Keys: tạo khoá mới, xoá khoá cũ).
  - Mật khẩu ứng dụng Gmail dùng cho `SMTP_PASS` (thu hồi và tạo mới).
  - Khoá payOS: Client ID, API Key, Checksum Key (tạo lại trong kênh thanh toán).
- **Đổi mật khẩu quản trị viên.** Dữ liệu mẫu tạo `admin@sportsbooking.com` với mật khẩu `123456`, công khai trong
  README. Đăng nhập rồi vào **Tài khoản quản trị** (`/admin/account`) để đổi. Các tài khoản mẫu khác
  (`partner1`, `partner2`, `user1`) luôn giữ `123456` để demo; nếu site có khách thật, khoá hoặc xoá chúng.
- Không đặt `PAYOUT_PROVIDER=fake` trên server thật.

## 2. Backend (Render hoặc Railway)

- Root directory: `backend`
- Build: `npm install && npx prisma generate && npm run build`
- Start: `npm start`
- Chạy **một** instance luôn bật (không dùng gói tự ngủ): bộ quét thanh toán, nhắc/tự kết thúc đơn quá giờ và
  hàng đợi thông báo admin chạy ngay trong tiến trình backend; Socket.IO chưa có adapter cho nhiều instance.
- Chọn region gần database: Supabase hiện ở `ap-southeast-2` (Sydney). Render/Railway không có Sydney thì chọn
  Singapore. Từ máy ở Việt Nam mỗi truy vấn tới Sydney mất khoảng 0,6 giây, nên đặt backend xa database sẽ chậm rõ.

### Biến môi trường

Danh sách đầy đủ và giải thích nằm trong `backend/.env.example`. Trên server thật backend **từ chối khởi động**
khi thiếu các biến dưới đây (`backend/src/config/productionEnv.ts`):

| Biến | Giá trị |
| --- | --- |
| `NODE_ENV` | `production`. Thiếu biến này, khách tự đánh dấu đã thanh toán được (`dev-complete`) và CORS mở cho mọi nguồn. Backend chạy trên Render/Railway/Fly/Heroku/Cloud Run mà không có `production` sẽ không khởi động. |
| `FRONTEND_URL` | Địa chỉ frontend đã deploy, ví dụ `https://ten-app.vercel.app` (CORS, Socket.IO, link trong email). |
| `PAYMENT_BANK_ID`, `PAYMENT_BANK_ACCOUNT`, `PAYMENT_BANK_OWNER` | Tài khoản ngân hàng của nền tảng: nhận tiền QR nội bộ và tiền đối tác trả nợ hoa hồng. Mặc định trong code là tài khoản demo. |
| `PAYMENT_API_KEY`, `PAYMENT_SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_RETURN_URL` | Bắt buộc khi `PAYMENT_PROVIDER=PAYOS`. `PAYMENT_RETURN_URL` là `https://ten-app.vercel.app/user/bookings`. |

Ngoài ra cần `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` (ít nhất 24 ký tự ngẫu nhiên), SMTP (OTP đăng ký sẽ lỗi nếu
thiếu), Cloudinary (tải ảnh), `GEMINI_API_KEY` hoặc `ANTHROPIC_API_KEY` (chatbot).

payOS: đăng ký webhook `https://<backend>/api/payments/webhook/payos` trong kênh thanh toán (xem
`docs/GMAIL_PAYOS_SETUP.md`). Rút tiền của đối tác chuyển tay: admin duyệt, chuyển khoản từ tài khoản nền tảng rồi
bấm "Đã chuyển khoản"; để `PAYOUT_PROVIDER` trống (`manual`) và `WITHDRAWAL_AUTO_APPROVE_LIMIT` trống (0 = mọi yêu
cầu chờ admin).

## 3. Frontend (Vercel)

- Root directory: `frontend`
- Install: `npm install`
- Build: `npm run build`
- Output directory: `dist`
- Env: `VITE_API_BASE_URL=https://<backend>/api`, `VITE_GOOGLE_CLIENT_ID` (nếu dùng đăng nhập Google, cùng giá trị
  `GOOGLE_CLIENT_ID` của backend; thêm domain Vercel vào Authorized JavaScript origins trên Google Cloud).
- `frontend/vercel.json` chuyển mọi đường dẫn về `index.html`, để mở trực tiếp hoặc tải lại `/admin/bookings`,
  `/user/bookings/...` không bị 404.

## 4. Database (Supabase)

- Deploy dùng project Supabase hiện có, đã chạy tới migration `41_cancellation_fee_commission.sql`: không cần chạy SQL.
- Database mới: làm theo `database/README.md` (`00_schema_tables.sql` rồi các migration sau đó). Không dùng
  `database/supabase_schema.sql`: file này đã cũ, thiếu nhiều bảng hiện dùng.
- Không cần Supabase Storage: ảnh, video và giấy tờ đều lưu trên Cloudinary.

## 5. Sau khi deploy

- `GET https://<backend>/health` trả `{"success":true,...}`.
- Đăng nhập admin bằng mật khẩu mới; mở Đơn đặt sân, Tài chính, Rút tiền xem có dữ liệu.
- Tải lại trang ở một đường dẫn sâu (ví dụ `/admin/finance`) để kiểm tra rewrite của Vercel.
- Đặt thử một đơn có thanh toán payOS nhỏ và xem webhook cập nhật trạng thái.
