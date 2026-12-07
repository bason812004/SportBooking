# Use case “Đặt sân và thanh toán” – nội dung để vẽ trong Visual Paradigm

Hình mẫu cần vẽ lại: `uc-dat-san-activity.png` và `uc-dat-san-sequence.png` (cùng thư mục). Chữ trong các bảng dưới đây trùng với chữ trên hình, có thể sao chép thẳng vào VP.

## 1. Activity Diagram

Trong VP: Diagram Navigator > Activity Diagram > New. Kéo **Vertical Swimlane** có 2 partition, đổi tên thành **Khách hàng** (trái) và **Hệ thống** (phải). Dùng Initial Node, Action, Decision Node, Activity Final Node và Control Flow; nhấp đúp lên Control Flow để gõ guard.

| # | Làn | Ký hiệu | Nội dung |
|---|---|---|---|
| 1 | Khách hàng | Initial Node |  |
| 2 | Khách hàng | Action | Chọn sân cần đặt |
| 3 | Hệ thống | Action | Hiển thị thông tin sân, sân con và lịch trống kèm giá |
| 4 | Khách hàng | Action | Chọn ngày, sân con, khung giờ |
| 5 | Hệ thống | Action | Hiển thị tạm tính, tiền cọc |
| 6 | Khách hàng | Decision | Có mã giảm giá? |
| 7 | Khách hàng | Action | Nhập hoặc chọn mã giảm giá |
| 8 | Hệ thống | Decision | Kiểm tra giá trị tối thiểu |
| 9 | Hệ thống | Action | Áp dụng mã vào tạm tính |
| 10 | Hệ thống | Action | Thông báo chưa đạt giá trị đơn tối thiểu |
| 11 | Hệ thống | Decision (merge) | (không tên, gom 3 nhánh mã giảm giá) |
| 12 | Khách hàng | Action | Chọn hình thức thanh toán, chọn “Đặt sân” |
| 13 | Hệ thống | Action | Tính lại giá, kiểm tra mã giảm giá và khung giờ |
| 14 | Hệ thống | Decision | Hợp lệ? |
| 15 | Hệ thống | Action | Thông báo lý do: khung giờ đã có người đặt, đã qua hoặc mã không còn áp dụng |
| 16 | Hệ thống | Activity Final | (sau thông báo lý do) |
| 17 | Hệ thống | Action | Tạo đơn Chờ thanh toán, yêu cầu payOS, hiển thị mã QR (15 phút) |
| 18 | Khách hàng | Action | Quét mã QR bằng ứng dụng ngân hàng, chuyển khoản |
| 19 | Hệ thống | Decision | Nhận tiền trong 15 phút? |
| 20 | Hệ thống | Action | Đơn và thanh toán hết hạn, nhả khung giờ, thông báo “Thanh toán đã hết hạn” |
| 21 | Hệ thống | Activity Final | (sau thông báo hết hạn) |
| 22 | Hệ thống | Action | Ghi nhận thanh toán, xác nhận đơn, tạo bản quyết toán |
| 23 | Hệ thống | Action | Thông báo đặt sân thành công, cập nhật lịch trống |
| 24 | Hệ thống | Activity Final | (kết thúc luồng chính) |

Guard trên các Control Flow: sau *Có mã giảm giá?* là `có mã` (xuống ô nhập mã) và `không có mã` (vòng sang nút gom); sau *Kiểm tra giá trị tối thiểu* là `đạt` / `chưa đạt`; sau *Hợp lệ?* là `hợp lệ` / `không hợp lệ`; sau *Nhận tiền trong 15 phút?* là `có` / `không`.

## 2. Sequence Diagram

Trong VP: Diagram Navigator > Sequence Diagram > New. Tạo các lifeline theo thứ tự từ trái sang phải. Với boundary, control, entity: tạo Lifeline rồi chuột phải > Stereotypes > chọn đúng stereotype, VP sẽ hiện biểu tượng như hình mẫu. Thông điệp dùng Message (nét liền) và Return Message (nét đứt); khung alt, loop dùng Combined Fragment, thêm operand bằng chuột phải > Add Operand rồi gõ guard.

| Thứ tự | Lifeline | Ký hiệu |
|---|---|---|
| 1 | Khách hàng | Actor |
| 2 | UI_DatSan | Lifeline, stereotype «boundary» |
| 3 | UI_ThanhToan | Lifeline, stereotype «boundary» |
| 4 | Ctrl_Court | Lifeline, stereotype «control» |
| 5 | Ctrl_Booking | Lifeline, stereotype «control» |
| 6 | Ctrl_Payment | Lifeline, stereotype «control» |
| 7 | Court | Lifeline, stereotype «entity» |
| 8 | Voucher | Lifeline, stereotype «entity» |
| 9 | Booking | Lifeline, stereotype «entity» |
| 10 | Payment | Lifeline, stereotype «entity» |
| 11 | Settlement | Lifeline, stereotype «entity» |
| 12 | payOS | Actor |

