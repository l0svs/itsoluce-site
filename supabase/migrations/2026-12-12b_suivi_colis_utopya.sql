-- Suivi de colis : prise en compte des commandes Utopya.
--
-- Mails Utopya lus :
--   « Confirmation de votre commande UTOPYA »            → n° de commande (BE015673)
--   « UTOPYA - Votre paiement pour la commande Réf. … »  → montant payé (mail La Banque Postale)
--   « Votre commande UTOPYA est prête à être expédiée »  → transporteur, n° de suivi, lien
-- Les mails publicitaires (sans n° de commande) sont ignorés.
-- Utopya n'indique pas les frais de port séparément : ils ne sont jamais déduits.
-- Les mails UPS qui suivent un colis Utopya sont rattachés par le n° de suivi.

-- ── 1. Analyse d'un mail ──────────────────────────────────────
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

  -- Foneday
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
      return null;
    end if;
    m := regexp_match(plat, '(?:Frais de port|Shipping costs?|Verzendkosten)\s*€\s*([0-9]+[.,][0-9]{2})', 'i');
    if m is not null then r := r || jsonb_build_object('frais_port', replace(m[1], ',', '.')::numeric); end if;
    m := regexp_match(plat, '(?:Total TTC|Total incl|Totaal)[^€]{0,30}€\s*([0-9]+[.,][0-9]{2})', 'i');
    if m is not null then r := r || jsonb_build_object('total', replace(m[1], ',', '.')::numeric); end if;
    m := regexp_match(plat, '(?:Date|Datum)\s*:\s*(\d{4}-\d{2}-\d{2})');
    if m is not null then r := r || jsonb_build_object('date', m[1]); end if;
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

  -- Utopya
  if de like '%@utopya.fr' or de like '%@utopya.be' then
    m := regexp_match(obj || ' ' || plat, 'commande n°\s*([A-Z]{2}\d{5,})', 'i');
    if m is null then return null; end if;
    r := jsonb_build_object('source', 'utopya', 'numero', upper(m[1]));
    if obj ~* 'exp[ée]di' or plat ~* 'Num[ée]ro de suivi' then
      r := r || jsonb_build_object('type', 'expedition');
      m := regexp_match(plat, 'Transporteur\W*([A-Za-z][A-Za-z .-]{0,20}?)\W*Num[ée]ro de suivi', 'i');
      if m is not null then
        v := lower(btrim(m[1]));
        r := r || jsonb_build_object('transporteur',
          case v when 'ups' then 'UPS' when 'dhl' then 'DHL' when 'dpd' then 'DPD' when 'gls' then 'GLS'
                 when 'postnl' then 'PostNL' when 'bpost' then 'bpost' when 'colissimo' then 'Colissimo'
                 when 'chronopost' then 'Chronopost' else initcap(v) end);
      end if;
      m := regexp_match(plat, 'Num[ée]ro de suivi\W*([A-Z0-9]{8,40})', 'i');
      if m is not null then r := r || jsonb_build_object('suivi', upper(m[1])); end if;
      -- Lien direct du transporteur uniquement (jamais un lien de traçage publicitaire).
      -- À défaut, le lien UPS est reconstruit à partir du n° de suivi.
      m := regexp_match(replace(plat, '&amp;', '&'),
        '<(https://(?:[a-z0-9-]+\.)*(?:ups\.com|dhl\.[a-z]+|postnl\.[a-z]+|dpd\.[a-z]+|gls-[a-z]+\.[a-z]+|bpost\.be|colissimo\.fr|chronopost\.fr)/[^>\s]*)>', 'i');
      if m is null then
        m := regexp_match(ht,
          'href="(https://(?:[a-z0-9-]+\.)*(?:ups\.com|dhl\.[a-z]+|postnl\.[a-z]+|dpd\.[a-z]+|gls-[a-z]+\.[a-z]+|bpost\.be|colissimo\.fr|chronopost\.fr)/[^"]*)"', 'i');
      end if;
      if m is not null then r := r || jsonb_build_object('lien', m[1]); end if;
    elsif obj ~* 'confirmation' or plat ~* 'bien re[çc]u votre commande' then
      r := r || jsonb_build_object('type', 'confirmation');
    else
      return null;
    end if;
    return r;
  end if;

  -- Paiement Utopya (mail de La Banque Postale) : donne le montant de la commande
  if de like '%labanquepostale.fr' and obj ~* 'utopya' then
    m := regexp_match(obj || ' ' || plat, 'R[ée]f(?:[ée]rence)?\.?\s*(?:commande\s*)?:?\s*([A-Z]{2}\d{5,})', 'i');
    if m is null then return null; end if;
    r := jsonb_build_object('source', 'utopya', 'numero', upper(m[1]), 'type', 'paiement');
    m := regexp_match(plat, 'paiement de\s*([0-9][0-9 .]*,[0-9]{2})\s*EUR', 'i');
    if m is not null then
      r := r || jsonb_build_object('total', replace(replace(replace(m[1], ' ', ''), '.', ''), ',', '.')::numeric);
    end if;
    m := regexp_match(plat, 'Date / Heure\s*:\s*(\d{2}/\d{2}/\d{4})');
    if m is not null then r := r || jsonb_build_object('date', to_char(to_date(m[1], 'DD/MM/YYYY'), 'YYYY-MM-DD')); end if;
    return r;
  end if;

  -- UPS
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
      return null;
    end if;
    m := regexp_match(plat, '(?:Estimated Delivery|Livraison pr[ée]vue|Verwachte bezorging)\s+\w+\s+(\d{2}/\d{2}/\d{4})', 'i');
    if m is not null then r := r || jsonb_build_object('livraison_prevue', to_char(to_date(m[1], 'DD/MM/YYYY'), 'YYYY-MM-DD')); end if;
    return r;
  end if;
  return null;
