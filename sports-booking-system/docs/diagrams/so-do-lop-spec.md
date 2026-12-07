# Sơ đồ lớp – bản đặc tả để vẽ trong Visual Paradigm

Vẽ lại đúng hai hình `so-do-lop-phan-1.png` và `so-do-lop-phan-2.png` (mục 3.3.4). Mỗi phần là một Class Diagram riêng; vị trí lớp theo lưới 3 cột × 4 hàng như trong ảnh.

## Cách vẽ nhanh trong VP 10

1. Diagram Navigator > Class Diagram > New Class Diagram, đặt tên "Sơ đồ lớp – phần 1" (phần 2 tương tự).
2. Tạo lớp: chọn Class trên thanh công cụ, bấm vào vùng vẽ, gõ tên lớp (tên tiếng Anh như bảng dưới).
3. Thêm thuộc tính: chọn lớp > Alt+Shift+A (hoặc chuột phải > Add > Attribute), gõ thẳng `name : String` rồi Enter, gõ tiếp thuộc tính kế. Không cần ghi khoá chính, khoá ngoại.
4. Tên tiếng Việt: chuột phải lớp > Open Specification > Documentation, hoặc thêm một Note nhỏ; nếu muốn giống ảnh thì đặt stereotype là tên tiếng Việt.
5. Quan hệ: dùng Association (đường liền, không mũi tên). Đặt bội số: chuột phải đầu mút gần lớp > Multiplicity > chọn `1`, `0..1`, `0..*`, `1..*`, hoặc gõ `0..2`. Tên quan hệ: nhấp đúp giữa đường rồi gõ.
6. Lớp nhắc lại ở phần 2 (Court, Booking, PartnerProfile): kéo lớp có sẵn từ Model Explorer vào sơ đồ, chuột phải > Presentation Options > ẩn Attributes.
7. Màu đầu lớp (tuỳ chọn): chuột phải lớp > Styles and Formatting > Formats > Fill.

## Phần 1: tài khoản, sân và đặt sân

| Vị trí | Lớp | Tên tiếng Việt | Thuộc tính |
|---|---|---|---|
| cột 1, hàng 1 | CourtCategory | Môn thể thao | name : String; status : CourtActiveStatus |
| cột 2, hàng 1 | Court | Sân (cơ sở) | name : String; address : String; openingTime : Time; closingTime : Time; approvalStatus : ApprovalStatus; deposit_percent : Decimal |
| cột 3, hàng 1 | PartnerProfile | Hồ sơ đối tác | businessName : String; approvalStatus : ApprovalStatus; commissionRate : Decimal; bankAccountNumber : String |
| cột 1, hàng 2 | CourtPrice | Khung giá | dayType : DayType; startTime : Time; endTime : Time; price : Decimal |
| cột 2, hàng 2 | CourtSurface | Sân con | code : String; name : String; status : CourtActiveStatus |
| cột 3, hàng 2 | User | Người dùng | fullName : String; email : String; phone : String; role : UserRole; status : AccountStatus |
| cột 1, hàng 3 | BookingSeries | Lịch cố định hằng tuần | firstBookingDate : Date; startTime : Time; durationMinutes : Int; occurrencesRequested : Int |
| cột 2, hàng 3 | Booking | Đơn đặt sân | bookingCode : String; bookingDate : Date; startTime : Time; endTime : Time; totalPrice : Decimal; depositAmount : Decimal; bookingStatus : BookingStatus; paymentStatus : PaymentStatus |
| cột 3, hàng 3 | Review | Đánh giá | rating : Int; comment : String; displayStatus : ReviewDisplayStatus |
| cột 1, hàng 4 | Payment | Thanh toán | amount : Decimal; paymentType : PaymentType; status : PaymentStatus; expiresAt : DateTime; paidAt : DateTime |
| cột 2, hàng 4 | BookingVoucher | Voucher áp vào đơn | discountAmount : Decimal; platformShare : Decimal; partnerShare : Decimal |
| cột 3, hàng 4 | Voucher | Mã giảm giá | code : String; discountType : VoucherDiscountType; discountValue : Decimal; fundedBy : VoucherFundedBy; status : VoucherStatus |

