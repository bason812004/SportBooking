# Use case “Hỏi đáp chatbot” – nội dung để vẽ trong Visual Paradigm

Hình mẫu cần vẽ lại: `uc-chatbot-activity.png` và `uc-chatbot-sequence.png` (cùng thư mục). Chữ trong các bảng dưới đây trùng với chữ trên hình, có thể sao chép thẳng vào VP.

## 1. Activity Diagram

Trong VP: Diagram Navigator > Activity Diagram > New. Kéo **Vertical Swimlane** có 3 partition, đổi tên lần lượt từ trái sang phải thành **Người dùng**, **Hệ thống**, **Mô hình ngôn ngữ**. Dùng Initial Node, Action, Decision Node, Activity Final Node và Control Flow; nhấp đúp lên Control Flow để gõ guard.

| # | Làn | Ký hiệu | Nội dung |
|---|---|---|---|
| 1 | Người dùng | Initial Node |  |
| 2 | Người dùng | Action | Gõ câu hỏi vào khung chat |
| 3 | Hệ thống | Action | Lưu tin nhắn, lập lời nhắc, chọn công cụ được dùng |
| 4 | Mô hình ngôn ngữ | Action | Phân tích câu hỏi |
| 5 | Mô hình ngôn ngữ | Decision | Cần dữ liệu? |
| 6 | Hệ thống | Action | Chạy công cụ trên dữ liệu thật (tìm sân, lịch trống, đơn) |
| 7 | Mô hình ngôn ngữ | Action | Soạn câu trả lời |
| 8 | Hệ thống | Action | Hiển thị câu trả lời, lưu vào cuộc hội thoại |
| 9 | Người dùng | Decision | Muốn đặt sân? |
| 10 | Người dùng | Activity Final | (chỉ hỏi đáp) |
| 11 | Người dùng | Action | Nhắn sân, ngày, khung giờ và hình thức thanh toán |
| 12 | Hệ thống | Action | Báo giá, lưu đề xuất 15 phút, hiển thị thẻ Đề xuất đặt sân |
| 13 | Người dùng | Action | Chọn “Xác nhận đặt sân” |
| 14 | Hệ thống | Action | Báo giá lại, kiểm tra hạn đề xuất và khung giờ |
| 15 | Hệ thống | Decision | Hợp lệ? |
| 16 | Hệ thống | Action | Báo đề xuất hết hạn hoặc khung giờ không còn trống |
| 17 | Hệ thống | Activity Final | (sau thông báo lỗi) |
| 18 | Hệ thống | Action | Tạo đơn như use case Đặt sân, chuyển sang trang thanh toán |
| 19 | Hệ thống | Activity Final | (kết thúc luồng chính) |

Guard trên các Control Flow:

- Sau *Cần dữ liệu?*: `có` → Chạy công cụ trên dữ liệu thật (tìm sân, lịch trống, đơn); `không` → Soạn câu trả lời.
- Sau *Muốn đặt sân?*: `không` → (chỉ hỏi đáp); `có` → Nhắn sân, ngày, khung giờ và hình thức thanh toán.
- Sau *Hợp lệ?*: `không` → Báo đề xuất hết hạn hoặc khung giờ không còn trống; `hợp lệ` → Tạo đơn như use case Đặt sân, chuyển sang trang thanh toán.

## 2. Sequence Diagram

Trong VP: Diagram Navigator > Sequence Diagram > New. Tạo các lifeline theo thứ tự từ trái sang phải. Với boundary, control, entity: tạo Lifeline rồi chuột phải > Stereotypes > chọn đúng stereotype. Thông điệp dùng Message (nét liền) và Return Message (nét đứt); khung alt, loop, opt dùng Combined Fragment, thêm operand bằng chuột phải > Add Operand rồi gõ guard.

| Thứ tự | Lifeline | Ký hiệu |
|---|---|---|
| 1 | Người dùng | Actor |
| 2 | UI_Chatbot | Lifeline, stereotype «boundary» |
| 3 | UI_ThanhToan | Lifeline, stereotype «boundary» |
| 4 | Ctrl_Chatbot | Lifeline, stereotype «control» |
| 5 | ChatConversation | Lifeline, stereotype «entity» |
| 6 | Court | Lifeline, stereotype «entity» |
| 7 | PendingBooking | Lifeline, stereotype «entity» |
| 8 | Booking | Lifeline, stereotype «entity» |
| 9 | Gemini / Claude | Actor |

