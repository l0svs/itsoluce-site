-- Appareils : uniquement Neuf ou Reconditionné grade A (jamais Fonctionnel, jamais grade B ou C).
-- Garde-fou en base : un reconditionné dont le grade n'est pas A ne peut pas être actif,
-- quelle que soit la source de la modification (relevé Utopya, ERP, ajout automatique).
create or replace function public.boutique_garde_grade() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.etat = 'reco' and new.actif and (
       (new.grade is not null and new.grade <> 'A')
    or coalesce(new.pour, '') ~* 'grade\s*[B-Z]\y'
    or coalesce(new.nom, '') ~* 'fonctionnel'
  ) then
    new.actif := false;
  end if;
  return new;
end $$;
revoke all on function public.boutique_garde_grade() from public, anon, authenticated;
drop trigger if exists boutique_garde_grade on public.boutique_produits;
create trigger boutique_garde_grade before insert or update on public.boutique_produits
  for each row execute function public.boutique_garde_grade();

-- Mise en conformité de l'existant
update public.boutique_produits set actif = actif where etat = 'reco';
-- Samsung : toujours « Samsung Galaxy … »
update public.boutique_produits set nom = 'Samsung ' || nom where marque = 'Samsung' and nom ~ '^Galaxy';
