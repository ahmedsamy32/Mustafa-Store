-- Keep the existing revision guard, UUID links, RLS and inventory updates.
-- Replacing the trigger function doesn't rewrite any current category or product.
create or replace function public.mustafa_sync_settings() returns trigger
language plpgsql security invoker set search_path='' as $$
declare entries jsonb:=new.data->'categories';
begin
  if entries is not null and entries is distinct from old.data->'categories' then
    if jsonb_typeof(entries)<>'array' then raise exception 'Invalid category list'; end if;
    delete from public.mustafa_categories where legacy_id not in
      (select (c->>'id')::integer from jsonb_array_elements(entries) c);
    insert into public.mustafa_categories(legacy_id,name,slug,sort_order,is_active,image_url,description,is_featured)
    select (c->>'id')::integer,c->>'name',coalesce(nullif(c->>'slug',''),c->>'id'),
           coalesce((c->>'sort')::integer,ord-1),coalesce((c->>'active')::boolean,true),
           case when c ? 'image' then nullif(c->>'image','') else prior.image_url end,
           case when c ? 'description' then nullif(c->>'description','') else prior.description end,
           coalesce((c->>'featured')::boolean,prior.is_featured,false)
      from jsonb_array_elements(entries) with ordinality as incoming(c,ord)
      left join public.mustafa_categories prior on prior.legacy_id=(c->>'id')::integer
    on conflict (legacy_id) do update set name=excluded.name,slug=excluded.slug,
      sort_order=excluded.sort_order,is_active=excluded.is_active,
      image_url=excluded.image_url,description=excluded.description,is_featured=excluded.is_featured;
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
