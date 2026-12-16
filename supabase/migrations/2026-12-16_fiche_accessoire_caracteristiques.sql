-- Fiche article : points forts et caractéristiques par produit (colonne carac), exposés au catalogue (clé « c »).
alter table public.boutique_produits add column if not exists carac jsonb;

CREATE OR REPLACE FUNCTION public.boutique_catalogue()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'PH', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'm', m.marque, 'n', m.nom, 'img', m.image, 'ill', m.ill,
        'coque', m.coque, 'ch', m.chargeur,
        'of', coalesce((select jsonb_agg(jsonb_build_object('pid', p.id, 'cap', p.capacite_go, 'col', p.couleur, 'hex', p.couleur_hex,
              'prix', p.prix, 'st', boutique_dispo(p.id), 'etat', p.etat, 'img', p.image) order by p.ordre)
           from boutique_produits p where p.actif and p.type = 'telephone' and p.modele_id = m.id), '[]'::jsonb)) order by m.ordre)
      from boutique_modeles m where m.actif), '[]'::jsonb),
    'AC', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'cat', p.categorie, 'n', p.nom, 'mk', p.marque_txt, 'pour', p.pour,
        'marque', p.marque, 'img', p.image, 'pho', p.pho, 'p', p.prix, 'st', boutique_dispo(p.id), 'd', p.description, 'c', p.carac) order by p.ordre)
      from boutique_produits p where p.actif and p.type = 'accessoire'), '[]'::jsonb),
    'parametres', boutique_parametres());
$function$;

