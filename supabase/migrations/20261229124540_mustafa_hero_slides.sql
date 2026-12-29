-- Empty arrays use the original storefront slides without touching existing settings.
set local lock_timeout = '4s';
alter table public.mustafa_settings
 add column if not exists hero_slides jsonb not null default '[]'::jsonb;
notify pgrst, 'reload schema';
