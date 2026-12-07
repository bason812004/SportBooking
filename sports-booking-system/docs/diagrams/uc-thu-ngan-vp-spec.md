# Use case “Thu ngân tại quầy” – nội dung để vẽ trong Visual Paradigm

Hình mẫu cần vẽ lại: `uc-thu-ngan-activity.png` và `uc-thu-ngan-sequence.png` (cùng thư mục). Chữ trong các bảng dưới đây trùng với chữ trên hình, có thể sao chép thẳng vào VP.

## 1. Activity Diagram

Trong VP: Diagram Navigator > Activity Diagram > New. Kéo **Vertical Swimlane** có 2 partition, đổi tên lần lượt từ trái sang phải thành **Nhân viên quầy**, **Hệ thống**. Dùng Initial Node, Action, Decision Node, Activity Final Node và Control Flow; nhấp đúp lên Control Flow để gõ guard.

| # | Làn | Ký hiệu | Nội dung |
|---|---|---|---|
| 1 | Nhân viên quầy | Initial Node |  |
| 2 | Nhân viên quầy | Action | Tìm và chọn phiên sân khách đang chơi |
| 3 | Hệ thống | Action | Hiển thị hoá đơn: tiền sân, dịch vụ, tiền cọc, số còn phải thu |
| 4 | Nhân viên quầy | Action | Chọn dịch vụ hoặc dụng cụ cho thuê và số lượng |
| 5 | Hệ thống | Decision | Đủ tồn kho? |
| 6 | Hệ thống | Action | Thông báo sản phẩm không đủ tồn kho (còn lại n) |
| 7 | Hệ thống | Action | Thêm vào hoá đơn, trừ kho, cập nhật tổng tiền |
| 8 | Hệ thống | Decision (merge) | (không tên, gom các nhánh) |
| 9 | Nhân viên quầy | Decision | Khách dùng thêm? |
| 10 | Nhân viên quầy | Action | Nhận trả dụng cụ thuê (nếu có), chọn tình trạng |
| 11 | Hệ thống | Action | Hoàn số lượng về kho; hỏng hoặc mất thì ghi tổn thất |
| 12 | Nhân viên quầy | Action | Chọn “Kết thúc phiên” |
| 13 | Hệ thống | Action | Khoá dịch vụ, tính số tiền còn phải thu |
| 14 | Hệ thống | Decision | Còn phải thu? |
| 15 | Hệ thống | Action | Hoàn tất đơn khi nhân viên chọn “Hoàn tất phiên” |
| 16 | Hệ thống | Activity Final | (khách không còn nợ) |
| 17 | Nhân viên quầy | Action | Chọn hình thức thanh toán, nhận tiền, chọn “Thu tiền” |
| 18 | Hệ thống | Action | Ghi nhận khoản thu, chuyển đơn sang Hoàn tất, ghi quyết toán |
| 19 | Hệ thống | Action | Hiển thị phiếu thu, thông báo phiên sân hoàn tất |
| 20 | Hệ thống | Activity Final | (kết thúc luồng chính) |

Guard trên các Control Flow:

- Sau *Đủ tồn kho?*: `không đủ` → Thông báo sản phẩm không đủ tồn kho (còn lại n); `đủ` → Thêm vào hoá đơn, trừ kho, cập nhật tổng tiền.
- Sau *Khách dùng thêm?*: `có` → Chọn dịch vụ hoặc dụng cụ cho thuê và số lượng; `không` → Nhận trả dụng cụ thuê (nếu có), chọn tình trạng.
- Sau *Còn phải thu?*: `không` → Hoàn tất đơn khi nhân viên chọn “Hoàn tất phiên”; `có` → Chọn hình thức thanh toán, nhận tiền, chọn “Thu tiền”.

## 2. Sequence Diagram

Trong VP: Diagram Navigator > Sequence Diagram > New. Tạo các lifeline theo thứ tự từ trái sang phải. Với boundary, control, entity: tạo Lifeline rồi chuột phải > Stereotypes > chọn đúng stereotype. Thông điệp dùng Message (nét liền) và Return Message (nét đứt); khung alt, loop, opt dùng Combined Fragment, thêm operand bằng chuột phải > Add Operand rồi gõ guard.

| Thứ tự | Lifeline | Ký hiệu |
|---|---|---|
| 1 | Nhân viên quầy | Actor |
| 2 | UI_ThuNgan | Lifeline, stereotype «boundary» |
| 3 | Ctrl_Cashier | Lifeline, stereotype «control» |
| 4 | Ctrl_Checkout | Lifeline, stereotype «control» |
| 5 | Booking | Lifeline, stereotype «entity» |
| 6 | BookingService | Lifeline, stereotype «entity» |
| 7 | ServiceInventory | Lifeline, stereotype «entity» |
| 8 | RentalItem | Lifeline, stereotype «entity» |
| 9 | Checkout | Lifeline, stereotype «entity» |
| 10 | Settlement | Lifeline, stereotype «entity» |

