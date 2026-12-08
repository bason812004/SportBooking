import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { toast } from "sonner";
import clsx from "clsx";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Modal } from "../../../components/ui/Modal";
import { formatCurrency } from "../../../lib/format";
import type { Court } from "../../../types/api";
import { partnerApi } from "../api/partnerApi";

const EXAMPLE_COURT_PRICE = 200_000;
const DEPOSIT_PRESETS = [
  { value: 0, label: "0% (Không cọc)" },
  { value: 10, label: "10%" },
  { value: 20, label: "20%" },
  { value: 30, label: "30%" },
  { value: 40, label: "40%" },
  { value: 49, label: "49%" }
] as const;

function parseDepositInput(raw: string): { valid: true; value: number } | { valid: false; message: string } {
  const trimmed = raw.trim();
  if (trimmed === "") return { valid: true, value: 0 };
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return { valid: false, message: "Vui lòng nhập số hợp lệ" };
  if (num < 0) return { valid: false, message: "Tỷ lệ cọc không được âm" };
  if (num >= 50) return { valid: false, message: "Tỷ lệ cọc phải dưới 50% (tối đa 49.99%)" };
  return { valid: true, value: Number(num.toFixed(2)) };
}

function DepositEditorBody({
  courtId,
  initialDepositPercent,
  onSaved,
  onCancel,
  compact = false
}: {
  courtId: string;
  initialDepositPercent?: number | null;
  onSaved?: (savedPercent: number) => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const initialValue = initialDepositPercent != null && Number(initialDepositPercent) > 0 ? Number(initialDepositPercent) : 0;
  const [rawValue, setRawValue] = useState(String(initialValue));
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    setRawValue(String(initialValue));
    setError(undefined);
  }, [courtId, initialValue]);

  const parsed = parseDepositInput(rawValue);
  const previewPercent = parsed.valid ? parsed.value : 0;
  const exampleDeposit = previewPercent > 0 ? Math.ceil((EXAMPLE_COURT_PRICE * previewPercent) / 100) : 0;
  const exampleRemaining = Math.max(0, EXAMPLE_COURT_PRICE - exampleDeposit);

  const save = useMutation({
    mutationFn: (depositPercent: number) => partnerApi.updateCourtDeposit(courtId, depositPercent > 0 ? depositPercent : 0),
    onSuccess: async (result) => {
      const next = result.depositPercent ?? 0;
      toast.success(next > 0 ? `Đã lưu cọc giữ sân ${next}%` : "Đã tắt yêu cầu cọc (0%)");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["partner-courts"] }),
        queryClient.invalidateQueries({ queryKey: ["partner-court", courtId] }),
        queryClient.invalidateQueries({ queryKey: ["court", courtId] })
      ]);
      onSaved?.(next);
    },
    onError: (err: Error) => toast.error(err.message || "Không thể cập nhật chính sách cọc")
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const check = parseDepositInput(rawValue);
    if (!check.valid) {
      setError(check.message);
      return;
    }
    setError(undefined);
    save.mutate(check.value);
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Chọn nhanh mức cọc</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {DEPOSIT_PRESETS.map((preset) => {
            const active = parsed.valid && parsed.value === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => {
                  setRawValue(String(preset.value));
                  setError(undefined);
                }}
                className={clsx(
                  "rounded-xl border px-3 py-1.5 text-xs font-bold transition",
                  active
                    ? preset.value === 0
                      ? "border-slate-700 bg-slate-800 text-white shadow-sm"
                      : "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className={clsx("grid gap-4", compact ? "grid-cols-1" : "md:grid-cols-[240px_1fr]")}>
        <Input
          label="% cọc giữ sân (0 – 49.99%)"
          type="number"
          min={0}
          max={49.99}
          step={0.01}
          value={rawValue}
          onChange={(event) => {
            setRawValue(event.target.value);
            setError(undefined);
          }}
          placeholder="0 = Không cần cọc"
          error={error}
        />

        <div
          className={clsx(
            "rounded-xl border p-3.5 text-sm",
            previewPercent > 0 ? "border-emerald-200 bg-emerald-50/80 text-emerald-900" : "border-slate-200 bg-slate-50 text-slate-700"
          )}
        >
          {previewPercent > 0 ? (
            <>
              <p className="font-bold">Đang áp dụng đặt cọc {previewPercent}% tiền sân</p>
              <p className="mt-1 text-xs leading-relaxed">
                Ví dụ đơn tiền sân {formatCurrency(EXAMPLE_COURT_PRICE)}: khách cọc trước{" "}
                <strong>{formatCurrency(exampleDeposit)}</strong> qua QR để giữ lịch, phần còn lại{" "}
                <strong>{formatCurrency(exampleRemaining)}</strong> (và dịch vụ đi kèm) thanh toán tại sân.
              </p>
            </>
          ) : (
            <>
              <p className="font-bold">Không yêu cầu cọc (0%)</p>
              <p className="mt-1 text-xs leading-relaxed">
                Khách được chọn <strong>Thanh toán tại sân</strong> khi đến chơi hoặc chủ động chuyển khoản trả đủ tiền sân trước.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-xs text-slate-500">Thay đổi áp dụng ngay cho các đơn mới, không làm sân phải chờ Admin duyệt lại.</p>
        <div className="flex items-center gap-2">
          {onCancel && (
            <Button type="button" variant="secondary" onClick={onCancel} disabled={save.isPending}>
              Hủy
            </Button>
          )}
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Đang lưu..." : "Lưu cài đặt cọc"}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** Deposit policy card shown on the Partner Pricing page alongside early check-in / extension rules. */
export function CourtDepositPolicyCard({
  courtId,
  depositPercent
}: {
  courtId: string;
  depositPercent?: number | null;
}) {
  const current = depositPercent != null && Number(depositPercent) > 0 ? Number(depositPercent) : 0;
  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="inline-flex items-center gap-2 text-lg font-bold">
            <Coins className="h-5 w-5 text-action" />
            Chính sách đặt cọc giữ sân
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Thiết lập tỷ lệ % tiền sân khách cần cọc trước khi đặt lịch. Để <strong>0</strong> nếu không muốn yêu cầu khách đặt cọc.
          </p>
        </div>
        <span
          className={clsx(
            "rounded-full px-3 py-1 text-xs font-bold",
            current > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
          )}
        >
          {current > 0 ? `Đang cọc ${current}%` : "Không cọc (0%)"}
        </span>
      </div>

      <div className="mt-4">
        <DepositEditorBody courtId={courtId} initialDepositPercent={current} />
      </div>
    </section>
  );
}

/** Quick modal for editing a court's deposit percentage directly from PartnerCourtsPage. */
export function CourtDepositModal({
  court,
  onClose
}: {
  court: Court | null;
  onClose: () => void;
}) {
  return (
    <Modal
      isOpen={Boolean(court)}
      onClose={onClose}
      title={court ? `Chỉnh sửa cọc sân — ${court.name}` : "Chỉnh sửa cọc sân"}
      maxWidth="max-w-xl"
    >
      {court && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Điều chỉnh tỷ lệ cọc giữ sân cho <strong>{court.name}</strong>. Nếu không muốn yêu cầu khách cọc trước, chọn <strong>0% (Không cọc)</strong>.
          </p>
          <DepositEditorBody
            courtId={court.id}
            initialDepositPercent={court.depositPercent}
            onSaved={onClose}
            onCancel={onClose}
            compact
          />
        </div>
      )}
    </Modal>
  );
}
