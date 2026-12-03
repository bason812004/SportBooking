# Use case “Quản lý tài chính” – nội dung để vẽ trong Visual Paradigm

Hình mẫu cần vẽ lại: `uc-tai-chinh-activity.png` và `uc-tai-chinh-sequence.png` (cùng thư mục). Chữ trong các bảng dưới đây trùng với chữ trên hình, có thể sao chép thẳng vào VP.

## 1. Activity Diagram

Trong VP: Diagram Navigator > Activity Diagram > New. Kéo **Vertical Swimlane** có 3 partition, đổi tên lần lượt từ trái sang phải thành **Đối tác**, **Hệ thống**, **Quản trị viên**. Dùng Initial Node, Action, Decision Node, Activity Final Node và Control Flow; nhấp đúp lên Control Flow để gõ guard.

| # | Làn | Ký hiệu | Nội dung |
|---|---|---|---|
| 1 | Đối tác | Initial Node |  |
| 2 | Đối tác | Action | Mở trang Ví |
| 3 | Hệ thống | Action | Hiển thị số dư, chờ quyết toán, công nợ, lịch sử quyết toán |
| 4 | Đối tác | Action | Chọn “Rút tiền”, nhập số tiền, chọn “Gửi yêu cầu” |
| 5 | Hệ thống | Action | Kiểm tra số tiền, tài khoản nhận tiền, công nợ, số dư |
| 6 | Hệ thống | Decision | Hợp lệ? |
| 7 | Hệ thống | Action | Thông báo lý do, không tạo yêu cầu |
| 8 | Hệ thống | Activity Final | (sau thông báo lý do) |
| 9 | Hệ thống | Action | Tạm giữ số tiền, tạo yêu cầu Chờ duyệt |
| 10 | Quản trị viên | Action | Xem yêu cầu và tài khoản nhận tiền |
| 11 | Quản trị viên | Decision | Duyệt? |
| 12 | Hệ thống | Action | Chuyển yêu cầu sang Đã duyệt, báo cho đối tác |
| 13 | Quản trị viên | Action | Chuyển khoản cho đối tác, chọn “Đã chuyển khoản”, nhập mã giao dịch |
| 14 | Hệ thống | Action | Chuyển sang Đã chuyển khoản, cộng tổng đã rút, báo đối tác |
| 15 | Hệ thống | Activity Final | (kết thúc luồng chính) |
| 16 | Quản trị viên | Action | Nhập lý do từ chối |
| 17 | Hệ thống | Action | Chuyển sang Từ chối, hoàn tiền vào số dư, báo đối tác lý do |
| 18 | Hệ thống | Activity Final | (sau khi từ chối) |

Guard trên các Control Flow:

- Sau *Hợp lệ?*: `không` → Thông báo lý do, không tạo yêu cầu; `hợp lệ` → Tạm giữ số tiền, tạo yêu cầu Chờ duyệt.
- Sau *Duyệt?*: `duyệt` → Chuyển yêu cầu sang Đã duyệt, báo cho đối tác; `từ chối` → Nhập lý do từ chối.

## 2. Sequence Diagram

Trong VP: Diagram Navigator > Sequence Diagram > New. Tạo các lifeline theo thứ tự từ trái sang phải. Với boundary, control, entity: tạo Lifeline rồi chuột phải > Stereotypes > chọn đúng stereotype. Thông điệp dùng Message (nét liền) và Return Message (nét đứt); khung alt, loop, opt dùng Combined Fragment, thêm operand bằng chuột phải > Add Operand rồi gõ guard.

| Thứ tự | Lifeline | Ký hiệu |
|---|---|---|
| 1 | Đối tác | Actor |
| 2 | UI_Vi | Lifeline, stereotype «boundary» |
| 3 | Ctrl_Wallet | Lifeline, stereotype «control» |
| 4 | Settlement | Lifeline, stereotype «entity» |
| 5 | PartnerWallet | Lifeline, stereotype «entity» |
| 6 | Ctrl_Withdrawal | Lifeline, stereotype «control» |
| 7 | Notification | Lifeline, stereotype «entity» |
| 8 | WithdrawalRequest | Lifeline, stereotype «entity» |
| 9 | UI_RutTien | Lifeline, stereotype «boundary» |
| 10 | Quản trị viên | Actor |

