-- Only after the new deployment is serving the storefront and admin routes.
-- DROP VIEW (without CASCADE) cannot delete the tables or a dependent object.
set local lock_timeout = '4s';
drop view public.luna_orders, public.luna_products, public.luna_settings;
notify pgrst,'reload schema';
