-- Litiges : accord de règlement signé en ligne par le client (lien secret),
-- avec preuve (date, nom, adresse IP, navigateur, empreinte SHA-256 du texte).
create sequence if not exists litiges_numero_seq;

create table if not exists public.litiges (
  id bigint generated always as identity primary key,
  numero text not null unique default ('LIT-' || lpad(nextval('litiges_numero_seq')::text, 4, '0')),
  client_id bigint references public.clients(id),
  reparation_id bigint references public.reparations(id),
  client_nom text not null,
  client_email text,
  client_telephone text,
  appareil text,
  incident text,
  solution text not null default 'remplacement' check (solution in ('remplacement','remboursement','geste','autre')),
  appareil_remplacement text,
  montant numeric(10,2),
  ancien_appareil text check (ancien_appareil in ('client','itsoluce')),
  remis boolean not null default false,
  texte text,
  -- Interne : jamais montré au client.
  cout numeric(10,2),
  cout_paye_par text check (cout_paye_par in ('pro','prive')),
  fournisseur text,
  note_interne text,
  statut text not null default 'brouillon' check (statut in ('brouillon','envoye','signe','clos','annule')),
  jeton uuid not null unique default gen_random_uuid(),
  envoye_le timestamptz,
  signe_le timestamptz,
  signe_nom text,
  signe_ip text,
  signe_navigateur text,
  texte_sha256 text,
  confirmation_envoyee_le timestamptz,
  clos_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists litiges_client_idx on public.litiges(client_id);
create index if not exists litiges_reparation_idx on public.litiges(reparation_id);

alter table public.litiges enable row level security;
drop policy if exists litiges_lire on public.litiges;
create policy litiges_lire on public.litiges for select to authenticated using (a_acces(array['gestion','reparations']));
drop policy if exists litiges_ecrire on public.litiges;
create policy litiges_ecrire on public.litiges for insert to authenticated with check (peut_ecrire(array['gestion','reparations']) and statut = 'brouillon' and signe_le is null and texte_sha256 is null);
drop policy if exists litiges_modifier on public.litiges;
create policy litiges_modifier on public.litiges for update to authenticated using (peut_ecrire(array['gestion','reparations'])) with check (peut_ecrire(array['gestion','reparations']));
drop policy if exists litiges_supprimer on public.litiges;
create policy litiges_supprimer on public.litiges for delete to authenticated using (peut_ecrire(array['gestion','reparations']) and statut = 'brouillon');

-- Un accord envoyé ne change plus : le texte signé doit rester celui que le client a lu.
create or replace function public.trg_litiges_verrou() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  new.updated_at := now();
  -- Étapes permises : brouillon → envoyé → signé → clôturé ; brouillon ou envoyé → annulé.
  if new.statut is distinct from old.statut and not (
       (old.statut = 'brouillon' and new.statut in ('envoye','annule'))
    or (old.statut = 'envoye' and new.statut in ('signe','annule'))
    or (old.statut = 'signe' and new.statut = 'clos')) then
    raise exception 'Changement de statut impossible (% → %).', old.statut, new.statut;
  end if;
  if old.statut <> 'brouillon' then
    if new.texte is distinct from old.texte or new.client_nom is distinct from old.client_nom
       or new.client_email is distinct from old.client_email or new.jeton is distinct from old.jeton
       or new.signe_le is distinct from old.signe_le and old.signe_le is not null
       or new.signe_nom is distinct from old.signe_nom and old.signe_nom is not null
       or new.texte_sha256 is distinct from old.texte_sha256 and old.texte_sha256 is not null then
      raise exception 'Cet accord a déjà été envoyé au client : il ne peut plus être modifié. Annule-le et crée un nouvel accord si besoin.';
    end if;
  end if;
  -- La signature ne s'écrit que par signer_litige (lien du client), jamais depuis l'ERP.
  if (new.statut = 'signe' and old.statut <> 'signe'
      or new.signe_le is distinct from old.signe_le or new.signe_nom is distinct from old.signe_nom
      or new.signe_ip is distinct from old.signe_ip or new.texte_sha256 is distinct from old.texte_sha256)
     and coalesce(current_setting('litiges.signature', true), '') <> '1' then
    raise exception 'Seul le client peut signer l''accord, depuis son lien.';
  end if;
  return new;
end $$;
drop trigger if exists litiges_verrou on public.litiges;
create trigger litiges_verrou before update on public.litiges for each row execute function trg_litiges_verrou();

-- Lecture publique par lien secret : uniquement ce que le client doit voir.
create or replace function public.litige_public(p_jeton uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('numero', numero, 'client_nom', client_nom, 'texte', texte,
    'etat', case when statut in ('signe','clos') and signe_le is not null then 'signe' when statut = 'envoye' then 'a_signer' else 'indisponible' end,
    'envoye_le', envoye_le, 'signe_le', signe_le, 'signe_nom', signe_nom, 'texte_sha256', texte_sha256)
  from litiges where jeton = p_jeton and statut in ('envoye','signe','clos');
$$;

create or replace function public.signer_litige(p_jeton uuid, p_nom text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare l litiges; v_nom text := nullif(trim(coalesce(p_nom,'')),''); h json; v_ip text; v_ua text;
begin
  if v_nom is null or length(v_nom) < 2 or length(v_nom) > 120 then raise exception 'Indiquez votre nom et prénom pour signer.'; end if;
  select * into l from litiges where jeton = p_jeton for update;
  if not found or l.statut not in ('envoye','signe','clos') then raise exception 'Accord introuvable.'; end if;
  if l.signe_le is not null then return litige_public(p_jeton); end if;
  if l.statut <> 'envoye' then raise exception 'Cet accord ne peut plus être signé.'; end if;
  begin h := current_setting('request.headers', true)::json; exception when others then h := null; end;
  v_ip := left(trim(split_part(coalesce(h->>'x-forwarded-for', h->>'x-real-ip', ''), ',', 1)), 64);
  v_ua := left(coalesce(h->>'user-agent', ''), 300);
  perform set_config('litiges.signature', '1', true);
  update litiges set statut = 'signe', signe_le = now(), signe_nom = v_nom,
         signe_ip = nullif(v_ip,''), signe_navigateur = nullif(v_ua,''),
         texte_sha256 = encode(sha256(convert_to(coalesce(texte,''), 'UTF8')), 'hex')
   where id = l.id;
  return litige_public(p_jeton);
end $$;

revoke all on function public.litige_public(uuid) from public;
revoke all on function public.signer_litige(uuid, text) from public;
grant execute on function public.litige_public(uuid) to anon, authenticated;
grant execute on function public.signer_litige(uuid, text) to anon, authenticated;