exception when others then
  return null;
end $$;

-- ── 2. Application d'un mail aux commandes ───────────────────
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
  four text;
  port0 numeric;
begin
  select id, de_email, objet, texte, html, date_mail into ml from mails where id = p_mail;
  if not found then return 'introuvable'; end if;
  r := suivi_analyser_mail(ml.de_email, ml.objet, ml.texte, ml.html);
  if r is null then return 'ignore'; end if;
  jour := (coalesce(ml.date_mail, now()) at time zone 'Europe/Brussels')::date;

  if r->>'source' in ('foneday', 'utopya') then
    four := case r->>'source' when 'foneday' then 'Foneday' else 'Utopya' end;
    etat := case when r->>'type' = 'expedition' then 'expediee' end;
    lien := coalesce(r->>'lien', case when r->>'transporteur' = 'UPS' and r ? 'suivi'
              then 'https://www.ups.com/track?loc=fr_BE&tracknum=' || (r->>'suivi') end);
    -- Foneday affiche toujours ses frais de port : sans ligne « Frais de port », la livraison était offerte.
    -- Utopya ne les détaille pas : on ne suppose rien.
    port0 := case when r->>'source' = 'foneday' and r ? 'total' then 0 end;
    update commandes_pieces c set
      statut = case when etat = 'expediee' and c.statut = 'commandee' then 'expediee' else c.statut end,
      expediee_le = case when etat = 'expediee' then coalesce(c.expediee_le, jour) else c.expediee_le end,
      transporteur = coalesce(r->>'transporteur', c.transporteur),
      numero_suivi = coalesce(r->>'suivi', c.numero_suivi),
      lien_suivi = coalesce(lien, c.lien_suivi),
      frais_port = coalesce(c.frais_port, (r->>'frais_port')::numeric, port0),
      montant = coalesce(c.montant, (r->>'total')::numeric),
      articles = coalesce(nullif(c.articles, ''), r->>'articles'),
      suivi_etat = case when etat is not null and suivi_rang(c.suivi_etat) < suivi_rang(etat) then etat else c.suivi_etat end,
      suivi_maj = case when etat is not null then greatest(coalesce(c.suivi_maj, ml.date_mail), ml.date_mail) else c.suivi_maj end,
      updated_at = now()
    where lower(c.fournisseur) = lower(four) and c.numero_commande = r->>'numero';
    get diagnostics n = row_count;
    if n = 0 and ml.date_mail > now() - interval '30 days' then
      insert into commandes_pieces (reparation_id, fournisseur, numero_commande, articles, montant, frais_port,
                                    statut, commandee_le, expediee_le, transporteur, numero_suivi, lien_suivi,
                                    suivi_etat, suivi_maj, source)
      values (null, four, r->>'numero', r->>'articles', (r->>'total')::numeric,
              coalesce((r->>'frais_port')::numeric, port0),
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
       or (r ? 'numero' and lower(c.fournisseur) = 'foneday' and c.numero_commande = r->>'numero');
    get diagnostics n = row_count;
    return case when n > 0 then 'maj' else 'inconnu' end;
  end if;
  return 'ignore';
end $$;

revoke all on function public.suivi_analyser_mail(text, text, text, text) from public, anon, authenticated;
revoke all on function public.suivi_appliquer_mail(bigint) from public, anon, authenticated;

-- ── 3. Lecture automatique des prochains mails ───────────────
drop trigger if exists mail_suivi_colis on public.mails;
create trigger mail_suivi_colis
  after insert on public.mails
  for each row
  when (lower(new.de_email) like '%@foneday.nl'
     or lower(new.de_email) like '%@foneday.shop'
     or lower(new.de_email) like '%ups.com'
     or lower(new.de_email) like '%@utopya.fr'
     or lower(new.de_email) like '%@utopya.be'
     or lower(new.de_email) like '%@scelliuspaiement.labanquepostale.fr')
  execute function public.trg_mail_suivi_colis();

-- ── 4. Reprise des mails Utopya déjà reçus ───────────────────
-- Ordre chronologique ; une commande n'est créée que pour un mail de moins de 30 jours.
do $$
declare x record;
begin
  for x in
    select id from mails
    where lower(de_email) like '%@utopya.fr' or lower(de_email) like '%@utopya.be'
       or (lower(de_email) like '%@scelliuspaiement.labanquepostale.fr' and objet ilike '%utopya%')
    order by date_mail, id
  loop
    perform suivi_appliquer_mail(x.id);
  end loop;
end $$;
