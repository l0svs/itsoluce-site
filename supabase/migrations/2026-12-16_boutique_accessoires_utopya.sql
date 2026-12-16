-- Boutique : câbles et chargeurs achetés chez Utopya (commande groupée avec les appareils).
-- Prix et stock relus par utopya-releve (action « accessoires ») dans utopya_catalogue.
create table if not exists public.utopya_catalogue (
  sku text primary key, nom text not null, marque text, prix numeric(10,2), img text, url text,
  rubrique text, stock smallint, vu_le timestamptz default now());
alter table public.utopya_catalogue enable row level security;
drop policy if exists utopya_catalogue_lire on public.utopya_catalogue;
create policy utopya_catalogue_lire on public.utopya_catalogue for select to authenticated using (public.a_acces(array['boutique','stock']));

create or replace function public.boutique_dispo(p_id text)
 returns integer language plpgsql stable security definer set search_path to 'public' as $function$
declare p boutique_produits; u utopya_offres; a utopya_catalogue; reserve int; base int;
begin
  select * into p from boutique_produits where id = p_id;
  if not found or not p.actif then return 0; end if;
  if p.type = 'accessoire' then
    if p.utopya_sku is not null then
      select * into a from utopya_catalogue where sku = p.utopya_sku;
      -- Relevé de moins de 4 jours, et prix de vente couvrant l'achat et le port fournisseur (6,95 € HT).
      if not found or a.vu_le < now() - interval '4 days' or coalesce(a.stock, 0) <= 0 then return 0; end if;
      if p.prix < (a.prix + 6.95) * 1.21 + 2 then return 0; end if;
      return least(a.stock, 9);
    end if;
    if p.foneday_id is not null then
      return case when coalesce((select instock from foneday_produits where id = p.foneday_id), false) then 9 else 0 end;
    end if;
    return greatest(0, least(coalesce(p.stock_manuel, 0), 9));
  end if;
  if p.utopya_sku is null then base := coalesce(p.stock_manuel, 0);
  else
    select * into u from utopya_offres where sku = p.utopya_sku;
    if not found or not u.actif or u.stock is null then return 0; end if;
    if p.prix - u.prix < greatest(40, round(u.prix * 0.08, 2)) then return 0; end if;
    base := u.stock;
  end if;
  select coalesce(sum((l->>'q')::int), 0) into reserve
    from boutique_commandes c, jsonb_array_elements(c.lignes) l
   where l->>'pid' = p.id and l->>'type' = 'produit'
     and ((c.statut not in ('cree','echouee','annulee') and (u.stock_le is null or coalesce(c.paye_le, c.created_at) > u.stock_le))
       or (c.statut = 'cree' and c.created_at > now() - interval '1 hour'));
  return greatest(0, base - reserve);
end $function$;

-- Les accessoires Utopya ne sont pas dans utopya_offres (appareils) : la référence devient libre.
alter table public.boutique_produits drop constraint if exists boutique_produits_utopya_sku_fkey;

