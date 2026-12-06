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

  /* Devis et factures (#lignesBody) : le prix de la protection suit les autres
     lignes, quel que soit l'ordre de saisie. Une autre ligne payante (une
     réparation) → tarif avec réparation ; plus aucune → prix normal.
     Ne touche qu'une ligne à l'un des deux prix automatiques : un prix saisi à
     la main, une pose incluse dans un pack (0 €) ou un document émis restent
     tels quels. */
  const LIBS = [LIBELLE, LIBELLE + ' – tarif avec réparation'];
  const val = (el) => parseFloat(String((el && el.value) || '').replace(',', '.')) || 0;
  function ajuster() {
    const body = document.getElementById('lignesBody');
    if (!body || body.closest('.fige')) return;
    const r = window._reglagesProt, P = prix(r);
    const lignes = [...body.querySelectorAll('.ligne')];
    const avecRep = lignes.some((l) => {
      const d = l.querySelector('.l-desc'), p = l.querySelector('.l-prix');
      return d && p && !estLigne({ description: d.value }) && val(p) > 0;
    });
    const cible = ligne(avecRep, r);
    let change = false;
    lignes.forEach((l) => {
      const d = l.querySelector('.l-desc'), p = l.querySelector('.l-prix');
      if (!d || !p || p.disabled || d.disabled || !estLigne({ description: d.value })) return;
      const v = val(p);
      if (!(Math.abs(v - P.normal) < 0.005 || Math.abs(v - P.reparation) < 0.005)) return;
      if (Math.abs(v - cible.prix) >= 0.005) { p.value = cible.prix; change = true; }
      if (LIBS.includes(d.value.trim()) && d.value.trim() !== cible.description) { d.value = cible.description; change = true; }
    });
    if (change && typeof window.calcTotaux === 'function') window.calcTotaux();
  }
  let prevu = false;
  const planifier = () => { if (prevu) return; prevu = true; setTimeout(() => { prevu = false; ajuster(); }, 0); };
  function installer() {
    const body = document.getElementById('lignesBody');
    if (!body) return;
    ['input', 'change'].forEach((t) => body.addEventListener(t, planifier));
    new MutationObserver(planifier).observe(body, { childList: true });
  }
  PROT.ajuster = ajuster;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installer); else installer();
})();
