-- Existing customers keep their UUID and can upgrade after password verification.
-- New profiles and migrated profiles must match an actual Supabase Auth user.
set local lock_timeout = '4s';
alter table public.mustafa_customers
 alter column password_hash drop not null,
 add column auth_user_id uuid generated always as
   (case when password_hash is null then id end) stored
   references auth.users(id) on delete cascade;
create unique index mustafa_customer_auth_id on public.mustafa_customers(auth_user_id);
grant update (password_hash) on public.mustafa_customers to service_role;
notify pgrst, 'reload schema';
