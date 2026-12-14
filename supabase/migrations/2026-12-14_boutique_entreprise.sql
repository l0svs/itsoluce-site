-- Boutique : achat par une entreprise (nom de l'entreprise + n° de TVA).
-- La commande garde la société et le n° de TVA ; à la finalisation, la fiche client
-- passe en « entreprise » et la facture porte client_societe / client_tva,
-- ce qui permet l'envoi automatique via Peppol (fonction boutique → fonction peppol).

alter table public.boutique_commandes add column if not exists societe text;
alter table public.boutique_commandes add column if not exists tva text;

CREATE OR REPLACE FUNCTION public.boutique_creer_commande(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  par jsonb := boutique_parametres();
  l jsonb; pr boutique_produits; m boutique_modeles; q int; dispo int;
  lignes jsonb := '[]'::jsonb; st numeric := 0; port numeric; tel boolean := false; prot boolean := false;
  liv text := p->>'livraison'; cmd boutique_commandes; email text := lower(trim(coalesce(p->>'email', '')));
  detail text; deja text[] := '{}'; grat boolean;
  soc text := nullif(left(trim(coalesce(p->>'societe', '')), 120), '');
  tva text := nullif(upper(regexp_replace(coalesce(p->>'tva', ''), '[^A-Za-z0-9]', '', 'g')), '');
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
  -- Entreprise : nom et n° de TVA vont ensemble.
  if (soc is null) <> (tva is null) then raise exception 'Indiquez le nom de l''entreprise et son numéro de TVA.'; end if;
  if tva is not null and (tva !~ '^[A-Z]{2}[0-9A-Z]{8,12}$' or (tva like 'BE%' and tva !~ '^BE[01][0-9]{9}$')) then
    raise exception 'Indiquez un numéro de TVA valide (ex. : BE0123.456.789).'; end if;

  insert into boutique_commandes (user_id, prenom, nom, email, telephone, rue, cp, ville, livraison, port, sous_total, total,
    lignes, cgv_version, consentement_service_le, creer_compte, point_id, point_nom, point_adresse, societe, tva)
  values (nullif(p->>'user_id', '')::uuid, left(trim(p->>'prenom'), 60), left(trim(p->>'nom'), 60), left(email, 160),
    left(trim(p->>'telephone'), 30), left(trim(p->>'rue'), 120), p->>'cp', left(trim(p->>'ville'), 60), liv, port, st, st + port,
    lignes, par->>'cgv_version', case when prot or liv = 'main' then now() end, coalesce((p->>'creer_compte')::boolean, false),
    case when liv = 'pt' then (p->>'point_id')::bigint end, case when liv = 'pt' then left(trim(p->>'point_nom'), 120) end,
    case when liv = 'pt' then left(trim(p->>'point_adresse'), 200) end, soc, tva)
  returning * into cmd;
  return to_jsonb(cmd);
end $function$;

CREATE OR REPLACE FUNCTION public.boutique_finaliser(p_commande uuid, p_payment text, p_montant numeric, p_methode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cmd boutique_commandes; cid bigint; fac factures; auj date := (now() at time zone 'Europe/Brussels')::date;
  lf jsonb := '[]'::jsonb; l jsonb; adr text; v_nom text; desc_ text; v_soc text; v_tva text;
begin
  select * into cmd from boutique_commandes where id = p_commande for update;
  if not found then raise exception 'Commande introuvable.'; end if;
  if cmd.statut not in ('cree','echouee') then
    return jsonb_build_object('deja', true, 'facture_id', cmd.facture_id, 'client_id', cmd.client_id, 'numero', cmd.numero);
  end if;
  if cmd.mollie_payment_id is distinct from p_payment then raise exception 'Paiement inattendu pour cette commande.'; end if;
  if round(p_montant, 2) <> round(cmd.total, 2) then raise exception 'Montant payé différent du total de la commande.'; end if;

  adr := cmd.rue || ', ' || cmd.cp || ' ' || cmd.ville;
  v_nom := trim(cmd.prenom || ' ' || cmd.nom);
  v_soc := nullif(trim(coalesce(cmd.societe, '')), '');
  v_tva := nullif(trim(coalesce(cmd.tva, '')), '');
  select c.id into cid from clients c
   where lower(trim(c.email)) = lower(trim(cmd.email)) and c.supprime_le is null order by c.id limit 1;
  if cid is null then
    insert into clients (nom, email, telephone, adresse, type, origine, societe, tva)
    values (v_nom, lower(trim(cmd.email)), trim(cmd.telephone), adr,
            case when v_soc is not null then 'entreprise' else 'particulier' end, 'boutique', v_soc, v_tva)
    returning id into cid;
  else
    update clients c set telephone = coalesce(nullif(trim(c.telephone), ''), trim(cmd.telephone)),
                         adresse = coalesce(nullif(trim(c.adresse), ''), adr),
                         societe = coalesce(nullif(trim(c.societe), ''), v_soc),
                         tva     = coalesce(nullif(trim(c.tva), ''), v_tva),
                         type    = case when v_soc is not null then 'entreprise' else c.type end,
                         updated_at = now()
     where c.id = cid;
  end if;

  for l in select * from jsonb_array_elements(cmd.lignes) loop
    if l->>'type' = 'inclus' then continue; end if;
    desc_ := case
      when l->>'type' = 'protection' then 'Protection d''écran hydrogel posée — ' || (l->>'detail')
      when (l->>'tel')::boolean and l->>'etat' = 'reco' then (l->>'nom') || ' ' || (l->>'detail') || ' — smartphone reconditionné (bien d''occasion), câble USB-C fourni'
      when (l->>'tel')::boolean then (l->>'nom') || ' ' || (l->>'detail') || ' — smartphone neuf, câble USB-C fourni'
      else (l->>'nom') || ' — ' || coalesce(l->>'detail', '') end;
    lf := lf || jsonb_build_object('description', desc_, 'quantite', (l->>'q')::int, 'prix_unitaire', (l->>'prix')::numeric,
      'total', (l->>'prix')::numeric * (l->>'q')::int, 'stock_id', '');
  end loop;
  lf := lf || jsonb_build_object('description', case when cmd.livraison = 'main'
      then 'Remise en main propre et transfert de données' else 'Livraison via bpost' end,
    'quantite', 1, 'prix_unitaire', cmd.port, 'total', cmd.port, 'stock_id', '');

  insert into factures (client_id, client_nom, client_email, client_telephone, client_adresse, client_societe, client_tva,
                        date_emission, date_echeance,
                        statut, lignes, total, remise, acompte, acompte_type, stock_decremente, date_paiement, mode_paiement, notes)
  values (cid, v_nom, lower(trim(cmd.email)), trim(cmd.telephone), adr, v_soc, v_tva, auj, auj, 'payee', lf, cmd.total, 0, 0, 'euro', true,
          auj, 'en_ligne', 'Boutique en ligne · commande ' || cmd.numero)
  returning * into fac;

  update boutique_commandes set statut = 'payee', paye_le = now(), methode = p_methode, client_id = cid,
         facture_id = fac.id, erreur = null, updated_at = now() where id = cmd.id;

  if cmd.user_id is not null and not exists (select 1 from clients_comptes where user_id = cmd.user_id)
     and not exists (select 1 from clients_comptes where client_id = cid)
     and exists (select 1 from auth.users u where u.id = cmd.user_id and lower(u.email) = lower(cmd.email) and u.email_confirmed_at is not null) then
    insert into clients_comptes (user_id, client_id) values (cmd.user_id, cid);
  end if;
  return jsonb_build_object('facture_id', fac.id, 'facture', fac.numero, 'client_id', cid, 'numero', cmd.numero);
end $function$;
