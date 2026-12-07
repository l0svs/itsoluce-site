-- Recherche tolérante du Catalogue : liste des modèles cités par Foneday.
-- Chaque modèle de « suitable_for » (liste séparée par des virgules) une
-- seule fois, avec sa marque et le nombre de pièces en stock.
-- Un seul objet JSON : pas de limite de lignes de l'API.
-- SECURITY INVOKER : la lecture suit la règle d'accès de foneday_produits
-- (page Catalogue).
create or replace function public.foneday_modeles()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_array(m, b, n) order by n desc, m), '[]'::jsonb)
  from (
    select trim(x) as m,
           max(regexp_replace(coalesce(model_brand, ''), '^For\s+', '', 'i')) as b,
           count(*) filter (where instock) as n
    from public.foneday_produits,
         unnest(string_to_array(suitable_for, ',')) as x
    where suitable_for is not null and trim(x) <> ''
    group by trim(x)
  ) t;
$$;

revoke execute on function public.foneday_modeles() from public, anon;
grant execute on function public.foneday_modeles() to authenticated;
