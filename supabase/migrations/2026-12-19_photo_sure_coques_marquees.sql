-- Coques : liste blanche des gammes contrôlées à l'œil (aucun logo du fournisseur visible).
-- silicone / cuir : logo moulé sur le produit, seule la version nettoyée (coques/n/) est admise.
-- transparente colorée MagSafe (logo moulé, non nettoyée) et toute gamme nouvelle : refusées.
CREATE OR REPLACE FUNCTION public.photo_sure(u text)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select case when u is null then null
    when u ~ '/storage/v1/object/public/boutique/acc/g/' then null
    when u !~ '/storage/v1/object/public/boutique/(tel/isv|coques)/' then u
    when u ~ '/storage/v1/object/public/boutique/coques/' and not exists (
      select 1 from boutique_produits p where (p.image = u or p.galerie ? u)
        and (p.gamme in ('ring','transp_magsafe','transp') or (p.gamme in ('silicone','cuir') and u ~ '/boutique/coques/n/'))) then null
    when exists (select 1 from photo_controle c where c.url = u and c.ok) then u else null end $function$;
