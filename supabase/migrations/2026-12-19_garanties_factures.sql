-- ═══ Garanties : calculées sur les factures encaissées, plus sur les dossiers ═══
--
-- Avant : une garantie par dossier de réparation « prêt » ou « rendu », à partir
-- de sa date de fin d'intervention, qu'il ait été payé ou non.
-- Maintenant : une garantie n'existe que si une facture a été réellement
-- encaissée (statut « payee », non supprimée, non annulée par une note de crédit
-- totale). Chaque ligne de la facture est classée :
--   - ligne qui commence par « Remplacement » ou « Réparation » : réparation ;
--   - prestation sans garantie (livraison, diagnostic, transfert de données,
--     nettoyage, virus, Pack Sérénité, acompte…) : ignorée ;
--   - réparation : garantie commerciale de « garantie_mois » mois (3 par défaut),
--     à partir de la restitution (dossier « rendu »), jamais avant l'encaissement ;
--   - produit vendu : garantie légale de 2 ans (neuf) ou 1 an (reconditionné),
--     à partir de la livraison pour une commande boutique (rien tant que le
--     colis n'est pas livré), sinon à partir de l'encaissement.
--
-- Une ligne de la vue = une garantie : toutes les lignes « réparation » d'une
-- facture n'en font qu'une, chaque produit vendu en fait une.

alter table public.reparations add column if not exists garantie_facture_id bigint references public.factures(id) on delete set null;
create index if not exists reparations_garantie_facture_idx on public.reparations (garantie_facture_id) where garantie_facture_id is not null;
comment on column public.reparations.garantie_facture_id is 'Retour sous garantie : facture encaissée qui ouvre la garantie (voir la vue garanties).';

create or replace view public.garanties with (security_invoker = true) as
with fac as (
  select f.id, f.numero, f.date_paiement, f.client_id, f.client_nom, f.total, f.lignes,
    coalesce(f.reparation_id, (select r.id from public.reparations r
      where r.converti_facture_id = f.id and r.supprime_le is null order by r.id limit 1)) as rep_id,
    (select c.id from public.boutique_commandes c where c.facture_id = f.id limit 1) as cmd_id,
    coalesce((select sum(abs(n.total)) from public.factures n
      where n.facture_origine_id = f.id and n.type_document = 'note_credit' and n.supprime_le is null), 0) as credite
  from public.factures f
  where f.type_document = 'facture' and f.statut = 'payee' and f.supprime_le is null
    and f.numero is not null and f.date_paiement is not null
),
lig as (
  select fa.*, r.numero as rep_numero, r.statut as rep_statut, r.appareil, r.modele, (r.date_fin at time zone 'Europe/Brussels')::date as rep_fin,
    c.numero as cmd_numero, c.livraison, (c.livree_le at time zone 'Europe/Brussels')::date as livree,
    l.n, l.x ->> 'description' as libelle, coalesce(nullif(l.x ->> 'total', '')::numeric, 0) as montant,
    lower(coalesce(l.x ->> 'description', '')) as d
  from fac fa
  left join public.reparations r on r.id = fa.rep_id and r.supprime_le is null
  left join public.boutique_commandes c on c.id = fa.cmd_id
  cross join lateral jsonb_array_elements(case when jsonb_typeof(fa.lignes) = 'array' then fa.lignes else '[]'::jsonb end) with ordinality as l(x, n)
  where fa.credite < abs(fa.total) or fa.total = 0
),
classe as (
  select lig.*,
    case
      when montant <= 0 then 'aucune'
      when d ~ '(^|— |- )\s*(remplacement|r[ée]paration)' then 'reparation'
      when d ~ 'protection|coque|film|verre tremp|chargeur|c[âa]ble|adaptateur|[ée]couteur|housse|[ée]tui' then 'produit'
      when d ~ '(^|\W)(livraison|frais|acompte|remise|d[ée]placement)(\W|$)|diagnostic|transfert de donn|pack s[ée]r[ée]nit|nettoyage|optimisation|virus|malware|assistance|conseil|formation|installation|configuration|sauvegarde|r[ée]cup[ée]ration de donn' then 'aucune'
      when d ~ 'remplacement|r[ée]paration|batterie|connecteur|port de charge|[ée]cran|vitre|ch[âa]ssis|cam[ée]ra|haut-parleur|micro|bouton|soudure|carte m[èe]re|nappe|lentille|face id|touch id' then 'reparation'
      when cmd_id is not null or d ~ 'reconditionn|occasion|neuf' then 'produit'
      when rep_id is not null then 'reparation'
      else 'produit'
    end as genre,
    d ~ 'reconditionn|occasion|seconde main' as reco
  from lig
),
mois_rep as (
  select greatest(1, coalesce(nullif(regexp_replace((select valeur from public.settings where cle = 'garantie_mois' limit 1), '\D', '', 'g'), '')::int, 3)) as m
),
g as (
  -- Réparations : une garantie par facture.
  select 'R' || c.id as cle, 'reparation'::text as type, c.id as facture_id, c.numero as facture_numero, c.date_paiement,
    c.client_id, c.client_nom, c.rep_id as reparation_id, max(c.rep_numero) as reparation_numero, max(c.cmd_numero) as commande_numero,
    case when nullif(trim(max(c.modele)), '') is not null then trim(concat_ws(' ', max(c.appareil), max(c.modele))) else min(c.libelle) end as objet,
    string_agg(c.libelle, ' · ' order by c.n) as detail, sum(c.montant) as montant,
    -- Départ : restitution de l'appareil (dossier « rendu »), jamais avant l'encaissement.
    case when c.rep_id is null then c.date_paiement
         when max(c.rep_statut) = 'rendu' then greatest(c.date_paiement, max(c.rep_fin)) end as debut,
    (select m from mois_rep) as mois, c.credite > 0 as credit_partiel
  from classe c where c.genre = 'reparation' and coalesce(c.rep_statut, '') not in ('non_reparable', 'annule')
  group by c.id, c.numero, c.date_paiement, c.client_id, c.client_nom, c.rep_id, c.credite
  union all
  -- Produits : une garantie par ligne.
  select 'P' || c.id || '-' || c.n, case when c.reco then 'vente_reco' else 'vente_neuf' end, c.id, c.numero, c.date_paiement,
    c.client_id, c.client_nom, c.rep_id, c.rep_numero, c.cmd_numero,
    c.libelle, c.libelle, c.montant,
    case when c.cmd_id is null then c.date_paiement else c.livree end,
    case when c.reco then 12 else 24 end, c.credite > 0
  from classe c where c.genre = 'produit'
)
select g.*,
  (g.debut + make_interval(months => g.mois))::date as fin,
  case when g.debut is null then 'attente'
       when (g.debut + make_interval(months => g.mois))::date >= (now() at time zone 'Europe/Brussels')::date then 'active'
       else 'expiree' end as etat,
  (select count(*) from public.reparations r where r.supprime_le is null
     and (r.garantie_facture_id = g.facture_id or (g.reparation_id is not null and r.garantie_de_id = g.reparation_id)))::int as retours
from g;

comment on view public.garanties is 'Garanties issues des factures encaissées (réparations : garantie_mois ; produits : 24 mois neuf, 12 mois reconditionné). Lue par l''ERP (droits des tables sous-jacentes) et par espace_donnees().';
revoke all on public.garanties from anon;
grant select on public.garanties to authenticated;

-- Espace client : même source que l'ERP.
--  - réparations : « sous_garantie » veut dire « encore couverte » (il valait
--    « retour sous garantie », d'où « garantie terminée » affiché à tort) ;
--  - garanties : la liste des garanties du client (réparations et produits).
create or replace function public.espace_donnees()
returns jsonb language plpgsql security definer set search_path = public as $function$
declare cid bigint; c clients; u auth.users;
begin
  select * into u from auth.users where id = auth.uid();
  if not found or u.email_confirmed_at is null then return null; end if;
  cid := espace_lier();
  if cid is not null then select * into c from clients where id = cid; end if;
  return jsonb_build_object(
    'compte', jsonb_build_object('email', lower(u.email), 'meta', coalesce(u.raw_user_meta_data, '{}'::jsonb), 'cree_le', u.created_at),
    'client', case when cid is null then null else jsonb_build_object('nom', c.nom, 'email', c.email, 'telephone', c.telephone, 'adresse', c.adresse) end,
    'packs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nom', p.nom, 'formule', p.formule, 'statut', p.statut, 'date_debut', p.date_debut, 'date_fin', p.date_fin,
        'interventions_total', p.interventions_total, 'hydrogels_total', p.hydrogels_total,
        'etat', pack_etat(p),
        'journal', coalesce((select jsonb_agg(jsonb_build_object('date', i.date_inter, 'type', i.type,
                     'description', i.description, 'decompte', i.decompte, 'hydrogels', i.hydrogels)
                     order by i.date_inter desc, i.id desc)
                   from pack_interventions i where i.pack_id = p.id), '[]'::jsonb)
      ) order by p.id desc) from packs p where cid is not null and p.client_id = cid and p.statut <> 'en_attente'), '[]'::jsonb),
    'factures', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'numero', f.numero,
        'date', f.date_emission, 'total', f.total, 'type', f.type_document, 'statut', f.statut, 'notes', f.notes)
        order by f.date_emission desc, f.id desc)
      from factures f where cid is not null and f.client_id = cid and f.emise_le is not null and f.supprime_le is null), '[]'::jsonb),
    'commandes', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'numero', b.numero, 'date', b.created_at, 'statut', b.statut,
        'livraison', b.livraison, 'adresse', b.rue || ', ' || b.cp || ' ' || b.ville, 'port', b.port, 'total', b.total,
        'lignes', b.lignes, 'suivi', b.suivi, 'paye_le', b.paye_le, 'expediee_le', b.expediee_le, 'livree_le', b.livree_le,
        'retract_le', b.retract_le, 'facture_id', b.facture_id, 'methode', b.methode) order by b.created_at desc)
      from boutique_commandes b where b.statut not in ('cree','echouee')
        and (lower(b.email) = lower(u.email) or (cid is not null and b.client_id = cid))), '[]'::jsonb),
    'reparations', coalesce((select jsonb_agg(jsonb_build_object('numero', r.numero, 'appareil', r.appareil, 'modele', r.modele,
        'panne', r.panne_description, 'statut', r.statut, 'date', r.created_at, 'date_fin', r.date_fin,
        'retour_garantie', r.garantie_de_id is not null or r.garantie_facture_id is not null,
        'sous_garantie', g.etat = 'active',
        'garantie_fin', g.fin)
        order by r.created_at desc)
      from reparations r
      left join lateral (select x.etat, x.fin from garanties x where x.type = 'reparation' and x.reparation_id = r.id
                         order by x.fin desc nulls last limit 1) g on true
      where cid is not null and r.client_id = cid and r.supprime_le is null), '[]'::jsonb),
    'garanties', coalesce((select jsonb_agg(jsonb_build_object('type', g.type, 'objet', g.objet, 'facture', g.facture_numero,
        'commande', g.commande_numero, 'reparation', g.reparation_numero, 'debut', g.debut, 'fin', g.fin, 'mois', g.mois, 'etat', g.etat)
        order by g.debut desc nulls first)
      from garanties g where (cid is not null and g.client_id = cid)
        or g.commande_numero in (select b.numero from boutique_commandes b where lower(b.email) = lower(u.email))), '[]'::jsonb),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('numero', d.numero, 'type', d.type, 'commande', d.commande_numero,
        'reparation', d.reparation_numero, 'appareil', d.appareil, 'description', d.description, 'statut', d.statut,
        'reponse', d.reponse, 'date', d.created_at, 'maj', d.updated_at) order by d.created_at desc)
      from espace_demandes d where d.user_id = u.id or lower(d.email) = lower(u.email)), '[]'::jsonb)
  );
end $function$;