| Số | Từ | Đến | Loại | Nội dung |
|---|---|---|---|---|
| 1 | Nhân viên quầy | UI_ThuNgan | Message | Chọn phiên sân khách đang chơi |
| 1.1 | UI_ThuNgan | Ctrl_Cashier | Message | Lấy hoá đơn của phiên(bookingId) |
| 1.1.1 | Ctrl_Cashier | Booking | Message | Lấy đơn, dịch vụ, khoản đã trả |
| 1.1.2 | Booking | Ctrl_Cashier | Return Message | Trả về đơn và các khoản |
| 1.1.3 | Ctrl_Cashier | UI_ThuNgan | Return Message | Hiển thị hoá đơn, số còn phải thu |
| | | | **Bắt đầu loop** | operand 1: [mỗi dịch vụ khách dùng] |
| 2 | Nhân viên quầy | UI_ThuNgan | Message | Chọn dịch vụ và số lượng |
| 2.1 | UI_ThuNgan | Ctrl_Cashier | Message | Thêm dịch vụ(bookingId, serviceId, số lượng) |
| 2.1.1 | Ctrl_Cashier | ServiceInventory | Message | Kiểm tra và trừ tồn kho(serviceId, số lượng) |
| 2.1.2 | ServiceInventory | Ctrl_Cashier | Return Message | Trả về kết quả trừ kho |
| | | | **Bắt đầu alt** | operand 1: [đủ tồn kho] |
| 2.1.3 | Ctrl_Cashier | BookingService | Message | Thêm dòng dịch vụ vào đơn |
| 2.1.4 | Ctrl_Cashier | UI_ThuNgan | Return Message | Cập nhật hoá đơn, tổng tiền |
| | | | **operand tiếp theo** | [không đủ tồn kho] |
| 2.1.5 | Ctrl_Cashier | UI_ThuNgan | Return Message | Thông báo không đủ tồn kho |
| | | | **Kết thúc khung** | |
| | | | **Kết thúc khung** | |
| | | | **Bắt đầu opt** | operand 1: [khách trả dụng cụ thuê] |
| 3 | Nhân viên quầy | UI_ThuNgan | Message | Chọn dụng cụ, tình trạng, Xác nhận trả |
| 3.1 | UI_ThuNgan | Ctrl_Cashier | Message | Nhận trả dụng cụ(rentalItemId, tình trạng) |
| 3.1.1 | Ctrl_Cashier | RentalItem | Message | Ghi tình trạng hoàn trả |
| 3.1.2 | Ctrl_Cashier | ServiceInventory | Message | Hoàn về kho hoặc ghi tổn thất |
| 3.1.3 | Ctrl_Cashier | UI_ThuNgan | Return Message | Trả về đã nhận trả |
| | | | **Kết thúc khung** | |
| 4 | Nhân viên quầy | UI_ThuNgan | Message | Chọn Kết thúc phiên |
| 4.1 | UI_ThuNgan | Ctrl_Cashier | Message | Khoá hoá đơn(bookingId) |
| 4.1.1 | Ctrl_Cashier | Booking | Message | Ghi thời điểm khoá hoá đơn |
| 4.1.2 | Ctrl_Cashier | UI_ThuNgan | Return Message | Trả về đã khoá |
| 4.2 | UI_ThuNgan | UI_ThuNgan | Self Message | Hiển thị phần thu tiền |
| 5 | Nhân viên quầy | UI_ThuNgan | Message | Chọn hình thức, nhận tiền, chọn Thu tiền |
| 5.1 | UI_ThuNgan | Ctrl_Checkout | Message | Lấy hoá đơn thanh toán(bookingId) |
| 5.1.1 | Ctrl_Checkout | Checkout | Message | Tính lại số tiền còn phải thu |
| 5.1.2 | Ctrl_Checkout | UI_ThuNgan | Return Message | Trả về hoá đơn |
| | | | **Bắt đầu alt** | operand 1: [số tiền khớp với màn hình] |
| 5.2 | UI_ThuNgan | Ctrl_Checkout | Message | Thu tiền(checkoutId, số tiền, hình thức) |
| 5.2.1 | Ctrl_Checkout | Checkout | Message | Ghi khoản thu, cập nhật hoá đơn |
| 5.2.2 | Ctrl_Checkout | Settlement | Message | Ghi quyết toán cho đối tác |
| 5.2.3 | Ctrl_Checkout | Booking | Message | Chuyển đơn sang Hoàn tất, Đã thanh toán |
| 5.2.4 | Ctrl_Checkout | UI_ThuNgan | Return Message | Trả về kết quả thu tiền |
| 5.3 | UI_ThuNgan | UI_ThuNgan | Self Message | Hiển thị phiếu thu, thông báo hoàn tất |
| | | | **operand tiếp theo** | [số tiền đã thay đổi] |
| 5.4 | UI_ThuNgan | UI_ThuNgan | Self Message | Tải lại hoá đơn, báo số tiền mới |
| | | | **Kết thúc khung** | |
