import { BookingStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/db.js";
import { partnerAccountActive } from "../../shared/utils/publicCourt.js";
import { toDbDate, timeToDate } from "../../shared/utils/time.js";
import type { CourtListQuery } from "./court.types.js";

const courtInclude = {
  category: true,
  images: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
  surfaces: { where: { status: "ACTIVE" as const }, orderBy: { sortOrder: "asc" as const } },
  amenities: true,
  prices: true,
  services: { where: { status: "ACTIVE" as const } },
  partner: { include: { user: { select: { fullName: true, email: true, phone: true } } } }
};

/** Compact projection for public court list & nearby cards (cuts ~85% payload and drops unused relations). */
const courtListSelect = {
  id: true,
  partnerId: true,
  categoryId: true,
  name: true,
  slug: true,
  address: true,
  city: true,
  district: true,
  ward: true,
  latitude: true,
  longitude: true,
  openingTime: true,
  closingTime: true,
  deposit_percent: true,
  featured: true,
  verified: true,
  approvalStatus: true,
  activeStatus: true,
  createdAt: true,
  category: { select: { id: true, name: true, slug: true } },
  images: {
    select: { id: true, imageUrl: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }],
    take: 3
  },
  amenities: { select: { id: true, name: true }, take: 6 },
  prices: { select: { price: true } },
  _count: { select: { surfaces: { where: { status: "ACTIVE" as const } } } },
  partner: { select: { id: true, businessName: true } }
} satisfies Prisma.CourtSelect;

const courtDetailInclude = {
  ...courtInclude
};

const accentMap: Record<string, string> = {
  à: "a", á: "a", ạ: "a", ả: "a", ã: "a", â: "a", ầ: "a", ấ: "a", ậ: "a", ẩ: "a", ẫ: "a", ă: "a", ằ: "a", ắ: "a", ặ: "a", ẳ: "a", ẵ: "a",
  è: "e", é: "e", ẹ: "e", ẻ: "e", ẽ: "e", ê: "e", ề: "e", ế: "e", ệ: "e", ể: "e", ễ: "e",
  ì: "i", í: "i", ị: "i", ỉ: "i", ĩ: "i",
  ò: "o", ó: "o", ọ: "o", ỏ: "o", õ: "o", ô: "o", ồ: "o", ố: "o", ộ: "o", ổ: "o", ỗ: "o", ơ: "o", ờ: "o", ớ: "o", ợ: "o", ở: "o", ỡ: "o",
  ù: "u", ú: "u", ụ: "u", ủ: "u", ũ: "u", ư: "u", ừ: "u", ứ: "u", ự: "u", ử: "u", ữ: "u",
  ỳ: "y", ý: "y", ỵ: "y", ỷ: "y", ỹ: "y",
  đ: "d"
};

