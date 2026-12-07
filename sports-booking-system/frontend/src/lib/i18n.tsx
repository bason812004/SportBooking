import { createContext, useContext, useEffect, useMemo, type PropsWithChildren } from "react";
import i18next from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import viCommon from "../locales/vi/common.json";
import viHomepage from "../locales/vi/homepage.json";
import viCourts from "../locales/vi/courts.json";
import viBooking from "../locales/vi/booking.json";
import viPartner from "../locales/vi/partner.json";
import viAdmin from "../locales/vi/admin.json";
import viFooter from "../locales/vi/footer.json";
import viHeader from "../locales/vi/header.json";
import viVouchers from "../locales/vi/vouchers.json";
import viBlogs from "../locales/vi/blogs.json";
import viTournaments from "../locales/vi/tournaments.json";
import viErrors from "../locales/vi/errors.json";
import viChat from "../locales/vi/chat.json";
import enCommon from "../locales/en/common.json";
import enHomepage from "../locales/en/homepage.json";
import enCourts from "../locales/en/courts.json";
import enBooking from "../locales/en/booking.json";
import enPartner from "../locales/en/partner.json";
import enAdmin from "../locales/en/admin.json";
import enFooter from "../locales/en/footer.json";
import enHeader from "../locales/en/header.json";
import enVouchers from "../locales/en/vouchers.json";
import enBlogs from "../locales/en/blogs.json";
import enTournaments from "../locales/en/tournaments.json";
import enErrors from "../locales/en/errors.json";
import enChat from "../locales/en/chat.json";

export type Language = "vi" | "en";

const resources = {
  vi: { common: viCommon, homepage: viHomepage, courts: viCourts, booking: viBooking, partner: viPartner, admin: viAdmin, footer: viFooter, header: viHeader, vouchers: viVouchers, blogs: viBlogs, tournaments: viTournaments, errors: viErrors, chat: viChat },
  en: { common: enCommon, homepage: enHomepage, courts: enCourts, booking: enBooking, partner: enPartner, admin: enAdmin, footer: enFooter, header: enHeader, vouchers: enVouchers, blogs: enBlogs, tournaments: enTournaments, errors: enErrors, chat: enChat }
};

if (!i18next.isInitialized) {
  void i18next
    .use(initReactI18next)
    .init({
      resources,
      lng: "vi",
      fallbackLng: "vi",
      supportedLngs: ["vi", "en"],
      defaultNS: "common",
      ns: ["common", "homepage", "courts", "booking", "partner", "admin", "footer", "header", "vouchers", "blogs", "tournaments", "errors", "chat"],
      interpolation: { escapeValue: false }
    });
}

type LanguageContextValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (text: string) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: PropsWithChildren) {
  const { t: translate } = useTranslation();
  const language: Language = "vi";

  useEffect(() => {
    window.localStorage.removeItem("sportbooking-language");
    document.documentElement.lang = "vi";
    void i18next.changeLanguage("vi");
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage: () => undefined,
      t: (text) => {
        if (text.includes(".")) return translate(text, { defaultValue: text });
        return text;
      }
    }),
    [translate]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) {
    throw new Error("useLanguage must be used inside LanguageProvider");
  }
  return value;
}

export function bookingActionLabel(action: string, t: (text: string) => string) {
  const labels: Record<string, string> = {
    confirm: "Xác nhận đơn",
    complete: "Hoàn tất",
    "no-show": "Vắng mặt",
    reject: "Từ chối"
  };
  return t(labels[action] ?? action);
}