| Số | Từ | Đến | Loại | Nội dung |
|---|---|---|---|---|
| 1 | Người dùng | UI_Chatbot | Message | Gõ câu hỏi |
| 1.1 | UI_Chatbot | Ctrl_Chatbot | Message | Gửi tin nhắn(conversationId, nội dung) |
| 1.1.1 | Ctrl_Chatbot | ChatConversation | Message | Lấy lịch sử hội thoại |
| 1.1.2 | ChatConversation | Ctrl_Chatbot | Return Message | Trả về các tin nhắn trước |
| 1.1.3 | Ctrl_Chatbot | ChatConversation | Message | Lưu tin nhắn người dùng |
| 1.1.4 | Ctrl_Chatbot | Ctrl_Chatbot | Self Message | Lập lời nhắc hệ thống, chọn công cụ |
| | | | **Bắt đầu loop** | operand 1: [đến khi mô hình trả lời bằng văn bản, tối đa 6 lượt] |
| 1.1.5 | Ctrl_Chatbot | Gemini / Claude | Message | Gửi hội thoại và danh sách công cụ |
| 1.1.6 | Gemini / Claude | Ctrl_Chatbot | Return Message | Trả về lượt trả lời |
| | | | **Bắt đầu opt** | operand 1: [mô hình yêu cầu gọi công cụ] |
| 1.1.7 | Ctrl_Chatbot | Court | Message | Chạy công cụ: tìm sân, lịch trống |
| 1.1.8 | Court | Ctrl_Chatbot | Return Message | Trả về dữ liệu |
| | | | **Kết thúc khung** | |
| | | | **Kết thúc khung** | |
| 1.1.9 | Ctrl_Chatbot | ChatConversation | Message | Lưu câu trả lời |
| 1.1.10 | Ctrl_Chatbot | UI_Chatbot | Return Message | Trả về câu trả lời |
| 1.2 | UI_Chatbot | UI_Chatbot | Self Message | Hiển thị câu trả lời |
| 2 | Người dùng | UI_Chatbot | Message | Nhắn yêu cầu đặt sân: sân, ngày, giờ, hình thức |
| 2.1 | UI_Chatbot | Ctrl_Chatbot | Message | Gửi tin nhắn(conversationId, nội dung) |
| 2.1.1 | Ctrl_Chatbot | Gemini / Claude | Message | Gửi hội thoại và danh sách công cụ |
| 2.1.2 | Gemini / Claude | Ctrl_Chatbot | Return Message | Yêu cầu gọi propose_booking |
| 2.1.3 | Ctrl_Chatbot | Court | Message | Báo giá(courtId, ngày, khung giờ) |
| 2.1.4 | Court | Ctrl_Chatbot | Return Message | Trả về giá, tiền cọc |
| 2.1.5 | Ctrl_Chatbot | PendingBooking | Message | Lưu đề xuất đặt sân, hạn 15 phút |
| 2.1.6 | Ctrl_Chatbot | Gemini / Claude | Message | Gửi kết quả công cụ |
| 2.1.7 | Gemini / Claude | Ctrl_Chatbot | Return Message | Trả về lời mời xác nhận |
| 2.1.8 | Ctrl_Chatbot | UI_Chatbot | Return Message | Trả về câu trả lời và đề xuất |
| 2.2 | UI_Chatbot | UI_Chatbot | Self Message | Hiển thị thẻ Đề xuất đặt sân |
| 3 | Người dùng | UI_Chatbot | Message | Chọn Xác nhận đặt sân |
| 3.1 | UI_Chatbot | Ctrl_Chatbot | Message | Xác nhận đề xuất(pendingBookingId) |
| 3.1.1 | Ctrl_Chatbot | PendingBooking | Message | Lấy đề xuất |
| 3.1.2 | PendingBooking | Ctrl_Chatbot | Return Message | Trả về đề xuất |
| | | | **Bắt đầu alt** | operand 1: [còn hạn, khung giờ còn trống] |
| 3.1.3 | Ctrl_Chatbot | Court | Message | Báo giá lại |
| 3.1.4 | Court | Ctrl_Chatbot | Return Message | Trả về giá |
| 3.1.5 | Ctrl_Chatbot | Booking | Message | Tạo đơn và mã QR như luồng Đặt sân |
| 3.1.6 | Ctrl_Chatbot | PendingBooking | Message | Đánh dấu Đã xác nhận |
| 3.1.7 | Ctrl_Chatbot | UI_Chatbot | Return Message | Trả về đơn và mã QR |
| 3.2 | UI_Chatbot | UI_ThanhToan | Message | Mở trang thanh toán(paymentId) |
| 3.3 | UI_ThanhToan | UI_ThanhToan | Self Message | Hiển thị mã QR, số tiền, thời gian còn lại |
| | | | **operand tiếp theo** | [hết hạn hoặc khung giờ không còn trống] |
| 3.1.8 | Ctrl_Chatbot | PendingBooking | Message | Đánh dấu Hết hạn hoặc Đã huỷ |
| 3.1.9 | Ctrl_Chatbot | UI_Chatbot | Return Message | Thông báo lỗi |
| | | | **Kết thúc khung** | |
