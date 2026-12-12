-- Statut du dossier quand une commande lui est rattachée après coup
-- (commande trouvée dans les mails puis rattachée depuis Stock ou Réparations).
--
-- Avant : l'automatisme ne réagissait qu'au changement de statut de la commande.
-- Maintenant, il réagit aussi au rattachement, avec les mêmes règles :
--   commande commandée ou expédiée → dossier « en attente · pièce »
--   commande reçue ou annulée      → dossier repris s'il n'attendait plus que cette pièce

create or replace function public.trg_commande_statut_dossier()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare st text; mo text;
begin
  if new.reparation_id is null then return null; end if;
  if tg_op = 'UPDATE' and new.statut is not distinct from old.statut
     and new.reparation_id is not distinct from old.reparation_id then return null; end if;
  select statut, attente_motif into st, mo from reparations where id = new.reparation_id;
  if new.statut in ('commandee', 'expediee') and st in ('recu', 'encours', 'attente') then
    perform rep_avancer(new.reparation_id, 'attente', 'piece');
  elsif new.statut in ('recue', 'annulee') and st = 'attente' and mo = 'piece'
        and not rep_commande_en_cours(new.reparation_id) then
    perform rep_avancer(new.reparation_id, 'encours');
  end if;
  return null;
end $$;

drop trigger if exists z_commande_statut_dossier on public.commandes_pieces;
create trigger z_commande_statut_dossier
  after insert or update of statut, reparation_id on public.commandes_pieces
  for each row execute function public.trg_commande_statut_dossier();
