-- Mot de passe réellement choisi par le client (inscription avec mot de passe, ou changement de mot de passe).
-- Les comptes créés par l'administration reçoivent un hash aléatoire de Supabase : il ne compte pas.
create or replace function public.espace_marquer_mdp()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if tg_op = 'INSERT' then
    if new.raw_user_meta_data ? 'conditions_le' then
      new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || '{"mdp_choisi": true}';
    end if;
  elsif new.encrypted_password is distinct from old.encrypted_password and coalesce(new.encrypted_password, '') <> '' then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || '{"mdp_choisi": true}';
  end if;
  return new;
end $$;
revoke execute on function public.espace_marquer_mdp() from public, anon, authenticated;
drop trigger if exists espace_marquer_mdp on auth.users;
create trigger espace_marquer_mdp before insert or update of encrypted_password on auth.users
  for each row execute function public.espace_marquer_mdp();

-- Comptes existants : inscrits eux-mêmes, comptes de gestion, ou déjà connectés au moins une fois (prudence).
update auth.users u set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"mdp_choisi": true}'
 where raw_user_meta_data ? 'conditions_le' or last_sign_in_at is not null
    or exists (select 1 from public.profils p where p.id = u.id);

create or replace function public.espace_utilisateur_par_email(p_email text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', u.id, 'confirme', u.email_confirmed_at is not null,
    'mdp', coalesce((u.raw_app_meta_data->>'mdp_choisi')::boolean, false),
    'connecte', u.last_sign_in_at is not null)
    from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
$$;
revoke execute on function public.espace_utilisateur_par_email(text) from public, anon, authenticated;
