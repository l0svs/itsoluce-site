-- Photo propre à chaque couleur (boutique_produits.image, copiée depuis la fiche Utopya
-- dans le bucket boutique/tel/c/<id>.jpg) : le catalogue la transmet dans chaque offre ('img').
-- Appliqué en ligne le 14/12/2026 en ajoutant 'img', p.image à l'objet de chaque offre de boutique_catalogue().
do $$ declare d text := pg_get_functiondef('boutique_catalogue'::regproc); begin
  if strpos(d, '''etat'', p.etat, ''img''') = 0 then
    execute replace(d, '''etat'', p.etat)', '''etat'', p.etat, ''img'', p.image)');
  end if; end $$;
