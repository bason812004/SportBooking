import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, MapPin, Phone, Plus, Trophy, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { EmptyState, ErrorState, LoadingState } from "../../components/common/States";
import { PageHero } from "../../components/common/PageHero";
import { partnerApi, type PartnerTournamentRegistration } from "../../features/partner/api/partnerApi";
import { formatDateTime } from "../../lib/format";
import type { PartnerTournament } from "../../types/api";

const money = (value: number) => `${Number(value ?? 0).toLocaleString("vi-VN")} đ`;
const date = (value: string) => new Date(value).toLocaleDateString("vi-VN");

const statusTones: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-sky-100 text-sky-800",
  OPEN: "bg-emerald-100 text-emerald-800",
  CLOSED: "bg-slate-100 text-slate-700",
  COMPLETED: "bg-slate-100 text-slate-700",
  REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-red-100 text-red-800"
};
const statusLabels: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  OPEN: "Đang mở đăng ký",
  CLOSED: "Đã đóng đăng ký",
  COMPLETED: "Đã kết thúc",
  REJECTED: "Bị từ chối",
  CANCELLED: "Đã huỷ"
};
const registrationTones: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-100 text-slate-600"
};
const registrationLabels: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  APPROVED: "Đã chấp nhận",
  REJECTED: "Đã từ chối",
  CANCELLED: "Đã huỷ"
};

/** Cancelled or ended: kept on record, nothing left to edit or cancel. */
const isFinished = (status: string) => status === "CANCELLED" || status === "COMPLETED";

