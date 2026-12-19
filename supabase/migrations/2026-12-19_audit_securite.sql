-- Audit de sécurité du 19/12/2026.
-- 1. Vue inutilisée (reliquat des coques) en SECURITY DEFINER, lisible par tout compte connecté
--    (clients de l'espace client compris) : supprimée.
drop view if exists public.boutique_cible_foneday;

-- 2. Demandes de l'espace client : réservées aux comptes de l'ERP actifs (et non à tout profil).
drop policy if exists "gestion demandes" on public.espace_demandes;
create policy "gestion demandes" on public.espace_demandes for all to authenticated
  using (public.compte_actif()) with check (public.compte_actif());

-- 3. Chemin de recherche figé (alerte du linter Supabase).
alter function public.suivi_rang(text) set search_path = public;
