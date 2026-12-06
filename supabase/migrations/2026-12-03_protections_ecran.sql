-- ═══════════════════════════════════════════════════════════
--  Protections d'écran (films hydrogel découpés sur mesure).
--  Le film est un article du Stock (catégorie « Protection d'écran ») :
--  quantité et prix d'achat se règlent dans Stock, comme une pièce.
--  Il est décompté tout seul, côté serveur, à chaque pose :
--    • facture émise avec une ligne « Protection d'écran… » payante ;
--    • pose notée dans un Pack Sérénité (facture du client ou page Packs).
--  Une pose incluse dans un pack apparaît à 0 € sur la facture : elle est
--  décomptée par le journal du pack, jamais deux fois.
--  Les dépenses restent dans la comptabilité (Accountable), pas ici.
-- ═══════════════════════════════════════════════════════════

-- Article du stock (créé une seule fois ; son id est gardé dans settings).
do $$
declare v_id bigint;
begin
  if not exists (select 1 from public.settings where cle = 'protection_stock_id') then
    insert into public.stock (nom, categorie, modele, quantite, prix_achat, prix_vente, seuil_alerte, notes)
    values ('Film de protection d''écran (hydrogel)', 'Protection d''écran', 'Toutes marques · découpé sur mesure', 0, 0, 19.95, 10,
            'Décompté automatiquement à chaque pose (facture émise ou pose notée dans un pack). Découpe ratée : retire-la avec le bouton −. Prix d''achat = prix d''UN film, livraison comprise : (prix de la boîte + livraison) ÷ nombre de films.')
    returning id into v_id;
    insert into public.settings (cle, valeur) values ('protection_stock_id', v_id::text);
  end if;
end $$;

-- Sortie (ou retour) de films dans le stock.
create or replace function public.protection_stock_bouger(p_delta integer)
returns void language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if coalesce(p_delta, 0) = 0 then return; end if;
  select nullif(trim(valeur), '')::bigint into v_id from settings
   where cle = 'protection_stock_id' and trim(valeur) ~ '^[0-9]+$';
  if v_id is null then return; end if;
  update stock set quantite = greatest(0, coalesce(quantite, 0) + p_delta), updated_at = now()
   where id = v_id and supprime_le is null;
end $$;
revoke execute on function public.protection_stock_bouger(integer) from public, anon, authenticated;

-- Facture émise (elle reçoit son numéro une seule fois) : films des lignes payantes.
create or replace function public.trg_facture_protection_stock()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if NEW.numero is null or (TG_OP = 'UPDATE' and OLD.numero is not null) then return NEW; end if;
  if NEW.type_document = 'note_credit' then return NEW; end if;
  select coalesce(sum(greatest(1, round(case when coalesce(l->>'quantite', '') ~ '^[0-9]+([.][0-9]+)?$' then (l->>'quantite')::numeric else 1 end))), 0)::int into n
    from jsonb_array_elements(case when jsonb_typeof(NEW.lignes) = 'array' then NEW.lignes else '[]'::jsonb end) l
   where l->>'description' ~* '^\s*protection d.[ée]cran'
     and coalesce(l->>'prix_unitaire', '') ~ '^[0-9]+([.][0-9]+)?$' and (l->>'prix_unitaire')::numeric > 0;
  perform protection_stock_bouger(-n);
  return NEW;
end $$;
revoke execute on function public.trg_facture_protection_stock() from public, anon, authenticated;
drop trigger if exists z_facture_protection_stock on public.factures;
create trigger z_facture_protection_stock after insert or update on public.factures
  for each row execute function public.trg_facture_protection_stock();

-- Poses des packs (colonne hydrogels du journal) : ajout, correction, suppression.
create or replace function public.trg_pack_protection_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'INSERT' then perform protection_stock_bouger(-coalesce(NEW.hydrogels, 0));
  elsif TG_OP = 'DELETE' then perform protection_stock_bouger(coalesce(OLD.hydrogels, 0));
  else perform protection_stock_bouger(coalesce(OLD.hydrogels, 0) - coalesce(NEW.hydrogels, 0));
  end if;
  return null;
end $$;
revoke execute on function public.trg_pack_protection_stock() from public, anon, authenticated;
drop trigger if exists z_pack_protection_stock on public.pack_interventions;
create trigger z_pack_protection_stock after insert or delete or update of hydrogels on public.pack_interventions
  for each row execute function public.trg_pack_protection_stock();

-- Site vitrine : case « Ajouter une protection d'écran » dans le formulaire de demande.
alter table public.demandes_formulaire add column if not exists protection boolean not null default false;

-- Même fonction qu'avant, avec le paramètre p_protection en plus (par défaut : non).
-- L'ancienne version (9 paramètres) est supprimée : deux versions rendraient
-- l'appel du site ambigu.
drop function if exists public.submit_demande_formulaire(text, text, text, text, text, text, text, text, text);
create or replace function public.submit_demande_formulaire(p_prenom text, p_nom text, p_email text, p_telephone text, p_appareil text,
  p_mode_intervention text, p_adresse text, p_description text, p_origine text default null, p_protection boolean default false)
 returns bigint language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_id bigint;
  v_prenom text := nullif(trim(coalesce(p_prenom, '')), '');
  v_nom text := nullif(trim(coalesce(p_nom, '')), '');
  v_email text := lower(nullif(trim(coalesce(p_email, '')), ''));
  v_telephone text := nullif(trim(coalesce(p_telephone, '')), '');
  v_appareil text := nullif(trim(coalesce(p_appareil, '')), '');
  v_mode text := nullif(trim(coalesce(p_mode_intervention, '')), '');
  v_adresse text := nullif(trim(coalesce(p_adresse, '')), '');
  v_description text := nullif(trim(coalesce(p_description, '')), '');
  v_origine text := nullif(trim(coalesce(p_origine, '')), '');
begin
  if v_prenom is null or v_nom is null or v_email is null
     or v_appareil is null or v_description is null then
    raise exception 'Champs obligatoires manquants.';
  end if;
  if length(v_prenom) > 80 or length(v_nom) > 80 or length(v_email) > 200
     or length(coalesce(v_telephone, '')) > 40 or length(v_appareil) > 150
     or length(coalesce(v_mode, '')) > 40 or length(coalesce(v_adresse, '')) > 300
     or length(v_description) > 4000 or length(coalesce(v_origine, '')) > 60 then
    raise exception 'Un champ dépasse la longueur autorisée.';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    raise exception 'Adresse e-mail invalide.';
  end if;
  if (select count(*) from public.demandes_formulaire
       where lower(email) = v_email and created_at > now() - interval '1 hour') >= 3
  or (select count(*) from public.demandes_formulaire
       where created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Trop de demandes envoyées, merci de réessayer plus tard.';
  end if;

  insert into public.demandes_formulaire (
    prenom, nom, email, telephone, appareil, mode_intervention, adresse, description, origine, protection
  ) values (
    v_prenom, v_nom, v_email, v_telephone, v_appareil, v_mode, v_adresse, v_description, v_origine, coalesce(p_protection, false)
  )
  returning id into v_id;

  if v_origine is not null then
    update public.clients set origine = v_origine
     where lower(email) = v_email and origine is null and supprime_le is null;
  end if;
  return v_id;
end;
$function$;
grant execute on function public.submit_demande_formulaire(text, text, text, text, text, text, text, text, text, boolean) to anon, authenticated;

-- Prix affichés sur le site, réglés dans Gestion › Business plan (lecture publique de ces 2 réglages seulement).
create or replace function public.site_tarifs_protection()
 returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'normal', coalesce((select replace(trim(valeur), ',', '.')::numeric from settings where cle = 'protection_prix' and trim(valeur) ~ '^[0-9]{1,4}([.,][0-9]{1,2})?$'), 19.95),
    'reparation', coalesce((select replace(trim(valeur), ',', '.')::numeric from settings where cle = 'protection_prix_reparation' and trim(valeur) ~ '^[0-9]{1,4}([.,][0-9]{1,2})?$'), 14.95));
$$;
grant execute on function public.site_tarifs_protection() to anon, authenticated;
