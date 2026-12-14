-- ═══════════════════════════════════════════════════════════
-- Boutique en ligne : smartphones reconditionnés (Utopya) et accessoires neufs (Foneday).
--  boutique_modeles   : fiche d'un modèle (textes, caractéristiques, accessoires conseillés)
--  boutique_produits  : ce qui se vend (une couleur / capacité, ou un accessoire)
--  boutique_commandes : commandes en ligne (paiement Mollie, fonction « boutique »)
--  espace_avertissements : espaces clients inactifs prévenus avant suppression
-- Lecture publique uniquement via boutique_catalogue(). Écriture : fonction « boutique » (clé service).
-- ═══════════════════════════════════════════════════════════

create table if not exists public.boutique_modeles (
  id        text primary key,
  marque    text not null,
  nom       text not null,
  ecran     text,
  bio       text,                      -- « Face ID », « lecteur d'empreinte » (contrôles)
  pitch     text,
  specs     jsonb not null default '[]'::jsonb,   -- [["Écran","6,3 pouces …"], …]
  coque     text,                      -- produit conseillé
  chargeur  text,                      -- produit conseillé
  ordre     int not null default 0,
  actif     boolean not null default true
);

create table if not exists public.boutique_produits (
  id          text primary key,
  type        text not null check (type in ('telephone','accessoire')),
  categorie   text not null check (categorie in ('phones','coques','chargeurs')),
  modele_id   text references public.boutique_modeles(id),
  etat        text not null default 'neuf' check (etat in ('reco','neuf')),
  grade       text,
  capacite_go int,
  couleur     text,
  couleur_hex text,
  nom         text not null,
  marque_txt  text,                    -- accessoires : « NovaNL ShockShield »
  pour        text,                    -- accessoires : « iPhone 16 Pro »
  description text,
  prix        numeric(10,2) not null check (prix > 0),
  image       text,
  utopya_sku  text references public.utopya_offres(sku),
  foneday_id  bigint,
  stock_manuel int,                    -- sans source automatique
  compat      text[] not null default '{}',   -- accessoires : modèles compatibles
  ordre       int not null default 0,
  actif       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create sequence if not exists public.boutique_numero_seq start 1;

create table if not exists public.boutique_commandes (
  id            uuid primary key default gen_random_uuid(),
  numero        text unique not null default ('BTQ-' || lpad(nextval('public.boutique_numero_seq')::text, 4, '0')),
  jeton         text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  created_at    timestamptz not null default now(),
  statut        text not null default 'cree'
                check (statut in ('cree','echouee','payee','preparee','expediee','rdv','livree','retract','remboursee','annulee')),
  user_id       uuid,
  prenom        text not null,
  nom           text not null,
  email         text not null,
  telephone     text not null,
  rue           text not null,
  cp            text not null,
  ville         text not null,
  livraison     text not null check (livraison in ('dom','main')),
  port          numeric(10,2) not null,
  sous_total    numeric(10,2) not null,
  total         numeric(10,2) not null,
  lignes        jsonb not null,
  cgv_version   text not null,
  consentement_service_le timestamptz,
  creer_compte  boolean not null default false,
  mollie_payment_id text,
  methode       text,
  paye_le       timestamptz,
  client_id     bigint,
  facture_id    bigint,
  suivi         text,
  expediee_le   timestamptz,
  livree_le     timestamptz,
  retract_le    timestamptz,
  retract_details jsonb,
  notes         text,
  erreur        text,
  updated_at    timestamptz not null default now()
);
create index if not exists boutique_commandes_email_idx on public.boutique_commandes (lower(email));
create index if not exists boutique_commandes_statut_idx on public.boutique_commandes (statut, created_at);

create table if not exists public.espace_avertissements (
  user_id   uuid primary key,
  email     text not null,
  averti_le timestamptz not null default now()
);

alter table public.boutique_modeles enable row level security;
alter table public.boutique_produits enable row level security;
alter table public.boutique_commandes enable row level security;
alter table public.espace_avertissements enable row level security;
revoke all on public.boutique_modeles, public.boutique_produits, public.boutique_commandes, public.espace_avertissements from anon, authenticated;
-- Lecture ERP (Gestion) : propriétaire et comptes qui gèrent les factures.
drop policy if exists boutique_commandes_lire on public.boutique_commandes;
create policy boutique_commandes_lire on public.boutique_commandes for select to authenticated using (public.a_acces('{factures}'::text[]));
drop policy if exists boutique_produits_lire on public.boutique_produits;
create policy boutique_produits_lire on public.boutique_produits for select to authenticated using (public.a_acces('{catalogue}'::text[]));
drop policy if exists boutique_modeles_lire on public.boutique_modeles;
create policy boutique_modeles_lire on public.boutique_modeles for select to authenticated using (public.a_acces('{catalogue}'::text[]));
grant select on public.boutique_commandes, public.boutique_produits, public.boutique_modeles to authenticated;

-- ── Paramètres de vente ────────────────────────────────────
create or replace function public.boutique_parametres()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'livraison_domicile', 8.65,
    'remise_main', coalesce((select prix from services where nom = 'Transfert de données' and actif and supprime_le is null limit 1), 85),
    'protection', coalesce((select nullif(trim(valeur), '')::numeric from settings where cle = 'protection_prix'), 19.95),
    'cgv_version', '2026-12-14',
    'delai', 'Expédié sous 2 à 3 jours ouvrables');
