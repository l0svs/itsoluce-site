-- Coques silicone / cuir : logo du fournisseur moulé sur le produit.
-- Seule la version nettoyée (coques/n/) est admise ; toute copie brute est refusée.
CREATE OR REPLACE FUNCTION public.photo_sure(u text)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select case when u is null then null
    when u ~ '/storage/v1/object/public/boutique/acc/g/' then null
    when u !~ '/storage/v1/object/public/boutique/(tel/isv|coques)/' then u
    when u ~ '/boutique/coques/[^n/][^/]*$' and exists (select 1 from boutique_produits p where p.gamme in ('silicone','cuir') and (p.image = u or p.galerie ? u)) then null
    when exists (select 1 from photo_controle c where c.url = u and c.ok) then u else null end $function$;
