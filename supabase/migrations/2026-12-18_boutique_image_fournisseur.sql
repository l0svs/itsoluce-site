-- Jamais de lien d'image vers le site du fournisseur dans la boutique (il apparaîtrait dans le code des pages).
-- L'action « photos » de utopya-releve copie ensuite la galerie dans le stockage Supabase et remplit l'image.
create or replace function public.boutique_image_locale() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.image ~* '^https?://([a-z0-9-]+\.)*utopya\.' then new.image := null; end if;
  return new;
end $$;
drop trigger if exists boutique_image_locale on public.boutique_produits;
create trigger boutique_image_locale before insert or update of image on public.boutique_produits
  for each row execute function public.boutique_image_locale();
update public.boutique_produits set image = null where image ~* '^https?://([a-z0-9-]+\.)*utopya\.';
