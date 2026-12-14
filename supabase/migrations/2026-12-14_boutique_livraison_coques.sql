-- Appliqué en production le 2026-12-14 (trace).
-- Tarifs de livraison pilotés par les settings :
--   livraison_gratuite_seuil = 50 (modifié le 14-12 à la demande), livraison_prix_smartphone = 5.95, livraison_prix_accessoires = 7.95
-- boutique_parametres() lit ces settings ; boutique_creer_commande calcule le port :
--   0 si sous-total >= seuil, sinon smartphone -> livraison_domicile, accessoires seuls -> livraison_accessoires.
insert into settings(cle,valeur) values
 ('livraison_gratuite_seuil','50'),('livraison_prix_smartphone','5.95'),('livraison_prix_accessoires','7.95')
on conflict (cle) do update set valeur=excluded.valeur;
-- Coques de protection : 19,95 €
-- (fait en direct) update boutique_produits set prix=19.95 where actif and prix=14.95 and categorie ilike '%coque%';
