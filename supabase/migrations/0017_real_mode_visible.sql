-- Whether the shopper can see Real mode.
-- Missing, false, or an unread table all stay off (flagOn). The demo default
-- is off, so Test mode is the only sign-in path until an operator sets it:
--   npm run config -- set real_mode_visible true

insert into config (key, value) values
  ('real_mode_visible', 'false'::jsonb)
on conflict (key) do nothing;
