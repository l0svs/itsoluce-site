-- ═══════════════════════════════════════════════════════════
--  Stock par usage, coût réel avec livraison et suivi de colis
--
--  1. Stock : usage « client » (commandée au cas par cas) ou « réserve »
--     (consommable acheté d'avance, seul cas où le seuil d'alerte compte),
--     livraison imputée à la pièce, dossier réservé, commande liée,
--     contrôle « posée mais toujours comptée ».
--  2. Fournisseurs : livraison gratuite dès un montant (franco).
--  3. Commandes de pièces : transporteur, n° et lien de suivi, frais de
--     port, état du colis (expédié, en route, livraison prévue, point
--     relais, livré).
--  4. Lecture automatique des mails Foneday et UPS recopiés dans la table
--     « mails » : la commande, le n° de suivi et l'état du colis se
--     mettent à jour seuls. Aucune IA : les mails ont toujours la même
--     forme, une lecture par motifs est plus fiable et ne coûte rien.
-- ═══════════════════════════════════════════════════════════

-- ── 1. Colonnes ─────────────────────────────────────────────
alter table public.stock
  add column if not exists usage text not null default 'client',
  add column if not exists livraison numeric(10,2),
  add column if not exists reparation_id bigint references public.reparations(id) on delete set null,
  add column if not exists commande_id bigint references public.commandes_pieces(id) on delete set null,
  add column if not exists controle_ok_le timestamptz;