-- Nouveaux articles (masqués jusqu'à la validation) (prix TTC = achat HT + port Utopya, TVA 21 %, + marge d'au moins 5 €).
insert into public.boutique_produits (id, type, categorie, etat, nom, marque_txt, pour, description, prix, image, utopya_sku, compat, ordre, actif, pho) values
 ('ucb404224','accessoire','cables','neuf','Câble USB-C vers Lightning 1 m · blanc','Apple','iPhone avec port Lightning (iPhone 5 à iPhone 14)','Câble Apple d’origine, livré sans boîte.
Compatible charge rapide avec un chargeur USB-C.',18.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/404224.jpeg','404224','{}',1150,false,'Photo de l’article'),
 ('ucb116055','accessoire','cables','neuf','Câble USB-C vers USB-C 60 W 1 m · blanc','Apple','iPhone 15 et suivants, iPad et Mac USB-C','Câble Apple d’origine tressé, livré sans boîte.
Charge jusqu’à 60 W.',18.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/116055.jpg','116055','{}',1151,false,'Photo de l’article'),
 ('ucb121506','accessoire','cables','neuf','Câble USB-C vers USB-C 240 W 2 m · blanc','Apple','iPhone 15 et suivants, iPad et Mac USB-C','Câble Apple d’origine tressé, livré sans boîte.
Charge jusqu’à 240 W.',24.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/121506.jpg','121506','{}',1152,false,'Photo de l’article'),
 ('ucb103211','accessoire','cables','neuf','Câble de charge magnétique Apple Watch 1 m','Apple','Toutes les Apple Watch','Câble Apple d’origine, livré sans boîte.
Compatible charge rapide sur les modèles récents.',26.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/103211.jpg','103211','{}',1153,false,'Photo de l’article'),
 ('ucbDA705BBEGWW','accessoire','cables','neuf','Câble USB-C vers USB-C 25 W 1 m · noir','Samsung','Galaxy et smartphones USB-C','Câble Samsung d’origine.
Charge rapide jusqu’à 25 W.',20.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/DA705BBEGWW.jpeg','DA705BBEGWW','{}',1154,false,'Photo de l’article'),
 ('ucbPP5211','accessoire','cables','neuf','Câble USB-C vers USB-C 25 W 1 m · blanc','Samsung','Galaxy et smartphones USB-C','Câble Samsung d’origine.
Charge rapide jusqu’à 25 W.',20.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/PP5211.jpeg','PP5211','{}',1155,false,'Photo de l’article'),
 ('ucbEPDX510JBEGEU','accessoire','cables','neuf','Câble USB-C vers USB-C 45 W 1,8 m · noir','Samsung','Galaxy et smartphones USB-C','Câble Samsung d’origine.
Super charge rapide jusqu’à 45 W.',23.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/EPDX510JBEGEU.jpeg','EPDX510JBEGEU','{}',1156,false,'Photo de l’article'),
 ('ucbEPDX510JWEGEU','accessoire','cables','neuf','Câble USB-C vers USB-C 45 W 1,8 m · blanc','Samsung','Galaxy et smartphones USB-C','Câble Samsung d’origine.
Super charge rapide jusqu’à 45 W.',23.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/EPDX510JWEGEU.jpeg','EPDX510JWEGEU','{}',1157,false,'Photo de l’article'),
 ('uch110707','accessoire','chargeurs','neuf','Chargeur secteur USB-C 20 W · blanc','Apple','iPhone, iPad et smartphones USB-C','Chargeur Apple d’origine, livré sans boîte.
Charge rapide de l’iPhone.',23.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/110707.jpg','110707','{}',1140,false,'Photo de l’article'),
 ('uch470557','accessoire','chargeurs','neuf','Chargeur secteur USB-C 25 W · noir','Samsung','Galaxy et smartphones USB-C','Chargeur Samsung d’origine.
Charge rapide jusqu’à 25 W.',21.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/470557.jpg','470557','{}',1141,false,'Photo de l’article'),
 ('uch160836','accessoire','chargeurs','neuf','Chargeur secteur USB-C 25 W · blanc','Samsung','Galaxy et smartphones USB-C','Chargeur Samsung d’origine.
Charge rapide jusqu’à 25 W.',21.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/160836.jpg','160836','{}',1142,false,'Photo de l’article'),
 ('uch112944','accessoire','chargeurs','neuf','Chargeur 25 W + câble USB-C · noir','Samsung','Galaxy et smartphones USB-C','Chargeur Samsung d’origine avec son câble USB-C.
Charge rapide jusqu’à 25 W.',27.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/112944.jpg','112944','{}',1143,false,'Photo de l’article'),
 ('uch811672','accessoire','chargeurs','neuf','Chargeur 25 W + câble USB-C · blanc','Samsung','Galaxy et smartphones USB-C','Chargeur Samsung d’origine avec son câble USB-C.
Charge rapide jusqu’à 25 W.',27.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/811672.jpg','811672','{}',1144,false,'Photo de l’article'),
 ('uch126365','accessoire','chargeurs','neuf','Chargeur secteur USB-C 45 W · blanc','Samsung','Galaxy et smartphones USB-C','Chargeur Samsung d’origine.
Super charge rapide jusqu’à 45 W.',27.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/126365.jpg','126365','{}',1145,false,'Photo de l’article')
on conflict (id) do nothing;