$$;

-- ── Quantité disponible ────────────────────────────────────
-- Smartphone : stock Utopya relevé, moins les ventes faites depuis ce relevé
-- (et les commandes en cours de paiement depuis moins d'une heure).
-- Masqué (0) si l'offre Utopya a disparu ou si la marge passe sous le plancher :
-- 40 € et 8 % du prix d'achat.
create or replace function public.boutique_dispo(p_id text)
returns int language plpgsql stable security definer set search_path = public as $$
declare p boutique_produits; u utopya_offres; reserve int; base int;
begin
  select * into p from boutique_produits where id = p_id;
  if not found or not p.actif then return 0; end if;
  if p.type = 'accessoire' then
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
end $$;

-- ── Catalogue public ───────────────────────────────────────
create or replace function public.boutique_catalogue()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'modeles', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'marque', m.marque, 'nom', m.nom, 'ecran', m.ecran,
        'bio', m.bio, 'pitch', m.pitch, 'specs', m.specs, 'coque', m.coque, 'chargeur', m.chargeur) order by m.ordre, m.id)
      from boutique_modeles m where m.actif), '[]'::jsonb),
    'produits', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'type', p.type, 'categorie', p.categorie,
        'modele', p.modele_id, 'etat', p.etat, 'grade', p.grade, 'capacite', p.capacite_go, 'couleur', p.couleur,
        'hex', p.couleur_hex, 'nom', p.nom, 'mk', p.marque_txt, 'pour', p.pour, 'description', p.description,
        'prix', p.prix, 'image', p.image, 'compat', p.compat, 'stock', boutique_dispo(p.id)) order by p.ordre, p.id)
      from boutique_produits p where p.actif), '[]'::jsonb),
    'parametres', boutique_parametres());
$$;
grant execute on function public.boutique_catalogue() to anon, authenticated;
revoke execute on function public.boutique_dispo(text), public.boutique_parametres() from public, anon, authenticated;

