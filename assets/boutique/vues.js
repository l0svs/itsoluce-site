/* ═══════════════════════════════════════════════════════════
   IT Soluce — boutique : rendu des fiches et des cartes produit.
   Module pur (aucun accès au DOM ni au réseau) partagé par :
     · assets/boutique/app.js (site, rendu interactif) ;
     · scripts/boutique/generer.mjs (pages produit statiques /boutique/<slug>/).
   Toute donnée affichée passe par esc() : le catalogue est traité comme non fiable.
   ═══════════════════════════════════════════════════════════ */

export const SITE = 'https://itsoluce.be';

/* ── Formatage ── */
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const eur = v => (Math.round(Number(v) * 100) / 100).toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
export const eur0 = v => Number.isInteger(Number(v)) ? Number(v).toLocaleString('fr-BE') + ' €' : eur(v);
export const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
export const slug = t => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const maj1 = t => t ? t[0].toUpperCase() + t.slice(1) : '';
/* URL d'image acceptée : chemin du site ou https (jamais javascript:, data:…) */
const urlOk = u => typeof u === 'string' && (/^\/[^/]/.test(u) || /^https:\/\//.test(u));

/* ── Icônes ── */
export const I = {
  cart: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/></svg>',
  burger: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 8h16M4 16h16"/></svg>',
  x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z"/><path d="M9 12l2 2 4-4" stroke-linecap="round"/></svg>',
  pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  box: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/></svg>',
  card: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5M4 4v4.5h4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bat: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="7" width="16" height="10" rx="2.5"/><path d="M21 10.5v3" stroke-linecap="round"/><rect x="5.5" y="9.5" width="9" height="5" rx="1" fill="currentColor" stroke="none"/></svg>',
  check: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  ok: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  chat: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12.5a7.5 7.5 0 0 1-11.1 6.6L4 20l1-4.4A7.5 7.5 0 1 1 20 12.5z"/><path d="M9 11h6M9 14h4"/></svg>',
  info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01" stroke-linecap="round"/></svg>',
  home: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 10.5L12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/></svg>',
  bag: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/></svg>',
  star: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z"/></svg>',
  tool: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></svg>',
  doc: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
  user: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5" stroke-linecap="round"/></svg>',
  out: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/></svg>',
  chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
  left: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  truck: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
  refresh: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/></svg>',
  fleche: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
};
export const HYD = '<svg width="60%" height="60%" viewBox="0 0 64 64" fill="none"><rect x="17" y="4" width="30" height="56" rx="7" stroke="#1d1d1f" stroke-width="2.4"/><rect x="21" y="8" width="22" height="48" rx="4" fill="#cfe3f4"/><path d="M24 20l10-8M24 30l16-13M26 40l14-12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
export const CAB = '<svg width="62%" height="62%" viewBox="0 0 64 64" fill="none" stroke="#1d1d1f" stroke-width="2.4" stroke-linecap="round"><rect x="8" y="6" width="10" height="14" rx="2.5"/><rect x="46" y="44" width="10" height="14" rx="2.5"/><path d="M11 6V2M15 6V2M49 58v4M53 58v4"/><path d="M13 20v8c0 14 38 2 38 16"/></svg>';
/* sans photo (ou photo qui ne charge pas) : encart neutre « Photo à venir » à la place d'un trou */
const SANS = '<span class="pi-sans" role="img" aria-label="Photo à venir"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 5h3"/></svg><small>Photo à venir</small></span>';
/* photos du stockage Supabase (en-tête CORS) : lisibles par le recadrage automatique */
const corsOk = u => /^\/[^/]/.test(u) || u.startsWith('https://esltsiutcjcwdbhkkvms.supabase.co/storage/');
export const im = (src, cl, alt, eager) => urlOk(src) ? `<img class="pi ${cl || ''}"${corsOk(src) ? ' crossorigin="anonymous"' : ''} src="${esc(src)}" alt="${esc(alt || '')}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" onerror="this.outerHTML=this.dataset.s" data-s="${esc(SANS)}">` : SANS;

/* ── Référentiels ── */
export const ETAT = { reco: ['Reconditionné, très bon état', 'Grade A : l’appareil a déjà servi. De légères traces d’usage peuvent être présentes sur le châssis de l’appareil.'], neuf: ['Neuf', 'Appareil neuf, dans son emballage d’origine.'] };
export const GAR = { reco: '1 an', neuf: '2 ans' };
export const CATN = { phones: 'Smartphones', coques: 'Coques de protection', chargeurs: 'Chargeurs', cables: 'Câbles', montres: 'Montres connectées', tablettes: 'Tablettes' };
export const COULH = { noir: '#1d1d1f', blanc: '#f5f5f0', rose: '#e9a7c4', rouge: '#c9302c', vert: '#3d6b52', 'bleu nuit': '#1f2b47', gris: '#8e8e93', graphite: '#3a3a3c', titane: '#b9b4ab', 'blanc titane': '#e4e1dc' };
/* Coques : catégories du rayon (filtres) et textes par catégorie (une seule source pour toutes les coques) */
export const GAMMES = [['ring', 'Ring holder'], ['transp_coloree', 'Transparente colorée'], ['cuir', 'Cuir MagSafe'], ['transp', 'Transparente'], ['silicone', 'Silicone']];
export const gammeF = g => g === 'transp_magsafe' ? 'transp' : g;
const rangG = x => { const i = GAMMES.findIndex(k => k[0] === gammeF(x.g)); return i < 0 ? 99 : i; };
const GAM = {
  ring: { d: 'Coque transparente avec anneau de maintien magnétique, compatible MagSafe.\nL’anneau pivote à 360° : il sert de poignée et de support pour regarder une vidéo ou passer un appel vidéo.\nLes aimants restent compatibles avec les chargeurs et accessoires MagSafe.', pf: ['Anneau de maintien pivotant à 360°, sert aussi de support', 'Aimants MagSafe : chargeurs et accessoires magnétiques compatibles', 'Coque transparente : le design du smartphone reste visible'], mat: '' },
  transp_coloree: { d: 'Coque transparente aux contours colorés, en TPU souple.\nElle laisse voir le design du smartphone et s’ajuste aux boutons.\nLes aimants intégrés restent compatibles avec les chargeurs MagSafe et Qi2 et les accessoires magnétiques.', pf: ['Contours colorés, dos transparent', 'Aimants MagSafe : chargeurs MagSafe et Qi2 compatibles', 'Découpes ajustées aux boutons et aux appareils photo'], mat: 'TPU souple' },
  cuir: { d: 'Coque en cuir synthétique au toucher soigné, avec aimants MagSafe intégrés.\nElle protège le dos et les bords du smartphone.\nElle reste compatible avec les chargeurs et accessoires magnétiques.', pf: ['Cuir synthétique au toucher soigné', 'Aimants MagSafe : chargeurs et accessoires magnétiques compatibles', 'Protège le dos et les bords des chocs du quotidien'], mat: 'Cuir synthétique' },
  transp_magsafe: { d: 'Coque transparente avec aimants MagSafe intégrés.\nElle laisse voir la couleur du smartphone et le protège des rayures et des chocs du quotidien.\nElle reste compatible avec les chargeurs et accessoires magnétiques.', pf: ['Transparente : la couleur du smartphone reste visible', 'Aimants MagSafe : chargeurs et accessoires magnétiques compatibles', 'Protège des rayures et des chocs du quotidien'], mat: 'TPU' },
  transp: { d: 'Coque transparente, fine et légère.\nElle laisse voir la couleur du smartphone et le protège des rayures et des chocs du quotidien.', pf: ['Transparente : la couleur du smartphone reste visible', 'Fine et légère', 'Découpes ajustées aux boutons, au port de charge et aux appareils photo'], mat: 'TPU' },
  silicone: { d: 'Coque en silicone, douce au toucher et antidérapante.\nElle protège le dos, les bords et les coins du smartphone des chutes et des rayures.', dms: 'Coque en silicone liquide, douce au toucher et antidérapante, avec aimants MagSafe intégrés.\nElle protège le dos, les bords et les coins du smartphone des chutes du quotidien.', pf: ['Silicone doux au toucher, prise en main sûre', 'Protège le dos, les bords et les coins', 'Découpes ajustées aux boutons et aux appareils photo'], mat: 'Silicone' }
};
/* modèle de smartphone comparable entre la boutique et les coques (« Samsung Galaxy A56 5G » = « Samsung Galaxy A56 ») */
/* « Apple iPhone 16 » = « iPhone 16 » ; un 4G et un 5G du même nom restent distincts (dimensions différentes) */
export const cleMod = t => norm(t).replace(/^apple\s+/, '').replace(/\bgalaxy\b/g, '').replace(/\+/g, ' plus').replace(/[^a-z0-9]+/g, '');
const sansReseau = k => k.replace(/[45]g$/, '');
export const memeModele = (a, b) => { const x = cleMod(a), y = cleMod(b); return !!x && (x === y || sansReseau(x) === y || x === sansReseau(y)); };
export const etatsDe = p => [...new Set(p.of.map(o => o.etat))];
export const etatTxt = p => { const e = etatsDe(p); return e.length > 1 ? 'Neuf ou reconditionné' : e[0] === 'neuf' ? 'Neuf' : 'Reconditionné'; };
export const minPh = p => Math.min(...p.of.map(o => o.prix));
export const totStock = p => p.of.reduce((a, o) => a + o.st, 0);
export const capsTxt = p => [...new Set(p.of.map(o => o.cap))].sort((a, b) => a - b).join(' ou ') + ' Go';
const de = n => /^[AEIOUYaeiouy]/.test(n) ? 'l’' : 'le ';

/* ── Catalogue : données reçues → données affichables (en stock uniquement) ── */
/* Les identifiants vont dans des attributs onclick et les couleurs dans des styles :
   seules les valeurs au format attendu sont gardées (défense en profondeur, en plus de esc). */
const idOk = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
const avecMarque = (m, n) => m && !norm(n).startsWith(norm(m)) ? m + ' ' + n : n;
/* texte affiché : échappé, puis retour à la ligne après chaque phrase */
export const phrases = t => esc(t).replace(/([.!?])\s+(?=[A-ZÀ-ÖØ-Þ0-9«(])/g, '$1<br>');
export const nomTel = p => avecMarque(p.m, p.n);
const hexOk = v => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#e5e5ea';
const prixOk = v => Number.isFinite(Number(v)) && Number(v) > 0;
export function preparer(data) {
  const par = data && data.parametres || {};
  /* Samsung : toujours « Samsung Galaxy … », jamais « Galaxy … » seul */
  const PH = (data && data.PH || []).filter(m => idOk(m.id)).map(m => Object.assign({}, m, m.m === 'Samsung' ? { n: avecMarque('Samsung', m.n) } : {}, {
    of: (m.of || []).filter(o => o.st > 0 && idOk(o.pid) && prixOk(o.prix)).map(o => Object.assign({}, o, { hex: hexOk(o.hex), img: o.img || m.img, prix: Number(o.prix), gal: Array.isArray(o.gal) ? o.gal.filter(urlOk) : [] }))
  })).filter(m => m.of.length);
  const AC = (data && data.AC || []).filter(a => a.st > 0 && idOk(a.id) && prixOk(a.p)).map(a => Object.assign({}, a, { p: Number(a.p), hex: a.hex ? hexOk(a.hex) : '', g: GAM[a.g] ? a.g : '', gal: Array.isArray(a.gal) ? a.gal.filter(urlOk) : [] }));
  return { PH, AC, par };
}

/* ── Accessoires : regroupement en fiches (une fiche par modèle, variantes de couleur, de type ou d'état) ── */
export function infoAcc(a) {
  const out = { type: '', col: '', base: a.n || '', grade: '', pf: [], sp: [], d: a.d || '' };
  const m = (a.n || '').match(/^(.*?)\s·\s(.+)$/);
  if (m) { out.base = m[1]; out.col = m[2]; }
  if (a.cat === 'coques' && a.g) {
    const t = out.base.match(/^Coque de protection\s*(.*)$/), G = GAM[a.g], ms = /MagSafe/.test(out.base);
    out.type = t ? t[1].trim() : '';
    out.d = ms && G.dms ? G.dms : G.d;
    out.pf = ms && a.g === 'silicone' ? [G.pf[0], G.pf[1], 'Aimants MagSafe : chargeurs et accessoires magnétiques compatibles'] : G.pf;
    out.sp = [...(G.mat ? [['Matière', ms && a.g === 'silicone' ? 'Silicone liquide' : G.mat]] : []), ['Pour', a.pour], ['Couleur', out.col || 'Transparente'], ['MagSafe', ms ? 'Oui' : 'Non'], ['Livraison', 'Sans boîte']];
  } else if (a.cat === 'coques') {
    const t = out.base.match(/^Coque de protection\s*(.*)$/);
    out.type = t ? t[1].trim() : '';
    const ms = /MagSafe/.test(out.type), si = /silicone/i.test(out.type);
    out.pf = [si ? 'Silicone doux au toucher, prise en main sûre' : 'Transparente : la couleur du smartphone reste visible',
      'Découpes ajustées aux boutons, au port de charge et aux appareils photo',
      ms ? 'Aimants MagSafe : chargeurs et accessoires magnétiques restent compatibles' : 'Protège le dos, les bords et les coins des chocs du quotidien'];
    out.sp = [['Matière', si ? 'Silicone' : 'TPU souple'], ['Pour', a.pour], ['Couleur', out.col ? maj1(out.col) : 'Transparente'], ...(/^iPhone/.test(a.pour) ? [['MagSafe', ms ? 'Oui' : 'Non']] : []), ['Livraison', 'Sans boîte']];
  }
  const g = String(a.pour || '').match(/grade\s+([A-D])/i);
  if (a.cat === 'montres' && g) out.grade = g[1].toUpperCase();
  if (a.c && typeof a.c === 'object') { if (Array.isArray(a.c.pf)) out.pf = a.c.pf; if (Array.isArray(a.c.sp)) out.sp = a.c.sp; }
  return out;
}
/* marque + nom, sans répéter la marque quand le nom la contient déjà (« Xiaomi 17 Ultra ») */
export const hexAcc = x => x.hex || COULH[norm(infoAcc(x).col)] || '';
/* « S24+ » et « S24 » : deux pages distinctes (le « + » disparaît des adresses) */
export const cleGroupe = a => a.cat === 'coques' ? 'Coques ' + String(a.pour || '').replace(/\+/g, ' Plus') : avecMarque(a.mk, infoAcc(a).base);
export function groupes(AC) {
  const G = new Map();
  for (const a of AC) {
    const k = cleGroupe(a);
    if (!G.has(k)) G.set(k, { cle: k, slug: slug(k), cat: a.cat, v: [] });
    G.get(k).v.push(a);
  }
  for (const g of G.values()) {
    /* coques : la moins chère d'abord (prix « dès » = prix affiché à l'ouverture), puis l'ordre des catégories */
    if (g.cat === 'coques') g.v.sort((x, y) => x.p - y.p || rangG(x) - rangG(y));
    g.a = g.v.find(x => x.img) || g.v[0];
    g.min = Math.min(...g.v.map(x => x.p));
    g.titre = g.cat === 'coques' ? 'Coques pour ' + g.a.pour : infoAcc(g.a).base;
  }
  return [...G.values()];
}
export const groupeDe = (AC, id) => { const a = AC.find(x => x.id === id); return a ? groupes(AC).find(g => g.cle === cleGroupe(a)) : null; };

/* ── Adresses des pages ── */
export const urlTel = p => '/boutique/' + slug(avecMarque(p.m, p.n)) + '/';
export const urlGroupe = g => '/boutique/' + g.slug + '/';
export const urlAcc = (AC, a) => { const g = groupeDe(AC, a.id); return g ? urlGroupe(g) : '/boutique.html'; };
/* coques vendues pour un smartphone de la boutique */
export const coquesPour = (AC, p) => AC.filter(a => a.cat === 'coques' && (memeModele(a.pour, p.n) || memeModele(a.pour, nomTel(p))));

/* ── Cartes produit (liens réels : ouverture dans un nouvel onglet, partage, référencement) ── */
export function carteTel(p, i) {
  const neuf = etatsDe(p).includes('neuf'), reco = etatsDe(p).includes('reco'), s = totStock(p);
  const cols = [...new Map(p.of.map(o => [o.col, o.hex])).entries()];
  const badge = reco && !neuf && s <= 2 ? `<span class="bq-badge w">Plus que ${s}</span>` : neuf && !reco ? '<span class="bq-badge">Neuf</span>' : reco && !neuf ? '<span class="bq-badge n">Reconditionné</span>' : '<span class="bq-badge">Neuf ou reconditionné</span>';
  const plusieurs = new Set(p.of.map(o => o.prix)).size > 1;
  return `<a class="bq-c" href="${urlTel(p)}" style="--i:${Math.min(i || 0, 12)}"><div class="bq-im">${badge}${im(p.img, '', nomTel(p))}</div>
    <div class="bq-tx"><span class="bq-mk">${esc(p.m)} · ${etatTxt(p).toLowerCase()}</span><b class="bq-nm">${esc(p.n)}</b><span class="bq-dt">${capsTxt(p)}</span>
    ${cols.length > 1 ? `<span class="bq-pts" aria-label="${cols.length} couleurs">${cols.map(([c, h]) => `<i style="background:${esc(h)}" title="${esc(c)}"></i>`).join('')}</span>` : `<span class="bq-dt">${esc(cols[0][0])}</span>`}
    <span class="bq-px">${plusieurs ? '<small>dès</small> ' : ''}${eur0(minPh(p))}</span></div></a>`;
}
export function carteGroupe(g, i) {
  const a = g.a, f = infoAcc(a), cq = g.cat === 'coques';
  const hex = [...new Set(g.v.map(x => hexAcc(x) || (cq ? '#e9eef5' : '')).filter(Boolean))].slice(0, 8);
  const plusieurs = new Set(g.v.map(x => x.p)).size > 1;
  const nt = cq ? new Set(g.v.map(x => infoAcc(x).type)).size : 0;
  const dt = cq ? (nt > 1 ? nt + ' modèles de coque' : f.type ? 'Coque ' + f.type : 'Coque de protection')
    : g.cat === 'montres' ? (g.v.length > 1 ? 'Grades ' + g.v.map(x => infoAcc(x).grade).filter(Boolean).sort().join(', ') : a.pour)
    : a.pour;
  return `<a class="bq-c" href="${urlGroupe(g)}${g.q || ''}" style="--i:${Math.min(i || 0, 12)}"><div class="bq-im ac">${g.cat === 'montres' ? '<span class="bq-badge">Reconditionnée</span>' : ''}${im(a.img, '', g.titre)}</div>
    <div class="bq-tx"><span class="bq-mk">${cq ? 'Coque de protection' : esc(a.mk)}</span><b class="bq-nm">${esc(cq ? a.pour : g.titre)}</b><span class="bq-dt">${esc(dt)}</span>
    ${hex.length > 1 ? `<span class="bq-pts">${hex.map(h => `<i style="background:${esc(h)}"></i>`).join('')}</span>` : ''}
    <span class="bq-px">${plusieurs ? '<small>dès</small> ' : ''}${eur(g.min)}</span></div></a>`;
}

/* ── Navigation et pied communs ── */
export function nav(user) {
  return `<header class="nav"><div class="nav-i">
  <nav class="nav-l"><a href="/#services">Services</a><a href="/#tarifs">Tarifs</a><a href="/boutique.html" class="on">Boutique</a></nav>
  <a class="nav-logo" href="/"><img src="/img/logo-full.png" alt="IT Soluce" width="120" height="30"></a>
  <div class="nav-r"><a href="/#contact">Contact</a><a href="/#about">À propos</a><button class="nav-cart" onclick="ouvrirPanier()" aria-label="Panier">${I.cart}<i></i></button>
  <button class="nav-esp" onclick="go(S.user?'#/compte':'#/connexion')">${user ? esc(user.prenom || 'Mon espace') : 'Espace client'}</button>
  <button class="nav-burger" onclick="menuMob(true)" aria-label="Menu">${I.burger}</button></div></div></header>`;
}
const fil = items => `<nav class="fil" aria-label="Fil d’Ariane"><a href="/boutique.html">Boutique</a>${items.map(([t, h]) => `<i>/</i>${h ? `<a href="${h}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`}`).join('')}</nav>`;
const engagements = (neuf, ctx, prix) => `<ul class="fx-eng">
  <li>${I.shield}<span><b>Garantie ${neuf ? GAR.neuf : GAR.reco}</b>Réparation ou remplacement sans frais</span></li>
  <li>${I.truck}<span>${prix >= ctx.GRAT ? '<b>Livraison offerte</b>À domicile ou en point relais · suivi par e-mail' : `<b>Livraison bpost</b>Offerte dès ${eur0(ctx.GRAT)} d’achat · suivi par e-mail`}</span></li>
  <li>${I.back}<span><b>14 jours pour changer d’avis</b>Rétractation sans justification</span></li></ul>`;

/* Date d'expédition au plus tard : 3 jours ouvrés après aujourd'hui (samedi et dimanche exclus) */
/* jours fériés belges : fixes, et lundi de Pâques, Ascension, lundi de Pentecôte */
function ferie(x) {
  const y = x.getFullYear(), md = (x.getMonth() + 1) * 100 + x.getDate();
  if ([101, 501, 721, 815, 1101, 1111, 1225].includes(md)) return true;
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  const paques = new Date(y, mois - 1, jour), ecart = Math.round((new Date(y, x.getMonth(), x.getDate()) - paques) / 864e5);
  return ecart === 1 || ecart === 39 || ecart === 50;
}
export function expedition(j = 3, d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  for (let n = 0; n < j;) { x.setDate(x.getDate() + 1); const w = x.getDay(); if (w !== 0 && w !== 6 && !ferie(x)) n++; }
  return 'Expédié au plus tard le ' + x.toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' });
}
/* ── Galerie : photos de la couleur exacte quand elles existent, sinon mention honnête ── */
function galerie(imgs, alt, legende, cl) {
  const L = imgs.filter(urlOk);
  return `<div class="fx-gal" data-gal>
    <div class="fx-big ${cl || ''}">${im(L[0], '', alt, true)}</div>
    ${L.length > 1 ? `<div class="fx-vues" role="list">${L.map((u, i) => `<button type="button" role="listitem" class="${i ? '' : 'on'}" onclick="voirImg(this,${i})" aria-label="Photo ${i + 1} sur ${L.length}" data-src="${esc(u)}">${im(u, '', '')}</button>`).join('')}</div>` : ''}
    </div>`;
}

/* ── Fiche smartphone ── */
/* offre choisie : état → capacité → couleur, parmi les offres en stock */
export function offreP(p, P) {
  /* première ouverture : l'offre la moins chère est présélectionnée (prix affiché = prix « dès » du titre) */
  if (!P.etat) { const m = p.of.reduce((x, y) => y.prix < x.prix ? y : x); P.etat = m.etat; P.cap = m.cap; P.col = m.col; }
  const E = etatsDe(p); if (!E.includes(P.etat)) P.etat = E.includes('reco') ? 'reco' : E[0];
  const oe = p.of.filter(o => o.etat === P.etat), C = [...new Set(oe.map(o => o.cap))].sort((a, b) => a - b); if (!C.includes(P.cap)) P.cap = C[0];
  const oc = oe.filter(o => o.cap === P.cap); if (!oc.some(o => o.col === P.col)) P.col = oc[0].col;
  return { o: oc.find(o => o.col === P.col), E, C, oe, oc };
}
const specsTel = (p, o) => {
  const sp = p.specs && Array.isArray(p.specs.sp) ? p.specs.sp.filter(s => Array.isArray(s) && s.length === 2) : [];
  return [['Marque', p.m], ['Modèle', p.n], ['Stockage', o.cap + ' Go'], ['Couleur', o.col], ['État', o.etat === 'neuf' ? 'Neuf' : 'Reconditionné, grade A'], ...sp, ['Garantie', GAR[o.etat]]];
};
const texteTel = (p, o) => p.bio || `Le ${nomTel(p)} ${o.etat === 'neuf' ? 'neuf' : 'reconditionné'}, en ${o.cap} Go, ${o.etat === 'neuf' ? 'dans son emballage d’origine' : 'contrôlé à l’atelier avant l’envoi'}.`;

/* Carnet de contrôle : ce qui est vérifié sur chaque reconditionné (texte fixe, aucune donnée externe) */
export function carnet() {
  const L = [['Écran et tactile', 'Contrôlé'], ['Appareils photo, micros, haut-parleurs', 'Contrôlé'], ['Wi-Fi, Bluetooth, réseau, recharge', 'Contrôlé'], ['Batterie', '80 % minimum'], ['Données et comptes', 'Effacés']];
  return `<section class="bq-carnet"><div><p class="bq-k">Le carnet de contrôle</p><h2>Un reconditionné ne part pas sans être passé sur l’établi.</h2><p>Chaque reconditionné est vérifié à l’atelier avant l’envoi.<br>Il est ensuite garanti 1 an.</p></div><ul>${L.map(([t, v]) => `<li><span>${t}</span><b>${I.ok}${v}</b></li>`).join('')}</ul></section>`;
}
export function ficheTel(p, P, ctx) {
  const { o, E, C, oe, oc } = offreP(p, P);
  const neuf = o.etat === 'neuf', e = ETAT[o.etat];
  const coques = coquesPour(ctx.AC, p), k = ctx.AC.find(a => a.id === p.coque) || coques[0], c = ctx.AC.find(a => a.id === p.ch);
  const total = o.prix + (P.coque && k ? k.p : 0) + (P.ch && c ? c.p : 0) + (P.prot ? ctx.PROT : 0);
  const minE = et => Math.min(...p.of.filter(x => x.etat === et).map(x => x.prix));
  const minC = cp => Math.min(...oe.filter(x => x.cap === cp).map(x => x.prix));
  const propre = o.gal.length > 0 || (o.img && o.img !== p.img);
  const imgs = o.gal.length ? o.gal : [o.img || p.img];
  const eq = (cle, vis, titre, sous, prix) => `<label class="fx-eq ${P[cle] ? 'on' : ''}"><input type="checkbox" ${P[cle] ? 'checked' : ''} onchange="setP('${cle}',this.checked)"><span class="fx-eq-im">${vis}</span><span class="fx-eq-t"><b>${titre}</b><small>${sous}</small></span><em>+ ${eur(prix)}</em></label>`;
  const pf = p.specs && Array.isArray(p.specs.pf) ? p.specs.pf : [];
  const aussi = ctx.PH.filter(x => x.id !== p.id).sort((a, b) => (b.m === p.m) - (a.m === p.m) || Math.abs(minPh(a) - o.prix) - Math.abs(minPh(b) - o.prix)).slice(0, 4);
  return `<main class="page fx"><div class="wr">
  ${fil([[CATN.phones, '/boutique.html#/?cat=phones'], [p.n]])}
  <div class="fx-haut">
   ${galerie(imgs, nomTel(p) + ' ' + o.col, '')}
   <div class="fx-info">
    <p class="fx-mk">${esc(p.m)} · ${neuf ? 'neuf' : 'reconditionné'}</p>
    <h1>${esc(p.n)}</h1>
    <div class="fx-prix"><b>${eur0(o.prix)}</b></div>
    <div class="fx-opt"><p class="fx-lab"><span class="fx-n">1</span>État</p><div class="fx-choix">${['neuf', 'reco'].filter(x => E.includes(x)).map(x => `<button type="button" class="fx-ch ${P.etat === x ? 'on' : ''}" onclick="setP('etat','${x}')" aria-pressed="${P.etat === x}"><b>${x === 'neuf' ? 'Neuf' : 'Reconditionné'}</b><small>${x === 'neuf' ? 'Garantie 2 ans' : 'Grade A'}</small><em>${E.length > 1 ? 'dès ' : ''}${eur0(minE(x))}</em></button>`).join('')}</div>
     <p class="fx-note" data-l="1">${phrases(e[1] + (neuf ? '' : ' Batterie : 80 % de capacité minimum.'))}</p></div>
    <div class="fx-opt"><p class="fx-lab"><span class="fx-n">2</span>Stockage</p><div class="fx-choix">${C.map(cp => `<button type="button" class="fx-ch ${P.cap === cp ? 'on' : ''}" onclick="setP('cap',${cp})" aria-pressed="${P.cap === cp}"><b>${cp} Go</b><em>${oe.filter(x => x.cap === cp).length > 1 && new Set(oe.filter(x => x.cap === cp).map(x => x.prix)).size > 1 ? 'dès ' : ''}${eur0(minC(cp))}</em></button>`).join('')}</div></div>
    <div class="fx-opt"><p class="fx-lab"><span class="fx-n">3</span>Couleur · <span>${esc(o.col)}</span></p><div class="fx-coul">${oc.map((x, i) => `<button type="button" class="fx-sw ${P.col === x.col ? 'on' : ''}" onclick="setCol(${i})" aria-pressed="${P.col === x.col}"><i style="background:${esc(x.hex)}"></i><span>${esc(x.col)}</span></button>`).join('')}</div>${oe.length > oc.length ? '<p class="fx-note">D’autres couleurs existent dans une autre capacité.</p>' : ''}</div>
    <div class="fx-equipe"><p class="fx-lab"><span class="fx-n">4</span>Équipez-le dès le premier jour</p>
     ${eq('prot', HYD, 'Protection d’écran hydrogel posée', `Découpée sur mesure pour ${de(p.n)}${esc(p.n)}, posée avant l’envoi, sans bulle.`, ctx.PROT)}
     ${k ? eq('coque', im(k.img), esc('Coque ' + (infoAcc(k).type || 'de protection') + (infoAcc(k).col ? ' · ' + infoAcc(k).col : '')), coques.length > 1 ? `<a href="${urlAcc(ctx.AC, k)}">Voir les ${coques.length} coques pour ${esc(p.n)}</a>` : 'Ajustée au millimètre pour ' + esc(p.n) + '.', k.p) : ''}
     ${c ? eq('ch', im(c.img), esc(c.n), 'Le chargeur n’est pas fourni avec le smartphone.', c.p) : ''}
    </div>
    <p class="fx-dispo ${!neuf && o.st <= 1 ? 'w' : ''}"><i></i><span><b>${!neuf && o.st <= 1 ? 'Dernière pièce dans cette version' : 'En stock'}</b><span data-exp>${expedition()}</span></span></p>
    <div class="fx-cta"><button type="button" class="btn l" onclick="ajoutPhone()">Ajouter au panier · ${eur(total)}</button></div>
    ${engagements(neuf, ctx, o.prix)}
   </div>
  </div>
  <section class="fx-sec fx-desc">
   <div><h2>Présentation</h2><p class="fx-bio" data-l="1">${phrases(texteTel(p, o))}</p>
    ${pf.length ? `<ul class="fx-pf">${pf.map(t => `<li>${I.ok}<span>${esc(t)}</span></li>`).join('')}</ul>` : ''}
    <div class="fx-boite"><p class="fx-lab">${I.box} Dans la boîte</p><p data-l="1">${neuf ? 'Le contenu d’origine du fabricant.<br>Chargeur secteur non fourni.' : 'Le smartphone et un câble USB-C.<br>Chargeur secteur non fourni.'}</p></div></div>
   <div><h2>Caractéristiques</h2><table class="specs">${specsTel(p, o).map(s => `<tr><th>${esc(s[0])}</th><td>${esc(s[1])}</td></tr>`).join('')}</table></div>
  </section>
  ${neuf ? '' : carnet()}
  <section class="fx-sec acc">
   <details><summary>Livraison</summary><p data-l="1">${o.prix >= ctx.GRAT ? `La livraison est offerte pour ce smartphone, à domicile ou en point relais bpost.` : `Livraison bpost en Belgique : ${eur(ctx.LIVR.dom.p)} à domicile, ${eur(ctx.LIVR.pt.p)} en point relais.<br>Elle est offerte dès ${eur0(ctx.GRAT)} d’achat.`}<br>Votre commande est préparée et expédiée sous 3 jours ouvrés.<br>Le numéro de suivi vous est envoyé par e-mail dès l’expédition.<br>Vous préférez être accompagné ?<br>Je peux vous remettre le smartphone en main propre et transférer vos données depuis votre ancien appareil (${eur0(ctx.LIVR.main.p)}).</p></details>
   <details><summary>Retours et garantie</summary><p data-l="1">Vous disposez de 14 jours après la réception pour exercer votre droit de rétractation, sans avoir à vous justifier.<br>Les frais de renvoi restent à votre charge.<br>La pose de la protection d’écran et le transfert de données, réalisés à votre demande, ne sont pas remboursables.<br>${neuf ? 'Ce smartphone neuf bénéficie de la garantie légale de conformité de 2 ans.' : 'Ce smartphone reconditionné est un bien d’occasion.<br>Il bénéficie de la garantie légale de conformité de 1 an.'}<br><a href="javascript:legal('cgv')">Conditions générales de vente</a></p></details>
  </section>
  ${aussi.length ? `<section class="fx-sec"><h2>Vous aimerez aussi</h2><div class="bq-g">${aussi.map(carteTel).join('')}</div></section>` : ''}
  </div>
  <div class="fx-barre"><div><b>${eur(total)}</b><small>${o.cap} Go · ${esc(o.col)}</small></div><button type="button" class="btn" onclick="ajoutPhone()">Ajouter au panier</button></div>
  </main>`;
}

/* ── Fiche accessoire (une fiche par groupe, variantes au choix) ── */
export function varianteA(g, A) { return g.v.find(x => x.id === A.id) || g.v[0]; }
export function ficheAcc(g, A, ctx) {
  const a = varianteA(g, A), f = infoAcc(a), cq = g.cat === 'coques', reco = a.etat === 'reco' || /^Reconditionn/.test(a.pour || '');
  const types = cq ? [...new Map([...g.v].sort((x, y) => rangG(x) - rangG(y)).map(x => [infoAcc(x).type, x])).entries()] : [];
  const memeType = cq ? g.v.filter(x => infoAcc(x).type === f.type) : g.v.filter(x => infoAcc(x).grade === f.grade);
  const couleurs = [...new Map(memeType.map(x => [infoAcc(x).col, x])).entries()].filter(([c]) => c);
  const grades = g.cat === 'montres' ? g.v.filter(x => infoAcc(x).col === f.col) : [];
  const titre = cq ? 'Coque ' + (f.type || 'de protection') + ' pour ' + a.pour : g.titre;
  const imgs = a.gal.length ? a.gal : [a.img];
  const tel = cq ? ctx.PH.find(p => memeModele(a.pour, p.n) || memeModele(a.pour, nomTel(p))) : null;
  const assortis = cq ? [] : ctx.AC.filter(x => x.cat !== 'coques' && x.cat !== 'montres' && x.cat !== a.cat && x.mk === a.mk && infoAcc(x).col === f.col).slice(0, 2);
  const autres = groupes(ctx.AC).filter(x => x.cat === g.cat && x.cle !== g.cle).sort((x, y) => (y.a.marque === a.marque) - (x.a.marque === a.marque)).slice(0, 4);
  return `<main class="page fx"><div class="wr">
  ${fil([[CATN[g.cat] || 'Accessoires', '/boutique.html#/?cat=' + g.cat], [cq ? a.pour : g.titre]])}
  <div class="fx-haut">
   ${galerie(imgs, titre, '', 'ac')}
   <div class="fx-info">
    ${g.cat === 'montres' || g.cat === 'tablettes' ? `<p class="fx-mk">${esc(a.mk)} · ${reco ? 'reconditionné' : 'neuf'}</p>` : ''}
    <h1>${esc(titre)}</h1>
    <div class="fx-prix"><b>${eur(a.p)}</b></div>
    ${types.length > 1 ? `<div class="fx-opt"><p class="fx-lab">Modèle de coque</p><div class="fx-choix">${types.map(([t, x]) => `<button type="button" class="fx-ch ${t === f.type ? 'on' : ''}" onclick="setA('${esc(x.id)}')" aria-pressed="${t === f.type}"><b>${esc(maj1(t) || 'Standard')}</b><em>${eur(x.p)}</em></button>`).join('')}</div></div>` : ''}
    ${couleurs.length > 1 ? `<div class="fx-opt"><p class="fx-lab">Couleur · <span>${esc(maj1(f.col))}</span></p><div class="fx-coul">${couleurs.map(([c, x]) => `<button type="button" class="fx-sw ${x.id === a.id ? 'on' : ''}" onclick="setA('${esc(x.id)}')" aria-pressed="${x.id === a.id}"><i style="background:${esc(hexAcc(x) || '#e5e5ea')}"></i><span>${esc(maj1(c))}</span></button>`).join('')}</div></div>` : ''}
    ${grades.length > 1 ? `<div class="fx-opt"><p class="fx-lab">État</p><div class="fx-choix">${grades.sort((x, y) => infoAcc(x).grade.localeCompare(infoAcc(y).grade)).map(x => `<button type="button" class="fx-ch ${x.id === a.id ? 'on' : ''}" onclick="setA('${esc(x.id)}')" aria-pressed="${x.id === a.id}"><b>Grade ${esc(infoAcc(x).grade)}</b><em>${eur(x.p)}</em></button>`).join('')}</div><p class="fx-note" data-l="1">Grade A : traces d’usage légères.<br>Le fonctionnement est identique à celui d’un appareil neuf.</p></div>` : ''}
    ${f.pf.length ? `<ul class="fx-pf">${f.pf.map(t => `<li>${I.ok}<span>${esc(t)}</span></li>`).join('')}</ul>` : ''}
    ${tel ? `<a class="fx-lien" href="${urlTel(tel)}">${im(tel.img)}<span><b>${esc(tel.n)}</b>Disponible dans la boutique · dès ${eur0(minPh(tel))}</span>${I.chev}</a>` : ''}
    <p class="fx-dispo ${a.st <= 2 ? 'w' : ''}"><i></i><span><b>${a.st <= 2 ? 'Plus que ' + a.st + ' en stock' : 'En stock'}</b><span data-exp>${expedition()}</span></span></p>
    <div class="fx-cta"><button type="button" class="btn l" onclick="ajoutAcc('${esc(a.id)}')">Ajouter au panier · ${eur(a.p)}</button></div>
    ${engagements(!reco, ctx, a.p)}
   </div>
  </div>
  <section class="fx-sec fx-desc">
   <div><h2>Présentation</h2>${f.d ? `<p class="fx-bio" data-l="1">${phrases(f.d).replace(/\n/g, '<br>')}</p>` : ''}</div>
   ${f.sp.length ? `<div><h2>Caractéristiques</h2><table class="specs">${f.sp.map(s => `<tr><th>${esc(s[0])}</th><td>${esc(s[1])}</td></tr>`).join('')}</table></div>` : ''}
  </section>
  ${assortis.length ? `<section class="fx-sec"><h2>À associer</h2><div class="bq-g">${assortis.map(x => groupeDe(ctx.AC, x.id)).filter(Boolean).map(carteGroupe).join('')}</div></section>` : ''}
  <section class="fx-sec acc">
   <details><summary>Livraison</summary><p data-l="1">${a.p >= ctx.GRAT ? 'La livraison est offerte pour cet article, à domicile ou en point relais bpost.' : `Livraison bpost en Belgique : ${eur(ctx.LIVACC)} à domicile, ${eur(ctx.LIVPTACC)} en point relais.<br>Elle est offerte dès ${eur0(ctx.GRAT)} d’achat.`}<br>Votre commande est préparée et expédiée sous 3 jours ouvrés.<br>Le numéro de suivi vous est envoyé par e-mail dès l’expédition.</p></details>
   <details><summary>Retours et garantie</summary><p data-l="1">Vous disposez de 14 jours après la réception pour exercer votre droit de rétractation, sans avoir à vous justifier.<br>Les frais de renvoi restent à votre charge.<br>${reco ? 'Cet article reconditionné est un bien d’occasion.<br>Il bénéficie de la garantie légale de conformité de 1 an.' : 'Cet article neuf bénéficie de la garantie légale de conformité de 2 ans.'}<br><a href="javascript:legal('cgv')">Conditions générales de vente</a></p></details>
  </section>
  ${autres.length ? `<section class="fx-sec"><h2>${cq ? 'Coques pour d’autres modèles' : 'Dans la même catégorie'}</h2><div class="bq-g">${autres.map(carteGroupe).join('')}</div></section>` : ''}
  </div>
  <div class="fx-barre"><div><b>${eur(a.p)}</b><small>${esc(cq ? (f.col ? maj1(f.col) : f.type) : f.col ? maj1(f.col) : g.titre)}</small></div><button type="button" class="btn" onclick="ajoutAcc('${esc(a.id)}')">Ajouter au panier</button></div>
  </main>`;
}

/* ── Données structurées (référencement) ── */
const dispoLd = 'https://schema.org/InStock';
export function ldTel(p) {
  const offres = p.of.map(o => ({ '@type': 'Offer', sku: o.pid, price: o.prix.toFixed(2), priceCurrency: 'EUR', availability: dispoLd, itemCondition: o.etat === 'neuf' ? 'https://schema.org/NewCondition' : 'https://schema.org/RefurbishedCondition', url: SITE + urlTel(p), seller: { '@type': 'Organization', name: 'IT Soluce' } }));
  return { '@context': 'https://schema.org', '@type': 'Product', name: nomTel(p), brand: { '@type': 'Brand', name: p.m }, image: [...new Set(p.of.flatMap(o => o.gal.length ? o.gal : [o.img]).filter(urlOk).map(u => u[0] === '/' ? SITE + u : u))], description: texteTel(p, p.of[0]), offers: offres };
}
export function ldGroupe(g) {
  const a = g.a;
  return { '@context': 'https://schema.org', '@type': 'Product', name: g.titre, ...(g.cat === 'coques' ? {} : { brand: { '@type': 'Brand', name: a.mk } }), image: [...new Set(g.v.flatMap(x => x.gal.length ? x.gal : [x.img]).filter(urlOk).map(u => u[0] === '/' ? SITE + u : u))], description: (infoAcc(a).d || g.titre).replace(/\n/g, ' '), offers: g.v.map(x => ({ '@type': 'Offer', sku: x.id, price: x.p.toFixed(2), priceCurrency: 'EUR', availability: dispoLd, itemCondition: x.etat === 'reco' ? 'https://schema.org/RefurbishedCondition' : 'https://schema.org/NewCondition', url: SITE + urlGroupe(g) })) };
}
export const ldFil = items => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: SITE + u })) });
