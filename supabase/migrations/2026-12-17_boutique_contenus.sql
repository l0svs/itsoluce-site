-- Boutique : textes de vente des smartphones et des coques.
--
-- Règle : aucune caractéristique chiffrée n'est publiée sans certitude.
--   * Modèles dont la fiche technique est connue et stable : accroche, texte, points forts, caractéristiques.
--   * Modèles récents dont la fiche n'a pas pu être vérifiée (Galaxy S26 FE, A17, A18, Z Flip8, Redmi,
--     Poco, Xiaomi 17 Ultra) : accroche et texte fondés uniquement sur la place du modèle dans la gamme,
--     caractéristiques laissées vides (specs = null) → à compléter depuis la fiche constructeur.
-- Format de specs : identique à boutique_produits.carac → {"pf": [points forts], "sp": [[libellé, valeur], …]}.
-- Les coques ne citent jamais leur marque (exigence IT Soluce).

-- ── 1. Smartphones à fiche vérifiée ──
update public.boutique_modeles set
  pitch = 'Le format compact, Touch ID et la puce A13 Bionic, à petit prix.',
  bio = 'L’iPhone pour ceux qui veulent un téléphone qui tient dans une main. Le bouton principal avec Touch ID déverrouille et valide les paiements d’un simple contact, la puce A13 Bionic fait tourner les applications du quotidien sans effort et l’appareil photo de 12 Mpx produit des photos nettes et des vidéos 4K. Un premier iPhone idéal, ou un second téléphone fiable.',
  specs = '{"pf":["Format compact, utilisable d’une main","Touch ID dans le bouton principal","Puce A13 Bionic"],"sp":[["Écran","4,7 pouces Retina HD"],["Puce","A13 Bionic"],["Appareil photo","12 Mpx grand-angle"],["Déverrouillage","Touch ID"],["Connecteur","Lightning"]]}'::jsonb
where id = 'ap-iphone-se-2e-gen';

update public.boutique_modeles set
  pitch = 'Dynamic Island, appareil photo 48 Mpx et USB-C : l’essentiel d’un iPhone récent.',
  bio = 'L’iPhone 15 apporte la Dynamic Island, qui affiche vos appels, minuteurs et itinéraires en haut de l’écran sans quitter l’application ouverte. Son appareil photo principal de 48 Mpx capte des détails nets et des portraits lumineux, et le port USB-C permet enfin d’utiliser le même câble que votre ordinateur ou votre tablette.',
  specs = '{"pf":["Dynamic Island","Appareil photo principal 48 Mpx","Port USB-C"],"sp":[["Écran","6,1 pouces Super Retina XDR (OLED)"],["Puce","A16 Bionic"],["Appareil photo","48 Mpx principal + 12 Mpx ultra grand-angle"],["Déverrouillage","Face ID"],["Connecteur","USB-C"]]}'::jsonb
where id = 'ap-iphone-15';

update public.boutique_modeles set
  pitch = 'Le grand écran de 6,7 pouces et une autonomie confortable.',
  bio = 'Toutes les qualités de l’iPhone 15 sur un grand écran de 6,7 pouces : plus de place pour vos vidéos, vos photos et vos messages, et une batterie plus grande pour tenir la journée. Dynamic Island, appareil photo 48 Mpx et port USB-C sont de la partie.',
  specs = '{"pf":["Grand écran de 6,7 pouces","Appareil photo principal 48 Mpx","Port USB-C"],"sp":[["Écran","6,7 pouces Super Retina XDR (OLED)"],["Puce","A16 Bionic"],["Appareil photo","48 Mpx principal + 12 Mpx ultra grand-angle"],["Déverrouillage","Face ID"],["Connecteur","USB-C"]]}'::jsonb
where id = 'ap-iphone-15-plus';

