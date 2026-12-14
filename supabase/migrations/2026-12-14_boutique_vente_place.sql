-- Vente sur place depuis l'ERP (page Boutique) : commande livrée + facture payée.
alter table boutique_commandes drop constraint if exists boutique_commandes_livraison_check;
alter table boutique_commandes add constraint boutique_commandes_livraison_check check (livraison = any (array['dom','main','place']));

CREATE OR REPLACE FUNCTION public.boutique_vente_place(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  l jsonb; pr boutique_produits; q int; dispo int; prix numeric; detail text; deja text[] := '{}';
  lignes jsonb := '[]'::jsonb; lf jsonb := '[]'::jsonb; st numeric := 0;
  cid bigint := nullif(p->>'client_id','')::bigint; c clients; cmd boutique_commandes; fac factures;
  mode text := p->>'mode'; email text; v_nom text; tel text; adr text; desc_ text;
  auj date := (now() at time zone 'Europe/Brussels')::date;
begin
  perform pg_advisory_xact_lock(hashtext('boutique_commande'));
  if mode is null or mode not in ('especes','carte','virement','mixte') then raise exception 'Choisis le mode de paiement.'; end if;
  if jsonb_typeof(p->'lignes') <> 'array' or jsonb_array_length(p->'lignes') = 0 then raise exception 'Ajoute au moins un produit.'; end if;
  if jsonb_array_length(p->'lignes') > 30 then raise exception 'Trop de lignes.'; end if;

  -- Client
  if cid is not null then
    select * into c from clients where id = cid and supprime_le is null;
    if not found then raise exception 'Client introuvable.'; end if;
    email := lower(trim(coalesce(c.email,''))); v_nom := c.nom; tel := coalesce(c.telephone,''); adr := coalesce(c.adresse,'');
  else
    email := lower(trim(coalesce(p->>'email','')));
    v_nom := trim(coalesce(p->>'prenom','') || ' ' || coalesce(p->>'nom',''));
    tel := trim(coalesce(p->>'telephone','')); adr := trim(coalesce(p->>'adresse',''));
    if v_nom = '' then raise exception 'Indique le nom du client.'; end if;
  end if;
  if email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Le client doit avoir une adresse e-mail valide (facture et espace client).'; end if;
  if cid is null then
    select id into cid from clients where lower(trim(email)) = email and supprime_le is null order by id limit 1;
    if cid is null then
      insert into clients (nom, email, telephone, adresse, type, origine)
      values (v_nom, email, nullif(tel,''), nullif(adr,''), 'particulier', 'boutique') returning id into cid;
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

  insert into boutique_commandes (statut, prenom, nom, email, telephone, livraison, port, sous_total, total, lignes,
    cgv_version, methode, paye_le, livree_le, client_id, note_interne)
  values ('livree', split_part(v_nom,' ',1), nullif(trim(substr(v_nom, length(split_part(v_nom,' ',1))+1)),''), email, nullif(tel,''),
    'place', 0, st, st, lignes, (boutique_parametres()->>'cgv_version'), mode, now(), now(), cid, nullif(left(trim(coalesce(p->>'note','')),2000),''))
  returning * into cmd;

  insert into factures (client_id, client_nom, client_email, client_telephone, client_adresse, date_emission, date_echeance,
                        statut, lignes, total, remise, acompte, acompte_type, stock_decremente, date_paiement, mode_paiement, notes)
  values (cid, v_nom, email, nullif(tel,''), nullif(adr,''), auj, auj, 'payee', lf, st, 0, 0, 'euro', true, auj, mode,
          'Vente sur place · commande ' || cmd.numero)
  returning * into fac;

  update boutique_commandes set facture_id = fac.id where id = cmd.id;
  return jsonb_build_object('id', cmd.id, 'numero', cmd.numero, 'facture_id', fac.id, 'facture', fac.numero, 'client_id', cid, 'total', st);
end $function$;

revoke all on function public.boutique_vente_place(jsonb) from public, anon, authenticated;
