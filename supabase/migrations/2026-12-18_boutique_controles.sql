-- Fiche de contrôle avant envoi : une par commande, créée automatiquement.
-- Usage interne uniquement (ERP) : jamais envoyée au client, jamais lisible côté site.
create table if not exists public.boutique_controles (
  commande_id uuid primary key references public.boutique_commandes(id) on delete cascade,
  articles jsonb not null default '[]'::jsonb,   -- un objet par article : serie, etat, batterie, tests, accessoires, remarques
  valide boolean not null default false,
  valide_le timestamptz,
  valide_par uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.boutique_controles enable row level security;
drop policy if exists boutique_controles_erp on public.boutique_controles;
create policy boutique_controles_erp on public.boutique_controles for all to authenticated
  using (public.a_acces(array['boutique'])) with check (public.a_acces(array['boutique']));
revoke all on public.boutique_controles from anon;

create or replace function public.boutique_controle_creer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into boutique_controles (commande_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke all on function public.boutique_controle_creer() from public, anon, authenticated;
drop trigger if exists boutique_controle_creer on public.boutique_commandes;
create trigger boutique_controle_creer after insert on public.boutique_commandes
  for each row execute function public.boutique_controle_creer();

insert into public.boutique_controles (commande_id) select id from public.boutique_commandes on conflict do nothing;