update public.boutique_modeles set
  pitch = 'Titane, écran 120 Hz et téléobjectif 3x : le Pro à prix reconditionné.',
  bio = 'L’iPhone 15 Pro combine un boîtier en titane léger, un écran ProMotion jusqu’à 120 Hz d’une grande fluidité et la puce A17 Pro. Son trio photo avec téléobjectif 3x permet de cadrer de loin sans perdre en qualité. Le bouton Action se programme pour lancer en un geste la lampe, l’appareil photo ou un raccourci.',
  specs = '{"pf":["Boîtier en titane","Écran ProMotion jusqu’à 120 Hz","Téléobjectif 3x"],"sp":[["Écran","6,1 pouces Super Retina XDR, ProMotion"],["Puce","A17 Pro"],["Appareil photo","48 Mpx principal + ultra grand-angle + téléobjectif 3x"],["Boîtier","Titane"],["Déverrouillage","Face ID"],["Connecteur","USB-C"]]}'::jsonb
where id = 'ap-iphone-15-pro';

update public.boutique_modeles set
  pitch = 'Grand écran, puce A18 et Apple Intelligence.',
  bio = 'L’iPhone 16 Plus offre un écran de 6,7 pouces et une excellente autonomie. La puce A18 est conçue pour Apple Intelligence, et le nouveau bouton Commande de l’appareil photo permet de déclencher, zoomer et régler l’exposition du bout du doigt. Le bouton Action remplace l’ancien bouton silence et se personnalise.',
  specs = '{"pf":["Grand écran de 6,7 pouces","Puce A18, compatible Apple Intelligence","Bouton Commande de l’appareil photo"],"sp":[["Écran","6,7 pouces Super Retina XDR (OLED)"],["Puce","A18"],["Appareil photo","48 Mpx Fusion + 12 Mpx ultra grand-angle"],["Déverrouillage","Face ID"],["Connecteur","USB-C"]]}'::jsonb
where id = 'ap-iphone-16-plus';

update public.boutique_modeles set
  pitch = 'Le meilleur de l’iPhone 16 : titane, A18 Pro et zoom optique 5x.',
  bio = 'L’iPhone 16 Pro est taillé pour la photo et la vidéo : son téléobjectif 5x rapproche les sujets éloignés, et la puce A18 Pro assure une fluidité exemplaire, même en jeu ou en montage. Écran ProMotion jusqu’à 120 Hz, boîtier en titane, bouton Commande de l’appareil photo : un appareil haut de gamme à prix reconditionné.',
  specs = '{"pf":["Téléobjectif 5x","Puce A18 Pro","Écran ProMotion jusqu’à 120 Hz, boîtier titane"],"sp":[["Écran","6,3 pouces Super Retina XDR, ProMotion"],["Puce","A18 Pro"],["Appareil photo","48 Mpx Fusion + 48 Mpx ultra grand-angle + téléobjectif 5x"],["Boîtier","Titane"],["Déverrouillage","Face ID"],["Connecteur","USB-C"]]}'::jsonb
where id = 'ap-iphone-16-pro';

update public.boutique_modeles set
  pitch = 'La puce A18 et Face ID dans l’iPhone le plus accessible de la gamme 16.',
  bio = 'L’iPhone 16e reprend la puce A18 de l’iPhone 16 et Apple Intelligence dans un format 6,1 pouces. Face ID, bouton Action, port USB-C et un appareil photo 48 Mpx qui sait aussi faire un zoom 2x de qualité optique : l’essentiel d’un iPhone récent, pour moins cher.',
  specs = '{"pf":["Puce A18, compatible Apple Intelligence","Appareil photo 48 Mpx","Face ID et port USB-C"],"sp":[["Écran","6,1 pouces Super Retina XDR (OLED)"],["Puce","A18"],["Appareil photo","48 Mpx Fusion"],["Déverrouillage","Face ID"],["Connecteur","USB-C"]]}'::jsonb
where id = 'ap-iphone-16e';

update public.boutique_modeles set
  pitch = 'Écran 120 Hz et puce A19 : le nouvel iPhone de référence.',
  bio = 'L’iPhone 17 adopte l’écran ProMotion jusqu’à 120 Hz, jusqu’ici réservé aux modèles Pro : tout défile avec une grande fluidité. La puce A19 est taillée pour Apple Intelligence, et l’appareil photo 48 Mpx Fusion capte des images nettes en toutes circonstances. Neuf, avec la garantie de 2 ans.',
  specs = '{"pf":["Écran ProMotion jusqu’à 120 Hz","Puce A19","Appareil photo 48 Mpx"],"sp":[["Écran","6,3 pouces Super Retina XDR, ProMotion"],["Puce","A19"],["Appareil photo","48 Mpx Fusion + 48 Mpx ultra grand-angle"],["Déverrouillage","Face ID"],["Connecteur","USB-C"]]}'::jsonb
