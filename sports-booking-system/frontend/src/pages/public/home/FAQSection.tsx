import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import clsx from "clsx";
import { faqItems } from "./homeData";
import { Reveal, SectionShell } from "./homeUtils";

export function FAQSection() {
  const [openIndex, setOpenIndex] = useState<number>(0);

  return (
    <SectionShell
      eyebrow="Hỗ trợ & Giải đáp"
      title="Câu hỏi thường gặp"
      description="Những thông tin quan trọng về quy trình đặt sân, thanh toán QR, hủy lịch và áp dụng ưu đãi."
      className="bg-field"
      compact
    >
      <Reveal className="mx-auto max-w-4xl divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
        {faqItems.map((item, index) => {
          const isOpen = openIndex === index;
          return (
            <div key={item.question}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? -1 : index)}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-slate-50/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 sm:px-6 sm:py-5"
              >
                <span className="text-[15px] font-bold text-ink sm:text-base">{item.question}</span>
                <ChevronDown
                  className={clsx(
                    "h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200",
                    isOpen && "rotate-180 text-emerald-600"
                  )}
                  aria-hidden="true"
                />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                  >
                    <p className="px-5 pb-5 text-sm leading-relaxed text-slate-600 sm:px-6">
                      {item.answer}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </Reveal>
    </SectionShell>
  );
}
