-- Boutique : prix des coques, alignement automatique sur la concurrence, relevés matin et soir.
--
-- 1. Coques : prix unique 19,95 €, sans exception. Un déclencheur l'impose à chaque
--    insertion ou modification (ERP, script, import) : impossible de s'en écarter par erreur.
-- 2. prix_auto : false = prix verrouillé à la main, jamais modifié par l'alignement.
-- 3. Journal de l'alignement (chaque décision, prix de référence, échantillon des annonces).
-- 4. Planification (heures UTC ; Bruxelles = UTC+1 en hiver, UTC+2 en été) :
--      Utopya appareils   05:07 et 16:07  (06:07 / 17:07 à Bruxelles en hiver) + lots de fiches
--      Utopya accessoires 07:02 → 07:57 et 18:02 → 18:57, toutes les 5 min
--      Concurrence        08:20 → 08:55 et 19:20 → 19:55, toutes les 5 min (après les relevés Utopya)
--    Les pages produit du site sont régénérées ensuite par GitHub Actions (08:50 et 19:50 UTC).

-- ── 1. Coques à 19,95 € ──
create or replace function public.boutique_prix_coque()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.categorie = 'coques' then new.prix := 19.95; end if;
  return new;
end $$;
drop trigger if exists boutique_prix_coque on public.boutique_produits;
create trigger boutique_prix_coque before insert or update of prix, categorie on public.boutique_produits
  for each row execute function public.boutique_prix_coque();
update public.boutique_produits set prix = 19.95 where categorie = 'coques' and prix <> 19.95;

-- ── 2. Verrou de prix ──
alter table public.boutique_produits add column if not exists prix_auto boolean not null default true;
comment on column public.boutique_produits.prix_auto is 'false : prix fixé à la main, jamais modifié par l''alignement sur la concurrence';

-- ── 3. Journal et état de l'alignement ──
create table if not exists public.prix_concurrence_journal (
  id               bigint generated always as identity primary key,
  le               timestamptz not null default now(),
  groupe           text not null,
  produit_id       text not null,
  requete          text,
  ancien           numeric(10,2),
  nouveau          numeric(10,2),
  achat            numeric(10,2),
  plancher         numeric(10,2),
  reference        numeric(10,2),
  reference_source text,
  nb_resultats     int,
  nb_credibles     int,
  motif            text,
  echantillon      jsonb
);
create index if not exists prix_concurrence_journal_produit_idx on public.prix_concurrence_journal (produit_id, le desc);
create table if not exists public.prix_concurrence_etat (
  groupe     text primary key,
  verifie_le timestamptz not null
);
alter table public.prix_concurrence_journal enable row level security;
alter table public.prix_concurrence_etat enable row level security;
drop policy if exists prix_concurrence_journal_lire on public.prix_concurrence_journal;
create policy prix_concurrence_journal_lire on public.prix_concurrence_journal
  for select to authenticated using (public.a_acces(array['boutique','catalogue']));
revoke all on public.prix_concurrence_journal, public.prix_concurrence_etat from anon;
revoke insert, update, delete on public.prix_concurrence_journal, public.prix_concurrence_etat from authenticated;

-- ── 4. Planification ──
select cron.unschedule(jobid) from cron.job
 where jobname in ('releve-utopya-demarrer','releve-utopya-lots','releve-utopya-accessoires','prix-concurrence');

select cron.schedule('releve-utopya-demarrer', '7 5,16 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/utopya-releve',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"demarrer"}'::jsonb,
    timeout_milliseconds := 150000) $$);
select cron.schedule('releve-utopya-lots', '12-57/5 5,6,16,17 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/utopya-releve',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"lot"}'::jsonb,
    timeout_milliseconds := 150000) $$);
select cron.schedule('releve-utopya-accessoires', '2-57/5 7,18 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/utopya-releve',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"accessoires"}'::jsonb,
    timeout_milliseconds := 150000) $$);
select cron.schedule('prix-concurrence', '20-55/5 8,19 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/prix-concurrence',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"lot"}'::jsonb,
    timeout_milliseconds := 150000) $$);

-- ── 5. Galeries photo (copiées depuis les fiches Utopya par utopya-releve, action « photos ») ──
alter table public.boutique_produits add column if not exists galerie jsonb;
alter table public.boutique_produits add column if not exists galerie_le timestamptz;
comment on column public.boutique_produits.galerie is 'URL publiques (stockage boutique) des photos de l''article dans sa couleur exacte : face, dos, profils';

select cron.unschedule(jobid) from cron.job where jobname = 'releve-utopya-photos';
select cron.schedule('releve-utopya-photos', '32-57/5 6,17 * * *', $$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/utopya-releve',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"photos"}'::jsonb,
    timeout_milliseconds := 150000) $$);

-- ── 6. Catalogue public : galeries, descriptions et caractéristiques des modèles ──
create or replace function public.boutique_catalogue()
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'PH', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'm', m.marque, 'n', m.nom, 'img', m.image, 'ill', m.ill,
        'coque', m.coque, 'ch', m.chargeur, 'pitch', m.pitch, 'bio', m.bio, 'specs', m.specs, 'ecran', m.ecran,
        'of', coalesce((select jsonb_agg(jsonb_build_object('pid', p.id, 'cap', p.capacite_go, 'col', p.couleur, 'hex', p.couleur_hex,
              'prix', p.prix, 'st', boutique_dispo(p.id), 'etat', p.etat, 'grade', p.grade,
              'img', p.image,
              'gal', p.galerie) order by p.ordre)
           from boutique_produits p where p.actif and p.type = 'telephone' and p.modele_id = m.id), '[]'::jsonb)) order by m.ordre)
      from boutique_modeles m where m.actif), '[]'::jsonb),
    'AC', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'cat', p.categorie, 'n', p.nom, 'mk', p.marque_txt, 'pour', p.pour,
        'marque', p.marque, 'img', p.image, 'pho', p.pho, 'p', p.prix, 'st', boutique_dispo(p.id), 'd', p.description, 'c', p.carac,
        'etat', p.etat, 'compat', p.compat, 'gal', p.galerie) order by p.ordre)
      from boutique_produits p where p.actif and p.type = 'accessoire'), '[]'::jsonb),
    'parametres', boutique_parametres());
$function$;
