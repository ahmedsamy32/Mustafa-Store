-- Extend existing products in place. Keep the six original category IDs intact.
alter table public.luna_products
  add column details jsonb not null default '{}'::jsonb check (jsonb_typeof(details)='object'),
  drop constraint luna_products_category_check,
  alter column category type integer,
  add constraint luna_products_category_nonnegative check (category >= 0);

create unique index luna_product_slug_idx on public.luna_products
 (lower(nullif(details->>'slug',''))) where not (details @> '{"archived":true}');
create unique index luna_product_sku_idx on public.luna_products
 (lower(nullif(details->>'sku',''))) where not (details @> '{"archived":true}');

-- One transaction for a product and its existing private stock ledger.
create function public.mustafa_write_catalog(expected integer, operation text, payload jsonb)
returns table(saved_revision integer)
language plpgsql security invoker set search_path = '' as $$
declare
  config jsonb;
  stock jsonb;
  item public.luna_products%rowtype;
  target_ids text[];
  affected integer;
begin
  select data into config from public.luna_settings where id=1 and revision=expected for update;
  if not found then return; end if;
  stock := coalesce(config->'inventory','{}'::jsonb);
  if operation in ('create','edit') then
    item := jsonb_populate_record(null::public.luna_products,payload->'product');
    if not exists (select 1 from jsonb_array_elements(config->'categories') c where (c->>'id')::integer=item.category)
       and (config ? 'categories' or item.category not between 0 and 5) then raise exception 'Invalid category'; end if;
    if operation='create' then
      insert into public.luna_products(id,name,category,price,old,photo,description,recent,shown,details,position)
      values(item.id,item.name,item.category,item.price,item.old,item.photo,item.description,item.recent,item.shown,item.details,
             (extract(epoch from clock_timestamp())*1000)::bigint);
    else
      update public.luna_products set name=item.name,category=item.category,price=item.price,old=item.old,photo=item.photo,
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
    update public.luna_products set shown=(operation='show'),
      details=case when operation='archive' then details||'{"archived":true}'::jsonb
                   else details||'{"draft":false}'::jsonb end
    where id=any(target_ids) and not (details @> '{"archived":true}');
    get diagnostics affected = row_count;
    if affected=0 or affected<>cardinality(target_ids) then raise exception 'Invalid selection'; end if;
    if operation='archive' then stock:=stock-target_ids; end if;
  else raise exception 'Invalid catalog action';
  end if;
  update public.luna_settings set revision=expected+1, data=config||jsonb_build_object(
    'inventory',stock,'checkoutRevision',coalesce((config->>'checkoutRevision')::integer,expected))
  where id=1;
  return query select expected+1;
end;
$$;
revoke execute on function public.mustafa_write_catalog(integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.mustafa_write_catalog(integer,text,jsonb) to service_role;
