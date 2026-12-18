-- Rayon coques : catalogue iServices (catégories, modèles, couleurs, photos), mis à jour chaque semaine.
-- Les coques COVERME (Utopya) sont retirées de la boutique.

-- 1. Colonnes de suivi iServices
alter table boutique_produits
  add column if not exists isv_ref text,          -- id_product-id_product_attribute de la déclinaison
  add column if not exists isv_stock int,         -- stock annoncé par la fiche source
  add column if not exists isv_vu_le timestamptz, -- dernière lecture de la fiche source
  add column if not exists isv_imgs jsonb,        -- adresses des photos source, copiées ensuite dans le stockage
  add column if not exists gamme text;            -- ring, transp_coloree, cuir, transp_magsafe, transp, silicone
create unique index if not exists boutique_produits_isv_ref on boutique_produits (isv_ref) where isv_ref is not null;

-- 2. Prix par catégorie (modifiables dans l'ERP : Gestion > Mes réglages)
insert into settings (cle, valeur) values
  ('coque_prix_ring', '29.95'),
  ('coque_prix_transp_coloree', '24.95'),
  ('coque_prix_cuir', '29.95'),
  ('coque_prix_transp_magsafe', '29.95'),
  ('coque_prix_transp', '24.95'),
  ('coque_prix_silicone', '24.95')
on conflict do nothing;

create or replace function boutique_coque_prix(p_gamme text) returns numeric
language sql stable security definer set search_path = public as $$
  -- réglage ERP s'il est lisible et entre 1 et 500 €, sinon prix par défaut de la catégorie
  select coalesce(
    (select v from (select nullif(regexp_replace(replace(valeur, ',', '.'), '[^0-9.]', '', 'g'), '') as t from settings where cle = 'coque_prix_' || p_gamme limit 1) x,
       lateral (select case when x.t ~ '^\d{1,3}(\.\d{1,2})?$' and x.t::numeric between 1 and 500 then x.t::numeric end as v) y),
    case p_gamme when 'ring' then 29.95 when 'cuir' then 29.95 when 'transp_magsafe' then 29.95 else 24.95 end);
$$;

create or replace function boutique_coques_prix() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update boutique_produits p set prix = boutique_coque_prix(p.gamme)
   where p.isv_ref is not null and p.gamme is not null and p.prix is distinct from boutique_coque_prix(p.gamme)
     and boutique_coque_prix(p.gamme) between 1 and 500;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function boutique_coques_prix() from public, anon, authenticated;
revoke all on function boutique_coque_prix(text) from public, anon, authenticated;
grant execute on function boutique_coque_prix(text) to authenticated, service_role;

-- un prix changé dans l'ERP s'applique tout de suite à toutes les coques de la catégorie
create or replace function settings_coque_prix() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cle like 'coque_prix_%' then perform boutique_coques_prix(); end if;
  return new;
end $$;
revoke all on function settings_coque_prix() from public, anon, authenticated;
drop trigger if exists settings_coque_prix on settings;
create trigger settings_coque_prix after insert or update of valeur on settings
  for each row execute function settings_coque_prix();

-- 3. Disponibilité : coque iServices = en stock à la source, fiche relue depuis moins de 10 jours
create or replace function public.boutique_dispo(p_id text)
 returns integer language plpgsql stable security definer set search_path to 'public'
as $function$
declare p boutique_produits; u utopya_offres; a utopya_catalogue; reserve int; base int;
begin
  select * into p from boutique_produits where id = p_id;
  if not found or not p.actif then return 0; end if;
  if p.type = 'accessoire' then
    if p.isv_ref is not null then
      if p.isv_vu_le is null or p.isv_vu_le < now() - interval '10 days' then return 0; end if;
      return greatest(0, least(coalesce(p.isv_stock, 0), 9));
    end if;
    if p.utopya_sku is not null then
      select * into a from utopya_catalogue where sku = p.utopya_sku;
      if not found or a.vu_le < now() - interval '4 days' or coalesce(a.stock, 0) <= 0 then return 0; end if;
      if p.prix < (a.prix + 6.95) * 1.21 + 2 then return 0; end if;
      return least(a.stock, 9);
    end if;
    if p.foneday_id is not null then
      return case when coalesce((select instock from foneday_produits where id = p.foneday_id), false) then 9 else 0 end;
    end if;
    return greatest(0, least(coalesce(p.stock_manuel, 0), 9));
  end if;
  if p.utopya_sku is null then base := coalesce(p.stock_manuel, 0);
  else
    select * into u from utopya_offres where sku = p.utopya_sku;
    if not found or not u.actif or u.stock is null then return 0; end if;
    if p.prix - u.prix < greatest(40, round(u.prix * 0.08, 2)) then return 0; end if;
    base := u.stock;
  end if;
  select coalesce(sum((l->>'q')::int), 0) into reserve
    from boutique_commandes c, jsonb_array_elements(c.lignes) l
   where l->>'pid' = p.id and l->>'type' = 'produit'
     and ((c.statut not in ('cree','echouee','annulee') and (u.stock_le is null or coalesce(c.paye_le, c.created_at) > u.stock_le))
       or (c.statut = 'cree' and c.created_at > now() - interval '1 hour'));
  return greatest(0, base - reserve);
end $function$;

-- 4. Catalogue : couleur (hex) et catégorie de coque transmises à la boutique ; les coques iServices
--    épuisées ne sont pas envoyées (plus de 1 000 déclinaisons : la page reste légère)
create or replace function public.boutique_catalogue()
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'PH', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'm', m.marque, 'n', m.nom, 'img', m.image, 'ill', m.ill,
        'coque', m.coque, 'ch', m.chargeur, 'pitch', m.pitch, 'bio', m.bio, 'specs', m.specs, 'ecran', m.ecran,
        'of', coalesce((select jsonb_agg(jsonb_build_object('pid', p.id, 'cap', p.capacite_go, 'col', p.couleur, 'hex', p.couleur_hex,
              'prix', p.prix, 'st', boutique_dispo(p.id), 'etat', p.etat, 'grade', p.grade, 'img', p.image, 'gal', p.galerie) order by p.ordre)
           from boutique_produits p where p.actif and p.type = 'telephone' and p.modele_id = m.id), '[]'::jsonb)) order by m.ordre)
      from boutique_modeles m where m.actif), '[]'::jsonb),
    'AC', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'cat', p.categorie, 'n', p.nom, 'mk', p.marque_txt, 'pour', p.pour,
        'marque', p.marque, 'img', p.image, 'pho', p.pho, 'p', p.prix, 'st', d.st, 'd', p.description, 'c', p.carac,
        'etat', p.etat, 'compat', p.compat, 'gal', p.galerie, 'hex', p.couleur_hex, 'g', p.gamme) order by p.ordre, p.id)
      from boutique_produits p cross join lateral (select boutique_dispo(p.id) as st) d
     where p.actif and p.type = 'accessoire' and (p.isv_ref is null or d.st > 0)), '[]'::jsonb),
    'parametres', boutique_parametres());