-- ── Création d'une commande (fonction « boutique », clé service) ──
-- p : { lignes:[{id,q,prot}], livraison, prenom, nom, email, telephone, rue, cp, ville,
--       cgv:true, consentement:bool, creer_compte:bool, user_id }
create or replace function public.boutique_creer_commande(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  par jsonb := boutique_parametres();
  l jsonb; pr boutique_produits; m boutique_modeles; q int; dispo int;
  lignes jsonb := '[]'::jsonb; st numeric := 0; port numeric; tel boolean := false; prot boolean := false;
  liv text := p->>'livraison'; cmd boutique_commandes; email text := lower(trim(coalesce(p->>'email', '')));
  detail text; deja text[] := '{}';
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
  if liv = 'dom' then port := (par->>'livraison_domicile')::numeric;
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
    lignes, cgv_version, consentement_service_le, creer_compte)
  values (nullif(p->>'user_id', '')::uuid, left(trim(p->>'prenom'), 60), left(trim(p->>'nom'), 60), left(email, 160),
    left(trim(p->>'telephone'), 30), left(trim(p->>'rue'), 120), p->>'cp', left(trim(p->>'ville'), 60), liv, port, st, st + port,
    lignes, par->>'cgv_version', case when prot or liv = 'main' then now() end, coalesce((p->>'creer_compte')::boolean, false))
  returning * into cmd;
  return to_jsonb(cmd);
end $$;

-- ── Paiement confirmé : client, facture, commande payée ───
create or replace function public.boutique_finaliser(p_commande uuid, p_payment text, p_montant numeric, p_methode text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cmd boutique_commandes; cid bigint; fac factures; auj date := (now() at time zone 'Europe/Brussels')::date;
  lf jsonb := '[]'::jsonb; l jsonb; adr text; v_nom text; desc_ text;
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
  select c.id into cid from clients c
   where lower(trim(c.email)) = lower(trim(cmd.email)) and c.supprime_le is null order by c.id limit 1;
  if cid is null then
    insert into clients (nom, email, telephone, adresse, type, origine)
    values (v_nom, lower(trim(cmd.email)), trim(cmd.telephone), adr, 'particulier', 'boutique')
    returning id into cid;
  else
    update clients c set telephone = coalesce(nullif(trim(c.telephone), ''), trim(cmd.telephone)),
                         adresse = coalesce(nullif(trim(c.adresse), ''), adr), updated_at = now()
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
      then 'Remise en main propre et transfert de données' else 'Livraison à domicile' end,
    'quantite', 1, 'prix_unitaire', cmd.port, 'total', cmd.port, 'stock_id', '');

  insert into factures (client_id, client_nom, client_email, client_telephone, client_adresse, date_emission, date_echeance,
                        statut, lignes, total, remise, acompte, acompte_type, stock_decremente, date_paiement, mode_paiement, notes)
  values (cid, v_nom, lower(trim(cmd.email)), trim(cmd.telephone), adr, auj, auj, 'payee', lf, cmd.total, 0, 0, 'euro', true,
          auj, 'en_ligne', 'Boutique en ligne · commande ' || cmd.numero)
  returning * into fac;

  update boutique_commandes set statut = 'payee', paye_le = now(), methode = p_methode, client_id = cid,
         facture_id = fac.id, erreur = null, updated_at = now() where id = cmd.id;

  -- Compte espace client connecté pendant la commande : relié au client (une seule fois).
  if cmd.user_id is not null and not exists (select 1 from clients_comptes where user_id = cmd.user_id)
     and not exists (select 1 from clients_comptes where client_id = cid)
     and exists (select 1 from auth.users u where u.id = cmd.user_id and lower(u.email) = lower(cmd.email) and u.email_confirmed_at is not null) then
    insert into clients_comptes (user_id, client_id) values (cmd.user_id, cid);
  end if;
  return jsonb_build_object('facture_id', fac.id, 'facture', fac.numero, 'client_id', cid, 'numero', cmd.numero);
end $$;
revoke execute on function public.boutique_creer_commande(jsonb), public.boutique_finaliser(uuid, text, numeric, text) from public, anon, authenticated;

