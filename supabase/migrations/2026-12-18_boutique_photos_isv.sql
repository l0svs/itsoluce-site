-- Photos des appareils : copie automatique depuis iservices.be (fonction photos-iservices), 2 fois par jour.
alter table public.boutique_produits add column if not exists photos_isv_le timestamptz;
select cron.unschedule(jobname) from cron.job where jobname = 'boutique-photos-iservices';
select cron.schedule('boutique-photos-iservices', '40-55/5 8,19 * * *', $c$
  select net.http_post(url := 'https://esltsiutcjcwdbhkkvms.supabase.co/functions/v1/photos-iservices',
    headers := jsonb_build_object('Content-Type','application/json','x-sync-jeton', (select jeton from public.sync_jeton where id = 1)),
    body := '{"action":"auto"}'::jsonb, timeout_milliseconds := 150000) $c$);
-- Livraison : même tarif pour tous les articles (4,95 € domicile, 3,95 € point relais, offerte dès 50 €).
update public.settings set valeur = '4.95' where cle = 'livraison_prix_smartphone';
update public.settings set valeur = '3.95' where cle = 'livraison_point_smartphone';
