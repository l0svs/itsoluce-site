-- Coques COVERME : mise en vente automatique des coques Utopya connues et en stock.
--  * l'action « accessoires » de utopya-releve relit leur stock une fois par jour (15 coques par appel au plus,
--    dans la planification existante releve-utopya-accessoires : aucune connexion supplémentaire au compte) ;
--  * boutique_coques_auto() crée en boutique les coques en stock pas encore présentes ;
--  * le retrait est déjà dynamique : boutique_dispo() vaut 0 quand le stock Utopya tombe à 0,
--    et l'article réapparaît dès qu'il revient en stock. Prix imposé à 19,95 € par la base.
-- La marque COVERME n'est jamais affichée.
create or replace function public.boutique_coques_auto() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v_type text; v_col text; v_fr text; v_pour text; v_mq text;
begin
  for r in
    select c.* from utopya_catalogue c
    where c.rubrique like 'coques:%' and c.nom ~* '^coverme\y' and coalesce(c.stock, 0) > 0
      and split_part(c.rubrique, ':', 2) not in ('', '?')
      and not exists (select 1 from boutique_produits p where p.utopya_sku = c.sku)
  loop
    -- modèle lu dans le nom de l'article (la rubrique ne donne que la gamme)
    v_pour := trim(substring(r.nom from '(?i)((iPhone|Samsung Galaxy|Galaxy|Google Pixel|Pixel|Xiaomi|Redmi|Poco|OnePlus|Oppo|Motorola|Moto|Honor)[^()]*)'));
    v_pour := regexp_replace(v_pour, '\s+5G$', '');
    v_pour := regexp_replace(v_pour, '^Galaxy\M', 'Samsung Galaxy');
    v_pour := regexp_replace(v_pour, '^Pixel\M', 'Google Pixel');
    continue when coalesce(v_pour, '') = '';
    v_col  := nullif(trim(substring(r.nom from '\(([^()]*)\)\s*$')), '');
    -- type : ce qui suit « Coque » et précède le modèle
    v_type := nullif(trim(regexp_replace(substring(r.nom from '(?i)coque\s+(.*?)\s*(iPhone|Samsung|Galaxy|Google|Pixel|Xiaomi|Redmi|Poco|OnePlus|Oppo|Motorola|Moto|Nothing|Honor|Huawei)'), '\s+', ' ', 'g')), '');
    -- même écriture que les coques déjà en boutique : « silicone MagSafe », « TPU », « avec anneau », « pailletée »
    v_type := replace(replace(replace(lower(v_type), 'magsafe', 'MagSafe'), 'tpu', 'TPU'), 'anneaux', 'avec anneau');
    v_type := replace(v_type, 'stardust', 'pailletée');
    v_fr := case lower(coalesce(v_col, ''))
      when 'clear' then 'transparente' when 'transparent' then 'transparente' when 'black' then 'noir' when 'white' then 'blanc'
      when 'red' then 'rouge' when 'pink' then 'rose' when 'blue' then 'bleu' when 'navy' then 'bleu nuit' when 'dark blue' then 'bleu nuit'
      when 'green' then 'vert' when 'purple' then 'violet' when 'lavender' then 'lavande' when 'yellow' then 'jaune'
      when 'grey' then 'gris' when 'gray' then 'gris' when 'orange' then 'orange' when 'beige' then 'beige' else lower(v_col) end;
    v_mq := case when v_pour ~* '^iphone' then 'Apple' when v_pour ~* '^samsung' then 'Samsung' when v_pour ~* '^(google|pixel)' then 'Google'
      when v_pour ~* '^(xiaomi|redmi|poco)' then 'Xiaomi' else split_part(v_pour, ' ', 1) end;
    insert into boutique_produits (id, type, categorie, etat, nom, pour, prix, actif, image, marque, marque_txt, utopya_sku, prix_auto, ajout_auto, pho, compat, carac, ordre)
    values ('uq' || regexp_replace(r.sku, '[^A-Za-z0-9-]', '', 'g'), 'accessoire', 'coques', 'neuf',
      'Coque de protection' || coalesce(' ' || v_type, '') || case when v_fr is null or v_fr = 'transparente' and v_type ~* 'tpu' then '' else ' · ' || v_fr end,
      v_pour, 19.95, true, r.img, v_mq, v_mq, r.sku, true, now(), 'Photo d’illustration', '{}'::text[],
      jsonb_build_object('pf', jsonb_build_array('Protège le dos, les bords et les coins', 'Ajustée au millimètre pour ' || v_pour, 'Accès direct aux boutons et au port de charge'),
        'sp', jsonb_build_array(jsonb_build_array('Type', coalesce(upper(left(v_type, 1)) || substr(v_type, 2), 'Coque')), jsonb_build_array('Couleur', coalesce(initcap(v_fr), '—')), jsonb_build_array('Pour', v_pour), jsonb_build_array('Livraison', 'Sans boîte'))),
      1400 + n)
    on conflict (id) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.boutique_coques_auto() from public, anon, authenticated;

-- Planification (UTC) : aucune requête de plus vers Utopya.
-- La découverte automatique de nouvelles références n'est pas planifiée : la recherche et les filtres du site
-- Utopya répondent 403 aux robots, et parcourir les rubriques entières chargerait trop le compte.
select cron.unschedule(jobname) from cron.job where jobname in ('utopya-coques', 'utopya-coques-stock', 'boutique-coques-auto');
-- mise en vente des coques en stock, après les relevés du matin et du soir
select cron.schedule('boutique-coques-auto', '20 8,19 * * *', $c$ select public.boutique_coques_auto() $c$);
