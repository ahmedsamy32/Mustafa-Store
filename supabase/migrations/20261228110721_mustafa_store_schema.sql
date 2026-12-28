-- Run atomically. A short lock timeout leaves the live store intact if it is busy.
set local lock_timeout = '4s';
alter table public.luna_settings rename to mustafa_settings;
alter table public.luna_products rename to mustafa_products;
alter table public.luna_orders rename to mustafa_orders;

-- Renames retain the original table OIDs, rows, grants and policy expressions.
do $$
declare item record;
begin
  for item in
    select conrelid::regclass as rel, conname from pg_constraint
    where conrelid in ('public.mustafa_settings'::regclass, 'public.mustafa_products'::regclass,
                       'public.mustafa_orders'::regclass) and left(conname,5)='luna_'
  loop
    execute format('alter table %s rename constraint %I to %I',item.rel,item.conname,
                   'mustafa_'||substr(item.conname,6));
  end loop;
end $$;
alter index if exists public.luna_product_sort rename to mustafa_product_sort;
alter index if exists public.luna_product_slug_idx rename to mustafa_product_slug_idx;
alter index if exists public.luna_product_sku_idx rename to mustafa_product_sku_idx;
alter index if exists public.luna_created_idx rename to mustafa_created_idx;
alter policy luna_server_only on public.mustafa_orders rename to mustafa_server_only;
alter policy luna_server_only on public.mustafa_products rename to mustafa_server_only;
alter policy luna_server_only on public.mustafa_settings rename to mustafa_server_only;

