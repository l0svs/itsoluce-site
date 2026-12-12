-- Retrait du bouton « Marquer posée » de la page Stock :
-- l'étape « Posée » suit désormais uniquement le statut du dossier (Prêt ou Rendu).
-- La fonction n'est plus appelée nulle part.
drop function if exists public.stock_marquer_posee(bigint, bigint);
