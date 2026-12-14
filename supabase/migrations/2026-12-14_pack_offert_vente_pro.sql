-- Pack offert depuis l'ERP : pack actif tout de suite, facture payée à 0 € (remise de 100 %).
create or replace function public.offrir_pack(p_client_id bigint, p_formule text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c clients; f pack_formules; pk bigint; fac factures;
  auj date := (now() at time zone 'Europe/Brussels')::date;
begin
  if not peut_ecrire(array['factures']) then raise exception 'Droits insuffisants (Factures).'; end if;
  select * into c from clients where id = p_client_id and supprime_le is null;
  if not found then raise exception 'Client introuvable.'; end if;
  if coalesce(trim(c.email),'') = '' then raise exception 'Ajoute une adresse e-mail au client : elle sert à lui envoyer la facture et l''accès à son espace.'; end if;
  if exists (select 1 from packs where client_id = c.id and statut in ('en_attente','actif')) then
    raise exception 'Ce client a déjà un pack en cours.';
  end if;
  select * into f from pack_formules where code = p_formule and actif;
  if not found then raise exception 'Formule de pack inconnue.'; end if;
  if coalesce(trim(c.adresse), '') = '' and (coalesce(trim(c.societe), '') <> '' or coalesce(trim(c.tva), '') <> '') then
    raise exception 'Adresse du client professionnel manquante : elle est obligatoire sur la facture.';
  end if;

  insert into packs (client_id, formule, nom, mois, interventions_total, hydrogels_total, prix, origine, par_mois)
  values (c.id, f.code, f.nom, f.mois, f.interventions, f.hydrogels, 0, 'erp', f.par_mois)
  returning id into pk;

  insert into factures (client_id, client_nom, client_email, client_telephone, client_adresse,
                        client_societe, client_tva, date_emission, date_echeance, statut,
                        lignes, total, remise, remise_pct, acompte, acompte_type, stock_decremente,
                        date_paiement, mode_paiement, notes)
  values (c.id, c.nom, nullif(trim(c.email), ''), nullif(trim(c.telephone), ''), nullif(trim(c.adresse), ''),
          nullif(trim(c.societe), ''), nullif(trim(c.tva), ''), auj, auj, 'payee',
          jsonb_build_array(jsonb_build_object('description', 'Pack ' || f.nom || ' — Assistance et conseil informatique',
                            'quantite', 1, 'prix_unitaire', f.prix, 'total', f.prix, 'stock_id', '')),
          0, f.prix, 100, 0, 'euro', true, auj, null, 'Pack offert')
  returning * into fac;

  update packs set facture_id = fac.id where id = pk;
  perform pack_activer(pk);
  return jsonb_build_object('pack_id', pk, 'facture_id', fac.id, 'numero', fac.numero);
end $$;
revoke all on function public.offrir_pack(bigint, text) from public, anon;
grant execute on function public.offrir_pack(bigint, text) to authenticated;

-- Vente sur place : client professionnel (société + n° de TVA) repris sur la commande et la facture.
create or replace function public.boutique_vente_place(p jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
#variable_conflict use_variable
declare
  l jsonb; pr boutique_produits; q int; dispo int; prix numeric; detail text; deja text[] := '{}';
  lignes jsonb := '[]'::jsonb; lf jsonb := '[]'::jsonb; st numeric := 0;
  cid bigint := nullif(p->>'client_id','')::bigint; c clients; cmd boutique_commandes; fac factures;
  mode text := p->>'mode'; email text; v_nom text; tel text; adr text; desc_ text;
  soc text := nullif(left(trim(coalesce(p->>'societe','')),120),'');
  tva text := nullif(upper(regexp_replace(coalesce(p->>'tva',''),'[^A-Za-z0-9]','','g')),'');
  auj date := (now() at time zone 'Europe/Brussels')::date;
begin
  perform pg_advisory_xact_lock(hashtext('boutique_commande'));
  if mode is null or mode not in ('especes','carte','virement','mixte') then raise exception 'Choisis le mode de paiement.'; end if;
  if jsonb_typeof(p->'lignes') <> 'array' or jsonb_array_length(p->'lignes') = 0 then raise exception 'Ajoute au moins un produit.'; end if;
  if jsonb_array_length(p->'lignes') > 30 then raise exception 'Trop de lignes.'; end if;
  if tva ~ '^[01][0-9]{9}$' then tva := 'BE' || tva; end if;
  if (soc is null) <> (tva is null) then raise exception 'Client professionnel : indique le nom de la société et son n° de TVA.'; end if;
  if tva is not null and (tva !~ '^[A-Z]{2}[0-9A-Z]{8,12}$' or (tva like 'BE%' and tva !~ '^BE[01][0-9]{9}$')) then
    raise exception 'Numéro de TVA invalide (ex. : BE0123.456.789).';
  end if;

  -- Client
  if cid is not null then
    select * into c from clients where id = cid and supprime_le is null;
    if not found then raise exception 'Client introuvable.'; end if;
    email := lower(trim(coalesce(c.email,''))); v_nom := c.nom; tel := coalesce(c.telephone,''); adr := coalesce(c.adresse,'');
    if soc is null then soc := nullif(trim(coalesce(c.societe,'')),''); tva := nullif(trim(coalesce(c.tva,'')),''); end if;
  else
    email := lower(trim(coalesce(p->>'email','')));
    v_nom := trim(coalesce(p->>'prenom','') || ' ' || coalesce(p->>'nom',''));
    tel := trim(coalesce(p->>'telephone','')); adr := trim(coalesce(p->>'adresse',''));
    if v_nom = '' then v_nom := coalesce(soc, ''); end if;
    if v_nom = '' then raise exception 'Indique le nom du client.'; end if;
  end if;
  if email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Le client doit avoir une adresse e-mail valide (facture et espace client).'; end if;
  if soc is not null and adr = '' then raise exception 'Client professionnel : indique l''adresse de la société (obligatoire sur la facture).'; end if;
  if cid is null then
    select id into cid from clients where lower(trim(email)) = email and supprime_le is null order by id limit 1;
    if cid is null then
      insert into clients (nom, email, telephone, adresse, type, origine, societe, tva)
      values (v_nom, email, nullif(tel,''), nullif(adr,''), case when soc is null then 'particulier' else 'entreprise' end, 'boutique', soc, tva) returning id into cid;
    elsif soc is not null then
      update clients set societe = coalesce(nullif(societe,''), soc), tva = coalesce(nullif(clients.tva,''), tva), type = 'entreprise',
             adresse = coalesce(nullif(adresse,''), nullif(adr,'')) where id = cid;
    end if;
  end if;

  -- Lignes
  for l in select * from jsonb_array_elements(p->'lignes') loop
    q := coalesce((l->>'q')::int, 0);
    if q < 1 or q > 20 then raise exception 'Quantité invalide.'; end if;
    prix := round(coalesce((l->>'prix')::numeric, -1), 2);
    if nullif(l->>'id','') is not null then
      select * into pr from boutique_produits where id = l->>'id' and actif;
      if not found then raise exception 'Un produit n''est plus disponible. Recharge la page.'; end if;
      if pr.id = any(deja) then raise exception 'Produit en double dans la vente.'; end if;
      deja := deja || pr.id;
      dispo := boutique_dispo(pr.id);
      if q > dispo then raise exception '%', case when dispo = 0 then pr.nom || ' n''est plus disponible.' else 'Il ne reste que ' || dispo || ' pièce(s) pour ' || pr.nom || '.' end; end if;
      if prix < 0 then prix := pr.prix; end if;
      detail := case when pr.type = 'telephone' then concat_ws(' · ', pr.capacite_go || ' Go', case when pr.etat = 'reco' then 'Très bon état' else 'Neuf' end, pr.couleur) else pr.pour end;
      lignes := lignes || jsonb_build_object('pid', pr.id, 'type', 'produit', 'nom', pr.nom, 'detail', detail, 'prix', prix, 'q', q,
        'image', pr.image, 'etat', pr.etat, 'tel', pr.type = 'telephone', 'utopya_sku', pr.utopya_sku, 'foneday_id', pr.foneday_id, 'prix_boutique', pr.prix);
      desc_ := case when pr.type = 'telephone' and pr.etat = 'reco' then pr.nom || ' ' || detail || ' — smartphone reconditionné (bien d''occasion), câble USB-C fourni'
                    when pr.type = 'telephone' then pr.nom || ' ' || detail || ' — smartphone neuf, câble USB-C fourni'
                    else pr.nom || ' — ' || coalesce(detail,'') end;
      if pr.type = 'telephone' then
        lignes := lignes || jsonb_build_object('pid', pr.id, 'type', 'inclus', 'nom', 'Câble USB-C', 'detail', 'Fourni dans la boîte du smartphone', 'prix', 0, 'q', q);
      end if;
    else
      if length(trim(coalesce(l->>'nom',''))) < 2 then raise exception 'Ligne libre : indique une description.'; end if;
      if prix < 0 then raise exception 'Ligne libre : indique un prix.'; end if;
      lignes := lignes || jsonb_build_object('type', 'produit', 'nom', left(trim(l->>'nom'),120), 'detail', left(trim(coalesce(l->>'detail','')),120), 'prix', prix, 'q', q, 'tel', false);
      desc_ := left(trim(l->>'nom'),120) || coalesce(nullif(' — ' || left(trim(coalesce(l->>'detail','')),120), ' — '), '');
    end if;
    lf := lf || jsonb_build_object('description', desc_, 'quantite', q, 'prix_unitaire', prix, 'total', prix * q, 'stock_id', '');
    st := st + prix * q;
  end loop;

  -- rue, cp, ville, nom et téléphone sont obligatoires sur une commande : vides pour une vente au comptoir.
  insert into boutique_commandes (statut, prenom, nom, email, telephone, rue, cp, ville, livraison, port, sous_total, total, lignes,
    cgv_version, methode, paye_le, livree_le, client_id, note_interne, societe, tva)
  values ('livree', split_part(v_nom,' ',1), coalesce(trim(substr(v_nom, length(split_part(v_nom,' ',1))+1)),''), email, coalesce(tel,''), '', '', '',
    'place', 0, st, st, lignes, (boutique_parametres()->>'cgv_version'), mode, now(), now(), cid, nullif(left(trim(coalesce(p->>'note','')),2000),''), soc, tva)
  returning * into cmd;

  insert into factures (client_id, client_nom, client_email, client_telephone, client_adresse, client_societe, client_tva, date_emission, date_echeance,
                        statut, lignes, total, remise, acompte, acompte_type, stock_decremente, date_paiement, mode_paiement, notes)
  values (cid, v_nom, email, nullif(tel,''), nullif(adr,''), soc, tva, auj, auj, 'payee', lf, st, 0, 0, 'euro', true, auj, mode,
          'Vente sur place · commande ' || cmd.numero)
  returning * into fac;

  update boutique_commandes set facture_id = fac.id where id = cmd.id;
  return jsonb_build_object('id', cmd.id, 'numero', cmd.numero, 'facture_id', fac.id, 'facture', fac.numero, 'client_id', cid, 'total', st);
end $function$;