create table public.mustafa_categories (
  id uuid primary key default gen_random_uuid(),
  settings_id smallint not null default 1 references public.mustafa_settings(id),
  legacy_id integer not null unique check (legacy_id>=0),
  name text not null check (char_length(btrim(name)) between 1 and 48),
  slug text unique not null check (char_length(slug) between 1 and 96),
  parent_id uuid references public.mustafa_categories(id) on delete set null,
  image_url text, description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  meta_title text, meta_description text,
  created_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create index mustafa_categories_parent_idx on public.mustafa_categories(parent_id);
create index mustafa_categories_order_idx on public.mustafa_categories(settings_id,sort_order,legacy_id);
alter table public.mustafa_categories enable row level security;
revoke all on public.mustafa_categories from public,anon,authenticated;
grant select on public.mustafa_categories to anon,authenticated;
grant select,insert,update,delete on public.mustafa_categories to service_role;
create policy "Read visible categories" on public.mustafa_categories for select
  to anon,authenticated using (is_active);

-- Existing URLs and product assignments use stable integers. They are never renumbered.
insert into public.mustafa_categories(legacy_id,name,slug,sort_order)
select (c->>'id')::integer,c->>'name',c->>'id',ord-1
from public.mustafa_settings s,
  lateral jsonb_array_elements(s.data->'categories') with ordinality as existing(c,ord)
where s.id=1;

-- Preserve the full set of payment states and the original customer note.
create sequence public.mustafa_order_number_seq start 1001;
alter table public.mustafa_orders
  add column order_number text,
  add column payment_status text generated always as (payment) stored,
  add column notes text generated always as (customer->>'note') stored,
  add column cod_fee integer not null default 0 check (cod_fee>=0);
alter sequence public.mustafa_order_number_seq owned by public.mustafa_orders.order_number;
revoke all on sequence public.mustafa_order_number_seq from public,anon,authenticated;
grant usage on sequence public.mustafa_order_number_seq to service_role;
with numbered as (
  select id, row_number() over (order by created,id)+1000 as n from public.mustafa_orders
)
update public.mustafa_orders o set order_number='MS-'||n from numbered where o.id=numbered.id;
select setval('public.mustafa_order_number_seq',1001+count(*),false) from public.mustafa_orders;
alter table public.mustafa_orders
  alter column order_number set default ('MS-'||nextval('public.mustafa_order_number_seq'::regclass)),
  alter column order_number set not null,
  add constraint mustafa_orders_number_unique unique(order_number);

-- Typed projections stay in sync with the existing editor and payment integrations.
alter table public.mustafa_settings
  add column shipping_rates jsonb generated always as (coalesce(data->'shippingRates','{}'::jsonb)) stored,
  add column cod_fee integer generated always as (coalesce((data->>'codFee')::integer,0)) stored,
  add column whatsapp_template text generated always as (data->>'whatsappTemplate') stored;

alter table public.mustafa_products
  add column category_id uuid references public.mustafa_categories(id) on delete set null,
  add column slug text generated always as (coalesce(nullif(details->>'slug',''),id)) stored,
  add column short_description text generated always as (details->>'short') stored,
  add column sku text generated always as (details->>'sku') stored,
  add column barcode text generated always as (details->>'barcode') stored,
  add column compare_at_price numeric generated always as (nullif(old,0)) stored,
  add column cost_price numeric generated always as ((details->>'cost')::numeric) stored,
  add column stock_qty integer check (stock_qty>=0),
  add column low_stock_threshold integer generated always as (coalesce((details->>'threshold')::integer,5)) stored,
  add column status text generated always as (
    case when not shown and details @> '{"draft":true}' then 'draft'
         when not shown or details @> '{"archived":true}' then 'hidden' else 'active' end
  ) stored,
  add column is_featured boolean generated always as (coalesce((details->>'featured')::boolean,false)) stored,
  add column variants jsonb generated always as (coalesce(details->'variants','[]'::jsonb)) stored,
  add column gallery jsonb generated always as (coalesce(details->'gallery','[]'::jsonb)) stored,
  add column weight numeric generated always as ((details->>'weight')::numeric) stored,
  add column meta_title text generated always as (details->>'metaTitle') stored,
  add column meta_description text generated always as (details->>'metaDescription') stored;
create index mustafa_products_category_idx on public.mustafa_products(category_id);
update public.mustafa_products p set category_id=c.id,
  stock_qty=(s.data->'inventory'->>p.id)::integer
from public.mustafa_categories c, public.mustafa_settings s
where s.id=1 and c.legacy_id=p.category;
alter table public.mustafa_products add constraint mustafa_product_category_required
  check (category_id is not null or details @> '{"archived":true}');

create function public.mustafa_link_category() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  select id into new.category_id from public.mustafa_categories where legacy_id=new.category;
  return new;
end $$;
revoke all on function public.mustafa_link_category() from public,anon,authenticated;
create trigger mustafa_link_product before insert or update of category on public.mustafa_products
for each row execute function public.mustafa_link_category();

-- The revision-checked settings PATCH serializes the entire change, including links
-- and inventory. A failed constraint aborts the PATCH as well as its side effects.
create function public.mustafa_sync_settings() returns trigger
language plpgsql security invoker set search_path='' as $$
declare entries jsonb:=new.data->'categories';
begin
  if entries is not null and entries is distinct from old.data->'categories' then
    if jsonb_typeof(entries)<>'array' then raise exception 'Invalid category list'; end if;
    delete from public.mustafa_categories where legacy_id not in
      (select (c->>'id')::integer from jsonb_array_elements(entries) c);
    insert into public.mustafa_categories(legacy_id,name,slug,sort_order,is_active)
    select (c->>'id')::integer,c->>'name',coalesce(nullif(c->>'slug',''),c->>'id'),
           coalesce((c->>'sort')::integer,ord-1),coalesce((c->>'active')::boolean,true)
      from jsonb_array_elements(entries) with ordinality as incoming(c,ord)
    on conflict (legacy_id) do update set name=excluded.name,slug=excluded.slug,
      sort_order=excluded.sort_order,is_active=excluded.is_active;
    update public.mustafa_categories t set parent_id=p.id
      from jsonb_array_elements(entries) c
      left join public.mustafa_categories p on p.legacy_id=(c->>'parent')::integer
      where t.legacy_id=(c->>'id')::integer;
    if exists(select 1 from public.mustafa_categories t join public.mustafa_categories p on p.id=t.parent_id
      where p.parent_id is not null or (t.is_active and not p.is_active)) then
      raise exception 'Invalid category hierarchy';
    end if;
  end if;
  if new.data->'inventory' is distinct from old.data->'inventory' then
    update public.mustafa_products p set stock_qty=(new.data->'inventory'->>p.id)::integer
      where stock_qty is distinct from (new.data->'inventory'->>p.id)::integer;
  end if;
  return new;
end $$;
revoke all on function public.mustafa_sync_settings() from public,anon,authenticated;
create trigger mustafa_sync_config after update of data on public.mustafa_settings
for each row execute function public.mustafa_sync_settings();

create or replace function public.mustafa_write_catalog(expected integer, operation text, payload jsonb)
returns table(saved_revision integer)
language plpgsql security invoker set search_path = '' as $$
declare
  config jsonb;
  stock jsonb;
  item public.mustafa_products%rowtype;
  target_ids text[];
  affected integer;
begin
  select data into config from public.mustafa_settings where id=1 and revision=expected for update;
  if not found then return; end if;
  stock := coalesce(config->'inventory','{}'::jsonb);
  if operation in ('create','edit') then
    item := jsonb_populate_record(null::public.mustafa_products,payload->'product');
    if not exists (select 1 from public.mustafa_categories where legacy_id=item.category) then raise exception 'Invalid category'; end if;
    if operation='create' then
      insert into public.mustafa_products(id,name,category,price,old,photo,description,recent,shown,details,position)
      values(item.id,item.name,item.category,item.price,item.old,item.photo,item.description,item.recent,item.shown,item.details,
             (extract(epoch from clock_timestamp())*1000)::bigint);
    else
      update public.mustafa_products set name=item.name,category=item.category,price=item.price,old=item.old,photo=item.photo,
        description=item.description,recent=item.recent,shown=item.shown,details=item.details
      where id=item.id and not (details @> '{"archived":true}');
      if not found then return; end if;
    end if;
    stock := stock - item.id;
    if jsonb_typeof(payload->'quantity')='number' then
      stock := jsonb_set(stock,array[item.id],payload->'quantity');
    end if;
  elsif operation in ('show','hide','archive') then
    select array_agg(x) into target_ids from jsonb_array_elements_text(payload->'ids') x;
    update public.mustafa_products set shown=(operation='show'),
      details=case when operation='archive' then details||'{"archived":true}'::jsonb
                   else details||'{"draft":false}'::jsonb end
    where id=any(target_ids) and not (details @> '{"archived":true}');
    get diagnostics affected = row_count;
    if affected=0 or affected<>cardinality(target_ids) then raise exception 'Invalid selection'; end if;
    if operation='archive' then stock:=stock-target_ids; end if;
  else raise exception 'Invalid catalog action';
  end if;
  update public.mustafa_settings set revision=expected+1, data=config||jsonb_build_object(
    'inventory',stock,'checkoutRevision',coalesce((config->>'checkoutRevision')::integer,expected))
  where id=1;
  return query select expected+1;
end;
$$;
revoke execute on function public.mustafa_write_catalog(integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.mustafa_write_catalog(integer,text,jsonb) to service_role;

-- Temporary updatable, service-only views let the previous deployment finish requests.
create view public.luna_products with (security_invoker=true) as
  select id,name,category,price,old,photo,description,recent,shown,position,details from public.mustafa_products;
create view public.luna_settings with (security_invoker=true) as
  select id,revision,data from public.mustafa_settings;
create view public.luna_orders with (security_invoker=true) as
  select id,created,customer,items,shipping,total,method,reference,payment,status,gateway_order,gateway_txn
  from public.mustafa_orders;
revoke all on public.luna_products,public.luna_settings,public.luna_orders from public,anon,authenticated;
grant select,insert,update on public.luna_products,public.luna_settings,public.luna_orders to service_role;
notify pgrst,'reload schema';
