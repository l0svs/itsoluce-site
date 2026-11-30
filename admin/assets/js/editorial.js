/* ═══════════════════════════════════════════════════════════
   IT Soluce — calendrier éditorial (réseaux sociaux)

   Le fichier Excel mensuel est importé dans Gestion › Calendrier éditorial
   (table « editorial », une ligne par publication ou tâche, colonne « ID »
   unique). Ce module est partagé par Gestion, Planning et le tableau de bord :
     ED.lireFichier(file)      → { lignes, erreurs, avertissements, fichier }
     ED.etat(p)                → { cle, libelle, cls }
     ED.badges(p)              → pastilles des réseaux (HTML)
     ED.ouvrir(p, { sb, apres }) → fiche détaillée (texte à copier, « Publié »)
   Le contenu vient du fichier ; « publie_le » appartient à l'ERP et n'est
   jamais écrasé par un import.
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const pad = (n) => String(n).padStart(2, '0');
  const ymdLocal = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const auj = () => ymdLocal(new Date());

  /* ── Réseaux ── */
  const RESEAUX = {
    instagram: { l: 'Instagram', c: '#d62976', a: 'IG' },
    facebook: { l: 'Facebook', c: '#1877f2', a: 'FB' },
    tiktok: { l: 'TikTok', c: '#111111', a: 'TT' },
    youtube: { l: 'YouTube', c: '#e62117', a: 'YT' },
    linkedin: { l: 'LinkedIn', c: '#0a66c2', a: 'IN' },
    google: { l: 'Google', c: '#1a73e8', a: 'G' },
    whatsapp: { l: 'WhatsApp', c: '#25a244', a: 'WA' },
  };
  const ORDRE = Object.keys(RESEAUX);
  /** « TikTok, Instagram (Reel), Facebook (Reel), YouTube Shorts » → ['instagram','facebook','tiktok','youtube'] */
  function codesReseaux(txt) {
    const n = ' ' + norm(txt) + ' ';
    const out = new Set();
    if (/ (instagram|insta|ig|reel|reels) /.test(n)) out.add('instagram');
    if (/ (facebook|fb) /.test(n)) out.add('facebook');
    if (/ tik ?tok /.test(n)) out.add('tiktok');
    if (/ (youtube|yt|shorts) /.test(n)) out.add('youtube');
    if (/ linked ?in /.test(n)) out.add('linkedin');
    if (/ (google|gbp|business profile|fiche google) /.test(n)) out.add('google');
    if (/ (whatsapp|wa) /.test(n)) out.add('whatsapp');
    return ORDRE.filter((k) => out.has(k));
  }
  /** Une tâche sans publication (tournage…) : aucun réseau, ou « sans objet ». */
  const estTache = (p) => !(p.reseaux_codes || []).length || /sans objet/i.test(p.statut_publication || '');

  function badges(p, grand) {
    const codes = p.reseaux_codes || [];
    if (!codes.length) return `<span class="ed-b ed-b-t${grand ? ' ed-g' : ''}" title="Tâche (pas de publication)">Tournage</span>`;
    return codes.map((k) => { const r = RESEAUX[k]; return `<span class="ed-b${grand ? ' ed-g' : ''}" style="background:${r.c}" title="${r.l}">${grand ? r.l : r.a}</span>`; }).join('');
  }

  /* ── État affiché ── */
  function etat(p) {
    const tache = estTache(p);
    if (p.publie_le) return { cle: 'publie', libelle: tache ? 'Fait' : 'Publié', cls: 'ok' };
    const a = auj();
    if (p.date_pub < a) return { cle: 'retard', libelle: tache ? 'En retard' : 'Pas encore publié', cls: 'bad' };
    if (p.date_pub === a) return { cle: 'aujourdhui', libelle: tache ? 'Aujourd’hui' : 'À publier aujourd’hui', cls: 'hot' };
    return { cle: 'avenir', libelle: p.statut_contenu || 'À venir', cls: '' };
  }
  const heureLbl = (p) => p.heure_tri ? String(p.heure_tri).slice(0, 5) : (p.heure || '');
  const tri = (a, b) => (a.date_pub < b.date_pub ? -1 : a.date_pub > b.date_pub ? 1 : String(a.heure_tri || '99').localeCompare(String(b.heure_tri || '99')) || String(a.ref).localeCompare(String(b.ref)));

  /* ── Lecture du fichier Excel (SheetJS, chargé à la demande) ── */
  let _xlsx = null;
  function chargerXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!_xlsx) {
      _xlsx = new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
        s.onload = () => (window.XLSX ? ok(window.XLSX) : ko(new Error('lecteur Excel indisponible')));
        s.onerror = () => { _xlsx = null; ko(new Error('lecteur Excel introuvable, vérifie ta connexion internet')); };
        document.head.appendChild(s);
      });
    }
    return _xlsx;
  }
  // En-têtes reconnus (comparés sans accents ni ponctuation, en début de libellé).
  const COLONNES = [
    ['ref', ['id', 'identifiant', 'ref', 'reference']],
    ['date_pub', ['date']],
    ['heure', ['heure', 'horaire']],
    ['reseaux', ['reseaux', 'reseau', 'plateforme', 'plateformes', 'canal', 'canaux']],
    ['type_contenu', ['type de contenu', 'type', 'format']],
    ['serie', ['serie', 'rubrique']],
    ['sujet', ['sujet', 'titre', 'theme']],
    ['a_faire', ['a faire']],
    ['tournage', ['tournage', 'plans a filmer']],
    ['voix_off', ['voix off']],
    ['montage', ['montage']],
    ['description', ['description', 'texte a publier', 'legende']],
    ['statut_contenu', ['statut du contenu', 'statut contenu']],
    ['statut_publication', ['statut de publication', 'statut publication']],
  ];
  function colonneDe(entete) {
    const n = norm(entete);
    if (!n) return null;
    for (const [champ, noms] of COLONNES) if (noms.some((x) => n === x || n.startsWith(x + ' '))) return champ;
    return null;
  }
  function dateDe(v, X) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && isFinite(v)) {
      const d = X.SSF.parse_date_code(v);
      return d && d.y > 1990 ? d.y + '-' + pad(d.m) + '-' + pad(d.d) : null;
    }
    if (v instanceof Date && !isNaN(v)) return ymdLocal(v);
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
    return null;
  }
  const dateValide = (s) => { if (!s) return false; const d = new Date(s + 'T12:00:00'); return !isNaN(d) && ymdLocal(d) === s; };
  function heureDe(v) {
    if (typeof v === 'number' && v >= 0 && v < 1) { const m = Math.round(v * 1440); return pad(Math.floor(m / 60)) + ':' + pad(m % 60) + ':00'; }
    const m = String(v == null ? '' : v).match(/^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?\s*$/);
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2] || 0);
    return h < 24 && mi < 60 ? pad(h) + ':' + pad(mi) + ':00' : null;
  }
  const texte = (v) => { if (v == null) return null; const s = String(v).replace(/\r\n?/g, '\n').trim(); return s || null; };
  const slug = (s) => norm(s).replace(/ /g, '-').slice(0, 40);

  async function lireFichier(file) {
    if (!file) throw new Error('aucun fichier');
    if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) throw new Error('le fichier doit être un Excel (.xlsx)');
    if (file.size > 5 * 1024 * 1024) throw new Error('fichier trop lourd (plus de 5 Mo)');
    const X = await chargerXlsx();
    const wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
    // Première feuille dont une des 5 premières lignes contient une colonne « Date ».
    let feuille = null, grille = null, ligneEntete = -1;
    for (const nom of wb.SheetNames) {
      const g = X.utils.sheet_to_json(wb.Sheets[nom], { header: 1, raw: true, defval: null, blankrows: false });
      const i = g.slice(0, 5).findIndex((r) => (r || []).some((c) => colonneDe(c) === 'date_pub'));
      if (i >= 0) { feuille = nom; grille = g; ligneEntete = i; break; }
    }
    if (!grille) throw new Error('aucune feuille avec une colonne « Date » n’a été trouvée');
    const entetes = grille[ligneEntete].map(colonneDe);
    const absentes = ['date_pub', 'sujet'].filter((c) => !entetes.includes(c));
    if (absentes.length) throw new Error('colonne manquante : ' + absentes.map((c) => (c === 'date_pub' ? 'Date' : 'Sujet')).join(', '));
    const avertissements = [];
    if (!entetes.includes('ref')) avertissements.push('Pas de colonne « ID » : un identifiant est calculé à partir de la date, du réseau et du sujet.');
    if (!entetes.includes('description')) avertissements.push('Pas de colonne « Description » : le texte à publier sera vide.');
    const lignes = [], erreurs = [], vus = new Map();
    grille.slice(ligneEntete + 1).forEach((r, k) => {
      if (!r || r.every((c) => c == null || String(c).trim() === '')) return;
      const n = ligneEntete + 2 + k; // n° de ligne dans Excel
      const o = {};
      entetes.forEach((champ, i) => { if (champ && o[champ] == null) o[champ] = r[i]; });
      const date = dateDe(o.date_pub, X);
      if (!dateValide(date)) { erreurs.push({ ligne: n, message: 'date illisible (' + (o.date_pub == null ? 'vide' : String(o.date_pub)) + ')' }); return; }
      const sujet = texte(o.sujet);
      if (!sujet) { erreurs.push({ ligne: n, message: 'sujet vide' }); return; }
      const reseaux = texte(o.reseaux);
      let ref = texte(o.ref);
      if (!ref) ref = date + '-' + (slug(reseaux || 'post') || 'post') + '-' + slug(sujet);
      ref = ref.slice(0, 120);
      if (vus.has(ref)) { erreurs.push({ ligne: n, message: 'ID « ' + ref + ' » déjà utilisé à la ligne ' + vus.get(ref) }); return; }
      vus.set(ref, n);
      lignes.push({
        ref, date_pub: date, heure: texte(o.heure), heure_tri: heureDe(o.heure), reseaux,
        reseaux_codes: codesReseaux(reseaux), type_contenu: texte(o.type_contenu), serie: texte(o.serie), sujet,
        a_faire: texte(o.a_faire), tournage: texte(o.tournage), voix_off: texte(o.voix_off), montage: texte(o.montage),
        description: texte(o.description), statut_contenu: texte(o.statut_contenu), statut_publication: texte(o.statut_publication),
        _ligne: n,
      });
    });
    lignes.sort(tri);
    return { lignes, erreurs, avertissements, fichier: file.name, feuille };
  }
  // Champs venant du fichier (comparés pour savoir si une ligne a changé).
  const CHAMPS = ['date_pub', 'heure', 'heure_tri', 'reseaux', 'reseaux_codes', 'type_contenu', 'serie', 'sujet', 'a_faire', 'tournage',
    'voix_off', 'montage', 'description', 'statut_contenu', 'statut_publication'];
  const valeur = (v) => (Array.isArray(v) ? v.join(',') : v == null ? '' : String(v).replace(/:00$/, (m) => m));
  const egal = (a, b) => CHAMPS.every((c) => {
    if (c === 'heure_tri') return String(a[c] || '').slice(0, 5) === String(b[c] || '').slice(0, 5);
    return valeur(a[c]) === valeur(b[c]);
  });

  /* ── Fiche détaillée ── */
  let _css = false;
  function css() {
    if (_css) return; _css = true;
    const s = document.createElement('style');
    s.textContent = `
.ed-b{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:18px;padding:0 5px;border-radius:5px;color:#fff;font:700 9.5px/1 Inter,system-ui,sans-serif;letter-spacing:.02em;margin-right:3px;vertical-align:middle}
.ed-b.ed-g{height:22px;padding:0 9px;font-size:11.5px;font-weight:600;border-radius:999px}
.ed-b-t{background:var(--bg4,#e6e6ea);color:var(--t2,#555)}
.ed-ov{position:fixed;inset:0;z-index:1200;background:rgba(0,0,0,.42);display:flex;align-items:flex-start;justify-content:center;padding:4vh 16px;overflow:auto}
.ed-mo{background:var(--bg2,#fff);color:var(--t1,#111);width:100%;max-width:640px;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.25);overflow:hidden}
.ed-mh{padding:18px 22px 12px;border-bottom:1px solid var(--ln,#e6e6e9);position:relative}
.ed-mh small{display:block;font-size:12px;color:var(--t3,#999);margin-bottom:6px}
.ed-mh h3{margin:0 34px 8px 0;font-size:17px;line-height:1.35;letter-spacing:-.01em}
.ed-x{position:absolute;top:12px;right:12px;width:32px;height:32px;border:none;border-radius:50%;background:var(--bg3,#f0f0f3);color:var(--t2,#555);font-size:18px;cursor:pointer}
.ed-mb{padding:6px 22px 18px;max-height:62vh;overflow:auto}
.ed-sec{padding:12px 0;border-bottom:1px solid var(--ln,#e6e6e9)}
.ed-sec:last-child{border-bottom:none}
.ed-sec h4{margin:0 0 6px;font-size:11.5px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--t3,#999);display:flex;align-items:center;justify-content:space-between;gap:8px}
.ed-sec p{margin:0;font-size:14px;line-height:1.55;white-space:pre-wrap;word-break:break-word}
.ed-desc{background:var(--bg3,#f5f5f7);border-radius:12px;padding:12px 14px}
.ed-mf{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:12px 22px 16px;border-top:1px solid var(--ln,#e6e6e9)}
.ed-mf .btn,.ed-sec .btn{padding:8px 14px;font-size:13px}
.ed-st{display:inline-flex;align-items:center;font-size:11px;font-weight:600;padding:3px 9px;border-radius:999px;background:var(--bg3,#f0f0f3);color:var(--t2,#555);white-space:nowrap}
.ed-st.ok{background:rgba(26,138,82,.12);color:var(--ok,#1a8a52)}.ed-st.bad{background:rgba(200,54,44,.11);color:var(--d,#c8362c)}.ed-st.hot{background:rgba(178,94,9,.12);color:var(--w,#b25e09)}
.ed-meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
@media(max-width:640px){.ed-ov{padding:0;align-items:flex-end}.ed-mo{border-radius:18px 18px 0 0;max-height:92vh;display:flex;flex-direction:column}.ed-mb{max-height:none;flex:1}}`;
    document.head.appendChild(s);
  }
  const DATE_LONGUE = (s) => new Date(s + 'T12:00:00').toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  async function copier(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove(); return ok;
    }
  }
  function toast(msg, type) {
    if (typeof window.showToast === 'function') return window.showToast(msg, type);
    const t = document.createElement('div'); t.textContent = msg;
    t.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:1300;background:#111;color:#fff;padding:10px 16px;border-radius:10px;font:500 13px Inter,system-ui,sans-serif';
    document.body.appendChild(t); setTimeout(() => t.remove(), 2400);
  }

  function ouvrir(p, o) {
    css();
    o = o || {};
    const e = etat(p), tache = estTache(p);
    const bloc = (titre, val, extra) => val ? `<div class="ed-sec"><h4><span>${titre}</span>${extra || ''}</h4><p>${esc(val)}</p></div>` : '';
    const ov = document.createElement('div');
    ov.className = 'ed-ov';
    ov.innerHTML = `<div class="ed-mo" role="dialog" aria-modal="true" aria-label="${esc(p.sujet)}">
      <div class="ed-mh"><small>${esc(DATE_LONGUE(p.date_pub))}${heureLbl(p) ? ' · ' + esc(heureLbl(p)) : ''}${p.type_contenu ? ' · ' + esc(p.type_contenu) : ''}</small>
        <h3>${esc(p.sujet)}</h3>
        <div class="ed-meta">${badges(p, true)}<span class="ed-st ${e.cls}" data-ed-etat>${esc(e.libelle)}</span></div>
        <button class="ed-x" aria-label="Fermer" data-ed="fermer">×</button></div>
      <div class="ed-mb">
        ${p.description ? `<div class="ed-sec"><h4><span>Texte à publier</span><button class="btn btn-secondary" data-ed="copier">Copier le texte</button></h4><p class="ed-desc">${esc(p.description)}</p></div>` : ''}
        ${bloc('Réseaux', p.reseaux)}
        ${bloc('À faire', p.a_faire)}
        ${bloc('Plans à filmer', p.tournage)}
        ${bloc('Voix off (à lire)', p.voix_off)}
        ${bloc('Montage', p.montage)}
        ${bloc('Série', p.serie)}
        ${bloc('Statut du contenu', p.statut_contenu)}
        ${bloc('Statut de publication (fichier)', p.statut_publication)}
        <div class="ed-sec"><h4><span>Référence</span></h4><p style="font-size:12.5px;color:var(--t3,#999)">${esc(p.ref)}${p.fichier ? ' · importé de « ' + esc(p.fichier) + ' »' : ''}</p></div>
      </div>
      <div class="ed-mf"><button class="btn btn-secondary" data-ed="fermer">Fermer</button>
        ${o.sb ? `<button class="btn ${p.publie_le ? 'btn-secondary' : 'btn-primary'}" data-ed="publie">${p.publie_le ? (tache ? 'Marquer comme pas fait' : 'Marquer comme pas publié') : (tache ? 'Marquer comme fait' : 'Marquer comme publié')}</button>` : ''}</div>
    </div>`;
    const fermer = () => { ov.remove(); document.removeEventListener('keydown', clavier); };
    const clavier = (ev) => { if (ev.key === 'Escape') fermer(); };
    document.addEventListener('keydown', clavier);
    ov.addEventListener('click', async (ev) => {
      if (ev.target === ov) return fermer();
      const b = ev.target.closest('[data-ed]');
      if (!b) return;
      const a = b.dataset.ed;
      if (a === 'fermer') return fermer();
      if (a === 'copier') { toast(await copier(p.description || '') ? 'Texte copié' : 'Copie impossible : sélectionne le texte à la main', 'ok'); return; }
      if (a === 'publie') {
        b.disabled = true;
        const val = p.publie_le ? null : new Date().toISOString();
        const { data, error } = await o.sb.from('editorial').update({ publie_le: val, maj_le: new Date().toISOString() }).eq('id', p.id).select().single();
        b.disabled = false;
        if (error) return toast('Erreur : ' + error.message, 'err');
        Object.assign(p, data);
        toast(val ? (tache ? 'Marqué comme fait' : 'Marqué comme publié') : 'Remis à faire', 'ok');
        fermer();
        if (o.apres) o.apres(p);
      }
    });
    document.body.appendChild(ov);
    const btn = ov.querySelector('.ed-x'); if (btn) btn.focus();
    return ov;
  }

  window.ED = { RESEAUX, codesReseaux, estTache, badges, etat, heureLbl, tri, lireFichier, CHAMPS, egal, ouvrir, css, esc, auj, DATE_LONGUE };
})();
