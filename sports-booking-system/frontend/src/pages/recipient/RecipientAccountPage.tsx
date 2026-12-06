import { ShieldCheck } from "lucide-react";
import { ChangePasswordCard } from "../../components/account/ChangePasswordCard";
import { useAuth } from "../../features/auth/hooks/useAuth";

/** The signed-in staff member's own account: who it is, and changing the password the partner first set. */
export function RecipientAccountPage() {
  const auth = useAuth();
  const contact = [auth.user?.email, auth.user?.phone].filter(Boolean).join(" · ");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <span className="rounded-2xl bg-emerald-50 p-3 text-emerald-700"><ShieldCheck /></span>
        <div className="min-w-0">
          <h2 className="truncate text-xl font-black text-slate-900">{auth.user?.fullName}</h2>
          <p className="truncate text-sm text-slate-500">{contact ? `${contact} · Nhân viên sân` : "Nhân viên sân"}</p>
        </div>
      </section>

      <ChangePasswordCard notice="Mật khẩu ban đầu do đối tác đặt khi tạo tài khoản cho bạn. Hãy đổi sang mật khẩu riêng." />
    </div>
  );
}