| Quan hệ | Bội số đầu A | Bội số đầu B | Tên |
|---|---|---|---|
| CourtCategory – Court | 1 | 0..* | |
| PartnerProfile – Court | 1 | 0..* | sở hữu |
| User – PartnerProfile | 1 | 0..1 | |
| Court – CourtSurface | 1 | 0..* | |
| Court – CourtPrice | 1 | 0..* | |
| Court – Booking | 1 | 0..* | |
| User – Court (nhân viên quầy) | 0..* (phía User) | 0..1 (phía Court) | làm việc tại |
| CourtSurface – Booking | 0..1 | 0..* | |
| BookingSeries – Booking | 0..1 | 1..* | |
| User – Booking | 1 | 0..* | đặt |
| Booking – Review | 1 | 0..1 | |
| Booking – Payment | 1 | 0..* | |
| Booking – BookingVoucher | 1 | 0..1 | |
| Voucher – BookingVoucher | 1 | 0..* | |

## Phần 2: dịch vụ, kho và tài chính

| Vị trí | Lớp | Tên tiếng Việt | Thuộc tính |
|---|---|---|---|
| cột 1, hàng 1 | ServiceInventory | Tồn kho | quantity : Int; reservedQuantity : Int; minimumStock : Int |
| cột 2, hàng 1 | Service | Dịch vụ, hàng hoá | name : String; type : ServiceType; price : Decimal; costPrice : Decimal; trackInventory : Boolean |
| cột 3, hàng 1 | Court | xem phần 1 (ẩn thuộc tính) | |
| cột 1, hàng 2 | InventoryTransaction | Sổ kho | type : InventoryTxType; quantity : Int; referenceType : String |
| cột 2, hàng 2 | BookingService | Dịch vụ trong đơn | quantity : Int; unitPrice : Decimal; totalPrice : Decimal |
| cột 3, hàng 2 | Booking | xem phần 1 (ẩn thuộc tính) | |
| cột 1, hàng 3 | Checkout | Hoá đơn tại quầy | subtotalCourt : Decimal; subtotalService : Decimal; amountPaid : Decimal; remainingAmount : Decimal; status : CheckoutStatus |
| cột 2, hàng 3 | CommissionTransaction | Sổ hoa hồng | transactionType : String; grossAmount : Decimal; commissionRate : Decimal; commissionAmount : Decimal |
| cột 3, hàng 3 | Settlement | Quyết toán theo đơn | grossAmount : Decimal; commissionAmount : Decimal; netAmount : Decimal; collectedBy : String; status : String |
| cột 1, hàng 4 | PartnerWallet | Ví đối tác | availableBalance : Decimal; pendingBalance : Decimal; commissionDebt : Decimal |
| cột 2, hàng 4 | PartnerProfile | xem phần 1 (ẩn thuộc tính) | |
| cột 3, hàng 4 | WithdrawalRequest | Yêu cầu rút tiền | amount : Decimal; bankAccountNumber : String; status : String |

| Quan hệ | Bội số đầu A | Bội số đầu B | Tên |
|---|---|---|---|
| Service – ServiceInventory | 1 | 0..1 | |
| Court – Service | 1 | 0..* | thuộc |
| Service – InventoryTransaction | 1 | 0..* | |
| Service – BookingService | 0..1 | 0..* | |
| Booking – BookingService | 1 | 0..* | |
| Booking – Settlement | 1 | 0..2 | |
| Booking – CommissionTransaction | 1 | 0..* | |
| Booking – Checkout | 1 | 0..1 | |
| PartnerProfile – CommissionTransaction | 1 | 0..* | |
| PartnerProfile – Settlement | 1 | 0..* | |
| PartnerProfile – PartnerWallet | 1 | 0..1 | |
| PartnerProfile – WithdrawalRequest | 1 | 0..* | |
| CommissionTransaction – CommissionTransaction (tự liên kết) | 0..1 (dòng gốc) | 0..* (dòng điều chỉnh) | điều chỉnh |

Tự liên kết trong VP: chọn Association, bấm vào CommissionTransaction rồi bấm lại chính nó.
