-- Litiges : tests de l'appareil remis devant le client, état de la batterie et photos de preuve.
-- Les photos vont dans un bucket privé, sans suppression possible (preuve).
alter table public.litiges
  add column if not exists tests text[] not null default '{}',
  add column if not exists batterie_pct smallint check (batterie_pct between 0 and 100),
  add column if not exists photos jsonb not null default '[]'::jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('litiges', 'litiges', false, 15728640, array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists litiges_photos_lire on storage.objects;
drop policy if exists litiges_photos_creer on storage.objects;
create policy litiges_photos_lire on storage.objects for select to authenticated
  using (bucket_id = 'litiges' and public.a_acces(array['gestion','reparations']));
create policy litiges_photos_creer on storage.objects for insert to authenticated
  with check (bucket_id = 'litiges' and public.peut_ecrire(array['gestion','reparations']));
-- Aucune politique de modification ni de suppression : une photo déposée reste.

create or replace function public.trg_litiges_verrou() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  new.updated_at := now();
  if new.statut is distinct from old.statut and not (
       (old.statut = 'brouillon' and new.statut in ('envoye','annule'))
    or (old.statut = 'envoye' and new.statut in ('signe','annule'))
    or (old.statut = 'signe' and new.statut = 'clos')) then
    raise exception 'Changement de statut impossible (% → %).', old.statut, new.statut;
  end if;
  if old.statut <> 'brouillon' then
    if new.texte is distinct from old.texte or new.client_nom is distinct from old.client_nom
       or new.client_email is distinct from old.client_email or new.jeton is distinct from old.jeton
       or new.tests is distinct from old.tests or new.batterie_pct is distinct from old.batterie_pct
       or new.signe_le is distinct from old.signe_le and old.signe_le is not null
       or new.signe_nom is distinct from old.signe_nom and old.signe_nom is not null
       or new.texte_sha256 is distinct from old.texte_sha256 and old.texte_sha256 is not null then
      raise exception 'Cet accord a déjà été envoyé au client : il ne peut plus être modifié. Annule-le et crée un nouvel accord si besoin.';
    end if;
    -- Après l'envoi, on peut encore ajouter des photos, jamais en retirer.
    if not (old.photos <@ new.photos) then
      raise exception 'Une photo de preuve ne peut plus être retirée après l''envoi de l''accord.';
    end if;
  end if;
  if (new.statut = 'signe' and old.statut <> 'signe'
      or new.signe_le is distinct from old.signe_le or new.signe_nom is distinct from old.signe_nom
      or new.signe_ip is distinct from old.signe_ip or new.texte_sha256 is distinct from old.texte_sha256)
     and coalesce(current_setting('litiges.signature', true), '') <> '1' then
    raise exception 'Seul le client peut signer l''accord, depuis son lien.';
  end if;
  return new;
end $$;
