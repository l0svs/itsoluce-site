-- Boutique : uniquement du neuf ou du reconditionné grade A. Toute offre reconditionnée
-- d'un autre grade (ou sans grade) est retirée de la vente, à l'ajout comme à la mise à jour.
update boutique_produits set grade='A' where id='umo126479' and etat='reco' and grade is null;
update boutique_produits set actif=false where etat='reco' and grade is distinct from 'A' and actif;
create or replace function boutique_grade_a_seul() returns trigger language plpgsql set search_path=public as $$
begin
  if new.etat = 'reco' and new.grade is distinct from 'A' then new.actif := false; end if;
  if new.etat is not null and new.etat not in ('neuf','reco') then new.actif := false; end if;
  return new;
end $$;
drop trigger if exists boutique_grade_a_seul on boutique_produits;
create trigger boutique_grade_a_seul before insert or update on boutique_produits
  for each row execute function boutique_grade_a_seul();
