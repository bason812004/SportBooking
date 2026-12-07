-- Who made an availability block (2026-12-05). Safe to run more than once. Adds a column; no other data changes.

-- 'PARTNER' or 'RECIPIENT' (court staff). Staff may lift only a block staff made at the counter; a block the partner
-- set (maintenance, a holiday, a closure) stays until the partner lifts it, as for a sub-court the partner paused.
alter table court_availability_blocks add column if not exists created_by_role varchar(20);

-- Blocks made before this column existed cannot be told apart, so they count as the partner's.
update court_availability_blocks set created_by_role = 'PARTNER' where created_by_role is null;