$function$;

-- 5. Retrait des coques COVERME (Utopya) de la boutique, et arrêt de leur ajout automatique
update boutique_produits set actif = false where categorie = 'coques' and isv_ref is null and actif;
do $$ begin perform cron.unschedule('boutique-coques-auto'); exception when others then null; end $$;
drop function if exists boutique_coques_auto();

-- 6. Automatismes
-- Fiches coques : chaque fiche est relue une fois par semaine (nouveaux modèles, couleurs, stock) ;
-- l'appel ne fait rien tant qu'aucune fiche n'a plus de 6,5 jours (3 fiches par appel).
select cron.unschedule(jobname) from cron.job where jobname in ('boutique-coques-iservices', 'boutique-coques-photos');
select cron.schedule('boutique-coques-iservices', '13 2-7 * * *', $c$
  select net.http_post(url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/coques-iservices',
    headers := jsonb_build_object('Content-Type','application/json','x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"sync"}'::jsonb, timeout_milliseconds := 150000) $c$);
-- Photos des coques : copiées dans le stockage par lots (rien à faire = appel immédiat sans requête externe)
select cron.schedule('boutique-coques-photos', '*/3 * * * *', $c$
  select net.http_post(url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/coques-iservices',
    headers := jsonb_build_object('Content-Type','application/json','x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"photos"}'::jsonb, timeout_milliseconds := 150000) $c$);
-- Photos des smartphones : galerie complétée plus vite (l'appel ne fait rien quand tout est complet)
select cron.unschedule(jobname) from cron.job where jobname = 'boutique-photos-iservices';
select cron.schedule('boutique-photos-iservices', '*/15 * * * *', $c$
  select net.http_post(url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/photos-iservices',
    headers := jsonb_build_object('Content-Type','application/json','x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"auto"}'::jsonb, timeout_milliseconds := 150000) $c$);

-- 7. Prix imposé des coques : prix de la catégorie (réglage ERP) ; anciennes coques sans catégorie : 19,95 €
create or replace function public.boutique_prix_coque() returns trigger
language plpgsql set search_path to 'public' as $function$
begin
  if new.categorie = 'coques' then
    new.prix := case when new.gamme is not null then boutique_coque_prix(new.gamme) else 19.95 end;
  end if;
  return new;
end $function$;
drop trigger if exists boutique_prix_coque on boutique_produits;
create trigger boutique_prix_coque before insert or update of prix, categorie, gamme on boutique_produits
  for each row execute function boutique_prix_coque();
update boutique_produits set prix = prix where isv_ref is not null;
