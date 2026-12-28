-- A phone is a login name only. Never associate historical purchases by phone.
set local lock_timeout = '4s';

create table public.mustafa_customers (
 id uuid primary key default gen_random_uuid(),
 phone text not null unique check (phone ~ '^01[0125][0-9]{8}$'),
 name text not null default '' check (char_length(name)<=90),
 password_hash text not null check (password_hash ~ '^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{64}$'),
 created_at timestamptz not null default now()
);
create table public.mustafa_customer_sessions (
 token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
 customer_id uuid not null references public.mustafa_customers(id) on delete cascade,
 expires_at timestamptz not null default (now()+interval '7 days')
);
create index mustafa_sessions_customer on public.mustafa_customer_sessions(customer_id);
create index mustafa_sessions_expiry on public.mustafa_customer_sessions(expires_at);
alter table public.mustafa_customers enable row level security;
alter table public.mustafa_customer_sessions enable row level security;
revoke all on public.mustafa_customers,public.mustafa_customer_sessions from public,anon,authenticated;
grant select,insert on public.mustafa_customers to service_role;
grant select,insert,delete on public.mustafa_customer_sessions to service_role;
create policy "Customer accounts via server" on public.mustafa_customers to service_role using (true) with check (true);
create policy "Customer sessions via server" on public.mustafa_customer_sessions to service_role using (true) with check (true);

alter table public.mustafa_orders add column customer_id uuid references public.mustafa_customers(id) on delete set null;
create index mustafa_orders_customer_created on public.mustafa_orders(customer_id,created desc) where customer_id is not null;

-- Commit account creation and its first session together. Expire old sessions on new sign-ins.
create function public.mustafa_start_session(p_token_hash text,p_customer_id uuid default null,
 p_phone text default null,p_name text default null,p_password_hash text default null)
returns table(id uuid,name text,phone text)
language plpgsql security invoker set search_path='' as $$
declare customer uuid := p_customer_id;
begin
 if customer is null then
  insert into public.mustafa_customers(phone,name,password_hash)
   values(p_phone,p_name,p_password_hash) returning mustafa_customers.id into customer;
 end if;
 delete from public.mustafa_customer_sessions where expires_at<=now();
 insert into public.mustafa_customer_sessions(token_hash,customer_id) values(p_token_hash,customer);
 return query select c.id,c.name,c.phone from public.mustafa_customers c where c.id=customer;
end $$;
revoke all on function public.mustafa_start_session(text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.mustafa_start_session(text,uuid,text,text,text) to service_role;
notify pgrst,'reload schema';