do $$ begin
  alter table public.stock add constraint stock_usage_ck check (usage in ('client', 'reserve'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.stock add constraint stock_livraison_ck check (livraison is null or livraison >= 0);
exception when duplicate_object then null; end $$;

-- Les consommables et l'outillage s'achètent d'avance : ils passent en réserve.
update public.stock set usage = 'reserve'
 where usage = 'client' and categorie in ('Consommable', 'Outillage');

alter table public.fournisseurs
  add column if not exists franco numeric(10,2);
do $$ begin
  alter table public.fournisseurs add constraint fournisseurs_franco_ck check (franco is null or franco >= 0);
exception when duplicate_object then null; end $$;

alter table public.commandes_pieces
  add column if not exists transporteur text,
  add column if not exists numero_suivi text,
  add column if not exists lien_suivi text,
  add column if not exists frais_port numeric(10,2),
  add column if not exists suivi_etat text,
  add column if not exists livraison_prevue date,
  add column if not exists retrait_avant date,
  add column if not exists point_relais text,
  add column if not exists suivi_maj timestamptz,
  add column if not exists source text not null default 'manuel';
do $$ begin
  alter table public.commandes_pieces add constraint commandes_suivi_etat_ck
    check (suivi_etat is null or suivi_etat in ('expediee', 'en_route', 'livraison_prevue', 'point_relais', 'livree'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.commandes_pieces add constraint commandes_source_ck check (source in ('manuel', 'mail'));
exception when duplicate_object then null; end $$;
create index if not exists commandes_pieces_numero_idx on public.commandes_pieces (numero_commande);
create index if not exists commandes_pieces_suivi_idx on public.commandes_pieces (numero_suivi);
create index if not exists stock_reparation_idx on public.stock (reparation_id);

-- ── 2. Lecture d'un mail (fonction pure, sans écriture) ─────
create or replace function public.suivi_analyser_mail(p_de text, p_objet text, p_texte text, p_html text)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  de text := lower(coalesce(p_de, ''));
  obj text := coalesce(p_objet, '');
  tx text := coalesce(p_texte, '');
  ht text := replace(coalesce(p_html, ''), '&amp;', '&');
  plat text;
  r jsonb := '{}'::jsonb;
  m text[];
  v text;
  lignes text[];
  i int;
  art text := '';
begin
  plat := regexp_replace(tx, '\s+', ' ', 'g');

  -- Foneday : confirmation de commande et avis d'expédition.
  if de like '%@foneday.nl' or de like '%@foneday.shop' then
    m := regexp_match(obj || ' ' || plat, '#\s*(\d{6,})');
    if m is null then return null; end if;
    r := jsonb_build_object('source', 'foneday', 'numero', m[1]);

    if plat ~* '(trait[ée]e et transf[ée]r[ée]e|has been shipped|is verzonden|track and trace)'
       or obj ~* '(exp[ée]di[ée]e|shipped|verzonden)' then
      r := r || jsonb_build_object('type', 'expedition');
      m := regexp_match(plat, '(?:transf[ée]r[ée]e [àa]|transferred to|overgedragen aan)\s*:?\s*([A-Za-z][A-Za-z .-]{1,20}?)\s+(?:Vous|You|U kunt|Je kunt)', 'i');
      if m is not null then
        v := lower(btrim(m[1]));
        r := r || jsonb_build_object('transporteur',
          case v when 'ups' then 'UPS' when 'dhl' then 'DHL' when 'dpd' then 'DPD' when 'gls' then 'GLS'
                 when 'postnl' then 'PostNL' when 'bpost' then 'bpost' else initcap(v) end);
      end if;
      m := regexp_match(plat, 'Track (?:and|&) Trace\s*:?\s*([A-Z0-9]{8,40})', 'i');
      if m is not null then r := r || jsonb_build_object('suivi', m[1]); end if;
      m := regexp_match(ht, 'href="(https?://[^"]*(?:ups\.com|dhl\.|postnl\.|dpd\.|gls-|bpost\.)[^"]*)"', 'i');
      if m is not null then r := r || jsonb_build_object('lien', m[1]); end if;
    elsif obj ~* '(merci|bedankt|thank)' or plat ~* '(bien re[çc]u votre commande|received your order|bestelling ontvangen)' then
      r := r || jsonb_build_object('type', 'confirmation');
    else
      return null; -- factures, mots de passe, échanges avec le support : rien à suivre
    end if;

    m := regexp_match(plat, '(?:Frais de port|Shipping costs?|Verzendkosten)\s*€\s*([0-9]+[.,][0-9]{2})', 'i');
    if m is not null then r := r || jsonb_build_object('frais_port', replace(m[1], ',', '.')::numeric); end if;
    m := regexp_match(plat, '(?:Total TTC|Total incl|Totaal)[^€]{0,30}€\s*([0-9]+[.,][0-9]{2})', 'i');
    if m is not null then r := r || jsonb_build_object('total', replace(m[1], ',', '.')::numeric); end if;
    m := regexp_match(plat, '(?:Date|Datum)\s*:\s*(\d{4}-\d{2}-\d{2})');
    if m is not null then r := r || jsonb_build_object('date', m[1]); end if;

    -- Articles : lignes entre « Articles commandés » et « Sous-total ».
    m := regexp_match(tx, '(?:Articles command[ée]s|Ordered items|Bestelde artikelen)(.*?)(?:Sous-total|Subtotal|Subtotaal)', 'is');
    if m is not null then
      lignes := regexp_split_to_array(m[1], '\s*\n\s*');
      for i in 1 .. coalesce(array_length(lignes, 1), 0) loop
        v := btrim(lignes[i]);
        if v = '' or v ~ '^€' then continue; end if;
        if v ~ '^\d+\s*x\s*€' then
          art := art || ' (' || v || ')';
        else
          art := art || case when art = '' then '' else ', ' end || v;
        end if;
      end loop;
      if art <> '' then r := r || jsonb_build_object('articles', left(art, 1000)); end if;
    end if;
    return r;
  end if;

  -- UPS : alertes de livraison (UPS My Choice).
  if de like '%ups.com' then
    m := regexp_match(plat || ' ' || ht, '(1Z[0-9A-Z]{16})');
    if m is null then return null; end if;
    r := jsonb_build_object('source', 'ups', 'suivi', m[1], 'transporteur', 'UPS');
    m := regexp_match(plat, '(?:Invoice Number|Num[ée]ro de facture|Factuurnummer)\s*:?\s*(\d{6,})', 'i');
    if m is not null then r := r || jsonb_build_object('numero', m[1]); end if;

    if obj ~* '(delivered|livr[ée]|bezorgd|afgeleverd)' or plat ~* '(has been delivered|a [ée]t[ée] livr[ée]|is bezorgd)' then
      r := r || jsonb_build_object('etat', 'livree');
      m := regexp_match(plat, '(?:Delivered|Livr[ée])\s+\w+\s+(\d{2}/\d{2}/\d{4})', 'i');
      if m is not null then r := r || jsonb_build_object('date', to_char(to_date(m[1], 'DD/MM/YYYY'), 'YYYY-MM-DD')); end if;
    elsif obj ~* '(collection|retrait|ophalen|access point|point relais)'
          or plat ~* '(available for collection|disponible pour (le )?retrait|klaar om op te halen)' then
      r := r || jsonb_build_object('etat', 'point_relais');
      m := regexp_match(plat, '(?:collect your parcel by|retirer votre colis avant le|uiterlijk)\s*(\d{2}/\d{2}/\d{4})', 'i');
      if m is not null then r := r || jsonb_build_object('retrait_avant', to_char(to_date(m[1], 'DD/MM/YYYY'), 'YYYY-MM-DD')); end if;
      m := regexp_match(plat, '(?:available for collection\.|disponible pour (?:le )?retrait\.)\s*(.+?)\s+(?:To view|Pour (?:voir|afficher))', 'i');
      if m is not null then r := r || jsonb_build_object('point_relais', left(btrim(m[1]), 80)); end if;
    elsif obj ~* '(scheduled|tomorrow|pr[ée]vue|demain|morgen)' or plat ~* '(arriving tomorrow|arrivera demain)' then
      r := r || jsonb_build_object('etat', 'livraison_prevue');
    elsif obj ~* '(shipped|exp[ée]di|verzonden|on the way|en route)' or plat ~* '(on the way|en route|onderweg)' then
      r := r || jsonb_build_object('etat', 'en_route');
    else
      return null; -- préférences, profil, codes de vérification
    end if;
    m := regexp_match(plat, '(?:Estimated Delivery|Livraison pr[ée]vue|Verwachte bezorging)\s+\w+\s+(\d{2}/\d{2}/\d{4})', 'i');
    if m is not null then r := r || jsonb_build_object('livraison_prevue', to_char(to_date(m[1], 'DD/MM/YYYY'), 'YYYY-MM-DD')); end if;
    return r;
  end if;

  return null;
exception when others then
  return null; -- un mail mal formé ne doit jamais bloquer la synchronisation
end $$;

-- ── 3. Application d'un mail aux commandes ──────────────────
create or replace function public.suivi_rang(e text)
returns int language sql immutable as $$
  select case e when 'expediee' then 1 when 'en_route' then 2 when 'livraison_prevue' then 3
                when 'point_relais' then 4 when 'livree' then 5 else 0 end
$$;

create or replace function public.suivi_appliquer_mail(p_mail bigint)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  ml record;
  r jsonb;
  jour date;
  n int := 0;
  etat text;
  lien text;
begin
  select id, de_email, objet, texte, html, date_mail into ml from mails where id = p_mail;
  if not found then return 'introuvable'; end if;
  r := suivi_analyser_mail(ml.de_email, ml.objet, ml.texte, ml.html);
  if r is null then return 'ignore'; end if;
  jour := (coalesce(ml.date_mail, now()) at time zone 'Europe/Brussels')::date;

  if r->>'source' = 'foneday' then
    etat := case when r->>'type' = 'expedition' then 'expediee' end;
    lien := coalesce(r->>'lien', case when r->>'transporteur' = 'UPS' and r ? 'suivi'
              then 'https://www.ups.com/track?loc=fr_BE&tracknum=' || (r->>'suivi') end);
    update commandes_pieces c set
      statut = case when etat = 'expediee' and c.statut = 'commandee' then 'expediee' else c.statut end,
      expediee_le = case when etat = 'expediee' then coalesce(c.expediee_le, jour) else c.expediee_le end,
      transporteur = coalesce(r->>'transporteur', c.transporteur),
      numero_suivi = coalesce(r->>'suivi', c.numero_suivi),
      lien_suivi = coalesce(lien, c.lien_suivi),
      frais_port = coalesce(c.frais_port, (r->>'frais_port')::numeric,
                            case when r ? 'total' then 0 end),
      montant = coalesce(c.montant, (r->>'total')::numeric),
      articles = coalesce(nullif(c.articles, ''), r->>'articles'),
      suivi_etat = case when etat is not null and suivi_rang(c.suivi_etat) < suivi_rang(etat) then etat else c.suivi_etat end,
      suivi_maj = case when etat is not null then greatest(coalesce(c.suivi_maj, ml.date_mail), ml.date_mail) else c.suivi_maj end,
      updated_at = now()
    where lower(c.fournisseur) = 'foneday' and c.numero_commande = r->>'numero';
    get diagnostics n = row_count;

    -- Commande inconnue de l'ERP : on la crée, à rattacher ensuite à un
    -- dossier depuis la page Stock. Seulement pour les mails récents, pour
    -- ne pas recréer l'historique.
    if n = 0 and ml.date_mail > now() - interval '30 days' then
      insert into commandes_pieces (reparation_id, fournisseur, numero_commande, articles, montant, frais_port,
                                    statut, commandee_le, expediee_le, transporteur, numero_suivi, lien_suivi,
                                    suivi_etat, suivi_maj, source)
      values (null, 'Foneday', r->>'numero', r->>'articles', (r->>'total')::numeric,
              coalesce((r->>'frais_port')::numeric, case when r ? 'total' then 0 end),
              coalesce(etat, 'commandee'), coalesce((r->>'date')::date, jour),
              case when etat = 'expediee' then jour end,
              r->>'transporteur', r->>'suivi', lien, etat,
              case when etat is not null then ml.date_mail end, 'mail');
      return 'cree';
    end if;
    return case when n > 0 then 'maj' else 'ancien' end;
  end if;

  if r->>'source' = 'ups' then
    etat := r->>'etat';
    update commandes_pieces c set
      transporteur = coalesce(c.transporteur, 'UPS'),
      numero_suivi = coalesce(c.numero_suivi, r->>'suivi'),
      lien_suivi = coalesce(c.lien_suivi, 'https://www.ups.com/track?loc=fr_BE&tracknum=' || (r->>'suivi')),
      suivi_etat = case when suivi_rang(c.suivi_etat) < suivi_rang(etat) then etat else c.suivi_etat end,
      livraison_prevue = coalesce((r->>'livraison_prevue')::date, c.livraison_prevue),
      retrait_avant = coalesce((r->>'retrait_avant')::date, c.retrait_avant),
      point_relais = coalesce(r->>'point_relais', c.point_relais),
      statut = case when etat = 'livree' and c.statut in ('commandee', 'expediee') then 'recue' else c.statut end,
      recue_le = case when etat = 'livree' and c.statut in ('commandee', 'expediee')
                      then coalesce((r->>'date')::date, jour) else c.recue_le end,
      expediee_le = coalesce(c.expediee_le, case when suivi_rang(etat) > 0 then jour end),
      suivi_maj = greatest(coalesce(c.suivi_maj, ml.date_mail), ml.date_mail),
      updated_at = now()
    where c.numero_suivi = r->>'suivi'
       or (r ? 'numero' and c.numero_commande = r->>'numero');
    get diagnostics n = row_count;
    return case when n > 0 then 'maj' else 'inconnu' end;
  end if;
  return 'ignore';
end $$;

-- Déclencheur : chaque mail Foneday ou UPS recopié est lu aussitôt.
-- Une erreur ici ne doit jamais empêcher la recopie du mail.
create or replace function public.trg_mail_suivi_colis()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform suivi_appliquer_mail(new.id);
  exception when others then
    raise warning 'suivi colis (mail %) : %', new.id, sqlerrm;
  end;
  return null;
end $$;

-- ── 4. Fonctions appelées par la page Stock ────────────────
-- Frais de livraison d'un fournisseur, modifiables depuis le Stock.
create or replace function public.fournisseur_livraison_maj(p_id bigint, p_frais numeric, p_franco numeric, p_delai text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not peut_ecrire(array['stock', 'gestion']) then
    raise exception 'Accès refusé';
  end if;
  if (p_frais is not null and p_frais < 0) or (p_franco is not null and p_franco < 0) then
    raise exception 'Montant invalide';
  end if;
  update fournisseurs
     set frais_livraison = p_frais,
         franco = p_franco,
         delai_livraison = nullif(btrim(coalesce(p_delai, '')), ''),
         updated_at = now()
   where id = p_id and supprime_le is null;
  if not found then raise exception 'Fournisseur introuvable'; end if;
end $$;

-- « Marquer posée » : date de pose dans la pièce du dossier. Le stock
-- reste décompté à l'émission de la facture, comme aujourd'hui.
create or replace function public.stock_marquer_posee(p_rep bigint, p_stock bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  jour text := to_char((now() at time zone 'Europe/Brussels')::date, 'YYYY-MM-DD');
begin
  if not peut_ecrire(array['reparations', 'stock']) then
    raise exception 'Accès refusé';
  end if;
  update reparations r
     set pieces = (
           select jsonb_agg(case when (p->>'stock_id')::bigint = p_stock
                                 then jsonb_set(p, '{trace}', coalesce(p->'trace', '{}'::jsonb) || jsonb_build_object('posee_le', jour))
                                 else p end order by o)
             from jsonb_array_elements(r.pieces) with ordinality as e(p, o)),
         updated_at = now()
   where r.id = p_rep and r.supprime_le is null
     and exists (select 1 from jsonb_array_elements(coalesce(r.pieces, '[]'::jsonb)) p
                  where (p->>'stock_id')::bigint = p_stock);
  if not found then raise exception 'Pièce absente de ce dossier'; end if;
end $$;

revoke all on function public.suivi_analyser_mail(text, text, text, text) from public, anon, authenticated;
revoke all on function public.suivi_appliquer_mail(bigint) from public, anon, authenticated;
revoke all on function public.trg_mail_suivi_colis() from public, anon, authenticated;
revoke all on function public.fournisseur_livraison_maj(bigint, numeric, numeric, text) from public, anon;
revoke all on function public.stock_marquer_posee(bigint, bigint) from public, anon;
grant execute on function public.fournisseur_livraison_maj(bigint, numeric, numeric, text) to authenticated;
grant execute on function public.stock_marquer_posee(bigint, bigint) to authenticated;

-- ── 5. Rattrapage : les commandes déjà saisies reçoivent leur suivi ──
select public.suivi_appliquer_mail(id)
  from public.mails
 where de_email ilike any (array['%@foneday.nl', '%ups.com'])
 order by date_mail;

-- ── 6. Lecture automatique des prochains mails ─────────────
drop trigger if exists mail_suivi_colis on public.mails;
create trigger mail_suivi_colis
  after insert on public.mails
  for each row
  when (lower(new.de_email) like '%@foneday.nl' or lower(new.de_email) like '%ups.com')
  execute function public.trg_mail_suivi_colis();