| Số | Từ | Đến | Loại | Nội dung |
|---|---|---|---|---|
| 1 | Khách hàng | UI_DatSan | Message | Chọn sân cần đặt |
| 1.1 | UI_DatSan | Ctrl_Court | Message | Lấy thông tin sân, lịch trống(courtId, ngày) |
| 1.1.1 | Ctrl_Court | Court | Message | Lấy sân, sân con, khung giá(courtId) |
| 1.1.2 | Court | Ctrl_Court | Return Message | Trả về thông tin sân |
| 1.1.3 | Ctrl_Court | Booking | Message | Lấy khung giờ đã đặt(courtId, ngày) |
| 1.1.4 | Booking | Ctrl_Court | Return Message | Trả về khung giờ đã đặt |
| 1.1.5 | Ctrl_Court | UI_DatSan | Return Message | Hiển thị sân và lịch trống kèm giá |
| 2 | Khách hàng | UI_DatSan | Message | Chọn ngày, sân con, khung giờ |
| 2.1 | UI_DatSan | UI_DatSan | Self Message | Hiển thị tạm tính, tiền cọc |
| 3 | Khách hàng | UI_DatSan | Message | Nhập mã giảm giá |
| | | | **Bắt đầu alt** | operand 1: [đạt giá trị đơn tối thiểu] |
| 3.1 | UI_DatSan | UI_DatSan | Self Message | Áp dụng mã vào tạm tính |
| | | | **operand tiếp theo** | [chưa đạt giá trị tối thiểu] |
| 3.2 | UI_DatSan | UI_DatSan | Self Message | Thông báo chưa đạt giá trị tối thiểu |
| | | | **Kết thúc khung** | |
| 4 | Khách hàng | UI_DatSan | Message | Chọn hình thức thanh toán, chọn Đặt sân |
| 4.1 | UI_DatSan | Ctrl_Booking | Message | Đặt sân(courtId, khung giờ, mã giảm giá, hình thức) |
| 4.1.1 | Ctrl_Booking | Court | Message | Lấy khung giá, tỉ lệ cọc(courtId) |
| 4.1.2 | Court | Ctrl_Booking | Return Message | Trả về khung giá, tỉ lệ cọc |
| 4.1.3 | Ctrl_Booking | Voucher | Message | Kiểm tra mã giảm giá(mã, tạm tính) |
| 4.1.4 | Voucher | Ctrl_Booking | Return Message | Trả về số tiền giảm |
| 4.1.5 | Ctrl_Booking | payOS | Message | Tạo yêu cầu thanh toán QR(số tiền, mã đơn) |
| 4.1.6 | payOS | Ctrl_Booking | Return Message | Trả về mã QR |
| 4.1.7 | Ctrl_Booking | Booking | Message | Kiểm tra trùng lịch(courtId, ngày, khung giờ) |
| 4.1.8 | Booking | Ctrl_Booking | Return Message | Trả về kết quả kiểm tra |
| | | | **Bắt đầu alt** | operand 1: [không trùng lịch] |
| 4.1.9 | Ctrl_Booking | Booking | Message | Tạo đơn Chờ thanh toán |
| 4.1.10 | Ctrl_Booking | Payment | Message | Tạo thanh toán Chờ xử lý (hạn 15 phút) |
| 4.1.11 | Ctrl_Booking | UI_DatSan | Return Message | Trả về đơn và mã QR |
| 4.2 | UI_DatSan | UI_ThanhToan | Message | Mở trang thanh toán(paymentId) |
| 4.3 | UI_ThanhToan | UI_ThanhToan | Self Message | Hiển thị mã QR, số tiền, thời gian còn lại |
| | | | **operand tiếp theo** | [trùng lịch] |
| 4.1.12 | Ctrl_Booking | UI_DatSan | Return Message | Thông báo khung giờ đã có người đặt |
| | | | **Kết thúc khung** | |
| 5 | Khách hàng | payOS | Message | Quét mã QR bằng ứng dụng ngân hàng, chuyển khoản |
| 5.1 | payOS | Ctrl_Payment | Message | Gửi webhook xác nhận tiền về |
| 5.1.1 | Ctrl_Payment | Ctrl_Payment | Self Message | Kiểm tra chữ ký, số tiền |
| 5.1.2 | Ctrl_Payment | Payment | Message | Cập nhật Đã thanh toán |
| 5.1.3 | Ctrl_Payment | Booking | Message | Chuyển đơn sang Đã xác nhận |
| 5.1.4 | Ctrl_Payment | Settlement | Message | Tạo bản quyết toán cho đối tác |
| 5.1.5 | Ctrl_Payment | payOS | Return Message | Trả về đã nhận |
| | | | **Bắt đầu loop** | operand 1: [mỗi giây, đến khi có kết quả] |
| 6 | UI_ThanhToan | Ctrl_Payment | Message | Hỏi trạng thái thanh toán(paymentId) |
| 6.1 | Ctrl_Payment | Payment | Message | Lấy trạng thái (quá hạn thì chuyển Hết hạn) |
| 6.2 | Payment | Ctrl_Payment | Return Message | Trả về trạng thái |
| 6.3 | Ctrl_Payment | UI_ThanhToan | Return Message | Trả về trạng thái thanh toán |
| | | | **Kết thúc khung** | |
| | | | **Bắt đầu alt** | operand 1: [Đã thanh toán] |
| 6.4 | UI_ThanhToan | UI_ThanhToan | Self Message | Thông báo đặt sân thành công, mở chi tiết đơn |
| | | | **operand tiếp theo** | [Hết hạn hoặc thất bại] |
| 6.5 | UI_ThanhToan | UI_ThanhToan | Self Message | Thông báo thanh toán đã hết hạn hoặc thất bại |
| | | | **Kết thúc khung** | |
