-- Les demandes de l'espace client arrivent aussi dans la page Demandes de l'ERP (demandes_formulaire).
create or replace function public.espace_demande_vers_erp() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare pr text; nm text; tel text; adr text; meta jsonb; lib text;
begin
  select raw_user_meta_data into meta from auth.users where id = new.user_id;
  if new.client_id is not null then
    select split_part(c.nom,' ',1), nullif(trim(substr(c.nom, length(split_part(c.nom,' ',1))+1)),''), c.telephone, c.adresse
      into pr, nm, tel, adr from clients c where c.id = new.client_id;
  end if;
  pr := coalesce(nullif(meta->>'prenom',''), pr, split_part(new.email,'@',1));
  nm := coalesce(nullif(meta->>'nom',''), nm, '-');
  tel := coalesce(tel, nullif(meta->>'telephone',''));
  lib := case new.type when 'probleme' then 'Problème avec ma commande' when 'reparation' then 'Demande de réparation / garantie' else 'Question' end;
  insert into demandes_formulaire (prenom, nom, email, telephone, appareil, adresse, description, email_confirmation_envoye, origine)
  values (pr, nm, new.email, tel, coalesce(new.appareil, case when new.commande_numero is not null then 'Commande ' || new.commande_numero else 'Non précisé' end), adr,
    'Demande ' || new.numero || ' depuis l''espace client · ' || lib
      || coalesce(E'\nCommande : ' || new.commande_numero, '') || coalesce(E'\nRéparation : ' || new.reparation_numero, '')
      || coalesce(E'\nContact préféré : ' || new.contact, '') || E'\n\n' || new.description,
    true, 'Espace client');
  return new;
end $$;
revoke all on function public.espace_demande_vers_erp() from public, anon, authenticated;
drop trigger if exists trg_espace_demande_vers_erp on public.espace_demandes;
create trigger trg_espace_demande_vers_erp after insert on public.espace_demandes for each row execute function public.espace_demande_vers_erp();
