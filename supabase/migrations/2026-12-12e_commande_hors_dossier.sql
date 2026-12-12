-- Commandes à ne rattacher à aucun dossier (achat pour l'atelier, outillage,
-- réserve...). Elles quittent « Commandes à rattacher » de la page Stock et
-- s'affichent dans « Commandes sans dossier ». Le choix est réversible.
alter table public.commandes_pieces
  add column if not exists hors_dossier boolean not null default false;

comment on column public.commandes_pieces.hors_dossier is
  'Vrai quand la commande ne concerne aucun dossier client (choix fait dans Stock).';
