# Sơ đồ use case tổng quát – bản đặc tả để vẽ

Dùng để vẽ lại sơ đồ trong Visual Paradigm theo kiểu sơ đồ mẫu: use case chính nối tác nhân, use case chính `<<include>>` **Đăng nhập**, use case con `<<extend>>` use case chính. Mã PlantUML cùng nội dung: `use-case-tong-quat.puml`.

Quy ước mũi tên (nét đứt, đầu mũi tên mở):

- `<<include>>`: đi **từ** use case chính **tới** Đăng nhập (phải đăng nhập mới dùng được).
- `<<extend>>`: đi **từ** use case con **tới** use case chính.
- Kế thừa tác nhân: nét liền, tam giác rỗng chỉ về tác nhân cha.

## 1. Tác nhân

| Mã | Tác nhân | Ghi chú |
|---|---|---|
| KV | Khách vãng lai | Chưa đăng nhập |
| KH | Khách hàng | Kế thừa KV và TV |
| NV | Nhân viên quầy | Kế thừa TV |
| DT | Đối tác | Kế thừa TV |
| QTV | Quản trị viên | Kế thừa TV |
| TV | *Thành viên* | Tác nhân trừu tượng (tên in nghiêng) |

## 2. Use case chính (21)

| Mã | Use case | Tác nhân nối vào | Include Đăng nhập |
|---|---|---|---|
| UC01 | Đăng ký tài khoản | KV | Không |
| UC02 | Tra cứu sân và nội dung | KV | Không |
| UC03 | Hỏi đáp chatbot | KV | Không |
| UC04 | **Đăng nhập** | TV | (là use case đích) |
| UC05 | Quản lý tài khoản cá nhân | TV | Có |
| UC06 | Đặt sân và thanh toán | KH, NV | Có |
| UC07 | Quản lý đơn đặt sân | KH, NV, DT, QTV | Có |
| UC08 | Tìm đồng đội, chat nhóm | KH | Có |
| UC09 | Quản lý voucher | KH, DT, QTV | Có |
| UC10 | Quản lý đánh giá | KH, DT, QTV | Có |
| UC11 | Quản lý blog, giải đấu | KH, DT, QTV | Có |
| UC12 | Xử lý báo cáo vi phạm | KH, QTV | Có |
| UC13 | Thu ngân tại quầy | NV, DT | Có |
| UC14 | Quản lý sân và bảng giá | NV, DT, QTV | Có |
| UC15 | Quản lý dịch vụ, kho hàng | NV, DT | Có |
| UC16 | Xem thống kê, báo cáo | NV, DT, QTV | Có |
| UC17 | Quản lý nhân viên quầy | DT | Có |
| UC18 | Dự đoán nhu cầu | DT | Có |
| UC19 | Quản lý tài chính | DT, QTV | Có |
| UC20 | Quản lý người dùng, đối tác | QTV | Có |
| UC21 | Quản trị hệ thống | QTV | Có |

## 3. Use case con (50), nối `<<extend>>` vào use case chính

| Use case chính | Use case con |
|---|---|
| UC01 Đăng ký tài khoản | E01 Đăng ký làm đối tác |
| UC02 Tra cứu sân và nội dung | E02 Xem chi tiết sân, lịch trống · E03 Xem blog, giải đấu, voucher |
| UC04 Đăng nhập | E04 Đăng nhập bằng Google |
| UC05 Quản lý tài khoản cá nhân | E05 Cập nhật hồ sơ · E06 Đổi mật khẩu · E07 Xem thông báo |
| UC06 Đặt sân và thanh toán | E08 Đặt lịch cố định hằng tuần · E09 Áp dụng voucher · E10 Thanh toán bằng mã QR · E11 Đặt sân tại quầy |
| UC07 Quản lý đơn đặt sân | E12 Huỷ đơn đặt · E13 Xác nhận, từ chối đơn · E14 Check-in · E15 Gia hạn giờ chơi · E16 Báo khách không đến |
| UC08 Tìm đồng đội, chat nhóm | E17 Đăng bài tìm đồng đội · E18 Tham gia nhóm, chat |
| UC09 Quản lý voucher | E19 Lưu voucher · E20 Tạo voucher của sân · E21 Tạo voucher nền tảng |
| UC10 Quản lý đánh giá | E22 Viết đánh giá · E23 Trả lời đánh giá · E24 Ẩn, xoá đánh giá |
| UC11 Quản lý blog, giải đấu | E25 Viết blog, bình luận · E26 Tạo giải đấu · E27 Đăng ký giải đấu · E28 Duyệt blog, giải đấu |
| UC12 Xử lý báo cáo vi phạm | E29 Gửi báo cáo vi phạm · E30 Đóng báo cáo, áp dụng biện pháp |
| UC13 Thu ngân tại quầy | E31 Thêm dịch vụ vào đơn · E32 Cho thuê, nhận trả dụng cụ · E33 Kết thúc lượt chơi |
| UC14 Quản lý sân và bảng giá | E34 Quản lý sân con · E35 Thiết lập bảng giá, giá động · E36 Tạm ngưng sân, khoá giờ · E37 Duyệt sân |
| UC15 Quản lý dịch vụ, kho hàng | E38 Quản lý dịch vụ · E39 Nhập hàng · E40 Xem tồn kho |
| UC16 Xem thống kê, báo cáo | E41 Xuất báo cáo |
| UC19 Quản lý tài chính | E42 Yêu cầu rút tiền · E43 Duyệt rút tiền · E44 Quyết toán · E45 Thiết lập hoa hồng |
| UC20 Quản lý người dùng, đối tác | E46 Khoá, mở tài khoản · E47 Duyệt đối tác |
| UC21 Quản trị hệ thống | E48 Quản lý danh mục môn thể thao · E49 Gửi thông báo hàng loạt · E50 Xem nhật ký hệ thống |

UC03, UC17, UC18 không có use case con.

## 4. Bố cục gợi ý (theo sơ đồ mẫu)

- Khung hệ thống ghi "Hệ thống đặt sân thể thao"; **Đăng nhập** là elip lớn ở giữa khung, mọi mũi tên `<<include>>` hội tụ vào đó.
- Bên trái khung, từ trên xuống: Khách vãng lai, Khách hàng, Nhân viên quầy. Bên phải: Quản trị viên (trên), Đối tác (dưới). Thành viên ở cạnh dưới khung.
- Use case chính đặt gần tác nhân dùng nó; use case dùng chung (UC07, UC09–UC16, UC19) đặt giữa các tác nhân dùng chung.
- Mỗi cụm use case con đặt phía ngoài use case chính của nó (xa Đăng nhập), giống cụm "Quản lý lớp học" trong sơ đồ mẫu.

## 5. Vẽ tay trong Visual Paradigm

1. Diagram > New > Use Case Diagram, đặt tên "Sơ đồ use case tổng quát".
2. Kéo System (khung hệ thống), rồi Actor và Use Case từ thanh công cụ bên trái.
3. Nối tác nhân với use case bằng Association; tác nhân con với tác nhân cha bằng Generalization.
4. Nối use case chính tới Đăng nhập bằng Include; use case con tới use case chính bằng Extend.
5. Đánh dấu Thành viên là abstract (Open Specification > Abstract) để tên hiện in nghiêng.
