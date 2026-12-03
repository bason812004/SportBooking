# Use case “Quản lý sân và bảng giá” – nội dung để vẽ trong Visual Paradigm

Hình mẫu cần vẽ lại: `uc-quan-ly-san-activity.png` và `uc-quan-ly-san-sequence.png` (cùng thư mục). Chữ trong các bảng dưới đây trùng với chữ trên hình, có thể sao chép thẳng vào VP.

## 1. Activity Diagram

Trong VP: Diagram Navigator > Activity Diagram > New. Kéo **Vertical Swimlane** có 3 partition, đổi tên lần lượt từ trái sang phải thành **Đối tác**, **Hệ thống**, **Quản trị viên**. Dùng Initial Node, Action, Decision Node, Activity Final Node và Control Flow; nhấp đúp lên Control Flow để gõ guard.

| # | Làn | Ký hiệu | Nội dung |
|---|---|---|---|
| 1 | Đối tác | Initial Node |  |
| 2 | Đối tác | Action | Nhập thông tin cơ sở, môn, sân con, giá dự kiến, ảnh; chọn “Đăng ký sân” |
| 3 | Hệ thống | Action | Kiểm tra giờ mở cửa, môn và các khung giá dự kiến |
| 4 | Hệ thống | Decision | Hợp lệ? |
| 5 | Hệ thống | Action | Thông báo lỗi cụ thể |
| 6 | Hệ thống | Activity Final | (sau thông báo lỗi) |
| 7 | Hệ thống | Action | Tạo sân Chờ duyệt kèm sân con, bảng giá; lưu ảnh chờ duyệt |
| 8 | Quản trị viên | Action | Xem hồ sơ sân và các mục kiểm tra |
| 9 | Quản trị viên | Decision | Duyệt sân? |
| 10 | Hệ thống | Action | Chuyển sân sang Đã duyệt, duyệt ảnh, ghi lịch sử |
| 11 | Đối tác | Action | Mở trang Bảng giá, thêm hoặc sửa khung giá (loại ngày, giờ bắt đầu, kết thúc, giá) |
| 12 | Hệ thống | Decision | Khung hợp lệ? |
| 13 | Hệ thống | Action | Thông báo khung bị trùng hoặc chồng một phần |
| 14 | Hệ thống | Activity Final | (sau thông báo khung bị trùng) |
| 15 | Hệ thống | Action | Lưu khung giá, áp dụng cho các lượt đặt sau |
| 16 | Hệ thống | Activity Final | (kết thúc luồng chính) |
| 17 | Quản trị viên | Action | Nhập lý do từ chối |
| 18 | Hệ thống | Action | Chuyển sân sang Bị từ chối, đối tác xem được lý do |
| 19 | Hệ thống | Activity Final | (sau khi từ chối) |

Guard trên các Control Flow:

- Sau *Hợp lệ?*: `không hợp lệ` → Thông báo lỗi cụ thể; `hợp lệ` → Tạo sân Chờ duyệt kèm sân con, bảng giá; lưu ảnh chờ duyệt.
- Sau *Duyệt sân?*: `duyệt` → Chuyển sân sang Đã duyệt, duyệt ảnh, ghi lịch sử; `từ chối` → Nhập lý do từ chối.
- Sau *Khung hợp lệ?*: `không` → Thông báo khung bị trùng hoặc chồng một phần; `hợp lệ` → Lưu khung giá, áp dụng cho các lượt đặt sau.

## 2. Sequence Diagram

Trong VP: Diagram Navigator > Sequence Diagram > New. Tạo các lifeline theo thứ tự từ trái sang phải. Với boundary, control, entity: tạo Lifeline rồi chuột phải > Stereotypes > chọn đúng stereotype. Thông điệp dùng Message (nét liền) và Return Message (nét đứt); khung alt, loop, opt dùng Combined Fragment, thêm operand bằng chuột phải > Add Operand rồi gõ guard.

| Thứ tự | Lifeline | Ký hiệu |
|---|---|---|
| 1 | Đối tác | Actor |
| 2 | UI_DangKySan | Lifeline, stereotype «boundary» |
| 3 | UI_BangGia | Lifeline, stereotype «boundary» |
| 4 | Ctrl_Partner | Lifeline, stereotype «control» |
| 5 | Court | Lifeline, stereotype «entity» |
| 6 | CourtSurface | Lifeline, stereotype «entity» |
| 7 | CourtPrice | Lifeline, stereotype «entity» |
| 8 | Ctrl_Admin | Lifeline, stereotype «control» |
| 9 | UI_DuyetSan | Lifeline, stereotype «boundary» |
| 10 | Quản trị viên | Actor |