function removeVietnameseAccents(value: string) {
  return value
    .toLowerCase()
    .split("")
    .map((char) => accentMap[char] ?? char)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function searchVariants(value: string) {
  const trimmed = value.trim();
  const ascii = removeVietnameseAccents(trimmed);
  const withoutAdministrativePrefix = ascii
    .replace(/^(quan|q|huyen|h|thi xa|tx|thanh pho|tp|tp\.|tinh)\s+/i, "")
    .trim();
  const spaced = ascii
    .replace(/([a-z])(\d)/gi, "$1 $2")
    .replace(/(\d)([a-z])/gi, "$1 $2");

  return Array.from(new Set([trimmed, ascii, withoutAdministrativePrefix, spaced].filter(Boolean)));
}

function textSearchCondition(fields: Array<"name" | "description" | "address" | "city" | "district" | "ward">, value: string) {
  const variants = searchVariants(value);
  return {
    OR: variants.flatMap((variant) => fields.map((field) => ({ [field]: { contains: variant, mode: "insensitive" as const } })))
  };
}

export const courtRepository = {
  async list(query: CourtListQuery, page: number, limit: number) {
    const categoryFilter: Prisma.CourtCategoryWhereInput = {};
    const andConditions: Prisma.CourtWhereInput[] = [];
    const where: Prisma.CourtWhereInput = {
      approvalStatus: "APPROVED",
      activeStatus: "ACTIVE",
      ...partnerAccountActive
    };

    const keyword = query.keyword ?? query.q;
    if (keyword) {
      andConditions.push(textSearchCondition(["name", "description", "address", "city", "district", "ward"], keyword));
    }
    const city = query.province ?? query.city;
    if (city) andConditions.push(textSearchCondition(["city"], city));
    if (query.district) andConditions.push(textSearchCondition(["district", "city", "ward", "address"], query.district));
    if (andConditions.length) where.AND = andConditions;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.sportType) {
      const sportType = query.sportType.trim();
      categoryFilter.OR = [
        { id: sportType },
        { slug: { equals: sportType.toLowerCase(), mode: "insensitive" } },
        { slug: { contains: sportType.toLowerCase().replace(/_/g, "-"), mode: "insensitive" } },
        { name: { contains: sportType.replace(/_/g, " "), mode: "insensitive" } }
      ];
    }
    if (Object.keys(categoryFilter).length > 0) {
      where.category = categoryFilter;
    }

    const minPrice = Number(query.minPrice);
    const maxPrice = Number(query.maxPrice);
    if (Number.isFinite(minPrice) || Number.isFinite(maxPrice)) {
      where.prices = {
        some: {
          price: {
            gte: Number.isFinite(minPrice) ? minPrice : undefined,
            lte: Number.isFinite(maxPrice) ? maxPrice : undefined
          }
        }
      };
    }

    const latitude = Number(query.latitude);
    const longitude = Number(query.longitude);
    const radiusKmInput = query.radiusKm ? Number(query.radiusKm) : undefined;
    const hasRadiusFilter = Number.isFinite(radiusKmInput) && (radiusKmInput as number) > 0;
    const radiusKm = hasRadiusFilter ? (radiusKmInput as number) : undefined;
    const hasLocation = Number.isFinite(latitude) && Number.isFinite(longitude);

    if (hasLocation && hasRadiusFilter && radiusKm) {
      const latitudeDelta = radiusKm / 111;
      const longitudeDelta = radiusKm / (111 * Math.cos((latitude * Math.PI) / 180));
      where.latitude = { not: null, gte: latitude - latitudeDelta, lte: latitude + latitudeDelta };
      where.longitude = { not: null, gte: longitude - longitudeDelta, lte: longitude + longitudeDelta };
    }

    const orderBy: Prisma.CourtOrderByWithRelationInput =
      query.sortBy === "name" ? { name: query.sortOrder ?? "asc" } : query.sort === "newest" || !query.sort ? { createdAt: "desc" } : { name: "asc" };

    const sortVal = String(query.sort || "");
    const sortByVal = String(query.sortBy || "");
    const isCustomSort =
      (hasLocation && (sortByVal === "distance" || sortVal === "distance" || hasRadiusFilter)) ||
      sortVal === "price_asc" ||
      sortVal === "price_desc" ||
      sortVal === "popular" ||
      sortByVal === "price_asc" ||
      sortByVal === "price_desc" ||
      sortByVal === "rating" ||
      sortByVal === "averageRating";

    if (isCustomSort) {
      const candidates = await prisma.court.findMany({
        where,
        select: courtListSelect,
        orderBy
      });
      return { items: candidates, total: candidates.length };
    }

    const [items, total] = await Promise.all([
      prisma.court.findMany({
        where,
        select: courtListSelect,
        orderBy,
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.court.count({ where })
    ]);

    return { items, total };
  },

  async findPublicById(id: string) {
    return prisma.court.findFirst({
      where: { id, approvalStatus: "APPROVED", activeStatus: "ACTIVE", ...partnerAccountActive },
      include: courtDetailInclude
    });
  },

  servicesByIds(ids: string[]) {
    return prisma.courtService.findMany({ where: { id: { in: ids } } });
  },

  findById(id: string) {
    return prisma.court.findUnique({ where: { id }, include: courtInclude });
  },

  nearby(courtId: string, city: string, district?: string) {
    return prisma.court.findMany({
      where: {
        id: { not: courtId },
        city,
        district: district ? { contains: district, mode: "insensitive" } : undefined,
        approvalStatus: "APPROVED",
        activeStatus: "ACTIVE",
        category: { status: "ACTIVE" },
        ...partnerAccountActive
      },
      select: courtListSelect,
      orderBy: { createdAt: "desc" },
      take: 8
    });
  },

  availability(courtId: string, date: string | string[]) {
    const dates = Array.isArray(date) ? date.map((d) => toDbDate(d)) : toDbDate(date);
    return prisma.booking.findMany({
      where: {
        courtId,
        bookingDate: Array.isArray(dates) ? { in: dates } : dates,
        bookingStatus: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW, BookingStatus.EXPIRED, BookingStatus.REJECTED] }
      },
      select: { id: true, bookingCode: true, bookingDate: true, startTime: true, endTime: true, bookingStatus: true, payments: { select: { expiresAt: true, status: true } } },
      orderBy: { startTime: "asc" }
    });
  },

  bookingSlots(courtId: string, date: string | string[]) {
    const dates = Array.isArray(date) ? date.map((d) => toDbDate(d)) : toDbDate(date);
    return prisma.bookingSlot.findMany({
      where: {
        courtId,
        bookingDate: Array.isArray(dates) ? { in: dates } : dates,
        booking: {
          bookingStatus: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW, BookingStatus.EXPIRED, BookingStatus.REJECTED] }
        }
      },
      select: {
        id: true,
        bookingId: true,
        bookingDate: true,
        startTime: true,
        endTime: true,
        slotPrice: true,
        booking: { select: { bookingStatus: true, payments: { select: { expiresAt: true, status: true } } } }
      },
      orderBy: { startTime: "asc" }
    });
  },

  availabilityBlocks(courtId: string, date: string | string[]) {
    const dates = Array.isArray(date) ? date.map((d) => toDbDate(d)) : toDbDate(date);
    return prisma.courtAvailabilityBlock.findMany({
      where: { courtId, blockDate: Array.isArray(dates) ? { in: dates } : dates, status: "ACTIVE" },
      select: { id: true, blockDate: true, startTime: true, endTime: true, reason: true, status: true },
      orderBy: { startTime: "asc" }
    });
  },

  findConflict(courtId: string, date: string, startTime: string, endTime: string) {
    return prisma.booking.findFirst({
      where: {
        courtId,
        bookingDate: toDbDate(date),
        bookingStatus: { notIn: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW, BookingStatus.EXPIRED, BookingStatus.REJECTED] },
        startTime: { lt: timeToDate(endTime) },
        endTime: { gt: timeToDate(startTime) }
      },
      include: { payments: { select: { expiresAt: true, status: true } } }
    });
  }
};
