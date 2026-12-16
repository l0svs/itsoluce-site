-- Prix alignés sur Google Shopping Belgique (16/12/2026), plancher de marge respecté.
update public.boutique_produits set prix = case when nom ilike '%TPU' then 12.95 else 14.95 end where actif and categorie = 'coques';
update public.boutique_produits set prix = 16.95 where id = 'ucb404224';
update public.boutique_produits set prix = 21.95 where id = 'ucb121506';
update public.boutique_produits set prix = 20.95 where id in ('ucbEPDX510JBEGEU','ucbEPDX510JWEGEU');
update public.boutique_produits set prix = 23.95 where id = 'ucb103211';
update public.boutique_produits set prix = 18.95 where id in ('uch470557','uch160836');
update public.boutique_produits set prix = 24.95 where id = 'uch126365';
-- Appareils neufs Utopya plus chers à l'achat que le prix public : retirés de la vente.
update public.boutique_produits set actif = false where categorie in ('montres','audio','tablettes') and etat = 'neuf';
