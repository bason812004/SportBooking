import { ShieldCheck } from "lucide-react";
import { ChangePasswordCard } from "../../components/account/ChangePasswordCard";
import { useAuth } from "../../features/auth/hooks/useAuth";

/** The signed-in admin's own account: who it is, and changing its password (every other session is signed out). */
export function AdminAccountPage() {
  const auth = useAuth();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <span className="rounded-2xl bg-emerald-50 p-3 text-emerald-700"><ShieldCheck /></span>
        <div className="min-w-0">
          <h2 className="truncate text-xl font-black text-slate-900">{auth.user?.fullName}</h2>
          <p className="truncate text-sm text-slate-500">{auth.user?.email} · Quản trị viên</p>
        </div>
      </section>

      <ChangePasswordCard notice="Mật khẩu mẫu 123456 được ghi công khai trong tài liệu dự án. Hãy đổi sang mật khẩu riêng, khó đoán, trước khi đưa hệ thống lên mạng." />
    </div>
  );
}
