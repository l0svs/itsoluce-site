-- Prix du marché : relevé hebdomadaire des prix de réparation d'iServices.
-- prix_marche      : un prix par appareil et par réparation (dernier relevé).
-- prix_marche_file : file des pages à relever pendant le cycle de la semaine.
-- Écriture réservée à la fonction releve-iservices (clé service).
-- Lecture : comptes qui ont accès au Catalogue.

create table if not exists public.prix_marche (
  id             bigint generated always as identity primary key,
  source         text not null default 'iservices',
  url            text not null,
  marque         text,
  gamme          text,
  modele         text not null,
  modele_code    text,
  groupe         text,
  reparation     text not null,
  reference      text,
  prix           numeric(10,2) not null,
  prix_regulier  numeric(10,2),
  promo          boolean not null default false,
  prix_precedent numeric(10,2),
  prix_change_le timestamptz,
  vu_le          timestamptz not null default now(),
  actif          boolean not null default true,
  unique (source, url, reparation)
);
create index if not exists prix_marche_modele_idx on public.prix_marche (lower(modele));

create table if not exists public.prix_marche_file (
  url        text primary key,
  statut     text not null default 'a_faire' check (statut in ('a_faire','fait','erreur')),
  essais     int  not null default 0,
  erreur     text,
  cycle      timestamptz not null default now(),
  traite_le  timestamptz
);

alter table public.prix_marche enable row level security;
alter table public.prix_marche_file enable row level security;

drop policy if exists prix_marche_lire on public.prix_marche;
create policy prix_marche_lire on public.prix_marche
  for select to authenticated using (public.a_acces('{catalogue}'::text[]));

drop policy if exists prix_marche_file_lire on public.prix_marche_file;
create policy prix_marche_file_lire on public.prix_marche_file
  for select to authenticated using (public.a_acces('{catalogue}'::text[]));

-- Fin de cycle : désactive les prix qui n'existent plus sur le site.
--  - page relue avec succès mais réparation absente : prix désactivé ;
--  - appareil retiré du plan du site : prix désactivé ;
--  - page en erreur : on garde le dernier prix connu.
-- Rien n'est désactivé si moins de couverture_min des pages ont réussi.
create or replace function public.prix_marche_fin_cycle(couverture_min numeric default 0.8)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total int; v_faits int; v_cycle timestamptz; v_n int;
begin
  select count(*), count(*) filter (where statut = 'fait'), min(cycle)
    into v_total, v_faits, v_cycle from prix_marche_file;
  if v_total = 0 or v_faits::numeric / v_total < couverture_min then return 0; end if;
  update prix_marche m set actif = false
   where m.source = 'iservices' and m.actif and m.vu_le < v_cycle
     and (exists (select 1 from prix_marche_file f where f.url = m.url and f.statut = 'fait')
          or not exists (select 1 from prix_marche_file f where f.url = m.url));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function public.prix_marche_fin_cycle(numeric) from public, anon, authenticated;

-- Planification : chaque dimanche (heures UTC).
-- 01:41 : la file est remplie depuis le plan du site.
-- 02:00 à 05:55, toutes les 5 minutes : un lot de 40 pages (48 lots possibles,
-- de quoi couvrir les 963 pages et les nouvelles tentatives).
select cron.unschedule(jobid) from cron.job where jobname in ('releve-iservices-demarrer','releve-iservices-lots');
select cron.schedule('releve-iservices-demarrer', '41 1 * * 0', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/releve-iservices',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"demarrer"}'::jsonb,
    timeout_milliseconds := 60000) $$);
select cron.schedule('releve-iservices-lots', '*/5 2-5 * * 0', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/releve-iservices',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"lot"}'::jsonb,
    timeout_milliseconds := 150000) $$);

-- Rapprochement des noms de modèles Foneday ↔ iServices.
-- Clé stricte : minuscules, sans parenthèses ni guillemets, sans « inch » ni « series »,
-- « + » écrit « plus », « 41 mm » écrit « 41mm ». La clé simple retire en plus « 5G ».
create or replace function public.modele_cle_strict(t text)
returns text language sql immutable set search_path = public as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(replace(lower(coalesce(t,'')),'+',' plus '),
    '\minch\M|\mseries\M|["()]', ' ', 'g'), '\s+', ' ', 'g'), '([0-9]) mm\M', '\1mm', 'g'))
$$;
create or replace function public.modele_cle(t text)
returns text language sql immutable set search_path = public as $$
  select trim(regexp_replace(regexp_replace(modele_cle_strict(t), '\m5g\M', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- Prix iServices actifs d'un modèle Foneday.
-- 1. Même clé stricte (« Pixel 4a » ≠ « Pixel 4a 5G »).
-- 2. Sinon même clé sans « 5G », si elle ne désigne qu'un seul modèle iServices.
-- 3. Sinon : mêmes mots, seuls des nombres diffèrent (taille d'écran, génération,
--    année), au moins un nombre en commun, pas deux années différentes,
--    et un seul modèle iServices possible.
--    Ex. « iPad 9 10.2 (2021) » ↔ « iPad 10.2 (2021) ».
create or replace function public.prix_marche_pour(nom text)
returns setof public.prix_marche
language plpgsql stable security invoker set search_path = public as $$
declare
  ks text := modele_cle_strict(nom);
  k text := modele_cle(nom);
  t text[] := string_to_array(modele_cle(nom), ' ');
  cands text[];
begin
  if k = '' then return; end if;
  return query select * from prix_marche p where p.actif and modele_cle_strict(p.modele) = ks;
  if found then return; end if;
  select array_agg(distinct p.modele) into cands from prix_marche p where p.actif and modele_cle(p.modele) = k;
  if coalesce(array_length(cands, 1), 0) = 1 then
    return query select * from prix_marche p where p.actif and p.modele = cands[1];
    return;
  end if;
  if coalesce(array_length(cands, 1), 0) > 1 then return; end if; -- ambigu : aucun prix plutôt qu'un faux
  select array_agg(c.modele) into cands from (
    select distinct p.modele, string_to_array(modele_cle(p.modele), ' ') as u
    from prix_marche p
    where p.actif and split_part(modele_cle(p.modele), ' ', 1) = t[1]
  ) c
  where not exists (select 1 from (select unnest(c.u) except select unnest(t)) d(x) where x !~ '^[0-9.]+$')
    and not exists (select 1 from (select unnest(t) except select unnest(c.u)) d(x) where x !~ '^[0-9.]+$')
    and exists (select 1 from (select unnest(c.u) intersect select unnest(t)) d(x) where x ~ '^[0-9.]+$')
    -- deux années différentes : ce ne sont pas les mêmes appareils
    and not (exists (select 1 from (select unnest(c.u) except select unnest(t)) d(x) where x ~ '^(19|20)[0-9]{2}$')
         and exists (select 1 from (select unnest(t) except select unnest(c.u)) d(x) where x ~ '^(19|20)[0-9]{2}$'));
  if coalesce(array_length(cands, 1), 0) = 1 then
    return query select * from prix_marche p where p.actif and p.modele = cands[1];
  end if;
end $$;

revoke execute on function public.prix_marche_pour(text) from public, anon;
grant execute on function public.prix_marche_pour(text) to authenticated;
