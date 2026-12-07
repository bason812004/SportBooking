import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { HeroSection } from "./home/HeroSection";
import { QuickBookingSection } from "./home/QuickBookingSection";
import { CourtDiscoverySection } from "./home/CourtDiscoverySection";

const PromotionSection = lazy(() => import("./home/PromotionSection").then((m) => ({ default: m.PromotionSection })));
const MapSection = lazy(() => import("./home/MapSection").then((m) => ({ default: m.MapSection })));
const CommunitySection = lazy(() => import("./home/CommunitySection").then((m) => ({ default: m.CommunitySection })));
const WhyChooseUsSection = lazy(() => import("./home/WhyChooseUsSection").then((m) => ({ default: m.WhyChooseUsSection })));
const ReviewSection = lazy(() => import("./home/ReviewSection").then((m) => ({ default: m.ReviewSection })));
const BlogSection = lazy(() => import("./home/BlogSection").then((m) => ({ default: m.BlogSection })));
const PartnerLandingSection = lazy(() => import("./home/PartnerLandingSection").then((m) => ({ default: m.PartnerLandingSection })));
const FAQSection = lazy(() => import("./home/FAQSection").then((m) => ({ default: m.FAQSection })));

/** Mounts below-the-fold sections only when scrolled nearby so initial load doesn't fire 6+ APIs at once. */
function DeferredSection({ minHeight, children }: { minHeight: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "320px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div ref={ref} style={visible ? undefined : { minHeight }}>
      {visible ? <Suspense fallback={<div style={{ minHeight }} />}>{children}</Suspense> : null}
    </div>
  );
}

export function HomePage() {
  return (
    <div className="bg-white">
      <HeroSection />
      <QuickBookingSection />
      <CourtDiscoverySection />
      <DeferredSection minHeight={360}>
        <PromotionSection />
      </DeferredSection>
      <DeferredSection minHeight={480}>
        <MapSection />
      </DeferredSection>
      <DeferredSection minHeight={420}>
        <CommunitySection />
      </DeferredSection>
      <DeferredSection minHeight={340}>
        <WhyChooseUsSection />
      </DeferredSection>
      <DeferredSection minHeight={360}>
        <ReviewSection />
      </DeferredSection>
      <DeferredSection minHeight={380}>
        <BlogSection />
      </DeferredSection>
      <DeferredSection minHeight={360}>
        <PartnerLandingSection />
      </DeferredSection>
      <DeferredSection minHeight={320}>
        <FAQSection />
      </DeferredSection>
    </div>
  );
}