where id = 'ap-iphone-17';

update public.boutique_modeles set
  pitch = 'Compact, puissant, Galaxy AI et 7 ans de mises à jour.',
  bio = 'Le Galaxy S24 concentre le haut de gamme Samsung dans un format compact de 6,2 pouces. Son écran Dynamic AMOLED 2X jusqu’à 120 Hz est lumineux et fluide, Galaxy AI traduit vos appels, résume vos notes et retouche vos photos, et Samsung promet 7 ans de mises à jour Android et de sécurité.',
  specs = '{"pf":["Format compact de 6,2 pouces","Galaxy AI","7 ans de mises à jour"],"sp":[["Écran","6,2 pouces Dynamic AMOLED 2X, jusqu’à 120 Hz"],["Appareil photo","50 Mpx principal + ultra grand-angle + téléobjectif 3x"],["Mises à jour","7 ans (Android et sécurité)"],["Connecteur","USB-C"]]}'::jsonb
where id = 'galaxy-s24';

update public.boutique_modeles set
  pitch = 'Capteur 200 Mpx, S Pen intégré et titane : le Galaxy le plus complet.',
  bio = 'Le Galaxy S24 Ultra est l’outil des exigeants : capteur principal de 200 Mpx, zooms optiques pour cadrer de loin, S Pen rangé dans le téléphone pour annoter et dessiner, et un grand écran de 6,8 pouces protégé par un cadre en titane. Galaxy AI et 7 ans de mises à jour complètent un appareil fait pour durer.',
  specs = '{"pf":["Capteur photo 200 Mpx","S Pen intégré","Cadre en titane, 7 ans de mises à jour"],"sp":[["Écran","6,8 pouces Dynamic AMOLED 2X, jusqu’à 120 Hz"],["Processeur","Snapdragon 8 Gen 3 for Galaxy"],["Appareil photo","200 Mpx principal + ultra grand-angle + téléobjectifs 3x et 5x"],["Stylet","S Pen intégré"],["Mises à jour","7 ans (Android et sécurité)"],["Connecteur","USB-C"]]}'::jsonb
where id = 'galaxy-s24-ultra';

update public.boutique_modeles set
  pitch = 'L’expérience Galaxy S à prix doux, avec Galaxy AI.',
  bio = 'Le Galaxy S25 FE reprend l’essentiel de la série S : grand écran AMOLED fluide jusqu’à 120 Hz, appareil photo polyvalent avec téléobjectif et fonctions Galaxy AI pour retoucher, traduire et résumer. Une batterie généreuse et un long suivi logiciel en font un choix sûr pour plusieurs années.',
  specs = '{"pf":["Écran AMOLED jusqu’à 120 Hz","Galaxy AI","Téléobjectif pour le zoom"],"sp":[["Écran","6,7 pouces Dynamic AMOLED 2X, jusqu’à 120 Hz"],["Appareil photo","50 Mpx principal + ultra grand-angle + téléobjectif 3x"],["Connecteur","USB-C"]]}'::jsonb
where id = 'galaxy-s25-fe';

update public.boutique_modeles set
  pitch = 'Grand écran 120 Hz, 50 Mpx et 6 ans de mises à jour.',
  bio = 'Le Galaxy A56 5G offre beaucoup pour son prix : un grand écran Super AMOLED de 6,7 pouces jusqu’à 120 Hz, un appareil photo principal de 50 Mpx, une batterie de 5 000 mAh qui tient la journée et la promesse de 6 ans de mises à jour Android et de sécurité.',
  specs = '{"pf":["Écran Super AMOLED jusqu’à 120 Hz","Batterie 5 000 mAh","6 ans de mises à jour"],"sp":[["Écran","6,7 pouces Super AMOLED, jusqu’à 120 Hz"],["Appareil photo","50 Mpx principal + ultra grand-angle + macro"],["Batterie","5 000 mAh"],["Réseau","5G"],["Mises à jour","6 ans (Android et sécurité)"],["Connecteur","USB-C"]]}'::jsonb
