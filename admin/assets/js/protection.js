/* ═══════════════════════════════════════════════════════════
   IT Soluce — protection d'écran (film hydrogel découpé sur mesure)

   Prix : 19,95 € seule, 14,95 € en complément d'une réparation (réglables
   dans Gestion › Business plan › Mes réglages). Une pose se reconnaît dans
   les factures à sa ligne qui commence par « Protection d'écran ».
     PROT.prix(reglages)          → { normal, reparation }
     PROT.estLigne(ligne)         → la ligne est-elle une protection d'écran ?
     PROT.ligne(avecReparation, reglages) → { description, prix }
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const num = (v, d) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) && n > 0 ? n : d; };
  const prix = (r) => ({ normal: num(r && r.protection_prix, 19.95), reparation: num(r && r.protection_prix_reparation, 14.95) });
  const LIBELLE = "Protection d'écran sur mesure (film hydrogel, pose incluse)";
  const estLigne = (l) => /^\s*protection d.[ée]cran/i.test(String((l && l.description) || ''));
  function ligne(avecReparation, r) {
    const p = prix(r);
    return avecReparation
      ? { description: LIBELLE + ' – tarif avec réparation', prix: p.reparation }
      : { description: LIBELLE, prix: p.normal };
  }
  window.PROT = { prix, estLigne, ligne, LIBELLE };
})();