function Status({ value, tones = statusTones, labels = statusLabels }: { value: string; tones?: Record<string, string>; labels?: Record<string, string> }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${tones[value] ?? "bg-slate-100 text-slate-700"}`}>{labels[value] ?? value}</span>;
}

export function PartnerTournamentsPage() {
  const queryClient = useQueryClient();
  const tournaments = useQuery({ queryKey: ["partner-tournaments"], queryFn: partnerApi.tournaments });
  const [cancelTarget, setCancelTarget] = useState<PartnerTournament | null>(null);
  const [registrantsFor, setRegistrantsFor] = useState<PartnerTournament | null>(null);
  const cancel = useMutation({
    mutationFn: (id: string) => partnerApi.cancelTournament(id),
    onSuccess: async (result) => {
      toast.success(result?.notified ? `Đã huỷ giải đấu và báo cho ${result.notified} người đã đăng ký` : "Đã huỷ giải đấu");
      setCancelTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["partner-tournaments"] });
    },
    onError: (error) => toast.error(error.message)
  });

  if (tournaments.isLoading) return <LoadingState />;
  if (tournaments.isError) return <ErrorState message={tournaments.error.message} />;

  const items = (tournaments.data ?? []) as PartnerTournament[];

  return (
    <div className="space-y-5">
      <PageHero
        eyebrow="Nội dung"
        title="Giải đấu"
        subtitle="Tổ chức giải tại các sân thuộc hệ thống của bạn. Giải mới tạo sẽ được gửi cho Admin duyệt ngay."
        actions={
          <Link to="/partner/tournaments/create">
            <Button>
              <Plus className="h-4 w-4" /> Tạo giải
            </Button>
          </Link>
        }
      />

      {!items.length ? (
        <EmptyState title="Bạn chưa tạo giải đấu nào." description="Tạo giải đấu đầu tiên để thu hút người chơi đến sân của bạn." />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {items.map((item) => (
            <article key={item.id} className="rounded-2xl border border-line bg-white p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex gap-3">
                  <span className="rounded-xl bg-amber-50 p-3 text-amber-700">
                    <Trophy className="h-6 w-6" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold">{item.title}</h2>
                      <Status value={item.status} />
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-500">{item.sportType}</p>
                  </div>
                </div>
                {item.entryFee > 0 && <p className="shrink-0 text-lg font-bold text-emerald-700">{money(item.entryFee)}</p>}
              </div>

              <div className="mt-5 grid gap-3 text-sm text-slate-600 sm:grid-cols-2">
                <p className="flex items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0 text-slate-400" /> {item.courtName}</p>
                <p className="flex items-center gap-1.5"><Users className="h-4 w-4 shrink-0 text-slate-400" /> {item.currentParticipants}/{item.maxParticipants} người tham gia</p>
                <p className="flex items-center gap-1.5 sm:col-span-2"><CalendarDays className="h-4 w-4 shrink-0 text-slate-400" /> {date(item.startDate)} - {date(item.endDate)} · Hạn đăng ký {date(item.registrationDeadline)}</p>
              </div>

              {item.status === "REJECTED" && (
                <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                  Admin đã từ chối giải này. Sửa nội dung rồi lưu để gửi duyệt lại.
                </p>
              )}

              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setRegistrantsFor(item)}>
                  <Users className="h-4 w-4" /> Người đăng ký
                </Button>
                {!isFinished(item.status) && (
                  <>
                    <Link to={`/partner/tournaments/${item.id}/edit`}><Button variant="secondary">Sửa</Button></Link>
                    <Button variant="danger" onClick={() => setCancelTarget(item)}>Huỷ giải</Button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal isOpen={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title="Huỷ giải đấu?">
        <p className="text-sm text-slate-600">
          Giải <b>{cancelTarget?.title}</b> sẽ chuyển sang "Đã huỷ" và vẫn được lưu lại. Các đăng ký còn hiệu lực bị huỷ theo và người đăng ký nhận
          được thông báo. Không thể mở lại giải đã huỷ.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setCancelTarget(null)}>Giữ giải</Button>
          <Button variant="danger" disabled={cancel.isPending} onClick={() => cancelTarget && cancel.mutate(cancelTarget.id)}>
            {cancel.isPending ? "Đang huỷ..." : "Huỷ giải"}
          </Button>
        </div>
      </Modal>

      {registrantsFor && <RegistrantsModal tournament={registrantsFor} onClose={() => setRegistrantsFor(null)} />}
    </div>
  );
}

/** Who registered for a tournament; the organiser accepts or refuses each one, and the player is told. */
function RegistrantsModal({ tournament, onClose }: { tournament: PartnerTournament; onClose: () => void }) {
  const queryClient = useQueryClient();
  const registrations = useQuery({
    queryKey: ["partner-tournament-registrations", tournament.id],
    queryFn: () => partnerApi.tournamentRegistrations(tournament.id)
  });
  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approve" | "reject" }) => partnerApi.decideTournamentRegistration(id, decision),
    onSuccess: async (_result, { decision }) => {
      toast.success(decision === "approve" ? "Đã chấp nhận đăng ký" : "Đã từ chối đăng ký");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["partner-tournament-registrations", tournament.id] }),
        queryClient.invalidateQueries({ queryKey: ["partner-tournaments"] })
      ]);
    },
    onError: (error) => toast.error(error.message)
  });
  // A finished tournament's registrations are kept for reference only.
  const decidable = !isFinished(tournament.status);

  return (
    <Modal isOpen onClose={onClose} title={`Người đăng ký · ${tournament.title}`} maxWidth="max-w-2xl">
      {registrations.isLoading ? (
        <LoadingState />
      ) : registrations.isError ? (
        <ErrorState message={registrations.error.message} />
      ) : !registrations.data?.length ? (
        <EmptyState title="Chưa có ai đăng ký giải này." />
      ) : (
        <ul className="divide-y divide-line">
          {registrations.data.map((registration: PartnerTournamentRegistration) => (
            <li key={registration.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-ink">{registration.user.fullName}</b>
                  {registration.teamName && <span className="text-sm text-slate-500">· {registration.teamName}</span>}
                  <Status value={registration.status} tones={registrationTones} labels={registrationLabels} />
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                  <Phone className="h-3.5 w-3.5 text-slate-400" /> {registration.contactPhone}
                  <span className="text-slate-400">· Đăng ký {formatDateTime(registration.createdAt)}</span>
                </p>
                {registration.note && <p className="mt-1 text-sm text-slate-500">Ghi chú: {registration.note}</p>}
              </div>
              {decidable && registration.status !== "CANCELLED" && (
                <div className="flex shrink-0 gap-2">
                  {registration.status !== "APPROVED" && (
                    <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: registration.id, decision: "approve" })}>
                      <Check className="h-3.5 w-3.5" /> Chấp nhận
                    </Button>
                  )}
                  {registration.status !== "REJECTED" && (
                    <Button size="sm" variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: registration.id, decision: "reject" })}>
                      <X className="h-3.5 w-3.5" /> Từ chối
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
