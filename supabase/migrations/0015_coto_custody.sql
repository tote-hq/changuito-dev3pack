-- Coto custody on the funding row, plus the network flags.
-- The columns are nullable: a funding link that never locks leaves them empty.
-- RLS stays on with no policies. The worker uses the service role.

alter table funding_request
  add column cart_id text,
  add column custody_order_id text,
  add column custody_basket_hash text,
  add column custody_amount bigint,
  add column custody_buyer text,
  add column custody_status text,
  add column custody_locked_at timestamptz,
  add column custody_lock_sig text,
  add column custody_settle_sig text,
  add column custody_refund_sig text;

alter table funding_request
  add constraint funding_request_custody_status_check
  check (custody_status is null or custody_status in ('locked', 'paying', 'settled', 'refunded'));

create index funding_request_cart_id_idx on funding_request (cart_id);
create index funding_request_custody_due_idx
  on funding_request (custody_locked_at)
  where custody_status = 'locked';

insert into config (key, value) values
  ('solana_enabled', 'true'::jsonb),
  ('stellar_enabled', 'false'::jsonb)
on conflict (key) do nothing;
