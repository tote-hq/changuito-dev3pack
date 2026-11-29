-- When true, every signed-in wallet can pay Coto. Per-wallet allowlist
-- admission is skipped. Does not change COTO_REAL_ENABLED.
-- Missing, false, or an unread table all stay off (flagOn). The demo default
-- is off until an operator sets it:
--   npm run config -- set coto_pay_all_wallets true

insert into config (key, value) values
  ('coto_pay_all_wallets', 'false'::jsonb)
on conflict (key) do nothing;
