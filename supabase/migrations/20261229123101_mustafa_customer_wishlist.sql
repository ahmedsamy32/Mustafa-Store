-- Customer sessions are checked by the storefront server, separately from owner Auth.
set local lock_timeout = '4s';

create table public.mustafa_wishlist (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.mustafa_customers(id) on delete cascade,
 product_id text not null references public.mustafa_products(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique (user_id, product_id)
);

-- The unique constraint indexes user_id first. Also index the product foreign key.
create index mustafa_wishlist_product_idx on public.mustafa_wishlist(product_id);
alter table public.mustafa_wishlist enable row level security;
revoke all on public.mustafa_wishlist from public, anon, authenticated, service_role;
grant select, insert, delete on public.mustafa_wishlist to service_role;
create policy mustafa_wishlist_server on public.mustafa_wishlist
 for all to service_role using (true) with check (true);
notify pgrst, 'reload schema';