-- ── Espace client : relie le compte au client (même e-mail confirmé) ──
create or replace function public.espace_lier()
returns bigint language plpgsql security definer set search_path = public as $$
declare cid bigint := espace_client_id(); em text;
begin
  if cid is not null or auth.uid() is null then return cid; end if;
  select lower(email) into em from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if em is null then return null; end if;
  select c.id into cid from clients c where lower(trim(c.email)) = em and c.supprime_le is null order by c.id limit 1;
  if cid is null or exists (select 1 from clients_comptes where client_id = cid) then return null; end if;
  insert into clients_comptes (user_id, client_id) values (auth.uid(), cid);
  return cid;
end $$;

-- ── Espace client : toutes les données (pack, boutique, réparations, factures) ──
create or replace function public.espace_donnees()
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid bigint; c clients; u auth.users;
begin
  select * into u from auth.users where id = auth.uid();
  if not found or u.email_confirmed_at is null then return null; end if;
  cid := espace_lier();
  if cid is not null then select * into c from clients where id = cid; end if;
  return jsonb_build_object(
    'compte', jsonb_build_object('email', lower(u.email), 'meta', coalesce(u.raw_user_meta_data, '{}'::jsonb), 'cree_le', u.created_at),
    'client', case when cid is null then null else jsonb_build_object('nom', c.nom, 'email', c.email, 'telephone', c.telephone, 'adresse', c.adresse) end,
    'packs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nom', p.nom, 'formule', p.formule, 'statut', p.statut, 'date_debut', p.date_debut, 'date_fin', p.date_fin,
        'interventions_total', p.interventions_total, 'hydrogels_total', p.hydrogels_total,
        'etat', pack_etat(p),
        'journal', coalesce((select jsonb_agg(jsonb_build_object('date', i.date_inter, 'type', i.type,
                     'description', i.description, 'decompte', i.decompte, 'hydrogels', i.hydrogels)
                     order by i.date_inter desc, i.id desc)
                   from pack_interventions i where i.pack_id = p.id), '[]'::jsonb)
      ) order by p.id desc) from packs p where cid is not null and p.client_id = cid and p.statut <> 'en_attente'), '[]'::jsonb),
    'factures', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'numero', f.numero,
        'date', f.date_emission, 'total', f.total, 'type', f.type_document, 'statut', f.statut, 'notes', f.notes)
        order by f.date_emission desc, f.id desc)
      from factures f where cid is not null and f.client_id = cid and f.emise_le is not null and f.supprime_le is null), '[]'::jsonb),
    'commandes', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'numero', b.numero, 'date', b.created_at, 'statut', b.statut,
        'livraison', b.livraison, 'adresse', b.rue || ', ' || b.cp || ' ' || b.ville, 'port', b.port, 'total', b.total,
        'lignes', b.lignes, 'suivi', b.suivi, 'paye_le', b.paye_le, 'expediee_le', b.expediee_le, 'livree_le', b.livree_le,
        'retract_le', b.retract_le, 'facture_id', b.facture_id, 'methode', b.methode) order by b.created_at desc)
      from boutique_commandes b where b.statut not in ('cree','echouee')
        and (lower(b.email) = lower(u.email) or (cid is not null and b.client_id = cid))), '[]'::jsonb),
    'reparations', coalesce((select jsonb_agg(jsonb_build_object('numero', r.numero, 'appareil', r.appareil, 'modele', r.modele,
        'panne', r.panne_description, 'statut', r.statut, 'date', r.created_at, 'date_fin', r.date_fin) order by r.created_at desc)
      from reparations r where cid is not null and r.client_id = cid and r.supprime_le is null), '[]'::jsonb)
  );
end $$;
revoke execute on function public.espace_lier(), public.espace_donnees() from public, anon;
grant execute on function public.espace_lier(), public.espace_donnees() to authenticated;

