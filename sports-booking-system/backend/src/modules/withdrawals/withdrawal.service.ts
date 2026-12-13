import type { Prisma } from "@prisma/client";
import { env } from "../../config/env.js";
import { prisma } from "../../config/db.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { paginationMeta } from "../../shared/utils/response.js";
import { parseLimit, parsePage } from "../../shared/utils/time.js";
import { recordAdminAction } from "../admin/admin.audit.js";
import { notificationService } from "../notifications/notification.service.js";
import { activePayoutProvider } from "../payouts/providers/index.js";
import { realtimeEvents } from "../realtime/realtime.events.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { walletRepository } from "../wallets/wallet.repository.js";
import { getPartnerProfileByUser } from "../wallets/wallet.service.js";
import { withdrawalRepository } from "./withdrawal.repository.js";
import { BANK_CHANGE_COOLDOWN_MS, MIN_WITHDRAWAL_AMOUNT, type CreateWithdrawalInput, type WithdrawalListQuery } from "./withdrawal.types.js";

function asNumber(value: unknown) {
  return Number(value ?? 0);
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function toDto<T extends { amount: unknown }>(withdrawal: T) {
  return { ...withdrawal, amount: asNumber(withdrawal.amount) };
}

async function emitWithdrawalUpdated(withdrawal: { partnerId: string } & Record<string, unknown>, created = false) {
  const event = created ? realtimeEvents.withdrawalCreated : realtimeEvents.withdrawalUpdated;
  realtimeService.toPartner(withdrawal.partnerId, event, withdrawal);
  realtimeService.toAdmin(event, withdrawal);
  realtimeService.toPartner(withdrawal.partnerId, realtimeEvents.walletUpdated, { partnerId: withdrawal.partnerId });
  realtimeService.toAdmin(realtimeEvents.walletUpdated, { partnerId: withdrawal.partnerId });
  await liveSyncService.bump(["finance", "notifications"], { action: created ? "WITHDRAWAL_CREATED" : "WITHDRAWAL_UPDATED" });
}

function money(amount: unknown) {
  return `${asNumber(amount).toLocaleString("vi-VN")} VND`;
}

/** Tells the partner where their withdrawal stands; the change is already saved, so a failed notice only logs. */
async function notifyPartner(
  withdrawal: { id: string; partner?: { user?: { id: string } | null } | null } | null,
  notice: { title: string; content: string; type: string }
) {
  const userId = withdrawal?.partner?.user?.id;
  if (!userId) return;
  try {
    await notificationService.create({ userId, ...notice, metadata: { withdrawalId: withdrawal.id } });
  } catch (error) {
    console.error("[Withdrawal] Partner notification failed:", error);
  }
}

// Calls the payout provider for a withdrawal atomically moved to PROCESSING by approve()/auto-approve,
// then persists provider metadata. Best-effort: if the provider call throws before dispatch, the request
// reverts to APPROVED so an admin can still fall back to manual markPaid()/reject().
// Manual payouts (no provider, the default): nothing to call, the withdrawal waits at
// APPROVED until an admin has transferred the money and confirms it with markPaid().
async function triggerPayout(
  id: string,
  withdrawal: { amount: unknown; bankName: string | null; bankAccountNumber: string | null; bankAccountName: string | null },
  forceResult?: "SUCCESS" | "FAILED" | "TIMEOUT" | "RANDOM"
) {
  const payoutProvider = activePayoutProvider();
  if (!payoutProvider) return;
  try {
    const result = await payoutProvider.createPayout({
      withdrawalId: id,
      amount: asNumber(withdrawal.amount),
      bankName: withdrawal.bankName ?? "",
      bankAccountNumber: withdrawal.bankAccountNumber ?? "",
      bankAccountName: withdrawal.bankAccountName ?? "",
      forceResult
    });
    const count = await withdrawalRepository.transition(
      id,
      ["PROCESSING", "APPROVED"],
      {
        status: "PROCESSING",
        providerName: result.provider,
        providerTransactionId: result.externalTransactionId
      },
      prisma
    );
    if (count === 0) {
      console.warn(`[Payout] saving provider details matched 0 rows for withdrawalId=${id} — status may have changed concurrently.`);
    }
  } catch (error) {
    console.error("[Payout] createPayout failed, reverting withdrawal to APPROVED for manual handling:", error);
    await withdrawalRepository.transition(id, ["PROCESSING"], { status: "APPROVED" }, prisma).catch((revertErr) => {
      console.error(`[Payout] failed to revert withdrawalId=${id} to APPROVED:`, revertErr);
    });
  }
}

export const withdrawalService = {
  async create(userId: string, input: CreateWithdrawalInput) {
    const profile = await getPartnerProfileByUser(userId);
    const amount = input.amount;
    if (!Number.isInteger(amount)) throw new ValidationError("Số tiền rút phải là số nguyên (đồng)");
    if (amount < MIN_WITHDRAWAL_AMOUNT) throw new ValidationError(`Số tiền rút tối thiểu ${money(MIN_WITHDRAWAL_AMOUNT)}`);

    // Only to the account saved in the profile: a stolen session cannot send the money anywhere else, since
    // changing that account needs the password and is notified to the partner.
    const bankName = profile.bankName?.trim();
    const bankAccountNumber = profile.bankAccountNumber?.trim();
    const bankAccountName = profile.bankAccountHolder?.trim();
    if (!bankName || !bankAccountNumber || !bankAccountName) {
      throw new ValidationError("Hãy lưu tài khoản ngân hàng nhận tiền trong Cài đặt trước khi rút tiền");
    }
    // A newly set or changed account waits a day, so the real owner sees the notice before money can move.
    const changedAt = profile.bankAccountChangedAt ? new Date(profile.bankAccountChangedAt).getTime() : null;
    if (changedAt !== null && Date.now() - changedAt < BANK_CHANGE_COOLDOWN_MS) {
      const openAt = new Date(changedAt + BANK_CHANGE_COOLDOWN_MS).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
      throw new ValidationError(`Tài khoản nhận tiền vừa được đổi; để an toàn bạn rút được tiền từ ${openAt}`);
    }

    const withdrawal = await prisma.$transaction(async (tx) => {
      const wallet = await walletRepository.ensure(profile.id, tx);
      // Debt is normally already netted against the balance; this also covers money released meanwhile.
      if (asNumber(wallet.commissionDebt) > 0) {
        throw new ValidationError(`Bạn còn nợ hoa hồng ${money(wallet.commissionDebt)}. Hãy thanh toán công nợ trước khi rút tiền.`);
      }
      const held = await walletRepository.holdAvailable(profile.id, amount, tx);
      if (held === 0) throw new ValidationError("Số dư khả dụng không đủ để tạo yêu cầu rút tiền");
      return withdrawalRepository.create(
        { partnerId: profile.id, amount, bankName, bankAccountNumber, bankAccountName },
        tx
      );
    });

    let result: typeof withdrawal = withdrawal;
    // Off by default (limit 0): every withdrawal waits for an admin. When enabled, nobody is recorded
    // as having processed it; the partner whose request triggered it is the audit actor.
    if (env.WITHDRAWAL_AUTO_APPROVE_LIMIT > 0 && amount <= env.WITHDRAWAL_AUTO_APPROVE_LIMIT) {
      const nextStatus = activePayoutProvider() ? "PROCESSING" : "APPROVED";
      await prisma.$transaction(async (tx) => {
        await withdrawalRepository.transition(withdrawal.id, ["PENDING"], { status: nextStatus, processedAt: new Date() }, tx);
        await recordAdminAction(userId, "WITHDRAWAL_AUTO_APPROVED", "WITHDRAWAL", withdrawal.id, {
          partnerId: profile.id,
          amount
        }, tx);
      });
      await triggerPayout(withdrawal.id, withdrawal);
      result = (await withdrawalRepository.byId(withdrawal.id))!;
    }

    await emitWithdrawalUpdated(result, true);
    return toDto(result);
  },

  /** The partner takes back a request no admin has handled yet; the held amount returns to the available balance. */
  async cancelMine(userId: string, id: string) {
    const profile = await getPartnerProfileByUser(userId);
    const withdrawal = await withdrawalRepository.byId(id);
    if (!withdrawal || withdrawal.partnerId !== profile.id) throw new NotFoundError("Không tìm thấy yêu cầu rút tiền của bạn");

    await prisma.$transaction(async (tx) => {
      const count = await withdrawalRepository.transition(
        id,
        ["PENDING"],
        { status: "CANCELLED", processedAt: new Date(), note: "Đối tác tự huỷ yêu cầu" },
        tx
      );
      if (count === 0) throw new ValidationError("Chỉ huỷ được yêu cầu đang chờ duyệt; yêu cầu này đã được xử lý");
      await walletRepository.releaseHold(withdrawal.partnerId, asNumber(withdrawal.amount), tx);
      await walletRepository.offsetDebt(withdrawal.partnerId, tx);
      await recordAdminAction(userId, "WITHDRAWAL_CANCELLED_BY_PARTNER", "WITHDRAWAL", id, {
        partnerId: withdrawal.partnerId,
        amount: asNumber(withdrawal.amount)
      }, tx);
    });

    const updated = await withdrawalRepository.byId(id);
    await emitWithdrawalUpdated(updated!);
    return toDto(updated!);
  },

  async listMine(userId: string, query: WithdrawalListQuery) {
    const profile = await getPartnerProfileByUser(userId);
    const page = parsePage(query.page);
    const limit = parseLimit(query.limit);
    const { items, total } = await withdrawalRepository.list(
      { partnerId: profile.id, status: query.status },
      page,
      limit
    );
    return { items: items.map(toDto), meta: paginationMeta(page, limit, total) };
  },

  async adminList(query: WithdrawalListQuery) {
    const page = parsePage(query.page);
    const limit = parseLimit(query.limit);
    const { items, total } = await withdrawalRepository.list(
      {
        partnerId: query.partnerId?.trim() || undefined,
        status: query.status,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        fromDate: query.fromDate,
        toDate: query.toDate
      },
      page,
      limit
    );
    return { items: items.map(toDto), meta: paginationMeta(page, limit, total) };
  },

  async adminSummary() {
    const groups = await withdrawalRepository.summary();
    const byStatus: Record<string, { count: number; amount: number }> = {};
    const total = { count: 0, amount: 0 };
    for (const group of groups) {
      const row = { count: group._count._all, amount: asNumber(group._sum.amount) };
      byStatus[group.status] = row;
      total.count += row.count;
      total.amount += row.amount;
    }
    return { total, byStatus };
  },

  async approve(actorId: string, id: string, forceResult?: "SUCCESS" | "FAILED" | "TIMEOUT" | "RANDOM") {
    const withdrawal = await withdrawalRepository.byId(id);
    if (!withdrawal) throw new NotFoundError("Không tìm thấy yêu cầu rút tiền");

    const nextStatus = activePayoutProvider() ? "PROCESSING" : "APPROVED";
    await prisma.$transaction(async (tx) => {
      const count = await withdrawalRepository.transition(
        id,
        ["PENDING"],
        { status: nextStatus, processedBy: actorId, processedAt: new Date() },
        tx
      );
      if (count === 0) throw new ValidationError("Chỉ có thể duyệt yêu cầu đang chờ xử lý");
      await recordAdminAction(actorId, "WITHDRAWAL_APPROVED", "WITHDRAWAL", id, {
        partnerId: withdrawal.partnerId,
        amount: asNumber(withdrawal.amount)
      }, tx);
    });

    await triggerPayout(id, withdrawal, forceResult);

    const updated = await withdrawalRepository.byId(id);
    await notifyPartner(updated, {
      title: "Yêu cầu rút tiền đã được duyệt",
      content: activePayoutProvider()
        ? `Yêu cầu rút ${money(withdrawal.amount)} đã được duyệt và đang được chuyển khoản.`
        : `Yêu cầu rút ${money(withdrawal.amount)} đã được duyệt. Bạn sẽ nhận thông báo khi admin chuyển khoản xong.`,
      type: "WITHDRAWAL_APPROVED"
    });
    await emitWithdrawalUpdated(updated!);
    return toDto(updated!);
  },

  async reject(actorId: string, id: string, note?: string) {
    const withdrawal = await withdrawalRepository.byId(id);
    if (!withdrawal) throw new NotFoundError("Không tìm thấy yêu cầu rút tiền");

    await prisma.$transaction(async (tx) => {
      const count = await withdrawalRepository.transition(
        id,
        ["PENDING", "APPROVED"],
        { status: "REJECTED", processedBy: actorId, processedAt: new Date(), note: note ?? null },
        tx
      );
      if (count === 0) throw new ValidationError("Chỉ có thể từ chối yêu cầu đang chờ xử lý hoặc đã duyệt");
      await walletRepository.releaseHold(withdrawal.partnerId, asNumber(withdrawal.amount), tx);
      await walletRepository.offsetDebt(withdrawal.partnerId, tx);
      await recordAdminAction(actorId, "WITHDRAWAL_REJECTED", "WITHDRAWAL", id, {
        partnerId: withdrawal.partnerId,
        amount: asNumber(withdrawal.amount),
        note: note ?? null
      }, tx);
    });

    const updated = await withdrawalRepository.byId(id);
    await notifyPartner(updated, {
      title: "Yêu cầu rút tiền bị từ chối",
      content: `Yêu cầu rút ${money(withdrawal.amount)} bị từ chối${note ? `: ${note}` : ""}. Số tiền đã được hoàn lại vào số dư khả dụng.`,
      type: "WITHDRAWAL_REJECTED"
    });
    await emitWithdrawalUpdated(updated!);
    return toDto(updated!);
  },

  async markPaid(actorId: string, id: string, note?: string) {
    const withdrawal = await withdrawalRepository.byId(id);
    if (!withdrawal) throw new NotFoundError("Không tìm thấy yêu cầu rút tiền");

    await prisma.$transaction(async (tx) => {
      const count = await withdrawalRepository.transition(
        id,
        ["APPROVED"],
        { status: "PAID", processedBy: actorId, processedAt: new Date(), note: note ?? withdrawal.note },
        tx
      );
      if (count === 0) throw new ValidationError("Chỉ có thể xác nhận chuyển khoản cho yêu cầu đã duyệt");
      await walletRepository.markWithdrawn(withdrawal.partnerId, asNumber(withdrawal.amount), tx);
      await recordAdminAction(actorId, "WITHDRAWAL_PAID", "WITHDRAWAL", id, {
        partnerId: withdrawal.partnerId,
        amount: asNumber(withdrawal.amount),
        reference: note ?? null
      }, tx);
    });

    const updated = await withdrawalRepository.byId(id);
    const account = [withdrawal.bankName, withdrawal.bankAccountNumber].filter(Boolean).join(" ");
    await notifyPartner(updated, {
      title: "Rút tiền thành công",
      content: `Admin đã chuyển khoản ${money(withdrawal.amount)}${account ? ` vào tài khoản ${account}` : ""}.`,
      type: "WITHDRAWAL_PAID"
    });
    await emitWithdrawalUpdated(updated!);
    return toDto(updated!);
  },

  async handleProviderWebhook(providerParam: string, payload: unknown, headers: Record<string, string | string[] | undefined>) {
    // With manual payouts nothing can confirm a transfer except an admin: refuse every webhook.
    const payoutProvider = activePayoutProvider();
    if (!payoutProvider) throw new ForbiddenError("Chưa bật nhà cung cấp chuyển khoản tự động");
    const verified = await payoutProvider.verifyWebhook(payload, headers);

    const nextStatus = verified.status === "SUCCESS" ? "PAID" : "FAILED";
    const withdrawal = await withdrawalRepository.byId(verified.withdrawalId);
    if (!withdrawal) {
      console.warn(`[Payout] Webhook for unknown withdrawal ${verified.withdrawalId}, ignoring.`);
      return { ignored: true };
    }

    const applied = await prisma.$transaction(async (tx) => {
      // Accept from APPROVED too: the fake provider's simulated webhook is scheduled the
      // instant createPayout() is called, racing against triggerPayout()'s own
      // APPROVED->PROCESSING write. Both statuses mean "payout started, no final result
      // yet", so either is a valid source for the final PAID/FAILED transition.
      const count = await withdrawalRepository.transition(
        verified.withdrawalId,
        ["APPROVED", "PROCESSING"],
        {
          status: nextStatus,
          processedAt: new Date(),
          providerResponse: verified.rawPayload as Prisma.InputJsonValue
        },
        tx
      );
      if (count === 0) return false;

      if (nextStatus === "PAID") {
        await walletRepository.markWithdrawn(withdrawal.partnerId, asNumber(withdrawal.amount), tx);
      } else {
        await walletRepository.releaseHold(withdrawal.partnerId, asNumber(withdrawal.amount), tx);
        await walletRepository.offsetDebt(withdrawal.partnerId, tx);
      }
      // The provider confirmed it, not a person: the admin who approved the request, or no actor at all.
      await recordAdminAction(withdrawal.processedBy ?? null, `WITHDRAWAL_${nextStatus}`, "WITHDRAWAL", verified.withdrawalId, {
        partnerId: withdrawal.partnerId,
        amount: asNumber(withdrawal.amount),
        provider: verified.provider
      }, tx);
      return true;
    });

    if (!applied) {
      // Already processed (idempotent replay) or status moved on manually in the meantime.
      console.warn(`[Payout] Webhook for ${verified.withdrawalId} ignored — not in PROCESSING anymore.`);
      return { ignored: true };
    }

    const updated = await withdrawalRepository.byId(verified.withdrawalId);

    const partnerUserId = updated!.partner.user.id;
    await notificationService.create({
      userId: partnerUserId,
      title: nextStatus === "PAID" ? "Rút tiền thành công" : "Rút tiền thất bại",
      content:
        nextStatus === "PAID"
          ? `Yêu cầu rút ${asNumber(withdrawal.amount).toLocaleString("vi-VN")} VND đã được chuyển khoản thành công.`
          : `Yêu cầu rút ${asNumber(withdrawal.amount).toLocaleString("vi-VN")} VND không thành công, số dư khả dụng đã được hoàn lại.`,
      type: nextStatus === "PAID" ? "WITHDRAWAL_PAID" : "WITHDRAWAL_FAILED",
      metadata: { withdrawalId: verified.withdrawalId }
    });
    await emitWithdrawalUpdated(updated!);

    return toDto(updated!);
  }
};
