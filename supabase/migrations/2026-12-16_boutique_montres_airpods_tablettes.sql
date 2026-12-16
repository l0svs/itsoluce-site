-- Montres connectées, AirPods et tablettes Utopya (appliqué en direct le 2026-12-16).
alter table public.boutique_produits drop constraint boutique_produits_categorie_check,
  add constraint boutique_produits_categorie_check check (categorie = any (array['phones','coques','chargeurs','cables','tablettes','montres','audio']));
-- Les articles sont créés depuis utopya_catalogue (sku, nom, prix HT) :
-- prix TTC = arrondi à ,95 de (achat HT × 1,21 + livraison 6,95 × 1,21 si achat < 500) + max(40 ; 8 %).
-- Stock et prix relus chaque matin par utopya-releve (action « accessoires »), masqués si rupture ou marge insuffisante.
