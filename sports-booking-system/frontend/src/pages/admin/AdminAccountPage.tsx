import { useMutation } from "@tanstack/react-query";
import { KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { authApi } from "../../features/auth/api/authApi";
import { useAuth } from "../../features/auth/hooks/useAuth";

type PasswordValues = { currentPassword: string; newPassword: string; confirmPassword: string };

function firstFieldError(error: any) {
  return Object.values((error?.fieldErrors ?? {}) as Record<string, string[]>).flat()[0];
}

/** The signed-in admin's own account: who it is, and changing its password (every other session is signed out). */
export function AdminAccountPage() {
  const auth = useAuth();
  const form = useForm<PasswordValues>({ defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" } });

  const changePassword = useMutation({
    mutationFn: (values: PasswordValues) => authApi.changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword }),
    onSuccess: (session) => {
      // The old session ended with every other device's; keep the new one.
      auth.setSession(session.user, session.accessToken, session.refreshToken);
      form.reset();
      toast.success("Đổi mật khẩu thành công. Các thiết bị khác đã được đăng xuất.");
    },
    onError: (error) => toast.error(firstFieldError(error) || error.message)
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <span className="rounded-2xl bg-emerald-50 p-3 text-emerald-700"><ShieldCheck /></span>
        <div className="min-w-0">
          <h2 className="truncate text-xl font-black text-slate-900">{auth.user?.fullName}</h2>
          <p className="truncate text-sm text-slate-500">{auth.user?.email} · Quản trị viên</p>
        </div>
      </section>

      <form
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
        onSubmit={form.handleSubmit((values) => {
          if (values.newPassword !== values.confirmPassword) return form.setError("confirmPassword", { message: "Mật khẩu xác nhận không khớp" });
          if (values.newPassword === values.currentPassword) return form.setError("newPassword", { message: "Mật khẩu mới phải khác mật khẩu hiện tại" });
          changePassword.mutate(values);
        })}
      >
        <div className="flex items-center gap-3">
          <span className="rounded-2xl bg-emerald-50 p-3 text-emerald-700"><KeyRound /></span>
          <div>
            <h2 className="text-xl font-black text-slate-900">Đổi mật khẩu</h2>
            <p className="text-sm text-slate-500">Đổi xong, mọi thiết bị khác bị đăng xuất và email báo được gửi tới bạn.</p>
          </div>
        </div>
        <div className="mt-5 flex gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <p>Mật khẩu mẫu 123456 được ghi công khai trong tài liệu dự án. Hãy đổi sang mật khẩu riêng, khó đoán, trước khi đưa hệ thống lên mạng.</p>
        </div>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          <Input
            label="Mật khẩu hiện tại"
            type="password"
            autoComplete="current-password"
            {...form.register("currentPassword", { required: "Nhập mật khẩu hiện tại" })}
            error={form.formState.errors.currentPassword?.message}
          />
          <Input
            label="Mật khẩu mới"
            type="password"
            autoComplete="new-password"
            {...form.register("newPassword", { required: "Nhập mật khẩu mới", minLength: { value: 8, message: "Tối thiểu 8 ký tự" } })}
            error={form.formState.errors.newPassword?.message}
          />
          <Input
            label="Xác nhận mật khẩu mới"
            type="password"
            autoComplete="new-password"
            {...form.register("confirmPassword", { required: "Nhập lại mật khẩu mới" })}
            error={form.formState.errors.confirmPassword?.message}
          />
        </div>
        <Button className="mt-6" disabled={changePassword.isPending}>
          {changePassword.isPending ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
        </Button>
      </form>
    </div>
  );
}
