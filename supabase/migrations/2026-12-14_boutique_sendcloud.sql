-- Sendcloud : point relais bpost, étiquette et suivi automatique.
alter table boutique_commandes
  add column if not exists point_id bigint,
  add column if not exists point_nom text,
  add column if not exists point_adresse text,
  add column if not exists sendcloud_colis bigint,
  add column if not exists suivi_url text,
  add column if not exists etiquette_le timestamptz;
alter table boutique_commandes drop constraint if exists boutique_commandes_livraison_check;
alter table boutique_commandes add constraint boutique_commandes_livraison_check check (livraison = any (array['dom','pt','main','place']));
alter table boutique_commandes drop constraint if exists boutique_commandes_point_check;
alter table boutique_commandes add constraint boutique_commandes_point_check check (livraison <> 'pt' or point_id is not null);

insert into settings(cle,valeur) values ('livraison_point_smartphone','4.95'),('livraison_point_accessoires','6.95')
on conflict (cle) do nothing;

create or replace function public.boutique_parametres()
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'livraison_domicile', coalesce((select nullif(trim(valeur), '')::numeric from settings where cle = 'livraison_prix_smartphone'), 5.95),
    'livraison_accessoires', coalesce((select nullif(trim(valeur), '')::numeric from settings where cle = 'livraison_prix_accessoires'), 7.95),
    'livraison_point', coalesce((select nullif(trim(valeur), '')::numeric from settings where cle = 'livraison_point_smartphone'), 4.95),
    'livraison_point_accessoires', coalesce((select nullif(trim(valeur), '')::numeric from settings where cle = 'livraison_point_accessoires'), 6.95),
    'livraison_gratuite_des', coalesce((select nullif(trim(valeur), '')::numeric from settings where cle = 'livraison_gratuite_seuil'), 50),
    'remise_main', coalesce((select prix from services where nom = 'Transfert de données' and actif and supprime_le is null limit 1), 85),
    'protection', coalesce((select nullif(trim(valeur), '')::numeric from settings where cle = 'protection_prix'), 19.95),
    'cgv_version', '2026-12-14',
    'delai', 'Expédié sous 2 à 3 jours ouvrables');
$function$;

