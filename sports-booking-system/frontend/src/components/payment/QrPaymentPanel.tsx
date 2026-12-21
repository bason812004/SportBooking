import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Clock3, Copy, CreditCard } from "lucide-react";
import QRCode from "qrcode";

function money(value: number) {
  return `${value.toLocaleString("vi-VN")} VND`;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      className="ml-2 inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
      title="Sao chép"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export type QrPaymentPanelData = {
  id: string;
  provider: string;
  qrCodeUrl?: string | null;
  qrPayload?: string | null;
  paymentReference: string;
  amount: number;
  expiresAt: string;
  bankTransfer?: { bankName: string; accountNumber: string; accountHolder: string | null } | null;
};

export function QrPaymentPanel({ payment, onExpired }: { payment: QrPaymentPanelData; onExpired?: () => void }) {
  const { t } = useTranslation("booking");
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [payosQrDataUrl, setPayosQrDataUrl] = useState<string>("");
  const [qrGenerating, setQrGenerating] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const isPayos = payment.provider === "PAYOS";
  const bank = payment.bankTransfer;

  useEffect(() => {
    const calculateSecondsLeft = () => Math.max(0, Math.floor((new Date(payment.expiresAt).getTime() - Date.now()) / 1000));
    const initial = calculateSecondsLeft();
    setTimeLeft(initial);
    if (initial <= 0) {
      onExpired?.();
      return;
    }
    const interval = setInterval(() => {
      const sec = calculateSecondsLeft();
      setTimeLeft(sec);
      if (sec <= 0) {
        clearInterval(interval);
        onExpired?.();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [payment.expiresAt, onExpired]);

  useEffect(() => {
    let active = true;
    setImgFailed(false);

    if (!isPayos || !payment.qrPayload) {
      setPayosQrDataUrl("");
      setQrGenerating(false);
      return;
    }

    setQrGenerating(true);
    QRCode.toDataURL(payment.qrPayload, {
      width: 300,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" }
    })
      .then((dataUrl) => {
        if (active) setPayosQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setPayosQrDataUrl("");
      })
      .finally(() => {
        if (active) setQrGenerating(false);
      });

    return () => {
      active = false;
    };
  }, [isPayos, payment.qrPayload, payment.qrCodeUrl]);

  const qrUrl = isPayos ? payosQrDataUrl : (payment.qrCodeUrl ?? "");

  return (
    <div className="w-full flex flex-col items-center">
      <div className="relative p-4 bg-white border border-slate-200 rounded-2xl shadow-sm mb-6 max-w-xs w-full flex justify-center">
        {qrUrl && !imgFailed ? (
          <img
            src={qrUrl}
            alt="VietQR thanh toán"
            onError={() => setImgFailed(true)}
            className="h-56 w-56 max-w-full sm:h-64 sm:w-64 object-contain rounded-lg"
          />
        ) : qrGenerating ? (
          <div className="h-56 w-56 max-w-full sm:h-64 sm:w-64 animate-pulse rounded-lg bg-slate-100" />
        ) : (
          <div className="h-56 w-56 max-w-full sm:h-64 sm:w-64 bg-slate-50 flex items-center justify-center text-slate-400 text-sm text-center p-4">
            {t("qrPanel.unavailable")}
          </div>
        )}
      </div>

      {isPayos && payment.qrCodeUrl && (
        <a
          href={payment.qrCodeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-6 inline-flex items-center gap-2 px-6 py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-full shadow-sm transition-all duration-200"
        >
          <span>Mở trang thanh toán PayOS</span>
        </a>
      )}

      {!bank && <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200 px-4 py-2 text-sm font-semibold text-amber-800 mb-6">
        <Clock3 className="h-4 w-4 animate-pulse" />
        <span>
          Thời gian còn lại: {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}
        </span>
      </div>}

      <div className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 text-sm space-y-4 mb-6">
        <div className="flex items-center gap-2 text-slate-700 font-bold border-b border-slate-200 pb-2 mb-2">
          <CreditCard className="h-4 w-4 text-[#0f766e]" />
          <span>{t("qrPanel.details")}</span>
        </div>
        <div className="grid grid-cols-1 gap-y-2 sm:grid-cols-[110px_minmax(0,1fr)] sm:gap-y-3 sm:gap-x-2 text-slate-600">
          {bank && !isPayos && <>
          <span className="font-medium text-xs sm:text-sm text-slate-500 sm:text-slate-600">Ngân hàng:</span>
          <span className="font-semibold text-slate-800 break-words">{bank.bankName}</span>

          <span className="font-medium text-xs sm:text-sm text-slate-500 sm:text-slate-600">Số tài khoản:</span>
          <div className="flex flex-wrap items-center min-w-0">
            <span className="font-bold text-slate-900 tracking-wider break-all">{bank.accountNumber}</span>
            <CopyButton text={bank.accountNumber} />
          </div>

          <span className="font-medium text-xs sm:text-sm text-slate-500 sm:text-slate-600">Chủ tài khoản:</span>
          <span className="font-semibold text-slate-800 break-words">{bank.accountHolder ?? "—"}</span>
          </>}

          <span className="font-medium text-xs sm:text-sm text-slate-500 sm:text-slate-600">Số tiền:</span>
          <div className="flex flex-wrap items-center min-w-0">
            <span className="font-bold text-emerald-700">{money(payment.amount)}</span>
            <CopyButton text={String(payment.amount)} />
          </div>

          {!isPayos && <><span className="font-medium text-xs sm:text-sm text-slate-500 sm:text-slate-600">Nội dung CK:</span>
          <div className="flex flex-wrap items-center min-w-0">
            <span className="font-bold text-red-600 uppercase bg-red-50 border border-red-200 px-2 py-0.5 rounded tracking-wide break-all">{payment.paymentReference}</span>
            <CopyButton text={payment.paymentReference} />
          </div></>}
        </div>
        <p className="text-[11px] text-slate-500 italic mt-3 border-t border-slate-200 pt-2 text-center">
          {t(isPayos ? "qrPanel.payosHint" : "qrPanel.transferHint")}
        </p>
      </div>
    </div>
  );
}
