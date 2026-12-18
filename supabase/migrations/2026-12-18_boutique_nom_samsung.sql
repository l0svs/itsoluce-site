-- Produits : « Samsung Galaxy … », jamais « Galaxy … » seul (ajout automatique, relevés, ERP).
-- Les noms des modèles (boutique_modeles.nom) ne changent pas : ils servent à reconnaître
-- les offres Utopya ; le site ajoute la marque à l'affichage.
create or replace function public.boutique_nom_samsung() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.nom ~ '^Galaxy\M' then new.nom := 'Samsung ' || new.nom; end if;
  if new.pour ~ '^Galaxy\M' then new.pour := 'Samsung ' || new.pour; end if;
  return new;
end $$;
revoke all on function public.boutique_nom_samsung() from public, anon, authenticated;
drop trigger if exists boutique_nom_samsung on public.boutique_produits;
create trigger boutique_nom_samsung before insert or update of nom, pour on public.boutique_produits
  for each row execute function public.boutique_nom_samsung();
update public.boutique_produits set nom = nom where nom ~ '^Galaxy\M' or pour ~ '^Galaxy\M';
