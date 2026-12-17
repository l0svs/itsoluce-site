-- Ajout automatique en boutique des smartphones arrivés en stock chez le fournisseur.
-- Le retrait est déjà automatique : boutique_dispo() renvoie 0 dès que le stock est épuisé.
-- Règles :
--  * offre active, en stock, version européenne, type mobile ;
--  * état Neuf, ou Reconditionné grade A (les grades B et C ne sont jamais ajoutés) ;
--  * une variante d'un modèle déjà actif en boutique est toujours ajoutée ;
--  * un nouveau modèle n'est créé que pour Apple, Samsung, Xiaomi ou Google, avec capacité et couleur
--    connues, prix d'achat d'au moins 120 € et hors tablettes et montres ;
--  * un modèle désactivé à la main n'est jamais réactivé ; une offre déjà liée n'est jamais recréée ;
--  * prix de départ = plancher de marge de boutique_dispo arrondi en …9, ensuite aligné par prix-concurrence.

alter table public.boutique_produits add column if not exists ajout_auto timestamptz;
alter table public.boutique_modeles  add column if not exists ajout_auto timestamptz;

create or replace function public.boutique_norm(t text) returns text
language sql immutable set search_path = public as $$
  select trim(both '-' from regexp_replace(lower(translate(coalesce(t, ''),
    'àâäáãéèêëíìîïóòôöõúùûüçñÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')), '[^a-z0-9]+', '-', 'g'))
$$;

create or replace function public.boutique_ajout_auto() returns jsonb
language plpgsql security definer set search_path = public as $$
declare o record; mid text; mo boutique_modeles; hex text; prix numeric; n_prod int := 0; n_mod int := 0;
begin
  for o in
    select * from utopya_offres u
     where u.actif and coalesce(u.stock, 0) > 0 and not coalesce(u.version_us, false) and u.type = 'mobile'
       and (u.etat = 'Neuf' or (u.etat = 'Reconditionné' and u.grade = 'A'))
       and not exists (select 1 from boutique_produits p where p.utopya_sku = u.sku)
     order by u.sku
  loop
    mo := null; hex := null;
    -- 1. modèle : même modèle fournisseur déjà vendu, sinon même nom, sinon création
    select m.* into mo from boutique_modeles m
      join boutique_produits p on p.modele_id = m.id
      join utopya_offres u2 on u2.sku = p.utopya_sku
     where u2.marque = o.marque and u2.modele = o.modele
     order by m.actif desc limit 1;
    if not found then
      select m.* into mo from boutique_modeles m
       where lower(m.marque) = lower(o.marque) and boutique_norm(m.nom) = boutique_norm(o.modele)
       order by m.actif desc limit 1;
    end if;
    if found and not mo.actif then
      -- un actif du même nom existe-t-il (doublon historique) ?
      select m.* into mo from boutique_modeles m
       where m.actif and lower(m.marque) = lower(o.marque) and boutique_norm(m.nom) = boutique_norm(mo.nom) limit 1;
      if not found then continue; end if;   -- modèle retiré volontairement
    end if;
    if mo.id is null then
      if o.marque not in ('Apple', 'Samsung', 'Xiaomi', 'Google') or o.capacite_go is null or o.couleur is null
         or o.prix < 120 or o.modele ~* '(tab|ipad|pad|watch|fold ?pad)' then continue; end if;
      mid := case when o.marque = 'Apple' then 'ap-' else '' end || boutique_norm(o.modele);
      if exists (select 1 from boutique_modeles where id = mid) then continue; end if;
      insert into boutique_modeles (id, marque, nom, ordre, actif, chargeur, ajout_auto)
      values (mid, o.marque, o.modele, coalesce((select max(ordre) from boutique_modeles), 0) + 1, true,
              case when o.marque = 'Apple' then 'uch110707' else 'uch470557' end, now())
      returning * into mo;
      n_mod := n_mod + 1;
    end if;
    -- 2. couleur : celle déjà utilisée en boutique pour ce nom, sinon correspondance par mot-clé
    select p.couleur_hex into hex from boutique_produits p
     where lower(p.couleur) = lower(o.couleur) and p.couleur_hex is not null
     group by p.couleur_hex order by count(*) desc limit 1;
    if hex is null then
      hex := case
        when o.couleur ~* 'noir|graphite|minuit|sid[ée]ral' then '#1d1d1f'
        when o.couleur ~* 'blanc|argent|lumi[eè]re' then '#f2f2f2'
        when o.couleur ~* 'bleu' then '#3e6fb0'
        when o.couleur ~* 'vert' then '#6f9e6a'
        when o.couleur ~* 'violet|lavande|mauve' then '#9a86c4'
        when o.couleur ~* 'rose' then '#f2b8c6'
        when o.couleur ~* 'rouge' then '#c8362c'
        when o.couleur ~* 'jaune' then '#f3d55b'
        when o.couleur ~* 'or|gold|cr[eè]me|beige' then '#e8d6b5'
        when o.couleur ~* 'titane' then '#a8a39b'
        when o.couleur ~* 'gris' then '#8e8e93'
        else '#c7c7cc' end;
    end if;
    -- 3. prix de départ au plancher de marge, arrondi en …9
    prix := ceil((o.prix + greatest(40, round(o.prix * 0.08, 2)) + 1) / 10) * 10 - 1;
    insert into boutique_produits (id, type, categorie, modele_id, etat, grade, capacite_go, couleur, couleur_hex,
                                   nom, prix, image, utopya_sku, ordre, actif, ajout_auto)
    values ('u' || o.sku, 'telephone', 'phones', mo.id,
            case when o.etat = 'Neuf' then 'neuf' else 'reco' end, case when o.etat = 'Neuf' then null else 'A' end,
            o.capacite_go, o.couleur, hex, mo.nom, prix, coalesce(o.image, mo.image), o.sku,
            coalesce((select max(ordre) from boutique_produits), 0) + 1, true, now())
    on conflict (id) do nothing;
    if found then n_prod := n_prod + 1; end if;
  end loop;
  return jsonb_build_object('produits', n_prod, 'modeles', n_mod);
end $$;

revoke all on function public.boutique_ajout_auto() from public, anon, authenticated;
revoke all on function public.boutique_norm(text) from public, anon, authenticated;

-- Après chaque relevé (matin et soir), avant la recopie des photos, puis une seconde fois une fois les lots terminés.
select cron.unschedule(jobid) from cron.job where jobname = 'boutique-ajout-auto';
select cron.schedule('boutique-ajout-auto', '30 6,7,17,18 * * *', $$ select public.boutique_ajout_auto() $$);