where id = 'galaxy-a56-5g';

-- ── 2. Modèles récents : texte de positionnement, caractéristiques à compléter ──
update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'La version accessible de la série Galaxy S, en neuf.',
  bio = 'La gamme FE (« Fan Edition ») reprend l’esprit de la série Galaxy S, son écran AMOLED et ses fonctions Galaxy AI, à un prix plus doux. Neuf, livré avec la garantie IT Soluce de 2 ans.'
where id = 'galaxy-s26-fe';

update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'Le smartphone pliable à clapet qui tient dans la poche.',
  bio = 'Le Galaxy Z Flip se replie en deux pour glisser dans n’importe quelle poche, et son écran extérieur affiche notifications, heure et aperçu photo sans l’ouvrir. Posé à moitié plié, il devient son propre trépied pour les selfies et les appels vidéo. Neuf, avec la garantie de 2 ans.'
where id = 'galaxy-z-flip8';

update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'Un Galaxy simple et fiable, au meilleur prix.',
  bio = 'La série Galaxy A1x est l’entrée de gamme Samsung : un grand écran pour les vidéos et les réseaux sociaux, une bonne autonomie et l’interface Samsung complète. Parfait comme premier smartphone ou pour un usage quotidien sans fioritures. Neuf, avec la garantie de 2 ans.'
where id in ('galaxy-a17-4g', 'galaxy-a17-5g', 'galaxy-a18-4g');

update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'L’essentiel du smartphone, à tout petit prix.',
  bio = 'Les Redmi A sont pensés pour aller à l’essentiel : appels, messages, réseaux sociaux et vidéos sur un grand écran, avec une interface simple à prendre en main. Une solution économique pour un premier téléphone ou un téléphone de secours. Neuf, avec la garantie de 2 ans.'
where id = 'redmi-a7-pro-4g';

update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'Un grand écran et une grosse autonomie pour un budget serré.',
  bio = 'Les Redmi de Xiaomi offrent un rapport équipement/prix difficile à battre : grand écran, batterie endurante et appareil photo correct pour le quotidien. Neuf, livré avec la garantie IT Soluce de 2 ans.'
where id in ('redmi-15c', 'redmi-17-4g', 'redmi-17-5g');

update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'Le milieu de gamme Xiaomi : bel écran et appareil photo soigné.',
  bio = 'La série Redmi Note est le best-seller de Xiaomi : un écran de qualité, un appareil photo à haute définition et une autonomie confortable, pour un prix raisonnable. Neuf, avec la garantie de 2 ans.'
where id = 'redmi-note-17-4g';

update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'Des performances de haut de gamme à prix contenu.',
  bio = 'Les Poco F misent tout sur la puissance : un processeur haut de gamme pour les jeux et les applications exigeantes, un écran fluide et une recharge rapide, à un prix nettement inférieur aux modèles phares. Neuf, avec la garantie de 2 ans.'
where id in ('poco-f8-ultra', 'poco-f9-pro');

update public.boutique_modeles set specs = '{}'::jsonb,
  pitch = 'Le smartphone photo phare de Xiaomi.',
  bio = 'La gamme Ultra est la vitrine de Xiaomi : un module photo haut de gamme, plusieurs focales pour cadrer de près comme de loin, un écran haut de gamme et des performances de premier ordre. Neuf, avec la garantie de 2 ans.'
where id = 'xiaomi-17-ultra';

-- ── 3. Coques : descriptions par type (sans marque) ──
update public.boutique_produits set
  description = 'Une coque transparente et souple qui protège sans cacher : le design et la couleur de votre smartphone restent visibles.' || chr(10) ||
                'Les bords légèrement surélevés protègent l’écran et l’appareil photo quand le téléphone est posé à plat.',
  carac = jsonb_build_object(
    'pf', jsonb_build_array('Transparente : la couleur du smartphone reste visible', 'Bords surélevés autour de l’écran et de l’appareil photo', 'Fine et légère, se glisse facilement en poche'),
    'sp', jsonb_build_array(jsonb_build_array('Matière', 'TPU souple'), jsonb_build_array('Finition', 'Transparente'), jsonb_build_array('Pour', pour), jsonb_build_array('Livraison', 'Sans boîte')))