-- ── Espaces inactifs : 3 ans sans connexion ni commande (comptes du personnel exclus) ──
create or replace function public.espace_inactifs()
returns table (user_id uuid, email text, averti_le timestamptz, reconnecte boolean)
language sql stable security definer set search_path = public as $$
  select u.id, lower(u.email), a.averti_le, coalesce(u.last_sign_in_at > a.averti_le, false)
    from auth.users u
    left join espace_avertissements a on a.user_id = u.id
   where not exists (select 1 from profils p where p.id = u.id)
     and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '3 years'
     and not exists (select 1 from boutique_commandes b where lower(b.email) = lower(u.email) and b.created_at > now() - interval '3 years')
     and not exists (select 1 from clients_comptes cc join packs pk on pk.client_id = cc.client_id
                      where cc.user_id = u.id and pk.statut = 'actif');
$$;
revoke execute on function public.espace_inactifs() from public, anon, authenticated;

-- ── Catalogue initial : relevé Utopya et Foneday du 13/12/2026, prix validés ──
insert into public.boutique_modeles (id, marque, nom, ecran, bio, pitch, specs, coque, chargeur, ordre) values
 ('ip16pro','Apple','iPhone 16 Pro','6,3 pouces','Face ID','Le haut de gamme Apple récent, en titane, à un prix inférieur au neuf.',
  '[["Écran","6,3 pouces Super Retina XDR, ProMotion 120 Hz, Dynamic Island"],["Puce","A18 Pro, compatible Apple Intelligence"],["Appareil photo","48 Mpx Fusion, ultra grand-angle 48 Mpx, téléobjectif 5x"],["Connecteur","USB-C, recharge MagSafe et Qi2"],["SIM","nano-SIM et eSIM"]]','k16pro','ch20',1),
 ('ip15pro','Apple','iPhone 15 Pro','6,1 pouces','Face ID','Une valeur sûre du haut de gamme Apple. Son cadre en titane le rend léger (187 g) et résistant.',
  '[["Écran","6,1 pouces Super Retina XDR, ProMotion 120 Hz, Dynamic Island"],["Puce","A17 Pro, compatible Apple Intelligence"],["Appareil photo","48 Mpx principal, ultra grand-angle, téléobjectif 3x"],["Connecteur","USB-C, recharge MagSafe et Qi2"],["SIM","nano-SIM et eSIM"]]','k15pro','ch20',2),
 ('s24u','Samsung','Galaxy S24 Ultra','6,8 pouces','lecteur d’empreinte','Le très haut de gamme Samsung : cadre en titane, S Pen intégré et appareil photo 200 Mpx.',
  '[["Écran","6,8 pouces Dynamic AMOLED 2X, 120 Hz"],["Puce","Snapdragon 8 Gen 3, compatible Galaxy AI"],["Appareil photo","quadruple module : 200 Mpx principal, ultra grand-angle, téléobjectifs 3x et 5x"],["Connecteur","USB-C, recharge sans fil"],["Stylet","S Pen intégré"]]','k24u','ch25',3),
 ('ip16plus','Apple','iPhone 16 Plus','6,7 pouces','Face ID','Un grand iPhone récent, compatible Apple Intelligence, avec une très grande autonomie.',
  '[["Écran","6,7 pouces Super Retina XDR OLED, Dynamic Island"],["Puce","A18, compatible Apple Intelligence"],["Appareil photo","48 Mpx Fusion et ultra grand-angle 12 Mpx"],["Connecteur","USB-C, recharge MagSafe et Qi2"],["SIM","nano-SIM et eSIM"]]','k16plus','ch20',4)
on conflict (id) do nothing;

