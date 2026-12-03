-- Late cancellation fee (2026-11-20). A customer who cancels a booking paid online too late to be refunded leaves
-- that money to the court as a cancellation fee: the booking's pending online settlement is released to the partner's
-- wallet (commission already taken off it), and the commission ledger records the earning with event_type
-- 'CANCELLATION', on the amount that was collected. Before this, the settlement was rolled back and the money stayed
-- in the platform account without being recorded anywhere.
-- Widens a check constraint only; no data changes.
ALTER TABLE commission_transactions DROP CONSTRAINT IF EXISTS commission_transactions_event_type_check;
ALTER TABLE commission_transactions ADD CONSTRAINT commission_transactions_event_type_check
  CHECK (event_type IN ('COMPLETED', 'NO_SHOW', 'REFUND', 'CANCELLATION'));
