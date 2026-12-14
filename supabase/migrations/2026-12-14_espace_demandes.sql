-- ═══ Espace client : demandes (problème, réparation, garantie) et invitations ═══

create table if not exists public.espace_demandes (
  id bigint generated always as identity primary key,
  numero text unique,
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  client_id bigint,
  type text not null check (type in ('probleme','reparation','question')),
  commande_numero text,
  reparation_numero text,
  appareil text,
  description text not null,
  contact text,
  statut text not null default 'recue' check (statut in ('recue','en_cours','traitee')),
  reponse text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.espace_demandes enable row level security;
create sequence if not exists public.espace_demande_seq;
revoke all on public.espace_demandes from anon, authenticated;
grant select, update on public.espace_demandes to authenticated;  -- ERP (RLS ci-dessous)
drop policy if exists "gestion demandes" on public.espace_demandes;
create policy "gestion demandes" on public.espace_demandes for all to authenticated
  using (exists (select 1 from public.profils p where p.id = auth.uid()))
  with check (exists (select 1 from public.profils p where p.id = auth.uid()));

create table if not exists public.espace_invitations (
  jeton_hash text primary key,
  email text not null,
  client_id bigint,
  origine text,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '30 days',
  utilise_le timestamptz
);
alter table public.espace_invitations enable row level security;
revoke all on public.espace_invitations from anon, authenticated;

-- Le compte a-t-il déjà un mot de passe ? (service role uniquement)
create or replace function public.espace_utilisateur_par_email(p_email text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', u.id, 'confirme', u.email_confirmed_at is not null,
                            'mdp', coalesce(u.encrypted_password, '') <> '')
    from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
$$;
revoke all on function public.espace_utilisateur_par_email(text) from public, anon, authenticated;

-- Données de l'espace client : + demandes, + garantie des réparations (3 mois après la remise).
create or replace function public.espace_donnees()
returns jsonb language plpgsql security definer set search_path = public as $function$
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
        'panne', r.panne_description, 'statut', r.statut, 'date', r.created_at, 'date_fin', r.date_fin,
        'sous_garantie', r.garantie_de_id is not null,
        'garantie_fin', case when r.statut = 'rendu' and r.date_fin is not null then (r.date_fin::date + interval '3 months')::date end)
        order by r.created_at desc)
      from reparations r where cid is not null and r.client_id = cid and r.supprime_le is null), '[]'::jsonb),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('numero', d.numero, 'type', d.type, 'commande', d.commande_numero,
        'reparation', d.reparation_numero, 'appareil', d.appareil, 'description', d.description, 'statut', d.statut,
        'reponse', d.reponse, 'date', d.created_at, 'maj', d.updated_at) order by d.created_at desc)
      from espace_demandes d where d.user_id = u.id or lower(d.email) = lower(u.email)), '[]'::jsonb)
  );
end $function$;

create or replace function public.espace_creer_demande(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare em text := lower(trim(p->>'email')); uid uuid := (p->>'user_id')::uuid;
  cmd text := nullif(upper(trim(p->>'commande')), ''); rep text := nullif(trim(p->>'reparation'), '');
  cid bigint; d espace_demandes;
begin
  select client_id into cid from clients_comptes where user_id = uid;
  if cmd is not null and not exists (select 1 from boutique_commandes b where b.numero = cmd
       and (lower(b.email) = em or (cid is not null and b.client_id = cid))) then
    raise exception 'Commande introuvable dans votre espace.' using errcode = 'P0001';
  end if;
  if rep is not null and (cid is null or not exists (select 1 from reparations r where r.numero = rep and r.client_id = cid)) then
    raise exception 'Réparation introuvable dans votre espace.' using errcode = 'P0001';
  end if;
  insert into espace_demandes (numero, user_id, email, client_id, type, commande_numero, reparation_numero, appareil, description, contact)
  values ('DEM-' || lpad(nextval('espace_demande_seq')::text, 4, '0'), uid, em, cid, p->>'type', cmd, rep,
          nullif(trim(p->>'appareil'), ''), p->>'description', nullif(p->>'contact', ''))
  returning * into d;
  return to_jsonb(d);
end $$;
revoke all on function public.espace_creer_demande(jsonb) from public, anon, authenticated;