| Số | Từ | Đến | Loại | Nội dung |
|---|---|---|---|---|
| 1 | Đối tác | UI_Vi | Message | Mở trang Ví |
| 1.1 | UI_Vi | Ctrl_Wallet | Message | Lấy ví của tôi |
| 1.1.1 | Ctrl_Wallet | PartnerWallet | Message | Lấy số dư, chờ quyết toán, công nợ |
| 1.1.2 | PartnerWallet | Ctrl_Wallet | Return Message | Trả về số dư |
| 1.1.3 | Ctrl_Wallet | Settlement | Message | Lấy lịch sử quyết toán |
| 1.1.4 | Settlement | Ctrl_Wallet | Return Message | Trả về các bản quyết toán |
| 1.1.5 | Ctrl_Wallet | UI_Vi | Return Message | Hiển thị ví và lịch sử |
| 2 | Đối tác | UI_Vi | Message | Chọn Rút tiền, nhập số tiền, Gửi yêu cầu |
| 2.1 | UI_Vi | Ctrl_Withdrawal | Message | Tạo yêu cầu rút tiền(số tiền) |
| 2.1.1 | Ctrl_Withdrawal | Ctrl_Withdrawal | Self Message | Kiểm tra số tiền, tài khoản nhận, hạn đổi tài khoản |
| 2.1.2 | Ctrl_Withdrawal | PartnerWallet | Message | Kiểm tra công nợ, tạm giữ số tiền |
| 2.1.3 | PartnerWallet | Ctrl_Withdrawal | Return Message | Trả về kết quả tạm giữ |
| | | | **Bắt đầu alt** | operand 1: [hợp lệ, đủ số dư] |
| 2.1.4 | Ctrl_Withdrawal | WithdrawalRequest | Message | Tạo yêu cầu Chờ duyệt |
| 2.1.5 | Ctrl_Withdrawal | UI_Vi | Return Message | Thông báo đã gửi, chờ duyệt |
| | | | **operand tiếp theo** | [không hợp lệ] |
| 2.1.6 | Ctrl_Withdrawal | UI_Vi | Return Message | Thông báo lý do |
| | | | **Kết thúc khung** | |
| 3 | Quản trị viên | UI_RutTien | Message | Mở trang Rút tiền, xem yêu cầu |
| 3.1 | UI_RutTien | Ctrl_Withdrawal | Message | Lấy danh sách yêu cầu |
| 3.1.1 | Ctrl_Withdrawal | WithdrawalRequest | Message | Lấy yêu cầu Chờ duyệt |
| 3.1.2 | WithdrawalRequest | Ctrl_Withdrawal | Return Message | Trả về danh sách |
| 3.1.3 | Ctrl_Withdrawal | UI_RutTien | Return Message | Hiển thị yêu cầu, tài khoản nhận |
| | | | **Bắt đầu alt** | operand 1: [duyệt] |
| 4 | Quản trị viên | UI_RutTien | Message | Chọn Duyệt |
| 4.1 | UI_RutTien | Ctrl_Withdrawal | Message | Duyệt yêu cầu(id) |
| 4.1.1 | Ctrl_Withdrawal | WithdrawalRequest | Message | Chuyển sang Đã duyệt, ghi nhật ký |
| 4.1.2 | Ctrl_Withdrawal | Notification | Message | Báo đối tác đã duyệt |
| 4.1.3 | Ctrl_Withdrawal | UI_RutTien | Return Message | Trả về Đã duyệt |
| 5 | Quản trị viên | UI_RutTien | Message | Chuyển khoản, chọn Đã chuyển khoản, nhập mã giao dịch |
| 5.1 | UI_RutTien | Ctrl_Withdrawal | Message | Xác nhận đã chuyển khoản(id, mã giao dịch) |
| 5.1.1 | Ctrl_Withdrawal | WithdrawalRequest | Message | Chuyển sang Đã chuyển khoản, ghi nhật ký |
| 5.1.2 | Ctrl_Withdrawal | PartnerWallet | Message | Cộng vào tổng đã rút |
| 5.1.3 | Ctrl_Withdrawal | Notification | Message | Báo đối tác rút tiền thành công |
| 5.1.4 | Ctrl_Withdrawal | UI_RutTien | Return Message | Trả về Đã chuyển khoản |
| | | | **operand tiếp theo** | [từ chối] |
| 6 | Quản trị viên | UI_RutTien | Message | Chọn Từ chối, nhập lý do |
| 6.1 | UI_RutTien | Ctrl_Withdrawal | Message | Từ chối yêu cầu(id, lý do) |
| 6.1.1 | Ctrl_Withdrawal | WithdrawalRequest | Message | Chuyển sang Từ chối, ghi nhật ký |
| 6.1.2 | Ctrl_Withdrawal | PartnerWallet | Message | Hoàn tiền vào số dư khả dụng |
| 6.1.3 | Ctrl_Withdrawal | Notification | Message | Báo đối tác kèm lý do |
| 6.1.4 | Ctrl_Withdrawal | UI_RutTien | Return Message | Trả về Từ chối |
| | | | **Kết thúc khung** | |