update public.boutique_produits set carac = v.c::jsonb from (values
('ucb404224','{"pf":["Câble Apple d’origine, livré sans boîte","Recharge et synchronise l’iPhone, l’iPad et les AirPods à connecteur Lightning","Charge rapide de l’iPhone (8 et ultérieurs) avec un adaptateur USB-C de 18 W ou plus"],"sp":[["Marque","Apple"],["Connecteurs","USB-C vers Lightning"],["Longueur","1 m"],["Couleur","Blanc"],["État","Neuf"],["Livraison","Sans boîte"]]}'),
('ucb116055','{"pf":["Câble Apple d’origine, livré sans boîte","Recharge jusqu’à 60 W les appareils USB-C : iPhone 15 et ultérieurs, iPad, Mac","Recharge et synchronise les données"],"sp":[["Marque","Apple"],["Connecteurs","USB-C vers USB-C"],["Puissance","60 W maximum"],["Longueur","1 m"],["Couleur","Blanc"],["État","Neuf"],["Livraison","Sans boîte"]]}'),
('ucb121506','{"pf":["Câble Apple d’origine, livré sans boîte","Recharge jusqu’à 240 W : iPhone 15 et ultérieurs, iPad, MacBook","2 mètres pour charger confortablement depuis le lit ou le canapé"],"sp":[["Marque","Apple"],["Connecteurs","USB-C vers USB-C"],["Puissance","240 W maximum"],["Longueur","2 m"],["Couleur","Blanc"],["État","Neuf"],["Livraison","Sans boîte"]]}'),
('ucb103211','{"pf":["Câble Apple d’origine, livré sans boîte","Charge magnétique : la montre se place et se fixe toute seule","Compatible charge rapide"],"sp":[["Marque","Apple"],["Pour","Apple Watch"],["Charge","Magnétique, charge rapide"],["Longueur","1 m"],["État","Neuf"],["Livraison","Sans boîte"]]}'),
('ucbDA705BBEGWW','{"pf":["Câble Samsung d’origine","Compatible avec la charge rapide Samsung 25 W","USB-C aux deux bouts : recharge et synchronisation"],"sp":[["Marque","Samsung"],["Connecteurs","USB-C vers USB-C"],["Puissance","25 W"],["Longueur","1 m"],["Couleur","Noir"],["État","Neuf"]]}'),
('ucbPP5211','{"pf":["Câble Samsung d’origine","Compatible avec la charge rapide Samsung 25 W","USB-C aux deux bouts : recharge et synchronisation"],"sp":[["Marque","Samsung"],["Connecteurs","USB-C vers USB-C"],["Puissance","25 W"],["Longueur","1 m"],["Couleur","Blanc"],["État","Neuf"]]}'),
('ucbEPDX510JBEGEU','{"pf":["Câble Samsung d’origine","Compatible avec la charge super rapide Samsung 45 W","1,8 mètre de longueur"],"sp":[["Marque","Samsung"],["Connecteurs","USB-C vers USB-C"],["Puissance","45 W"],["Longueur","1,8 m"],["Couleur","Noir"],["État","Neuf"]]}'),
('ucbEPDX510JWEGEU','{"pf":["Câble Samsung d’origine","Compatible avec la charge super rapide Samsung 45 W","1,8 mètre de longueur"],"sp":[["Marque","Samsung"],["Connecteurs","USB-C vers USB-C"],["Puissance","45 W"],["Longueur","1,8 m"],["Couleur","Blanc"],["État","Neuf"]]}'),
('uch110707','{"pf":["Adaptateur Apple d’origine, livré sans boîte","Charge rapide de l’iPhone (8 et ultérieurs) avec un câble USB-C","Compact, port USB-C"],"sp":[["Marque","Apple"],["Puissance","20 W"],["Port","USB-C"],["Câble","Non fourni"],["Couleur","Blanc"],["État","Neuf"],["Livraison","Sans boîte"]]}'),
('uch470557','{"pf":["Chargeur Samsung d’origine","Charge rapide Samsung 25 W","Port USB-C, compatible avec la plupart des smartphones USB-C"],"sp":[["Marque","Samsung"],["Puissance","25 W"],["Port","USB-C"],["Câble","Non fourni"],["Couleur","Noir"],["État","Neuf"]]}'),
('uch160836','{"pf":["Chargeur Samsung d’origine","Charge rapide Samsung 25 W","Port USB-C, compatible avec la plupart des smartphones USB-C"],"sp":[["Marque","Samsung"],["Puissance","25 W"],["Port","USB-C"],["Câble","Non fourni"],["Couleur","Blanc"],["État","Neuf"]]}'),
('uch112944','{"pf":["Chargeur Samsung d’origine","Charge rapide Samsung 25 W","Câble USB-C fourni : prêt à l’emploi"],"sp":[["Marque","Samsung"],["Puissance","25 W"],["Port","USB-C"],["Câble","USB-C fourni"],["Couleur","Noir"],["État","Neuf"]]}'),
('uch811672','{"pf":["Chargeur Samsung d’origine","Charge rapide Samsung 25 W","Câble USB-C fourni : prêt à l’emploi"],"sp":[["Marque","Samsung"],["Puissance","25 W"],["Port","USB-C"],["Câble","USB-C fourni"],["Couleur","Blanc"],["État","Neuf"]]}'),
('uch126365','{"pf":["Chargeur Samsung d’origine","Charge super rapide Samsung 45 W","Port USB-C"],"sp":[["Marque","Samsung"],["Puissance","45 W"],["Port","USB-C"],["Câble","Non fourni"],["Couleur","Blanc"],["État","Neuf"]]}'),
('umo126479','{"pf":["Reconditionnée, grade A","Boîtier titane de 47 mm","Version Wi-Fi + Cellular (LTE)"],"sp":[["Marque","Samsung"],["Modèle","Galaxy Watch Ultra"],["Taille du boîtier","47 mm"],["Connectivité","Wi-Fi + Cellular (LTE)"],["Couleur","Blanc titane"],["État","Reconditionné, grade A"]]}'),
('umo166757','{"pf":["Reconditionnée, grade B","Boîtier titane de 47 mm","Version Wi-Fi + Cellular (LTE)"],"sp":[["Marque","Samsung"],["Modèle","Galaxy Watch Ultra"],["Taille du boîtier","47 mm"],["Connectivité","Wi-Fi + Cellular (LTE)"],["Couleur","Blanc titane"],["État","Reconditionné, grade B"]]}'),
('umo175335','{"pf":["Reconditionnée, grade C","Boîtier de 44 mm, coloris graphite","Version Wi-Fi + Cellular (LTE)"],"sp":[["Marque","Samsung"],["Modèle","Galaxy Watch5"],["Taille du boîtier","44 mm"],["Connectivité","Wi-Fi + Cellular (LTE)"],["Couleur","Graphite"],["État","Reconditionné, grade C"]]}')
) v(id,c) where boutique_produits.id = v.id;
