-- ═══════════════════════════════════════════════════════════
--  1. Planning : un rendez-vous avec une durée passe tout seul en
--     « terminé » à la fin de cette durée (l'ERP l'affiche « en cours »
--     entre l'heure de début et l'heure de fin).
--     termine_auto_le : rempli quand le serveur l'a terminé, ou quand il a
--     été rouvert à la main après l'heure de fin ; il n'est alors plus
--     terminé automatiquement.
-- ═══════════════════════════════════════════════════════════
alter table public.rendezvous add column if not exists termine_auto_le timestamptz;

create or replace function public.rdv_terminer_passes()
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update rendezvous set termine = true, termine_auto_le = now()
   where termine is not true and termine_auto_le is null and supprime_le is null
     and date_fin is not null and date_fin <= now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.rdv_terminer_passes() from public, anon, authenticated;

select cron.unschedule('rdv-termines') where exists (select 1 from cron.job where jobname = 'rdv-termines');
select cron.schedule('rdv-termines', '*/5 * * * *', $cron$select public.rdv_terminer_passes()$cron$);

-- ═══════════════════════════════════════════════════════════
--  2. Packs : chronomètre d'intervention chez le client.
--     Démarré : chrono_debut. Arrêté : chrono_fin (la durée attend d'être
--     notée dans l'intervention). Les deux sont vidés une fois notée ou
--     effacée. Stocké en base : il continue de tourner même si la page est
--     fermée, et il est visible depuis n'importe quel appareil connecté.
-- ═══════════════════════════════════════════════════════════
alter table public.packs
  add column if not exists chrono_debut timestamptz,
  add column if not exists chrono_fin timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'packs_chrono_coherent') then
    alter table public.packs add constraint packs_chrono_coherent
      check (chrono_fin is null or (chrono_debut is not null and chrono_fin >= chrono_debut));
  end if;
end $$;

-- Démarrer / arrêter / effacer le chronomètre d'un pack (la table packs
-- n'est pas modifiable directement depuis l'ERP : tout passe par ici).
create or replace function public.pack_chrono(p_pack bigint, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p packs;
begin
  if not peut_ecrire(array['clients','reparations']) then raise exception 'Droits insuffisants.'; end if;
  select * into p from packs where id = p_pack for update;
  if not found then raise exception 'Pack introuvable.'; end if;
  if p_action = 'demarrer' then
    if p.statut <> 'actif' then raise exception 'Ce pack n''est pas actif.'; end if;
    if p.chrono_debut is not null and p.chrono_fin is null then raise exception 'Le chrono tourne déjà.'; end if;
    if p.chrono_fin is not null then raise exception 'Note d''abord l''intervention du chrono arrêté (ou efface-le).'; end if;
    update packs set chrono_debut = now(), chrono_fin = null where id = p.id returning * into p;
  elsif p_action = 'arreter' then
    if p.chrono_debut is null or p.chrono_fin is not null then raise exception 'Aucun chrono en cours.'; end if;
    update packs set chrono_fin = now() where id = p.id returning * into p;
  elsif p_action = 'effacer' then
    update packs set chrono_debut = null, chrono_fin = null where id = p.id returning * into p;
  else
    raise exception 'Action inconnue.';
  end if;
  return jsonb_build_object('chrono_debut', p.chrono_debut, 'chrono_fin', p.chrono_fin);
end $$;
revoke execute on function public.pack_chrono(bigint, text) from public, anon;
grant execute on function public.pack_chrono(bigint, text) to authenticated;

-- ═══════════════════════════════════════════════════════════
--  3. Packs Famille et Pro (1 intervention par mois, non reportée) :
--     un mois écoulé sans intervention décomptée est décompté tout seul
--     (ligne « Intervention du mois non utilisée » dans le journal), le
--     lendemain de la fin de la période. Supprimer cette ligne dans l'ERP
--     permet de noter à la place une intervention oubliée de ce mois-là.
-- ═══════════════════════════════════════════════════════════
alter table public.pack_interventions drop constraint if exists pack_interventions_type_check;
alter table public.pack_interventions add constraint pack_interventions_type_check
  check (type = any (array['domicile', 'travail', 'depot', 'non_utilisee']));

create or replace function public.pack_decompter_mois_non_utilises()
returns integer language plpgsql security definer set search_path = public as $$
declare
  p packs; k int; deb date; fin date; n int := 0;
  auj date := (now() at time zone 'Europe/Brussels')::date;
begin
  for p in select * from packs where statut = 'actif' and par_mois and date_debut is not null loop
    k := 0;
    loop
      deb := (p.date_debut + make_interval(months => k))::date;
      fin := (p.date_debut + make_interval(months => k + 1))::date - 1;
      exit when fin >= auj or deb > p.date_fin;
      if not exists (select 1 from pack_interventions where pack_id = p.id and decompte > 0
                      and date_inter between deb and fin)
         and coalesce((select sum(decompte) from pack_interventions where pack_id = p.id), 0) < p.interventions_total then
        insert into pack_interventions (pack_id, date_inter, type, description, decompte, hydrogels)
        values (p.id, least(fin, p.date_fin), 'non_utilisee',
                'Intervention du mois non utilisée (période du ' || to_char(deb, 'DD/MM/YYYY') || ' au ' || to_char(fin, 'DD/MM/YYYY') || ') : non reportable.',
                1, 0);
        n := n + 1;
      end if;
      k := k + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function public.pack_decompter_mois_non_utilises() from public, anon, authenticated;

select cron.unschedule('pack-mois-non-utilises') where exists (select 1 from cron.job where jobname = 'pack-mois-non-utilises');
select cron.schedule('pack-mois-non-utilises', '23 1 * * *', $cron$select public.pack_decompter_mois_non_utilises()$cron$);
