import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Trophy } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { ErrorState, LoadingState } from "../../components/common/States";
import { PageHero } from "../../components/common/PageHero";
import { partnerApi } from "../../features/partner/api/partnerApi";

type Values = {
  courtId: string;
  title: string;
  description?: string;
  sportType: string;
  coverImageUrl?: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  maxParticipants: number;
  entryFee: number;
  prizeDescription?: string;
};

/** An ISO instant as the browser's local "YYYY-MM-DDTHH:mm" that a datetime-local field shows. */
function local(value: string | null | undefined) {
  if (!value) return "";
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return "";
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const FINISHED = ["CANCELLED", "COMPLETED"];

export function PartnerTournamentFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useForm<Values>({ defaultValues: { maxParticipants: 16, entryFee: 0 } });
  const courts = useQuery({ queryKey: ["partner-courts"], queryFn: partnerApi.courts });
  const detail = useQuery({ queryKey: ["partner-tournament", id], queryFn: () => partnerApi.tournamentDetail(id!), enabled: Boolean(id) });
  const { errors } = form.formState;
  // A rejected tournament saved again goes back to the admin; a cancelled or ended one no longer changes.
  const resubmitting = detail.data?.status === "REJECTED";
  const finished = Boolean(detail.data && FINISHED.includes(detail.data.status));

  useEffect(() => {
    if (!detail.data) return;
    // Only the fields of the form: the rest of the tournament (status, slug, counts) is not the form's to send.
    form.reset({
      courtId: detail.data.courtId,
      title: detail.data.title,
      sportType: detail.data.sportType,
      maxParticipants: detail.data.maxParticipants,
      entryFee: Number(detail.data.entryFee ?? 0),
      startDate: local(detail.data.startDate),
      endDate: local(detail.data.endDate),
      registrationDeadline: local(detail.data.registrationDeadline),
      description: detail.data.description ?? "",
      coverImageUrl: detail.data.coverImageUrl ?? "",
      prizeDescription: detail.data.prizeDescription ?? ""
    });
  }, [detail.data, form]);

  const save = useMutation({
    mutationFn: (values: Values) => {
      const payload = {
        courtId: values.courtId,
        title: values.title,
        sportType: values.sportType,
        description: values.description ?? "",
        coverImageUrl: values.coverImageUrl ?? "",
        prizeDescription: values.prizeDescription ?? "",
        maxParticipants: values.maxParticipants,
        entryFee: Number.isFinite(values.entryFee) ? values.entryFee : 0,
        startDate: new Date(values.startDate).toISOString(),
        endDate: new Date(values.endDate).toISOString(),
        registrationDeadline: new Date(values.registrationDeadline).toISOString()
      };
      return id ? partnerApi.updateTournament(id, payload) : partnerApi.createTournament(payload);
    },
    onSuccess: async () => {
      toast.success(!id ? "Đã tạo giải đấu, đang chờ Admin duyệt" : resubmitting ? "Đã lưu và gửi Admin duyệt lại" : "Đã cập nhật giải đấu");
      await queryClient.invalidateQueries({ queryKey: ["partner-tournaments"] });
      if (id) await queryClient.invalidateQueries({ queryKey: ["partner-tournament", id] });
      navigate("/partner/tournaments");
    },
    onError: (error) => toast.error(error.message)
  });

  // The order the server also checks, said here before sending.
  const submit = (values: Values) => {
    const deadline = new Date(values.registrationDeadline);
    const start = new Date(values.startDate);
    const end = new Date(values.endDate);
    let valid = true;
    if (end < start) {
      form.setError("endDate", { message: "Kết thúc phải sau khi bắt đầu" });
      valid = false;
    }
    if (deadline > start) {
      form.setError("registrationDeadline", { message: "Hạn đăng ký phải trước khi giải bắt đầu" });
      valid = false;
    } else if (!id && deadline <= new Date()) {
      form.setError("registrationDeadline", { message: "Hạn đăng ký phải sau thời điểm hiện tại" });
      valid = false;
    }
    if (valid) save.mutate(values);
  };

  if (courts.isLoading || (id && detail.isLoading)) return <LoadingState />;
  if (courts.isError) return <ErrorState message={courts.error.message} />;
  if (id && detail.isError) return <ErrorState message={detail.error.message} />;

  return (
    <div className="space-y-5">
      <PageHero
        eyebrow="Nội dung"
        title={id ? "Sửa giải đấu" : "Tạo giải đấu"}
        subtitle={
          !id
            ? "Giải đấu sẽ được gửi cho Admin duyệt ngay sau khi tạo."
            : resubmitting
              ? "Admin đã từ chối giải này. Sửa nội dung rồi lưu để gửi duyệt lại."
              : "Cập nhật thông tin giải đấu của bạn."
        }
      />

      {finished && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Giải đấu đã kết thúc hoặc đã huỷ nên không sửa được nữa.
        </p>
      )}

      <form className="space-y-6 rounded-2xl border border-line bg-white p-6" onSubmit={form.handleSubmit(submit)}>
        <div>
          <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500">
            <Trophy className="h-4 w-4" /> Thông tin giải đấu
          </div>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <Input label="Tên giải" error={errors.title?.message} {...form.register("title", { required: "Nhập tên giải", minLength: { value: 2, message: "Tên giải có ít nhất 2 ký tự" } })} />
            <Select label="Sân tổ chức" options={courts.data?.map((c) => ({ value: c.id, label: c.name })) ?? []} {...form.register("courtId", { required: true })} />
            <Input label="Môn thể thao" error={errors.sportType?.message} {...form.register("sportType", { required: "Nhập môn thể thao" })} />
            <Input label="Ảnh bìa (URL)" type="url" {...form.register("coverImageUrl")} />
          </div>
        </div>

        <div className="border-t border-line pt-5">
          <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Thời gian</p>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <Input label="Hạn đăng ký" type="datetime-local" error={errors.registrationDeadline?.message} {...form.register("registrationDeadline", { required: "Chọn hạn đăng ký" })} />
            <Input label="Bắt đầu" type="datetime-local" error={errors.startDate?.message} {...form.register("startDate", { required: "Chọn thời điểm bắt đầu" })} />
            <Input label="Kết thúc" type="datetime-local" error={errors.endDate?.message} {...form.register("endDate", { required: "Chọn thời điểm kết thúc" })} />
          </div>
        </div>

        <div className="border-t border-line pt-5">
          <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Quy mô &amp; giải thưởng</p>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <Input
              label="Số người tối đa"
              type="number"
              min={1}
              error={errors.maxParticipants?.message}
              {...form.register("maxParticipants", {
                valueAsNumber: true,
                validate: (value) => (Number.isInteger(value) && value >= 1 && value <= 10000) || "Nhập số người từ 1 đến 10.000"
              })}
            />
            <Input
              label="Phí tham gia (đ)"
              type="number"
              min={0}
              error={errors.entryFee?.message}
              {...form.register("entryFee", {
                valueAsNumber: true,
                validate: (value) => Number.isNaN(value) || (value >= 0 && value <= 100_000_000) || "Phí từ 0 đến 100.000.000 đ"
              })}
            />
            <Input label="Giải thưởng" {...form.register("prizeDescription")} />
          </div>
        </div>

        <div className="border-t border-line pt-5">
          <label className="grid gap-1.5">
            <span className="text-sm font-bold uppercase tracking-wide text-slate-500">Mô tả</span>
            <textarea className="min-h-32 rounded-md border border-line p-3 text-sm" {...form.register("description")} />
          </label>
        </div>

        <div className="flex gap-2 border-t border-line pt-5">
          <Button disabled={save.isPending || finished}>{id ? (resubmitting ? "Lưu và gửi duyệt lại" : "Lưu thay đổi") : "Tạo giải đấu"}</Button>
          <Button type="button" variant="secondary" onClick={() => navigate("/partner/tournaments")}>Quay lại</Button>
        </div>
      </form>
    </div>
  );
}
