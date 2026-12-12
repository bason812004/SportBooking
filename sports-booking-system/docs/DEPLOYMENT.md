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

### Backend trên Vercel: tác vụ nền

`backend/vercel.json` và `backend/api/index.js` chạy backend trên Vercel. Ở đó không có tiến trình chạy liên tục nên
`server.ts` không bao giờ được gọi, và các tác vụ nền của nó (hết hạn QR, hỏi lại payOS, nhắc và tự kết thúc đơn quá
giờ, hàng đợi thông báo admin, nhắc lịch định kỳ) chạy theo hai đường (`backend/src/modules/scheduled-jobs`):

- **Theo request, không cần cài gì:** mỗi instance, tối đa 1 lần/phút, trước khi xử lý request sẽ nhả QR đã hết hạn,
  hỏi payOS về 5 thanh toán đang chờ mới nhất và gửi thông báo admin đang chờ. QR bỏ dở vì vậy chỉ giữ giờ thêm tối đa
  khoảng 1 phút khi site có người dùng; tiền đã chuyển mà webhook không tới vẫn được ghi nhận trong khoảng 1 phút, vì
  trang thanh toán của khách tự gọi API liên tục trong lúc chờ.
- **Endpoint cho bộ lập lịch:** `GET` hoặc `POST /api/internal/jobs/run` với header
  `Authorization: Bearer <CRON_SECRET>` chạy mọi tác vụ một lượt, chạy lại an toàn. Đặt `CRON_SECRET` (ít nhất 16 ký
  tự ngẫu nhiên) trong Environment Variables của project backend; thiếu biến này endpoint từ chối mọi lời gọi.
  `vercel.json` đã có Vercel Cron gọi endpoint mỗi ngày lúc 00:00 UTC (gói Hobby chỉ cho cron 1 lần/ngày). Muốn nhắc
  đơn quá giờ sau 2 giờ, tự kết thúc đúng 48 giờ và hỏi payOS mọi thanh toán đang chờ cả khi site vắng người, cần gọi
  mỗi phút: dùng gói
  Vercel Pro (đổi `schedule` thành `* * * * *`), hoặc pg_cron của Supabase (miễn phí). Với Supabase, chạy một lần trong
  SQL Editor, thay `<backend>` và `<CRON_SECRET>`:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('https://<backend>', 'sportbooking_backend_url');
select vault.create_secret('<CRON_SECRET>', 'sportbooking_cron_secret');
select cron.schedule('sportbooking-jobs', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sportbooking_backend_url') || '/api/internal/jobs/run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sportbooking_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$$);
```

Kiểm tra: `select * from cron.job_run_details order by start_time desc limit 5;` và
`select status_code, content from net._http_response order by created desc limit 5;` (mong đợi 200). Tắt:
`select cron.unschedule('sportbooking-jobs');`.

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