insert into public.boutique_produits (id, type, categorie, modele_id, etat, grade, capacite_go, couleur, couleur_hex, nom, prix, image, utopya_sku, ordre) values
 ('ip16pro-128-titane-naturel','telephone','phones','ip16pro','reco','A',128,'Titane naturel','#c4bdb1','iPhone 16 Pro',679,'/img/boutique/ip16pro-tn.webp','100696',1),
 ('ip15pro-128-titane-naturel','telephone','phones','ip15pro','reco','A',128,'Titane naturel','#c4bdb1','iPhone 15 Pro',639,'/img/boutique/ip15pro-tn.webp','187142',2),
 ('s24u-256-noir-titane','telephone','phones','s24u','reco','A',256,'Noir titane','#3a3a3c','Galaxy S24 Ultra',629,'/img/boutique/s24u-noir.webp','177671',3),
 ('s24u-256-gris-titane','telephone','phones','s24u','reco','A',256,'Gris titane','#8f8c86','Galaxy S24 Ultra',629,'/img/boutique/s24u-gris.webp','122189',4),
 ('ip16plus-256-rose','telephone','phones','ip16plus','reco','A',256,'Rose','#f1b6cc','iPhone 16 Plus',829,'/img/boutique/ip16plus-rose.webp','186334',5)
on conflict (id) do nothing;

insert into public.boutique_produits (id, type, categorie, nom, marque_txt, pour, description, prix, image, foneday_id, compat, ordre) values
 ('k16pro','accessoire','coques','Coque antichoc MagSafe','NovaNL ShockShield','iPhone 16 Pro','Coque transparente antichoc, aimants intégrés : compatible avec les chargeurs et accessoires MagSafe.',14.49,'/img/boutique/case-16pro.webp',16495,'{ip16pro}',11),
 ('k15pro','accessoire','coques','Coque antichoc MagSafe','NovaNL ShockShield','iPhone 15 Pro','Coque transparente antichoc, aimants intégrés : compatible avec les chargeurs et accessoires MagSafe.',14.49,'/img/boutique/case-15pro.webp',16555,'{ip15pro}',12),
 ('k16plus','accessoire','coques','Coque antichoc MagSafe','NovaNL ShockShield','iPhone 16 Plus','Coque transparente antichoc, aimants intégrés : compatible avec les chargeurs et accessoires MagSafe.',14.49,'/img/boutique/case-16plus.webp',16494,'{ip16plus}',13),
 ('k24u','accessoire','coques','Coque GripArmor','NovaNL GripArmor','Galaxy S24 Ultra','Coque noire à surface texturée, qui tient bien en main.',14.49,'/img/boutique/case-s24u.webp',249524,'{s24u}',14),
 ('ch20','accessoire','chargeurs','Chargeur secteur USB-C 20 W','Équivalent constructeur','iPhone à port USB-C','Charge rapide pour les iPhone à port USB-C. Se branche avec le câble USB-C fourni avec le smartphone.',19.49,'/img/boutique/ch20.webp',1256,'{ip16pro,ip15pro,ip16plus}',21),
 ('ch25','accessoire','chargeurs','Chargeur secteur Samsung 25 W','Samsung · pièce d’origine','Samsung Galaxy','Chargeur rapide Samsung 25 W, port USB-C. Se branche avec le câble USB-C fourni avec le smartphone.',23.49,'/img/boutique/ch25.webp',18597,'{s24u}',22)
on conflict (id) do nothing;

-- ── Fonction boutique : compte existant pour cette adresse ? (service uniquement) ──
create or replace function public.espace_utilisateur_par_email(p_email text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', u.id, 'confirme', u.email_confirmed_at is not null)
    from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
$$;
revoke execute on function public.espace_utilisateur_par_email(text) from public, anon, authenticated;

-- ── Tâche quotidienne : espaces clients inactifs depuis 3 ans (avertissement, puis suppression 30 jours après)
select cron.unschedule('espaces-inactifs') where exists (select 1 from cron.job where jobname = 'espaces-inactifs');
select cron.schedule('espaces-inactifs', '41 5 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/boutique',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)
    ),
    body := '{"action":"inactifs"}'::jsonb,
    timeout_milliseconds := 120000
  ) as request_id;
$$);