-- Coques COVERME (Utopya) et mise en vente ; retrait de tous les accessoires NovaNL / Foneday.
insert into boutique_produits(id,type,categorie,etat,nom,marque_txt,pour,description,prix,image,utopya_sku,ordre,actif,pho,marque) values
('uq368854','accessoire','coques','neuf','Coque de protection silicone · noir','COVERME','Samsung Galaxy A55','Coque en silicone doux au toucher : elle protège le dos, les bords et les coins des chocs et des rayures du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/368854.jpg','368854',1200,true,'Photo de l’article','Samsung'),
('uq326612','accessoire','coques','neuf','Coque de protection silicone · rose','COVERME','Samsung Galaxy A55','Coque en silicone doux au toucher : elle protège le dos, les bords et les coins des chocs et des rayures du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/326612.jpg','326612',1201,true,'Photo de l’article','Samsung'),
('uq332030','accessoire','coques','neuf','Coque de protection silicone · rouge','COVERME','Samsung Galaxy A55','Coque en silicone doux au toucher : elle protège le dos, les bords et les coins des chocs et des rayures du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/332030.jpg','332030',1202,true,'Photo de l’article','Samsung'),
('uq543786','accessoire','coques','neuf','Coque de protection silicone · vert','COVERME','Samsung Galaxy A55','Coque en silicone doux au toucher : elle protège le dos, les bords et les coins des chocs et des rayures du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/543786.jpg','543786',1203,true,'Photo de l’article','Samsung'),
('uq260730','accessoire','coques','neuf','Coque de protection silicone MagSafe · rose','COVERME','iPhone 16','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/260730.jpg','260730',1204,true,'Photo de l’article','Apple'),
('uq877928','accessoire','coques','neuf','Coque de protection silicone MagSafe · rouge','COVERME','iPhone 16','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/877928.jpg','877928',1205,true,'Photo de l’article','Apple'),
('uq381696','accessoire','coques','neuf','Coque de protection silicone MagSafe · bleu nuit','COVERME','iPhone 16 Plus','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/381696.jpg','381696',1206,true,'Photo de l’article','Apple'),
('uq646280','accessoire','coques','neuf','Coque de protection silicone MagSafe · rose','COVERME','iPhone 16 Plus','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/646280.jpg','646280',1207,true,'Photo de l’article','Apple'),
('uq550885','accessoire','coques','neuf','Coque de protection silicone MagSafe · vert','COVERME','iPhone 16 Plus','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/550885.jpg','550885',1208,true,'Photo de l’article','Apple'),
('uq493886','accessoire','coques','neuf','Coque de protection silicone MagSafe · bleu nuit','COVERME','iPhone 16 Pro','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/493886.jpg','493886',1209,true,'Photo de l’article','Apple'),
('uq819499','accessoire','coques','neuf','Coque de protection silicone MagSafe · rose','COVERME','iPhone 16 Pro','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/819499.jpg','819499',1210,true,'Photo de l’article','Apple'),
('uq279776','accessoire','coques','neuf','Coque de protection silicone MagSafe · rouge','COVERME','iPhone 16 Pro','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/279776.jpg','279776',1211,true,'Photo de l’article','Apple'),
('uq121766','accessoire','coques','neuf','Coque de protection silicone MagSafe · vert','COVERME','iPhone 16 Pro','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/121766.jpg','121766',1212,true,'Photo de l’article','Apple'),
('uq389700','accessoire','coques','neuf','Coque de protection silicone MagSafe · bleu nuit','COVERME','iPhone 16 Pro Max','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/389700.jpg','389700',1213,true,'Photo de l’article','Apple'),
('uq253254','accessoire','coques','neuf','Coque de protection silicone MagSafe · rose','COVERME','iPhone 16 Pro Max','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/253254.jpg','253254',1214,true,'Photo de l’article','Apple'),
('uq289619','accessoire','coques','neuf','Coque de protection silicone MagSafe · rouge','COVERME','iPhone 16 Pro Max','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/289619.jpg','289619',1215,true,'Photo de l’article','Apple'),
('uq291468','accessoire','coques','neuf','Coque de protection silicone MagSafe · vert','COVERME','iPhone 16 Pro Max','Coque en silicone doux au toucher, avec aimants MagSafe : elle protège le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/291468.jpg','291468',1216,true,'Photo de l’article','Apple'),
('uq755688','accessoire','coques','neuf','Coque de protection TPU','COVERME','Samsung Galaxy A55','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/755688.jpg','755688',1217,true,'Photo de l’article','Samsung'),
('uq111243','accessoire','coques','neuf','Coque de protection TPU','COVERME','Google Pixel 11 Pro XL','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/111243.jpg','111243',1218,true,'Photo de l’article','Google'),
('uqPXL8-TPUCL','accessoire','coques','neuf','Coque de protection TPU','COVERME','Google Pixel 8','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/PXL8-TPUCL.jpg','PXL8-TPUCL',1219,true,'Photo de l’article','Google'),
('uqPXL8P-TPUCL','accessoire','coques','neuf','Coque de protection TPU','COVERME','Google Pixel 8 Pro','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/PXL8P-TPUCL.jpg','PXL8P-TPUCL',1220,true,'Photo de l’article','Google'),
('uqPXL9-TPUCL','accessoire','coques','neuf','Coque de protection TPU','COVERME','Google Pixel 9','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/PXL9-TPUCL.jpg','PXL9-TPUCL',1221,true,'Photo de l’article','Google'),
('uqPXL9P-TPUCL','accessoire','coques','neuf','Coque de protection TPU','COVERME','Google Pixel 9 Pro','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/PXL9P-TPUCL.jpg','PXL9P-TPUCL',1222,true,'Photo de l’article','Google'),
('uq301359','accessoire','coques','neuf','Coque de protection TPU','COVERME','iPhone 16','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/301359.jpg','301359',1223,true,'Photo de l’article','Apple'),
('uq620074','accessoire','coques','neuf','Coque de protection TPU','COVERME','iPhone 16 Plus','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/620074.jpg','620074',1224,true,'Photo de l’article','Apple'),
('uq395589','accessoire','coques','neuf','Coque de protection TPU','COVERME','iPhone 16 Pro','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/395589.jpg','395589',1225,true,'Photo de l’article','Apple'),
('uq287005','accessoire','coques','neuf','Coque de protection TPU','COVERME','iPhone 16 Pro Max','Coque souple en TPU : elle laisse voir le smartphone et protège le dos, les bords et les coins des chocs du quotidien.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/287005.jpg','287005',1226,true,'Photo de l’article','Apple'),
('uq987344','accessoire','coques','neuf','Coque de protection TPU MagSafe','COVERME','iPhone 16','Coque souple en TPU avec aimants MagSafe : elle laisse voir le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/987344.jpg','987344',1227,true,'Photo de l’article','Apple'),
('uq775609','accessoire','coques','neuf','Coque de protection TPU MagSafe','COVERME','iPhone 16 Plus','Coque souple en TPU avec aimants MagSafe : elle laisse voir le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/775609.jpg','775609',1228,true,'Photo de l’article','Apple'),
('uq451187','accessoire','coques','neuf','Coque de protection TPU MagSafe','COVERME','iPhone 16 Pro','Coque souple en TPU avec aimants MagSafe : elle laisse voir le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/451187.jpg','451187',1229,true,'Photo de l’article','Apple'),
('uq890573','accessoire','coques','neuf','Coque de protection TPU MagSafe','COVERME','iPhone 16 Pro Max','Coque souple en TPU avec aimants MagSafe : elle laisse voir le smartphone et reste compatible avec les chargeurs et accessoires MagSafe.
Livrée sans boîte.',19.95,'https://esltsiutcjcwdbhkkvms.supabase.co/storage/v1/object/public/boutique/uto/890573.jpg','890573',1230,true,'Photo de l’article','Apple')
on conflict (id) do nothing;
update boutique_produits set actif=true where id like 'ucb%' or id like 'uch%';
update boutique_produits set actif=false where type='accessoire' and (foneday_id is not null or marque_txt='NovaNL' or id='cb18560');
update boutique_modeles m set chargeur = case when m.marque='Apple' then 'uch110707' else 'uch470557' end;
update boutique_modeles m set coque = (select p.id from boutique_produits p where p.actif and p.categorie='coques' and lower(p.pour)=lower(m.marque||' '||m.nom) or (p.actif and p.categorie='coques' and lower(p.pour)=lower(m.nom)) order by p.nom limit 1);
update public.boutique_produits set pho='Photo d’illustration' where id in ('uq326612','uq332030','uq543786');