where actif and categorie = 'coques' and nom = 'Coque de protection TPU';

update public.boutique_produits set
  description = 'Une coque transparente avec anneau magnétique MagSafe : elle protège votre iPhone et le laisse se fixer d’un geste sur un chargeur, un support voiture ou un porte-cartes MagSafe.' || chr(10) ||
                'Les bords surélevés protègent l’écran et l’appareil photo.',
  carac = jsonb_build_object(
    'pf', jsonb_build_array('Aimants MagSafe : charge sans fil et accessoires magnétiques', 'Transparente : la couleur de l’iPhone reste visible', 'Bords surélevés autour de l’écran et de l’appareil photo'),
    'sp', jsonb_build_array(jsonb_build_array('Matière', 'TPU souple'), jsonb_build_array('Finition', 'Transparente'), jsonb_build_array('MagSafe', 'Oui'), jsonb_build_array('Pour', pour), jsonb_build_array('Livraison', 'Sans boîte')))
where actif and categorie = 'coques' and nom = 'Coque de protection TPU MagSafe';

update public.boutique_produits set
  description = 'Une coque en silicone doux au toucher qui protège le dos, les bords et les coins de votre iPhone, avec une prise en main sûre.' || chr(10) ||
                'Ses aimants MagSafe la rendent compatible avec les chargeurs sans fil et les accessoires magnétiques.',
  carac = jsonb_build_object(
    'pf', jsonb_build_array('Silicone doux, prise en main sûre', 'Aimants MagSafe : charge sans fil et accessoires magnétiques', 'Protège le dos, les bords et les coins'),
    'sp', jsonb_build_array(jsonb_build_array('Matière', 'Silicone'), jsonb_build_array('Couleur', upper(left(split_part(nom, ' · ', 2), 1)) || substr(split_part(nom, ' · ', 2), 2)), jsonb_build_array('MagSafe', 'Oui'), jsonb_build_array('Pour', pour), jsonb_build_array('Livraison', 'Sans boîte')))
where actif and categorie = 'coques' and nom like 'Coque de protection silicone MagSafe · %';

update public.boutique_produits set
  description = 'Une coque en silicone doux au toucher qui donne une prise en main sûre et protège le dos, les bords et les coins de votre smartphone.' || chr(10) ||
                'Les découpes précises laissent un accès direct aux boutons, au port de charge et à l’appareil photo.',
  carac = jsonb_build_object(
    'pf', jsonb_build_array('Silicone doux, prise en main sûre', 'Protège le dos, les bords et les coins', 'Accès direct aux boutons et au port de charge'),
    'sp', jsonb_build_array(jsonb_build_array('Matière', 'Silicone'), jsonb_build_array('Couleur', upper(left(split_part(nom, ' · ', 2), 1)) || substr(split_part(nom, ' · ', 2), 2)), jsonb_build_array('Pour', pour), jsonb_build_array('Livraison', 'Sans boîte')))
where actif and categorie = 'coques' and nom like 'Coque de protection silicone · %';

-- ── 4. Montres : noms lisibles, textes de vente (variantes de grade regroupées sur une seule fiche) ──
update public.boutique_produits set nom = 'Galaxy Watch Ultra 47 mm 4G · blanc titane',
  description = 'La Galaxy Watch Ultra est la montre la plus robuste de Samsung : boîtier en titane, verre saphir et étanchéité pensée pour le sport et l’extérieur. Version 4G (LTE) : elle peut appeler et recevoir des notifications sans le téléphone à proximité.' || chr(10) ||
                'Fonctionne avec un smartphone Android ; non compatible iPhone. La 4G nécessite un abonnement eSIM compatible chez votre opérateur.'
where id in ('umo126479', 'umo166757');

update public.boutique_produits set nom = 'Galaxy Watch5 44 mm 4G · graphite',
  description = 'La Galaxy Watch5 suit votre activité, votre sommeil et votre fréquence cardiaque, et affiche vos notifications au poignet. Version 4G (LTE) : appels et notifications même sans le téléphone à proximité.' || chr(10) ||
                'Fonctionne avec un smartphone Android ; non compatible iPhone. La 4G nécessite un abonnement eSIM compatible chez votre opérateur.'
where id = 'umo175335';
