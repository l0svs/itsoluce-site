-- Retrait complet des coques de protection (décision du 19/12/2026 : plus aucune coque vendue).
-- Aucune commande, facture ni devis ne référence une coque (vérifié avant application).
begin;

-- déclencheurs et fonctions propres aux coques
drop trigger if exists settings_coque_prix on public.settings;
drop trigger if exists boutique_prix_coque on public.boutique_produits;
drop trigger if exists boutique_coque_sans_pho on public.boutique_produits;
drop function if exists public.settings_coque_prix();
drop function if exists public.boutique_prix_coque();
drop function if exists public.boutique_coque_sans_pho();
drop function if exists public.boutique_coques_prix();
drop function if exists public.boutique_coque_prix(text);

-- catalogue public : plus de coques, plus de champs propres aux coques
create or replace function public.boutique_catalogue()
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
 select jsonb_build_object(
 'PH', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'm', m.marque, 'n', m.nom,
     'img', (select coalesce(tel_isv(p.image), tel_isv_gal(p.galerie::jsonb)->>0) from boutique_produits p where p.actif and p.type='telephone' and p.modele_id=m.id and coalesce(tel_isv(p.image), tel_isv_gal(p.galerie::jsonb)->>0) is not null order by p.ordre limit 1),
     'ill', m.ill, 'ch', m.chargeur, 'pitch', m.pitch, 'bio', m.bio, 'specs', m.specs, 'ecran', m.ecran,
   'of', coalesce((select jsonb_agg(jsonb_build_object('pid', p.id, 'cap', p.capacite_go, 'col', p.couleur, 'hex', p.couleur_hex, 'prix', p.prix, 'st', boutique_dispo(p.id), 'etat', p.etat, 'grade', p.grade,
     'img', coalesce(tel_isv(p.image), tel_isv_gal(p.galerie::jsonb)->>0), 'gal', tel_isv_gal(p.galerie::jsonb)) order by p.ordre) from boutique_produits p where p.actif and p.type = 'telephone' and p.modele_id = m.id), '[]'::jsonb)) order by m.ordre) from boutique_modeles m where m.actif), '[]'::jsonb),
 'AC', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'cat', p.categorie, 'n', p.nom, 'mk', p.marque_txt, 'pour', p.pour, 'marque', p.marque,
   'img', coalesce(photo_sure(p.image), gal_sure(p.galerie)->>0), 'pho', p.pho, 'p', p.prix, 'st', boutique_dispo(p.id), 'd', p.description, 'c', p.carac, 'etat', p.etat, 'compat', p.compat, 'gal', gal_sure(p.galerie), 'hex', p.couleur_hex) order by p.ordre, p.id)
   from boutique_produits p where p.actif and p.type = 'accessoire'), '[]'::jsonb),
 'parametres', boutique_parametres()); $function$;

-- photos : seules les photos d'appareils (tel/isv) passent encore par le contrôle
create or replace function public.photo_sure(u text)
 returns text language sql stable security definer set search_path to 'public'
as $function$
  select case when u is null then null
    when u ~ '/storage/v1/object/public/boutique/acc/g/' then null
    when u !~ '/storage/v1/object/public/boutique/tel/isv/' then u
    when exists (select 1 from photo_controle c where c.url = u and c.ok) then u else null end $function$;

create or replace function public.photos_a_controler(n integer)
 returns table(url text) language sql security definer set search_path to 'public'
as $function$
  select u from (select distinct u from (select jsonb_array_elements_text(coalesce(galerie,'[]')) u from boutique_produits where actif
    union select image from boutique_produits where actif and image is not null) t
  where u ~ '/storage/v1/object/public/boutique/tel/isv/' and not exists (select 1 from photo_controle c where c.url = t.u)) z
  order by u limit greatest(1, least(n, 20)) $function$;

-- disponibilité : branche du stock fournisseur des coques retirée (le reste est inchangé)
create or replace function public.boutique_dispo(p_id text)
 returns integer language plpgsql stable security definer set search_path to 'public'
as $function$
declare p boutique_produits; u utopya_offres; a utopya_catalogue; reserve int; base int;
begin
  select * into p from boutique_produits where id = p_id;
  if not found or not p.actif then return 0; end if;
  if p.type = 'accessoire' then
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

-- données
delete from public.settings where cle like 'coque\_prix\_%';
delete from public.photo_controle where url ~ '/storage/v1/object/public/boutique/coques/';
delete from public.boutique_produits where categorie = 'coques';

-- colonnes propres aux coques
alter table public.boutique_produits
  drop column if exists gamme,
  drop column if exists isv_ref,
  drop column if exists isv_stock,
  drop column if exists isv_vu_le,
  drop column if exists isv_imgs;
alter table public.boutique_modeles drop column if exists coque;

alter table public.boutique_produits drop constraint boutique_produits_categorie_check;
alter table public.boutique_produits add constraint boutique_produits_categorie_check
  check (categorie = any (array['phones','chargeurs','cables','tablettes','montres','audio']));

commit;
