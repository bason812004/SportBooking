import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle, X } from "lucide-react";

const ChatWidgetDrawer = lazy(() =>
  import("./ChatWidgetDrawer").then((m) => ({ default: m.ChatWidgetDrawer }))
);

export function ChatWidget() {
  const { t } = useTranslation("chat");
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {isOpen && (
        <Suspense fallback={null}>
          <ChatWidgetDrawer onClose={() => setIsOpen(false)} />
        </Suspense>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={t("title")}
        className="fixed bottom-20 right-4 z-50 grid h-12 w-12 place-items-center rounded-full bg-emerald-600 text-white shadow-xl shadow-emerald-900/20 transition duration-200 hover:-translate-y-1 hover:bg-emerald-700 sm:bottom-24 sm:right-6 sm:h-14 sm:w-14"
      >
        {isOpen ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
      </button>
    </>
  );
}
