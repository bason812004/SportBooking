import {
  Award,
  BadgeCheck,
  Banknote,
  BellRing,
  BrainCircuit,
  CalendarCheck,
  CalendarDays,
  Dumbbell,
  Flame,
  Gift,
  Goal,
  HeartHandshake,
  MapPin,
  Medal,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
  Users,
  Volleyball,
  WalletCards,
  Zap,
  type LucideIcon
} from "lucide-react";

export const heroImage =
  "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=1400&q=80";

export const heroSlides = [
  heroImage,
  "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=1400&q=80"
];

export const courtImageFallbacks = [
  "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=700&q=75",
  "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=700&q=75",
  "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=700&q=75",
  "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=700&q=75"
];

export const sportTypes: Array<{ name: string; count: string; image: string; icon: LucideIcon; query: string }> = [
  { name: "Sân bóng đá", count: "", image: "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=700&q=75", icon: Goal, query: "football" },
  { name: "Sân tennis", count: "", image: "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=700&q=75", icon: Trophy, query: "tennis" },
  { name: "Sân cầu lông", count: "", image: "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=700&q=75", icon: Zap, query: "badminton" },
  { name: "Sân bóng chuyền", count: "", image: "https://images.unsplash.com/photo-1592656094267-764a45160876?auto=format&fit=crop&w=700&q=75", icon: Volleyball, query: "volleyball" },
  { name: "Sân bóng rổ", count: "", image: "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=700&q=75", icon: Medal, query: "basketball" },
  { name: "Sân pickleball", count: "", image: "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=700&q=75", icon: Sparkles, query: "pickleball" }
];

export const whyChooseUs: Array<{ title: string; description: string; icon: LucideIcon }> = [
  {
    title: "Lịch trống cập nhật tức thì",
    description: "Xem chính xác từng sân con và khung giờ còn trống theo thời gian thực, loại bỏ tình trạng trùng lịch.",
    icon: CalendarCheck
  },
  {
    title: "Thanh toán QR xác nhận ngay",
    description: "Hỗ trợ đặt cọc hoặc thanh toán toàn bộ bằng chuyển khoản VietQR, tự động cập nhật trạng thái đơn.",
    icon: QrCode
  },
  {
    title: "Giá niêm yết & ưu đãi rõ ràng",
    description: "Hiển thị chi tiết giá giờ thường, giờ cao điểm, dịch vụ đi kèm và áp dụng mã giảm giá minh bạch.",
    icon: Banknote
  },
  {
    title: "Quản lý lịch chơi dễ dàng",
    description: "Theo dõi toàn bộ đơn đặt, nhận thông báo nhắc lịch, xem hóa đơn và chủ động hủy đúng chính sách.",
    icon: ShieldCheck
  }
];

export const faqItems = [
  {
    question: "Làm thế nào để đặt sân trên SportBooking?",
    answer:
      "Bạn chỉ cần tìm sân theo khu vực hoặc môn thể thao, chọn mặt sân và khung giờ trống trên lịch tuần, thêm dịch vụ hoặc mã giảm giá (nếu có) rồi xác nhận. Hệ thống sẽ giữ chỗ và gửi xác nhận ngay trong tài khoản."
  },
  {
    question: "Tôi có thể thanh toán bằng những hình thức nào?",
    answer:
      "Tùy quy định từng cơ sở, bạn có thể thanh toán trực tiếp tại quầy sân hoặc thanh toán online qua mã VietQR (đặt cọc hoặc thanh toán toàn bộ). Giao dịch chuyển khoản được hệ thống tự động đối chiếu và xác nhận."
  },
  {
    question: "Chính sách hủy sân và đổi lịch hoạt động ra sao?",
    answer:
      "Bạn có thể mở mục Lịch sử đặt sân trong tài khoản để hủy các đơn đủ điều kiện trước giờ chơi theo quy định của hệ thống. Với đơn đã thanh toán online, thông tin hoàn tiền sẽ được ghi nhận minh bạch trên hóa đơn."
  },
  {
    question: "Làm sao để áp dụng mã giảm giá (Voucher) khi đặt sân?",
    answer:
      "Bạn có thể lưu mã tại trang Ưu đãi hoặc sao chép mã ngay trên trang chủ. Ở bước xác nhận đặt sân, hệ thống sẽ tự động kiểm tra các mã đủ điều kiện đơn tối thiểu, khung giờ và cơ sở áp dụng để tính số tiền giảm cuối cùng."
  },
  {
    question: "Chủ sân muốn hợp tác đăng sân cần làm gì?",
    answer:
      "Chủ cơ sở nhấn vào mục Dành cho chủ sân để đăng ký tài khoản đối tác, gửi hồ sơ và thông tin cụm sân. Sau khi quản trị viên xác minh, bạn có thể cấu hình mặt sân, bảng giá, quản lý quầy lễ tân POS và theo dõi ví đối soát ngay trên hệ thống."
  }
];

// Preserved exports for legacy/unused home files so TypeScript never breaks
export const promotions = [
  { code: "GIAM50", title: "Giảm 50.000đ", description: "Áp dụng cho đơn từ 250.000đ", tone: "from-[#111827] to-[#2563eb]" }
];
export const liveFeeds = ["Lịch đặt sân được cập nhật trực tiếp theo thời gian thực"];
export const tournaments: Array<{ title: string; slug: string; sport: string; time: string; location: string; image: string }> = [];
export const teammatePosts: Array<{ sport: string; title: string; location: string; time: string }> = [];
export const blogs: Array<{ title: string; slug: string; category: string; image: string }> = [];
export const gamification = [
  { title: "Huy hiệu người chơi", description: "Hoàn thành lịch đặt sân", icon: Award },
  { title: "Ưu đãi thành viên", description: "Lưu voucher đặt sân", icon: Gift },
  { title: "Giải đấu cộng đồng", description: "Giao lưu các đội chơi", icon: Trophy }
];
export const appBadges = [
  { label: "App Store", icon: WalletCards },
  { label: "Google Play", icon: Dumbbell },
  { label: "QR tải app", icon: QrCode }
];
export const footerColumns = [
  { title: "SportBooking", links: ["Về chúng tôi", "Blog thể thao", "Liên hệ"] },
  { title: "Hỗ trợ", links: ["Cách đặt sân", "Chính sách hủy", "Trung tâm trợ giúp"] },
  { title: "Đối tác", links: ["Đăng ký chủ sân", "Quản lý doanh thu", "Điều khoản đối tác"] }
];
export const trustStats = [
  { label: "Cơ sở đối tác", value: 0 },
  { label: "Môn thể thao", value: 6 }
];
export const aiReasons = [
  { icon: BrainCircuit, text: "Dựa trên khu vực bạn thường chơi" },
  { icon: CalendarDays, text: "Ưu tiên khung giờ bạn hay đặt" },
  { icon: HeartHandshake, text: "Gợi ý sân có đánh giá phù hợp" }
];
export const socialLinks = ["Facebook", "TikTok", "YouTube", "LinkedIn"];
export const feedIcon = BellRing;
export const mapIcon = MapPin;
export const communityIcon = MessageCircle;
export const usersIcon = Users;
export const starIcon = Star;
export const flameIcon = Flame;
export const verifiedIcon = BadgeCheck;
