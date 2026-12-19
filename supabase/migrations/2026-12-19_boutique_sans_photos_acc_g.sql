-- Photos fournisseur filigranées (dossier /boutique/acc/g/) : jamais publiées.
-- photo_sure renvoie null pour ces URL ; images des produits concernés vidées.
-- Appliquée en base le 2026-12-19 (voir définition actuelle de photo_sure en base).
update boutique_produits set image=null, galerie=null, photo_essai=null
 where image like '%/boutique/acc/g/%' or galerie::text like '%/boutique/acc/g/%';
