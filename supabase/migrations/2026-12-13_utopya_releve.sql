-- Relevé Utopya : prix d'achat et stock des appareils (smartphones et tablettes).
-- utopya_offres     : une ligne par référence Utopya (modèle + capacité + couleur + état + grade).
-- utopya_historique : chaque changement de prix ou de stock.
-- utopya_releves    : journal de chaque passage (début, fin, volumes, erreurs).
-- utopya_file       : fiches produit à relire pendant le passage (stock par grade).
-- Écriture réservée à la fonction utopya-releve (clé service).
-- Lecture : comptes qui ont accès au Catalogue.

create table if not exists public.utopya_offres (
  sku            text primary key,
  pid            text,
  nom            text not null,
  url            text not null,
  type           text not null check (type in ('mobile','tablette')),
  marque         text,
  modele         text,
  capacite_go    int,
  couleur        text,
  version_us     boolean not null default false,
  etat           text,             -- Reconditionné, Fonctionnel, Neuf, À réparer
  grade          text,             -- A, B, C, Mix
  tva            text,             -- marge, classique
  prix           numeric(10,2) not null,
  prix_barre     numeric(10,2),
  prix_precedent numeric(10,2),
  prix_change_le timestamptz,
  stock          int,              -- lu sur la fiche produit (null si pas encore lu)
  stock_le       timestamptz,
  garantie_mois  int,
  ean            text,
  premiere_vue   timestamptz not null default now(),
  vu_le          timestamptz not null default now(),
  actif          boolean not null default true
);
create index if not exists utopya_offres_modele_idx on public.utopya_offres (lower(modele));

create table if not exists public.utopya_historique (
  id        bigint generated always as identity primary key,
  sku       text not null references public.utopya_offres(sku) on delete cascade,
  prix      numeric(10,2),
  stock     int,
  le        timestamptz not null default now()
);
create index if not exists utopya_historique_sku_idx on public.utopya_historique (sku, le desc);

create table if not exists public.utopya_releves (
  id         bigint generated always as identity primary key,
  debut      timestamptz not null default now(),
  fin        timestamptz,
  statut     text not null default 'en_cours' check (statut in ('en_cours','ok','partiel','echec')),
  pages      int not null default 0,
  offres     int not null default 0,
  nouvelles  int not null default 0,
  prix_changes int not null default 0,
  retirees   int not null default 0,
  fiches_ok  int not null default 0,
  fiches_err int not null default 0,
  message    text
);

create table if not exists public.utopya_file (
  url        text primary key,
  releve_id  bigint not null references public.utopya_releves(id) on delete cascade,
  statut     text not null default 'a_faire' check (statut in ('a_faire','fait','erreur')),
  essais     int not null default 0,
  erreur     text,
  traite_le  timestamptz
);

alter table public.utopya_offres enable row level security;
alter table public.utopya_historique enable row level security;
alter table public.utopya_releves enable row level security;
alter table public.utopya_file enable row level security;

drop policy if exists utopya_offres_lire on public.utopya_offres;
create policy utopya_offres_lire on public.utopya_offres
  for select to authenticated using (public.a_acces('{catalogue}'::text[]));
drop policy if exists utopya_historique_lire on public.utopya_historique;
create policy utopya_historique_lire on public.utopya_historique
  for select to authenticated using (public.a_acces('{catalogue}'::text[]));
drop policy if exists utopya_releves_lire on public.utopya_releves;
create policy utopya_releves_lire on public.utopya_releves
  for select to authenticated using (public.a_acces('{catalogue}'::text[]));
-- utopya_file : aucune lecture côté ERP (outil interne de la fonction).

revoke all on public.utopya_offres, public.utopya_historique, public.utopya_releves, public.utopya_file from anon;
revoke insert, update, delete on public.utopya_offres, public.utopya_historique, public.utopya_releves, public.utopya_file from authenticated;

-- Planification (heures UTC).
-- 03:07 chaque jour : la fonction ne démarre un passage que si le dernier date d'au moins 70 h
--                     (donc un passage tous les 3 jours, sans trou en fin de mois).
-- 03:12 à 04:57, toutes les 5 minutes : un lot de fiches produit (stock par grade).
select cron.unschedule(jobid) from cron.job where jobname in ('releve-utopya-demarrer','releve-utopya-lots');
select cron.schedule('releve-utopya-demarrer', '7 3 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/utopya-releve',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"demarrer"}'::jsonb,
    timeout_milliseconds := 150000) $$);
select cron.schedule('releve-utopya-lots', '12-59/5 3-4 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/utopya-releve',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"lot"}'::jsonb,
    timeout_milliseconds := 150000) $$);