| Số | Từ | Đến | Loại | Nội dung |
|---|---|---|---|---|
| 1 | Đối tác | UI_DangKySan | Message | Nhập thông tin sân, giá dự kiến, chọn Đăng ký sân |
| 1.1 | UI_DangKySan | Ctrl_Partner | Message | Đăng ký sân(thông tin cơ sở, các môn) |
| 1.1.1 | Ctrl_Partner | Ctrl_Partner | Self Message | Kiểm tra giờ mở cửa, môn, khung giá dự kiến |
| | | | **Bắt đầu alt** | operand 1: [hợp lệ] |
| 1.1.2 | Ctrl_Partner | Court | Message | Tạo sân Chờ duyệt (mỗi môn một sân) |
| 1.1.3 | Ctrl_Partner | CourtSurface | Message | Tạo các sân con |
| 1.1.4 | Ctrl_Partner | CourtPrice | Message | Tạo khung giá từ giá dự kiến |
| 1.1.5 | Ctrl_Partner | UI_DangKySan | Return Message | Trả về các sân vừa tạo |
| 1.2 | UI_DangKySan | Ctrl_Partner | Message | Gửi ảnh sân(courtId, ảnh) |
| 1.2.1 | Ctrl_Partner | Ctrl_Partner | Self Message | Lưu ảnh lên Cloudinary, chờ duyệt |
| 1.2.2 | Ctrl_Partner | UI_DangKySan | Return Message | Trả về ảnh đã nhận |
| 1.3 | UI_DangKySan | UI_DangKySan | Self Message | Thông báo đã gửi đăng ký, chờ duyệt |
| | | | **operand tiếp theo** | [không hợp lệ] |
| 1.1.6 | Ctrl_Partner | UI_DangKySan | Return Message | Thông báo lỗi cụ thể |
| | | | **Kết thúc khung** | |
| 2 | Quản trị viên | UI_DuyetSan | Message | Xem hồ sơ sân, chọn Duyệt sân |
| 2.1 | UI_DuyetSan | Ctrl_Admin | Message | Duyệt sân(courtId) |
| 2.1.1 | Ctrl_Admin | Court | Message | Cập nhật Đã duyệt nếu sân đang Chờ duyệt |
| 2.1.2 | Court | Ctrl_Admin | Return Message | Trả về số sân được cập nhật |
| | | | **Bắt đầu alt** | operand 1: [đã cập nhật] |
| 2.1.3 | Ctrl_Admin | Court | Message | Duyệt các ảnh đang chờ của sân |
| 2.1.4 | Ctrl_Admin | Ctrl_Admin | Self Message | Ghi lịch sử duyệt, nhật ký |
| 2.1.5 | Ctrl_Admin | UI_DuyetSan | Return Message | Trả về Đã duyệt sân |
| | | | **operand tiếp theo** | [sân không còn Chờ duyệt hoặc đối tác chưa được duyệt] |
| 2.1.6 | Ctrl_Admin | UI_DuyetSan | Return Message | Thông báo lý do |
| | | | **Kết thúc khung** | |
| 3 | Đối tác | UI_BangGia | Message | Thêm khung giá: loại ngày, giờ, giá |
| 3.1 | UI_BangGia | Ctrl_Partner | Message | Thêm khung giá(courtId, loại ngày, giờ, giá) |
| 3.1.1 | Ctrl_Partner | CourtPrice | Message | Lấy các khung giá của sân |
| 3.1.2 | CourtPrice | Ctrl_Partner | Return Message | Trả về các khung giá |
| 3.1.3 | Ctrl_Partner | Ctrl_Partner | Self Message | Kiểm tra trùng, chồng một phần |
| | | | **Bắt đầu alt** | operand 1: [hợp lệ] |
| 3.1.4 | Ctrl_Partner | CourtPrice | Message | Lưu khung giá |
| 3.1.5 | Ctrl_Partner | UI_BangGia | Return Message | Trả về khung giá đã lưu |
| | | | **operand tiếp theo** | [trùng hoặc chồng một phần] |
| 3.1.6 | Ctrl_Partner | UI_BangGia | Return Message | Thông báo khung bị trùng |
| | | | **Kết thúc khung** | |
