-- Règle : une coque sans photo validée (photo_sure / gal_sure) n'est pas affichée en boutique.
-- Si toutes les couleurs d'une gamme échouent, la gamme disparaît d'elle-même.
CREATE OR REPLACE FUNCTION public.boutique_catalogue()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select jsonb_build_object(
 'PH', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'm', m.marque, 'n', m.nom, 'img', photo_sure(m.image), 'ill', m.ill, 'coque', m.coque, 'ch', m.chargeur, 'pitch', m.pitch, 'bio', m.bio, 'specs', m.specs, 'ecran', m.ecran,
   'of', coalesce((select jsonb_agg(jsonb_build_object('pid', p.id, 'cap', p.capacite_go, 'col', p.couleur, 'hex', p.couleur_hex, 'prix', p.prix, 'st', boutique_dispo(p.id), 'etat', p.etat, 'grade', p.grade,
     'img', coalesce(photo_sure(p.image), gal_sure(p.galerie)->>0), 'gal', gal_sure(p.galerie)) order by p.ordre) from boutique_produits p where p.actif and p.type = 'telephone' and p.modele_id = m.id), '[]'::jsonb)) order by m.ordre) from boutique_modeles m where m.actif), '[]'::jsonb),
 'AC', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'cat', p.categorie, 'n', p.nom, 'mk', p.marque_txt, 'pour', p.pour, 'marque', p.marque,
   'img', coalesce(photo_sure(p.image), gal_sure(p.galerie)->>0), 'pho', p.pho, 'p', p.prix, 'st', d.st, 'd', p.description, 'c', p.carac, 'etat', p.etat, 'compat', p.compat, 'gal', gal_sure(p.galerie), 'hex', p.couleur_hex, 'g', p.gamme) order by p.ordre, p.id)
   from boutique_produits p cross join lateral (select boutique_dispo(p.id) as st) d where p.actif and p.type = 'accessoire' and (p.isv_ref is null or d.st > 0)
     and (p.categorie is distinct from 'coques' or coalesce(photo_sure(p.image), gal_sure(p.galerie)->>0) is not null)), '[]'::jsonb),
 'parametres', boutique_parametres()); $function$;