create or replace function public.boutique_creer_commande(p jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  par jsonb := boutique_parametres();
  l jsonb; pr boutique_produits; m boutique_modeles; q int; dispo int;
  lignes jsonb := '[]'::jsonb; st numeric := 0; port numeric; tel boolean := false; prot boolean := false;
  liv text := p->>'livraison'; cmd boutique_commandes; email text := lower(trim(coalesce(p->>'email', '')));
  detail text; deja text[] := '{}'; grat boolean;
begin
  perform pg_advisory_xact_lock(hashtext('boutique_commande'));
  if jsonb_typeof(p->'lignes') <> 'array' or jsonb_array_length(p->'lignes') = 0 then raise exception 'Panier vide.'; end if;
  if jsonb_array_length(p->'lignes') > 20 then raise exception 'Panier trop grand.'; end if;
  for l in select * from jsonb_array_elements(p->'lignes') loop
    select * into pr from boutique_produits where id = l->>'id' and actif;
    if not found then raise exception 'Un produit du panier n''est plus disponible. Rechargez la page.'; end if;
    if pr.id = any(deja) then raise exception 'Panier invalide.'; end if;
    deja := deja || pr.id;
    q := coalesce((l->>'q')::int, 0);
    dispo := boutique_dispo(pr.id);
    if q < 1 then raise exception 'Quantité invalide.'; end if;
    if q > dispo then
      raise exception '%', case when dispo = 0 then pr.nom || ' n''est plus disponible.' else 'Il ne reste que ' || dispo || ' pièce(s) pour ' || pr.nom || '.' end;
    end if;
    if pr.type = 'telephone' then
      tel := true;
      detail := concat_ws(' · ', pr.capacite_go || ' Go', case when pr.etat = 'reco' then 'Très bon état' else 'Neuf' end, pr.couleur);
    else
      detail := pr.pour;
    end if;
    lignes := lignes || jsonb_build_object('pid', pr.id, 'type', 'produit', 'nom', pr.nom, 'detail', detail, 'prix', pr.prix,
      'q', q, 'image', pr.image, 'etat', pr.etat, 'tel', pr.type = 'telephone', 'utopya_sku', pr.utopya_sku, 'foneday_id', pr.foneday_id);
    st := st + pr.prix * q;
    if pr.type = 'telephone' then
      lignes := lignes || jsonb_build_object('pid', pr.id, 'type', 'inclus', 'nom', 'Câble USB-C', 'detail', 'Fourni dans la boîte du smartphone', 'prix', 0, 'q', q);
      if coalesce((l->>'prot')::boolean, false) then
        select * into m from boutique_modeles where id = pr.modele_id;
        prot := true;
        lignes := lignes || jsonb_build_object('pid', pr.id, 'type', 'protection', 'nom', 'Protection d''écran hydrogel posée',
          'detail', coalesce(m.nom, pr.nom), 'prix', (par->>'protection')::numeric, 'q', q);
        st := st + (par->>'protection')::numeric * q;
      end if;
    end if;
  end loop;
  grat := (par->>'livraison_gratuite_des')::numeric > 0 and st >= (par->>'livraison_gratuite_des')::numeric;
  if liv = 'dom' then port := case when grat then 0 when tel then (par->>'livraison_domicile')::numeric else (par->>'livraison_accessoires')::numeric end;
  elsif liv = 'pt' then
    if coalesce(p->>'point_id', '') !~ '^[0-9]{1,15}$' or coalesce(trim(p->>'point_nom'), '') = '' then raise exception 'Choisissez un point relais bpost.'; end if;
    port := case when grat then 0 when tel then (par->>'livraison_point')::numeric else (par->>'livraison_point_accessoires')::numeric end;
  elsif liv = 'main' and tel then port := (par->>'remise_main')::numeric;
  else raise exception 'Mode de livraison invalide.'; end if;
  if coalesce((p->>'cgv')::boolean, false) is not true then raise exception 'Merci d''accepter les conditions générales de vente.'; end if;
  if (prot or liv = 'main') and coalesce((p->>'consentement')::boolean, false) is not true then
    raise exception 'Merci de cocher la case de demande d''exécution du service.'; end if;
  if coalesce(trim(p->>'prenom'), '') = '' or coalesce(trim(p->>'nom'), '') = '' then raise exception 'Indiquez votre prénom et votre nom.'; end if;
  if email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Adresse e-mail invalide.'; end if;
  if length(regexp_replace(coalesce(p->>'telephone', ''), '\D', '', 'g')) < 9 then raise exception 'Numéro de téléphone invalide.'; end if;
  if length(trim(coalesce(p->>'rue', ''))) < 3 or coalesce(p->>'cp', '') !~ '^[1-9][0-9]{3}$' or length(trim(coalesce(p->>'ville', ''))) < 2 then
    raise exception 'Indiquez l''adresse complète : rue et numéro, code postal (4 chiffres) et commune.'; end if;

  insert into boutique_commandes (user_id, prenom, nom, email, telephone, rue, cp, ville, livraison, port, sous_total, total,
    lignes, cgv_version, consentement_service_le, creer_compte, point_id, point_nom, point_adresse)
  values (nullif(p->>'user_id', '')::uuid, left(trim(p->>'prenom'), 60), left(trim(p->>'nom'), 60), left(email, 160),
    left(trim(p->>'telephone'), 30), left(trim(p->>'rue'), 120), p->>'cp', left(trim(p->>'ville'), 60), liv, port, st, st + port,
    lignes, par->>'cgv_version', case when prot or liv = 'main' then now() end, coalesce((p->>'creer_compte')::boolean, false),
    case when liv = 'pt' then (p->>'point_id')::bigint end, case when liv = 'pt' then left(trim(p->>'point_nom'), 120) end,
    case when liv = 'pt' then left(trim(p->>'point_adresse'), 200) end)
  returning * into cmd;
  return to_jsonb(cmd);
end $function$;
