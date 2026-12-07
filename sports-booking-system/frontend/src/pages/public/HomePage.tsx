import { HeroSection } from "./home/HeroSection";
import { QuickBookingSection } from "./home/QuickBookingSection";
import { CourtDiscoverySection } from "./home/CourtDiscoverySection";
import { PromotionSection } from "./home/PromotionSection";
import { MapSection } from "./home/MapSection";
import { CommunitySection } from "./home/CommunitySection";
import { WhyChooseUsSection } from "./home/WhyChooseUsSection";
import { ReviewSection } from "./home/ReviewSection";
import { BlogSection } from "./home/BlogSection";
import { PartnerLandingSection } from "./home/PartnerLandingSection";
import { FAQSection } from "./home/FAQSection";

export function HomePage() {
  return (
    <div className="bg-white">
      <HeroSection />
      <QuickBookingSection />
      <CourtDiscoverySection />
      <PromotionSection />
      <MapSection />
      <CommunitySection />
      <WhyChooseUsSection />
      <ReviewSection />
      <BlogSection />
      <PartnerLandingSection />
      <FAQSection />
    </div>
  );
}
