-- ═══════════════════════════════════════════════════════════
--  Protections d'écran : découpes ratées.
--  Un film découpé puis raté (découpe ou pose) est noté depuis la page Stock
--  avec le bouton « Découpe ratée » : il sort du stock et il est compté.
--  Le bilan compare les films posés (factures émises + poses des packs,
--  comptés comme le décompte automatique du stock) aux films ratés.
--  Le suivi commence le jour de cette migration : les ratés d'avant
--  n'ont jamais été notés, ils ne sont pas inventés.
-- ═══════════════════════════════════════════════════════════

create table if not exists public.protection_ratees (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  cree_par uuid default auth.uid()
);
alter table public.protection_ratees enable row level security;
drop policy if exists protection_ratees_lire on public.protection_ratees;
create policy protection_ratees_lire on public.protection_ratees
  for select to authenticated using (a_acces(array['stock']));
grant select on public.protection_ratees to authenticated;

-- Date de début du suivi (gardée une seule fois).
insert into public.settings (cle, valeur)
select 'protection_ratees_depuis', to_char((now() at time zone 'Europe/Brussels')::date, 'YYYY-MM-DD')
 where not exists (select 1 from public.settings where cle = 'protection_ratees_depuis');

-- +1 : note un film raté et le sort du stock.
-- -1 : annule le dernier film raté noté et le remet en stock.
create or replace function public.protection_ratee(p_delta integer)
returns integer language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not peut_ecrire(array['stock']) then raise exception 'Accès refusé.'; end if;
  if p_delta = 1 then
    insert into protection_ratees default values;
    perform protection_stock_bouger(-1);
  elsif p_delta = -1 then
    select id into v_id from protection_ratees order by le desc, id desc limit 1;
    if v_id is null then raise exception 'Aucune découpe ratée à annuler.'; end if;
    delete from protection_ratees where id = v_id;
    perform protection_stock_bouger(1);
  else
    raise exception 'Valeur invalide.';
  end if;
  return (select count(*) from protection_ratees)::int;
end $$;
revoke execute on function public.protection_ratee(integer) from public, anon;
grant execute on function public.protection_ratee(integer) to authenticated;

-- Films posés et ratés entre deux dates (incluses).
create or replace function public.protection_compter(p_de date, p_a date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'vendues', (select coalesce(sum(greatest(1, round(case when coalesce(l->>'quantite', '') ~ '^[0-9]+([.][0-9]+)?$' then (l->>'quantite')::numeric else 1 end))), 0)::int
                  from factures f,
                       jsonb_array_elements(case when jsonb_typeof(f.lignes) = 'array' then f.lignes else '[]'::jsonb end) l
                 where f.numero is not null and f.supprime_le is null
                   and coalesce(f.type_document, 'facture') <> 'note_credit' and f.statut <> 'annulee'
                   and coalesce(f.date_emission, (f.emise_le at time zone 'Europe/Brussels')::date) between p_de and p_a
                   and l->>'description' ~* '^\s*protection d.[ée]cran'
                   and coalesce(l->>'prix_unitaire', '') ~ '^[0-9]+([.][0-9]+)?$' and (l->>'prix_unitaire')::numeric > 0),
    'packs', (select coalesce(sum(hydrogels), 0)::int from pack_interventions
               where coalesce(hydrogels, 0) > 0 and date_inter between p_de and p_a),
    'ratees', (select count(*)::int from protection_ratees
                where (le at time zone 'Europe/Brussels')::date between p_de and p_a));
$$;
revoke execute on function public.protection_compter(date, date) from public, anon, authenticated;

-- Bilan affiché dans Stock : ce mois-ci et depuis le début du suivi.
create or replace function public.protection_bilan()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_auj date := (now() at time zone 'Europe/Brussels')::date;
  v_depuis date;
  v_mois date;
begin
  if not a_acces(array['stock']) then raise exception 'Accès refusé.'; end if;
  select valeur::date into v_depuis from settings
   where cle = 'protection_ratees_depuis' and trim(valeur) ~ '^\d{4}-\d{2}-\d{2}$';
  v_depuis := coalesce(v_depuis, v_auj);
  v_mois := greatest(date_trunc('month', v_auj)::date, v_depuis);
  return jsonb_build_object(
    'stock_id', (select nullif(trim(valeur), '')::bigint from settings where cle = 'protection_stock_id' and trim(valeur) ~ '^[0-9]+$'),
    'depuis', v_depuis,
    'mois_de', v_mois,
    'mois', protection_compter(v_mois, v_auj),
    'total', protection_compter(v_depuis, v_auj));
end $$;
revoke execute on function public.protection_bilan() from public, anon;
grant execute on function public.protection_bilan() to authenticated;

-- Note de l'article : le bouton « − » n'est plus la façon de noter un raté.
update public.stock
   set notes = replace(notes, 'Découpe ratée : retire-la avec le bouton −.', 'Découpe ratée : bouton « Découpe ratée » (elle sort du stock et elle est comptée).')
 where id = (select nullif(trim(valeur), '')::bigint from public.settings where cle = 'protection_stock_id' and trim(valeur) ~ '^[0-9]+$')
   and notes like '%Découpe ratée : retire-la avec le bouton −.%';
