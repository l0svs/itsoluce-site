-- Mails programmés (page Mails › Programmer).
-- Le mail complet est rangé ici, pièces jointes comprises (base64), puis
-- envoyé par la fonction « mail » à l'heure prévue (tâche pg_cron chaque
-- minute, qui n'appelle la fonction que si un mail est dû).
-- Envoyé : la ligne est effacée (le mail est dans « Envoyés »).
create table if not exists public.mail_programmes (
  id bigint generated always as identity primary key,
  a text[] not null,
  cc text[] not null default '{}',
  objet text not null,
  corps text not null default '',
  repondre_a_id bigint,
  transfert_de_id bigint,
  pieces jsonb not null default '[]'::jsonb,
  signature_html text,
  signature_texte text,
  envoyer_le timestamptz not null,
  statut text not null default 'programme',
  erreur text,
  cree_par uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mail_programmes_statut check (statut in ('programme', 'envoi', 'echec')),
  constraint mail_programmes_dest check (cardinality(a) between 1 and 10 and cardinality(cc) <= 10),
  constraint mail_programmes_objet check (char_length(objet) between 1 and 300),
  constraint mail_programmes_corps check (char_length(corps) <= 100000),
  constraint mail_programmes_pieces check (jsonb_typeof(pieces) = 'array' and octet_length(pieces::text) <= 14500000)
);
create index if not exists mail_programmes_dus on public.mail_programmes (statut, envoyer_le);

alter table public.mail_programmes enable row level security;
-- Mêmes droits que les brouillons : la page Mails.
create policy mail_programmes_lire on public.mail_programmes for select to authenticated using (a_acces(array['messages']));
create policy mail_programmes_creer on public.mail_programmes for insert to authenticated with check (peut_ecrire(array['messages']));
create policy mail_programmes_modifier on public.mail_programmes for update to authenticated using (peut_ecrire(array['messages'])) with check (peut_ecrire(array['messages']));
create policy mail_programmes_supprimer on public.mail_programmes for delete to authenticated using (peut_ecrire(array['messages']));
revoke all on public.mail_programmes from anon;
grant select, insert, update, delete on public.mail_programmes to authenticated;

-- Envoi automatique : chaque minute, et seulement si un mail est dû (ou un
-- envoi bloqué à signaler), pour ne pas réveiller la fonction pour rien.
select cron.unschedule('mail-programmes') where exists (select 1 from cron.job where jobname = 'mail-programmes');
select cron.schedule('mail-programmes', '* * * * *', $cron$
  select net.http_post(
    url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/mail',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-mail-jeton', (select jeton from public.mail_jeton where id = 1)
    ),
    body := '{"action":"programmes"}'::jsonb,
    timeout_milliseconds := 150000
  )
  where exists (
    select 1 from public.mail_programmes
    where (statut = 'programme' and envoyer_le <= now())
       or (statut = 'envoi' and updated_at < now() - interval '15 minutes')
  );
$cron$);
