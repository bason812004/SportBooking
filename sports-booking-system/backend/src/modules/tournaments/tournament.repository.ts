import { prisma } from "../../config/db.js";

export type TournamentRow = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  sportType: string;
  coverImageUrl: string | null;
  startDate: Date;
  endDate: Date;
  registrationDeadline: Date;
  maxParticipants: number;
  currentParticipants: number;
  entryFee: number;
  prizeDescription: string | null;
  status: string;
  partner: { id: string; businessName: string };
  court: { id: string; name: string; city: string; district: string; imageUrl: string | null };
};

export const tournamentRepository = {
  listPublic() {
    return prisma.$queryRaw<TournamentRow[]>`
      select
        t.id,
        t.title,
        t.slug,
        t.description,
        t.sport_type as "sportType",
        t.cover_image_url as "coverImageUrl",
        t.start_date as "startDate",
        t.end_date as "endDate",
        t.registration_deadline as "registrationDeadline",
        t.max_participants as "maxParticipants",
        t.current_participants as "currentParticipants",
        t.entry_fee::float as "entryFee",
        t.prize_description as "prizeDescription",
        t.status::text as "status",
        json_build_object('id', p.id, 'businessName', p.business_name) as "partner",
        json_build_object(
          'id', c.id,
          'name', c.name,
          'city', c.city,
          'district', c.district,
          'imageUrl', coalesce(t.cover_image_url, ci.image_url)
        ) as "court"
      from tournaments t
      join partner_profiles p on p.id = t.partner_id
      join users pu on pu.id = p.user_id
      join courts c on c.id = t.court_id
      left join lateral (
        select image_url
        from court_images
        where court_id = c.id
        order by sort_order asc
        limit 1
      ) ci on true
      where t.status in ('OPEN'::tournament_status, 'APPROVED'::tournament_status)
        and t.end_date >= now()
        and p.approval_status = 'APPROVED'::approval_status
        and pu.status = 'ACTIVE'::account_status
        and c.approval_status = 'APPROVED'::approval_status
        and c.active_status = 'ACTIVE'::court_active_status
      order by t.start_date asc
      limit 30
    `;
  },

  findPublicBySlug(slug: string) {
    return prisma.$queryRaw<TournamentRow[]>`
      select
        t.id,
        t.title,
        t.slug,
        t.description,
        t.sport_type as "sportType",
        t.cover_image_url as "coverImageUrl",
        t.start_date as "startDate",
        t.end_date as "endDate",
        t.registration_deadline as "registrationDeadline",
        t.max_participants as "maxParticipants",
        t.current_participants as "currentParticipants",
        t.entry_fee::float as "entryFee",
        t.prize_description as "prizeDescription",
        t.status::text as "status",
        json_build_object('id', p.id, 'businessName', p.business_name) as "partner",
        json_build_object(
          'id', c.id,
          'name', c.name,
          'city', c.city,
          'district', c.district,
          'imageUrl', coalesce(t.cover_image_url, ci.image_url)
        ) as "court"
      from tournaments t
      join partner_profiles p on p.id = t.partner_id
      join users pu on pu.id = p.user_id
      join courts c on c.id = t.court_id
      left join lateral (
        select image_url
        from court_images
        where court_id = c.id
        order by sort_order asc
        limit 1
      ) ci on true
      where t.slug = ${slug}
        and t.status in ('OPEN'::tournament_status, 'APPROVED'::tournament_status)
        and p.approval_status = 'APPROVED'::approval_status
        and pu.status = 'ACTIVE'::account_status
        and c.approval_status = 'APPROVED'::approval_status
        and c.active_status = 'ACTIVE'::court_active_status
      limit 1
    `;
  },

  findPublicById(id: string) {
    return prisma.tournament.findFirst({
      where: {
        id,
        status: { in: ["OPEN", "APPROVED"] },
        partner: { approvalStatus: "APPROVED", user: { status: "ACTIVE" } },
        court: { approvalStatus: "APPROVED", activeStatus: "ACTIVE" }
      }
    });
  },

  registration(tournamentId: string, userId: string) {
    return prisma.tournamentRegistration.findUnique({ where: { tournamentId_userId: { tournamentId, userId } } });
  },

  /**
   * Takes a place only while one is left and registration is open, in the statement that counts it, so two people
   * cannot both get the last place. Null when there is none.
   */
  register(input: { tournamentId: string; userId: string; teamName?: string; contactPhone: string; note?: string }) {
    return prisma.$transaction(async (tx) => {
      const taken = await tx.$executeRaw`
        update tournaments t set current_participants = t.current_participants + 1
        from partner_profiles p
        join users pu on pu.id = p.user_id
        join courts c on c.id = t.court_id
        where t.id = ${input.tournamentId}
          and p.id = t.partner_id
          and t.current_participants < t.max_participants
          and t.status in ('OPEN'::tournament_status, 'APPROVED'::tournament_status)
          and t.registration_deadline >= now()
          and p.approval_status = 'APPROVED'::approval_status
          and pu.status = 'ACTIVE'::account_status
          and c.approval_status = 'APPROVED'::approval_status
          and c.active_status = 'ACTIVE'::court_active_status
      `;
      if (!taken) return null;
      return tx.tournamentRegistration.create({ data: input });
    });
  },

  partnerProfile(userId: string) {
    return prisma.partnerProfile.findUnique({ where: { userId } });
  },

  partnerCourt(courtId: string, partnerId: string) {
    return prisma.court.findFirst({ where: { id: courtId, partnerId } });
  },

  listPartner(partnerId: string) {
    return prisma.tournament.findMany({ where: { partnerId }, include: { court: true }, orderBy: { createdAt: "desc" } });
  },

  findPartnerTournament(id: string, partnerId: string) {
    return prisma.tournament.findFirst({ where: { id, partnerId } });
  },

  /** Always created for the admin to review (PENDING). */
  createPartner(partnerId: string, slug: string, input: any) {
    return prisma.tournament.create({
      data: {
        partnerId,
        courtId: input.courtId,
        title: input.title,
        slug,
        description: input.description,
        sportType: input.sportType,
        coverImageUrl: input.coverImageUrl,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        registrationDeadline: new Date(input.registrationDeadline),
        maxParticipants: input.maxParticipants,
        entryFee: input.entryFee,
        prizeDescription: input.prizeDescription,
        status: "PENDING"
      }
    });
  },

  /** The content the partner wrote; the link (slug) never changes, and the status only when `status` is given. */
  updatePartner(id: string, input: any, status?: "PENDING") {
    return prisma.tournament.update({
      where: { id },
      data: {
        courtId: input.courtId,
        title: input.title,
        description: input.description,
        sportType: input.sportType,
        coverImageUrl: input.coverImageUrl,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        registrationDeadline: input.registrationDeadline ? new Date(input.registrationDeadline) : undefined,
        maxParticipants: input.maxParticipants,
        entryFee: input.entryFee,
        prizeDescription: input.prizeDescription,
        status
      }
    });
  },

  /**
   * Cancels the tournament (it stays on record) and the registrations still standing; returns who had registered, to
   * be told. Null when it was cancelled or completed meanwhile.
   */
  cancelPartner(id: string) {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.tournament.updateMany({
        where: { id, status: { notIn: ["CANCELLED", "COMPLETED"] } },
        data: { status: "CANCELLED" }
      });
      if (!count) return null;
      return tx.$queryRaw<Array<{ userId: string }>>`
        update tournament_registrations set status = 'CANCELLED'::tournament_registration_status, updated_at = now()
        where tournament_id = ${id}
          and status in ('PENDING'::tournament_registration_status, 'APPROVED'::tournament_registration_status)
        returning user_id as "userId"
      `;
    });
  },

  registrations(tournamentId: string, partnerId: string) {
    return prisma.tournamentRegistration.findMany({
      where: { tournamentId, tournament: { partnerId } },
      include: { user: { select: { id: true, fullName: true, email: true, phone: true } } },
      orderBy: { createdAt: "desc" }
    });
  },

  /**
   * The organiser's decision on a registration of one of their tournaments, with the place count kept true: refusing
   * frees the place, accepting someone refused before takes one back only while one is left. Null when the
   * registration is not theirs; `taken: false` when the tournament is full.
   */
  decideRegistration(id: string, partnerId: string, status: "APPROVED" | "REJECTED") {
    return prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ id: string; status: string; tournamentId: string; userId: string; title: string }>>`
        select r.id, r.status::text as status, r.tournament_id as "tournamentId", r.user_id as "userId", t.title
        from tournament_registrations r
        join tournaments t on t.id = r.tournament_id
        where r.id = ${id} and t.partner_id = ${partnerId}
        for update of r, t
      `;
      if (!row) return null;
      if (row.status === status || row.status === "CANCELLED") return { ...row, changed: false, taken: true };
      if (status === "REJECTED") {
        await tx.$executeRaw`
          update tournaments set current_participants = greatest(current_participants - 1, 0) where id = ${row.tournamentId}
        `;
      } else if (row.status === "REJECTED") {
        const taken = await tx.$executeRaw`
          update tournaments set current_participants = current_participants + 1
          where id = ${row.tournamentId} and current_participants < max_participants
        `;
        if (!taken) return { ...row, changed: false, taken: false };
      }
      await tx.tournamentRegistration.update({ where: { id }, data: { status } });
      return { ...row, status, changed: true, taken: true };
    });
  }
};
