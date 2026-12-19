-- Appareils : seules les photos copiées depuis iServices (stockage boutique/tel/isv/) sont affichées.
-- Photo du modèle = première photo iServices de ses offres. Coques sans photo validée : masquées.
create or replace function public.tel_isv(u text) returns text language sql stable security definer set search_path to 'public'
as $f$ select case when u ~ '/storage/v1/object/public/boutique/tel/isv/' then photo_sure(u) end $f$;
create or replace function public.tel_isv_gal(g jsonb) returns jsonb language sql stable security definer set search_path to 'public'
as $f$ select coalesce(jsonb_agg(x) filter (where tel_isv(x) is not null), '[]'::jsonb) from jsonb_array_elements_text(case when jsonb_typeof(g)='array' then g else '[]'::jsonb end) x $f$;

CREATE OR REPLACE FUNCTION public.boutique_catalogue()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 select jsonb_build_object(
 'PH', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'm', m.marque, 'n', m.nom,
     'img', (select coalesce(tel_isv(p.image), tel_isv_gal(p.galerie::jsonb)->>0) from boutique_produits p where p.actif and p.type='telephone' and p.modele_id=m.id and coalesce(tel_isv(p.image), tel_isv_gal(p.galerie::jsonb)->>0) is not null order by p.ordre limit 1),
     'ill', m.ill, 'coque', m.coque, 'ch', m.chargeur, 'pitch', m.pitch, 'bio', m.bio, 'specs', m.specs, 'ecran', m.ecran,
   'of', coalesce((select jsonb_agg(jsonb_build_object('pid', p.id, 'cap', p.capacite_go, 'col', p.couleur, 'hex', p.couleur_hex, 'prix', p.prix, 'st', boutique_dispo(p.id), 'etat', p.etat, 'grade', p.grade,
     'img', coalesce(tel_isv(p.image), tel_isv_gal(p.galerie::jsonb)->>0), 'gal', tel_isv_gal(p.galerie::jsonb)) order by p.ordre) from boutique_produits p where p.actif and p.type = 'telephone' and p.modele_id = m.id), '[]'::jsonb)) order by m.ordre) from boutique_modeles m where m.actif), '[]'::jsonb),
 'AC', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'cat', p.categorie, 'n', p.nom, 'mk', p.marque_txt, 'pour', p.pour, 'marque', p.marque,
   'img', coalesce(photo_sure(p.image), gal_sure(p.galerie)->>0), 'pho', p.pho, 'p', p.prix, 'st', d.st, 'd', p.description, 'c', p.carac, 'etat', p.etat, 'compat', p.compat, 'gal', gal_sure(p.galerie), 'hex', p.couleur_hex, 'g', p.gamme) order by p.ordre, p.id)
   from boutique_produits p cross join lateral (select boutique_dispo(p.id) as st) d where p.actif and p.type = 'accessoire' and (p.isv_ref is null or d.st > 0)
     and (p.categorie is distinct from 'coques' or coalesce(photo_sure(p.image), gal_sure(p.galerie)->>0) is not null)), '[]'::jsonb),
 'parametres', boutique_parametres()); $function$;

-- Appareils absents d'iServices : photos web (tel/web/) admises seulement après contrôle visuel (photo_controle.ok).
create or replace function public.tel_isv(u text) returns text language sql stable security definer set search_path to 'public'
as $f$ select case when u ~ '/storage/v1/object/public/boutique/tel/isv/' then photo_sure(u)
  when u ~ '/storage/v1/object/public/boutique/tel/web/' and exists (select 1 from photo_controle c where c.url=u and c.ok) then u end $f$;
