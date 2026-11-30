-- ═══════════════════════════════════════════════════════════
--  Remise en pourcentage : le pourcentage saisi est gardé (remise_pct) pour
--  être affiché sur le devis et la facture (« Remise −5 % »). Le montant en
--  euros (remise) reste la valeur de calcul et ne change pas.
-- ═══════════════════════════════════════════════════════════
alter table public.factures add column if not exists remise_pct numeric;
alter table public.devis    add column if not exists remise_pct numeric;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'factures_remise_pct_check') then
    alter table public.factures add constraint factures_remise_pct_check check (remise_pct is null or (remise_pct > 0 and remise_pct <= 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'devis_remise_pct_check') then
    alter table public.devis add constraint devis_remise_pct_check check (remise_pct is null or (remise_pct > 0 and remise_pct <= 100));
  end if;
end $$;

-- Document émis : le pourcentage affiché ne change plus (comme le montant).
create or replace function public.trg_remise_pct_verrou()
returns trigger language plpgsql set search_path = public as $$
begin
  if NEW.remise_pct is distinct from OLD.remise_pct
     and (to_jsonb(OLD)->>'emise_le' is not null or to_jsonb(OLD)->>'emis_le' is not null) then
    raise exception 'Le document % est émis : sa remise ne se modifie plus.', OLD.numero;
  end if;
  return NEW;
end $$;
revoke execute on function public.trg_remise_pct_verrou() from public, anon, authenticated;
drop trigger if exists b_remise_pct_verrou on public.factures;
create trigger b_remise_pct_verrou before update of remise_pct on public.factures
  for each row execute function public.trg_remise_pct_verrou();
drop trigger if exists b_remise_pct_verrou on public.devis;
create trigger b_remise_pct_verrou before update of remise_pct on public.devis
  for each row execute function public.trg_remise_pct_verrou();

-- Devis en ligne : le pourcentage est aussi affiché au client.
create or replace function public.devis_public(p_jeton uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare
  d devis%rowtype;
  aujourdhui date := (now() at time zone 'Europe/Brussels')::date;
  etat text;
begin
  select * into d from devis
   where jeton_public = p_jeton and emis_le is not null and supprime_le is null;
  if not found then
    return null;
  end if;
  etat := case
    when d.statut = 'annule'   then 'annule'
    when d.statut = 'accepte'  then 'accepte'
    when d.statut = 'refuse'   then 'refuse'
    when d.statut = 'remplace' then 'remplace'
    when d.date_validite is not null and d.date_validite < aujourdhui then 'expire'
    else 'ouvert' end;
  return jsonb_build_object(
    'numero', d.numero,
    'date_emission', d.date_emission,
    'date_validite', d.date_validite,
    'etat', etat,
    'client_nom', d.client_nom,
    'client_societe', d.client_societe,
    'lignes', coalesce((select jsonb_agg(jsonb_build_object(
                 'description', l->>'description',
                 'quantite', l->'quantite',
                 'prix_unitaire', l->'prix_unitaire',
                 'total', l->'total'))
               from jsonb_array_elements(coalesce(d.lignes, '[]'::jsonb)) l), '[]'::jsonb),
    'remise', d.remise,
    'remise_pct', d.remise_pct,
    'acompte', d.acompte,
    'total', d.total,
    'accepte_en_ligne_le', d.accepte_en_ligne_le,
    'accepte_par_nom', d.accepte_par_nom,
    'refuse_en_ligne_le', d.refuse_en_ligne_le,
    'motif_refus', d.motif_refus,
    'recontact_souhaite', d.recontact_souhaite);
end $function$;
