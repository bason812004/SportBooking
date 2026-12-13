import { prisma } from "../../config/db.js";
import { NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { partnerAccountActive } from "../../shared/utils/publicCourt.js";
import { durationHours, timeToMinutes } from "../../shared/utils/time.js";
import { dynamicPricingService } from "../dynamic-pricing/dynamicPricing.service.js";
import { voucherService } from "../vouchers/voucher.service.js";

export type PricingSlotInput = {
  courtId?: string;
  courtSurfaceId?: string;
  courtSubId?: string;
  date: string;
  startTime: string;
  endTime: string;
};

export type PricingServiceInput = {
  serviceId: string;
  quantity: number;
};

export type CalculateBookingPriceInput = {
  courtId: string;
  slots: PricingSlotInput[];
  services?: PricingServiceInput[];
  voucherId?: string;
  voucherCode?: string;
  /** The customer, for the one-use-per-customer voucher rule. */
  userId?: string;
};

export type PricedSlotItem = {
  courtId: string;
  courtSurfaceId: string | null;
  courtSurfaceName: string;
  date: string;
  startTime: string;
  endTime: string;
  basePrice: number;
  dynamicAdjustment: number;
  finalPrice: number;
  isAvailable: boolean;
};

export type PricedServiceLine = {
  serviceId: string;
  name: string;
  quantity: number;
  price: number;
  total: number;
};

export type CalculatedBookingPrice = {
  court: {
    id: string;
    name: string;
    address: string;
    imageUrl: string | null;
  };
  courtSubtotal: number;
  servicesSubtotal: number;
  subtotal: number;
  voucherDiscountAmount: number;
  totalAmount: number;
  depositBase: number;
  depositAmount: number;
  remainingAmount: number;
  depositPercent: number;
  requiresDeposit: boolean;
  items: PricedSlotItem[];
  services: PricedServiceLine[];
  voucherId: string | null;
  /** Why a requested voucher gives no discount (expired, wrong court, already used...); null when it applies. */
  voucherIssue: { code: string; message: string } | null;
  currency: "VND";
};

export function calculateMinimumDeposit(totalAmount: number, depositPercent: number): number {
  if (depositPercent <= 0) return 0;
  return Math.ceil(totalAmount * (depositPercent / 100));
}

export async function calculateBookingPrice(input: CalculateBookingPriceInput): Promise<CalculatedBookingPrice> {
  if (!input.slots || input.slots.length === 0) {
    throw new ValidationError("Danh sách khung giờ không được để trống");
  }

  const court = await prisma.court.findFirst({
    where: { id: input.courtId, approvalStatus: "APPROVED", activeStatus: "ACTIVE", ...partnerAccountActive },
    include: {
      images: { orderBy: { sortOrder: "asc" }, take: 1 },
      surfaces: { where: { status: "ACTIVE" }, orderBy: { sortOrder: "asc" } }
    }
  });

  if (!court) {
    throw new NotFoundError("Sân không tồn tại hoặc chưa được duyệt");
  }

  const depositPercent = Number(court.deposit_percent ?? 0);
  const requiresDeposit = depositPercent > 0;

  // Prefetch dynamic pricing rules and base prices once
  const prefetchedPricing = await dynamicPricingService.prefetch(input.courtId);
  const surfaceById = new Map(court.surfaces.map((s) => [s.id, s]));
  const surfaceMap = new Map(court.surfaces.map((s) => [s.id, s.name]));
  const defaultSurface = court.surfaces[0] ?? null;
  const defaultSurfaceId = defaultSurface?.id ?? null;
  const defaultSurfaceName = defaultSurface?.name ?? court.name;

  const dbClock = (value: Date) => value.toISOString().slice(11, 16);

  let courtSubtotal = 0;
  const pricedSlots: PricedSlotItem[] = [];

  for (const slot of input.slots) {
    const date = slot.date;
    const startTime = slot.startTime.slice(0, 5);
    const endTime = slot.endTime.slice(0, 5);
    const requestedSurfaceId = slot.courtSurfaceId || slot.courtSubId;
    if (requestedSurfaceId && !surfaceMap.has(requestedSurfaceId)) {
      throw new ValidationError("Sân con không thuộc sân này hoặc đang tạm ngưng");
    }
    const surfaceId = requestedSurfaceId || defaultSurfaceId;
    const surfaceObj = surfaceId ? surfaceById.get(surfaceId) ?? defaultSurface : defaultSurface;
    const surfaceName = surfaceId ? surfaceMap.get(surfaceId) || defaultSurfaceName : defaultSurfaceName;

    // Validate slot stays within court/surface opening & closing hours when configured.
    const openRaw = surfaceObj?.openingTime ?? court.openingTime;
    const closeRaw = surfaceObj?.closingTime ?? court.closingTime;
    if (openRaw instanceof Date && closeRaw instanceof Date) {
      const openClock = dbClock(openRaw);
      const closeClock = dbClock(closeRaw);
      const openMins = timeToMinutes(openClock);
      const closeMins = timeToMinutes(closeClock) || 24 * 60;
      const slotStartMins = timeToMinutes(startTime);
      const slotEndMins = timeToMinutes(endTime) || 24 * 60;
      if (slotStartMins < openMins || slotEndMins > closeMins || slotStartMins >= slotEndMins) {
        throw new ValidationError(`Khung giờ ${startTime}-${endTime} nằm ngoài giờ hoạt động của sân (${openClock}-${closeClock})`);
      }
    }

    // Pure pricing resolution for this date & time slot
    const priceRes = dynamicPricingService.resolveFromPrefetched(prefetchedPricing, {
      date,
      startTime,
      endTime
    });

    const hours = durationHours(startTime, endTime);
    const basePrice = Math.round(priceRes.basePrice * hours);
    const dynamicAdjustment = Math.round(priceRes.dynamicAdjustmentAmount * hours);
    const finalPrice = Math.round(priceRes.finalPrice * hours);

    courtSubtotal += finalPrice;

    pricedSlots.push({
      courtId: input.courtId,
      courtSurfaceId: surfaceId,
      courtSurfaceName: surfaceName,
      date,
      startTime,
      endTime,
      basePrice,
      dynamicAdjustment,
      finalPrice,
      isAvailable: true
    });
  }

  // Calculate Services Subtotal
  const serviceLines: PricedServiceLine[] = [];
  let servicesSubtotal = 0;

  if (input.services && input.services.length > 0) {
    const serviceIds = input.services.map((s) => s.serviceId);
    // Only this court's active catalog, as in bookingRepository.services: never another court's product.
    const dbServices = await prisma.service.findMany({ where: { id: { in: serviceIds }, courtId: input.courtId, status: "ACTIVE" } });
    const courtServices = await prisma.courtService.findMany({ where: { id: { in: serviceIds }, courtId: input.courtId, status: "ACTIVE" } });

    const svcMap = new Map<string, { id: string; name: string; price: number }>();
    dbServices.forEach((s) => svcMap.set(s.id, { id: s.id, name: s.name, price: Number(s.price) }));
    courtServices.forEach((s) => svcMap.set(s.id, { id: s.id, name: s.name, price: Number(s.price) }));

    for (const reqSvc of input.services) {
      const found = svcMap.get(reqSvc.serviceId);
      if (!found) {
        throw new ValidationError(`Dịch vụ ${reqSvc.serviceId} không tồn tại`);
      }
      const lineTotal = found.price * reqSvc.quantity;
      servicesSubtotal += lineTotal;
      serviceLines.push({
        serviceId: found.id,
        name: found.name,
        quantity: reqSvc.quantity,
        price: found.price,
        total: lineTotal
      });
    }
  }

  const subtotal = courtSubtotal + servicesSubtotal;
  let voucherDiscountAmount = 0;
  let appliedVoucherId: string | null = null;
  let voucherIssue: CalculatedBookingPrice["voucherIssue"] = null;

  if (input.voucherId || input.voucherCode) {
    // The full voucher check (dates, usage, court/partner scope, conditions, one use per customer), so a booking
    // never gets a discount the voucher pages would refuse.
    const result = await voucherService.evaluateForQuote({
      voucherId: input.voucherId,
      code: input.voucherCode,
      courtId: input.courtId,
      userId: input.userId,
      subtotal,
      slots: pricedSlots.map((slot) => ({ date: slot.date, startTime: slot.startTime, endTime: slot.endTime }))
    });
    if (result.eligible) {
      appliedVoucherId = result.voucherId;
      voucherDiscountAmount = Math.min(result.discountAmount, subtotal);
    } else {
      voucherIssue = { code: result.code, message: result.message };
    }
  }

  const totalAmount = Math.max(0, subtotal - voucherDiscountAmount);
  const depositBase = Math.max(0, courtSubtotal - voucherDiscountAmount);
  const depositAmount = calculateMinimumDeposit(depositBase, depositPercent);
  const remainingAmount = Math.max(0, totalAmount - depositAmount);

  return {
    court: {
      id: court.id,
      name: court.name,
      address: court.address,
      imageUrl: court.images?.[0]?.imageUrl ?? null
    },
    courtSubtotal,
    servicesSubtotal,
    subtotal,
    voucherDiscountAmount,
    totalAmount,
    depositBase,
    depositAmount,
    remainingAmount,
    depositPercent,
    requiresDeposit,
    items: pricedSlots,
    services: serviceLines,
    voucherId: appliedVoucherId,
    voucherIssue,
    currency: "VND"
  };
}
