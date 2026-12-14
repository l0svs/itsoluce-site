/**
 * Pastilles de la navigation, identiques sur toutes les pages de l'ERP :
 *  - Demandes    : demandes du site pas encore vues (ni transformées en dossier)
 *  - Réparations : dossiers ouverts (ni rendus, ni annulés, ni non réparables)
 *  - Stock       : pièces en rupture ou sous le seuil d'alerte
 *  - Messages    : mails non lus dans « Reçus »
 *  - Boutique    : commandes payées à préparer ou expédier, et rétractations
 * Une pastille à 0 est masquée. Les pages Demandes, Réparations, Stock,
 * Messages et le Dashboard mettent aussi la leur à jour après chaque
 * modification, avec les mêmes règles.
 *
 * Autonome, comme admin-palette.js : même client Supabase (clé publique anon,
 * session partagée par le navigateur). Un compte sans accès à une page ne voit
 * simplement pas sa pastille : la lecture est refusée par RLS.
 */
(function () {
  'use strict';
  var SB_URL = 'https://esltsiutcjcwdbhkkvms.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzbHRzaXV0Y2pjd2RiaGtrdm1zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3NjM2OTEsImV4cCI6MjA5NzMzOTY5MX0.Sl2cdnqEr7VSBeq1wwMBpfQW9yBB0IG9RkOiZi9GXvo';
  var CLOS = ['rendu', 'annule', 'non_reparable'];
  var sbPromise = null;

  function client() {
    if (!sbPromise) {
      sbPromise = import('https://esm.sh/@supabase/supabase-js@2')
        .then(function (mod) { return mod.createClient(SB_URL, SB_KEY); })
        .catch(function () { return null; });
    }
    return sbPromise;
  }

  function afficher(id, n) {
    document.querySelectorAll('#' + id).forEach(function (el) {
      el.textContent = n;
      el.style.display = n ? '' : 'none';
    });
  }

  /* Un compte d'équipe ne voit que ses pages : chaque page retire du menu
     les liens interdits. Une rubrique restée sans lien est masquée. */
  function masquerRubriquesVides() {
    document.querySelectorAll('.nl-group').forEach(function (g) {
      var el = g.nextElementSibling, lien = false;
      while (el && !el.classList.contains('nl-group') && !el.classList.contains('sf')) {
        if (el.classList.contains('nl')) { lien = true; break; }
        el = el.nextElementSibling;
      }
      g.style.display = lien ? '' : 'none';
    });
  }

  function compter() {
    masquerRubriquesVides();
    if (document.hidden) return;
    client().then(function (sb) {
      if (!sb) return;
      sb.auth.getSession().then(function (r) {
        if (!r.data || !r.data.session) return;
        sb.from('demandes_formulaire').select('id', { count: 'exact', head: true })
          .eq('vue', false).is('converti_reparation_id', null)
          .then(function (res) { if (!res.error) afficher('nb-dem', res.count || 0); });
        sb.from('reparations').select('id', { count: 'exact', head: true })
          .not('statut', 'in', '(' + CLOS.join(',') + ')')
          .then(function (res) { if (!res.error) afficher('nb-rep', res.count || 0); });
        // Deux colonnes à comparer : impossible en filtre, on lit les quantités.
        // Seules les pièces de réserve (consommables) ont un seuil : les
        // pièces commandées pour un client ne déclenchent jamais d'alerte.
        sb.from('stock').select('quantite,seuil_alerte').eq('usage', 'reserve').limit(5000)
          .then(function (res) {
            if (res.error) return;
            afficher('nb-alert', (res.data || []).filter(function (p) {
              return (Number(p.quantite) || 0) <= (Number(p.seuil_alerte) || 0);
            }).length);
          });
        sb.from('mails').select('id', { count: 'exact', head: true })
          .eq('dossier', 'INBOX').eq('lu', false)
          .then(function (res) { if (!res.error) afficher('nb-mail', res.count || 0); });
        sb.from('boutique_commandes').select('id', { count: 'exact', head: true })
          .in('statut', ['payee', 'preparee', 'retract'])
          .then(function (res) { if (!res.error) afficher('nb-btq', res.count || 0); });
      });
    });
  }

  /* Chrono d'intervention d'un pack en cours : rappel discret sur toutes les
     pages de l'ERP (le chrono est stocké en base, il tourne même page fermée).
     Pas sur la page Packs, qui l'affiche déjà dans la fiche du pack. */
  var chronos = [];
  function hms(ms) {
    var t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), x = t % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dessinerChrono() {
    var el = document.getElementById('its-chrono');
    if (/\/admin\/packs\.html$/.test(location.pathname) || !chronos.length) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('a');
      el.id = 'its-chrono';
      el.style.cssText = 'position:fixed;left:16px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:900;display:flex;align-items:center;gap:8px;' +
        'padding:9px 14px;border-radius:999px;background:#1a8a52;color:#fff;font:600 13px/1.2 Inter,system-ui,sans-serif;text-decoration:none;' +
        'box-shadow:0 6px 20px rgba(0,0,0,.18);font-variant-numeric:tabular-nums;max-width:calc(100vw - 32px)';
      if (window.matchMedia('(max-width:900px)').matches) el.style.bottom = 'calc(84px + env(safe-area-inset-bottom))';
      document.body.appendChild(el);
    }
    var c = chronos[0];
    el.href = '/admin/packs.html?pack=' + c.id;
    el.title = 'Chrono en cours chez ' + c.nom + ' : ouvrir le pack pour l\u2019arrêter';
    el.innerHTML = '<span style="width:7px;height:7px;border-radius:50%;background:#fff;opacity:.9"></span>' +
      '<span>' + hms(Date.now() - new Date(c.debut)) + '</span><span style="font-weight:500;opacity:.9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
      esc(c.nom) + (chronos.length > 1 ? ' +' + (chronos.length - 1) : '') + '</span>';
  }
  function chargerChronos() {
    client().then(function (sb) {
      if (!sb) return;
      sb.auth.getSession().then(function (r) {
        if (!r.data || !r.data.session) return;
        sb.from('packs').select('id,client_id,chrono_debut').not('chrono_debut', 'is', null).is('chrono_fin', null)
          .then(function (res) {
            if (res.error) return;
            var l = res.data || [];
            if (!l.length) { chronos = []; dessinerChrono(); return; }
            sb.from('clients').select('id,nom').in('id', l.map(function (p) { return p.client_id; }))
              .then(function (rc) {
                var noms = {};
                ((rc && rc.data) || []).forEach(function (c) { noms[c.id] = c.nom; });
                chronos = l.map(function (p) { return { id: p.id, debut: p.chrono_debut, nom: noms[p.client_id] || 'client' }; });
                dessinerChrono();
              });
          });
      });
    });
  }
  window.ITSChrono = { rafraichir: chargerChronos };
  setInterval(function () { if (chronos.length && !document.hidden) dessinerChrono(); }, 1000);

  // Après le chargement de la page (la session est rafraîchie par la page).
  setTimeout(compter, 1500);
  setTimeout(chargerChronos, 1600);
  setInterval(compter, 120000);
  setInterval(chargerChronos, 120000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { compter(); chargerChronos(); } });
})();
