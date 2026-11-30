-- ═══════════════════════════════════════════════════════════
--  Dossier de réparation rouvert : le motif d'annulation (ou de « non
--  réparable ») ne s'applique plus, il est effacé. Vaut pour toutes les
--  façons de rouvrir un dossier (ERP, automatismes, annulation de devis).
-- ═══════════════════════════════════════════════════════════
create or replace function public.trg_reparation_motif_reouverture()
returns trigger language plpgsql set search_path = public as $$
begin
  if OLD.statut in ('annule', 'non_reparable') and NEW.statut not in ('annule', 'non_reparable') then
    NEW.motif := null;
  end if;
  return NEW;
end $$;
revoke execute on function public.trg_reparation_motif_reouverture() from public, anon, authenticated;
drop trigger if exists b_reparation_motif_reouverture on public.reparations;
create trigger b_reparation_motif_reouverture before update of statut on public.reparations
  for each row execute function public.trg_reparation_motif_reouverture();

-- Dossiers déjà rouverts qui gardaient leur ancien motif (ex. REP-0042).
update public.reparations set motif = null
 where motif is not null and statut not in ('annule', 'non_reparable');
