-- Litiges : numéro de série ou IMEI de l'appareil remis, verrouillé après l'envoi.
alter table public.litiges add column if not exists numero_serie text check (char_length(numero_serie) <= 60);
create or replace function public.trg_litiges_serie() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if old.statut <> 'brouillon' and new.numero_serie is distinct from old.numero_serie then
    raise exception 'Cet accord a déjà été envoyé au client : le numéro de série ne peut plus être modifié.';
  end if;
  return new;
end $$;
drop trigger if exists litiges_serie on public.litiges;
create trigger litiges_serie before update on public.litiges for each row execute function trg_litiges_serie();
