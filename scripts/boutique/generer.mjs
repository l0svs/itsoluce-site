#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   IT Soluce — génération des pages produit de la boutique
   Une page HTML réelle par smartphone et par article (/boutique/<slug>/),
   lisible par Google et par les aperçus de liens (WhatsApp, Facebook…),
   puis rendue interactive par assets/boutique/app.js.

   Source : catalogue public (RPC boutique_catalogue, clé anon, lecture seule).
   Rendu : assets/boutique/vues.js, le même module que le site → aucun écart
   entre la page statique et la page interactive.

   Usage : node scripts/boutique/generer.mjs
   Lancé par .github/workflows/boutique-pages.yml après chaque relevé des prix.
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DOSSIER = path.join(RACINE, 'boutique');
const MARQUE = '<meta name="generator" content="itsoluce-boutique">';
const SB = 'https://esltsiutcjcwdbhkkvms.supabase.co';
/* clé publique (anon) : la même que celle servie à tous les visiteurs dans app.js */
const SK = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzbHRzaXV0Y2pjd2RiaGtrdm1zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3NjM2OTEsImV4cCI6MjA5NzMzOTY5MX0.Sl2cdnqEr7VSBeq1wwMBpfQW9yBB0IG9RkOiZi9GXvo';

/* vues.js est un module ES du site : chargé tel quel (pas de package.json à publier) */
const src = fs.readFileSync(path.join(RACINE, 'assets/boutique/vues.js'), 'utf8');
const V = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
const { esc, eur0, nomTel, preparer, groupes, urlTel, urlGroupe, ficheTel, ficheAcc, nav, ldTel, ldGroupe, ldFil, minPh, etatsDe, SITE, CATN, slug, infoAcc } = V;

async function catalogue() {
  const r = await fetch(SB + '/rest/v1/rpc/boutique_catalogue', { method: 'POST', headers: { apikey: SK, Authorization: 'Bearer ' + SK, 'Content-Type': 'application/json' }, body: '{}' });
  if (!r.ok) throw new Error('catalogue : HTTP ' + r.status);
  const d = await r.json();
  if (!d || !Array.isArray(d.PH) || !Array.isArray(d.AC)) throw new Error('catalogue : réponse inattendue');
  return d;
}

/* coquille : boutique.html (mêmes éléments fixes : panier, menu, fenêtres) */
const coquille = fs.readFileSync(path.join(RACINE, 'boutique.html'), 'utf8');
const version = (coquille.match(/app\.js\?v=([\w-]+)/) || [])[1] || '1';
const corps = coquille.slice(coquille.indexOf('<body>') + 6, coquille.indexOf('</body>'))
  .replace('<div id="app"></div>', '%APP%')
  .replace(/<noscript>[\s\S]*?<\/noscript>/, '');
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');
const absolu = u => !u ? SITE + '/img/logo-full.png' : u[0] === '/' ? SITE + u : u;
const coupe = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };

function page({ titre, desc, url, image, ld, app, s }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${MARQUE}
<title>${esc(titre)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="referrer" content="no-referrer">
<link rel="canonical" href="${SITE + url}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="IT Soluce">
<meta property="og:locale" content="fr_BE">
<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE + url}">
<meta property="og:image" content="${esc(absolu(image))}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon_io/favicon.ico">
<link rel="apple-touch-icon" sizes="180x180" href="/favicon_io/apple-touch-icon.png">
<link href="/assets/fonts/inter.css?v=20261219b" rel="stylesheet">
<link href="/assets/boutique/app.css?v=${version}" rel="stylesheet">
<link rel="modulepreload" href="/assets/boutique/vues.js?v=20261219g">
${ld.map(o => `<script type="application/ld+json">${json(o)}</script>`).join('\n')}
<script>window.PAGE='boutique';window.FICHE={s:${json(s)}}</script>
<script src="/assets/js/attente.js"></script>
</head>
<body>${corps.replace('%APP%', `<div id="app">${app}</div>`)}</body>
</html>
`;
}

const PAR_DEFAUT = { PROT: 19.95, GRAT: 50, DELAI: 'Expédié sous 2 à 3 jours ouvrables', LIVACC: 7.95, LIVPTACC: 6.95, LIVR: { dom: { p: 5.95 }, pt: { p: 4.95 }, main: { p: 85 } } };
function contexte(par, PH, AC) {
  const n = (v, d) => Number(v) > 0 ? Number(v) : d;
  return {
    PH, AC,
    PROT: n(par.protection, PAR_DEFAUT.PROT),
    GRAT: par.livraison_gratuite_des != null ? Number(par.livraison_gratuite_des) || 0 : PAR_DEFAUT.GRAT,
    DELAI: par.delai || PAR_DEFAUT.DELAI,
    LIVACC: n(par.livraison_accessoires, PAR_DEFAUT.LIVACC),
    LIVPTACC: n(par.livraison_point_accessoires, PAR_DEFAUT.LIVPTACC),
    LIVR: { dom: { p: n(par.livraison_domicile, 4.95) }, pt: { p: n(par.livraison_point, 3.95) }, main: { p: n(par.remise_main, 85) } }
  };
}

const { PH, AC, par } = preparer(await catalogue());
if (!PH.length && !AC.length) throw new Error('catalogue vide : génération annulée (aucune page supprimée)');
const ctx = contexte(par, PH, AC);
const pages = [];

for (const p of PH) {
  const url = urlTel(p), s = url.split('/')[2];
  const E = etatsDe(p), etat = E.length > 1 ? 'neuf ou reconditionné' : E[0] === 'neuf' ? 'neuf' : 'reconditionné';
  const titre = `${nomTel(p)} ${etat} dès ${eur0(minPh(p))} · IT Soluce`;
  const desc = coupe(`${nomTel(p)} ${etat}, dès ${eur0(minPh(p))}. ${p.pitch || ''} Garantie ${E.includes('neuf') && E.length === 1 ? '2 ans' : '1 an (reconditionné) ou 2 ans (neuf)'}, livraison bpost en Belgique ou livraison à domicile avec transfert de données.`, 158);
  pages.push({ s, url, html: page({ titre, desc, url, s, image: (p.of[0].gal[0] || p.of[0].img || p.img), app: nav(null) + ficheTel(p, { id: p.id }, ctx),
    ld: [ldTel(p), ldFil([['Boutique', '/boutique.html'], [CATN.phones, '/boutique.html#/?cat=phones'], [p.n, url]])] }) });
}
for (const g of groupes(AC)) {
  const url = urlGroupe(g), a = g.a;
  const titre = `${g.titre} · ${g.v.length > 1 ? 'dès ' : ''}${eur0(g.min)} · IT Soluce`;
  const desc = coupe(`${g.titre}${g.cat === 'coques' ? '' : ' (' + a.mk + ')'}, ${g.v.length > 1 ? 'dès ' : ''}${eur0(g.min)}. ${String(infoAcc(a).d || '').split('\n')[0]} Livraison bpost en Belgique.`, 158);
  pages.push({ s: g.slug, url, html: page({ titre, desc, url, s: g.slug, image: a.gal[0] || a.img, app: nav(null) + ficheAcc(g, { id: a.id }, ctx),
    ld: [ldGroupe(g), ldFil([['Boutique', '/boutique.html'], [CATN[g.cat] || 'Accessoires', '/boutique.html#/?cat=' + g.cat], [g.titre, url]])] }) });
}

/* garde-fous : adresses uniques et sûres */
const vus = new Set();
for (const x of pages) {
  if (!/^[a-z0-9-]{2,80}$/.test(x.s) || x.s !== slug(x.s)) throw new Error('adresse invalide : ' + x.s);
  if (vus.has(x.s)) throw new Error('adresse en double : ' + x.s);
  vus.add(x.s);
}

/* écriture ; seules les pages générées par ce script sont supprimées quand l'article n'est plus en vente */
fs.mkdirSync(DOSSIER, { recursive: true });
let ecrites = 0, retirees = 0;
for (const x of pages) {
  const d = path.join(DOSSIER, x.s), f = path.join(d, 'index.html');
  fs.mkdirSync(d, { recursive: true });
  if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== x.html) { fs.writeFileSync(f, x.html); ecrites++; }
}
for (const d of fs.readdirSync(DOSSIER, { withFileTypes: true })) {
  if (!d.isDirectory() || vus.has(d.name)) continue;
  const f = path.join(DOSSIER, d.name, 'index.html');
  if (fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes(MARQUE)) { fs.rmSync(path.join(DOSSIER, d.name), { recursive: true }); retirees++; }
}

/* plan du site : pages fixes + pages produit */
const jour = new Date().toISOString().slice(0, 10);
const fixes = [['/', '1.0'], ['/boutique.html', '0.9'], ['/pack.html', '0.7']];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${fixes.map(([u, pr]) => `  <url>\n    <loc>${SITE + u}</loc>\n    <priority>${pr}</priority>\n  </url>`).join('\n')}
${pages.map(x => `  <url>\n    <loc>${SITE + x.url}</loc>\n    <lastmod>${jour}</lastmod>\n    <priority>0.8</priority>\n  </url>`).join('\n')}
</urlset>
`;
const ancien = fs.readFileSync(path.join(RACINE, 'sitemap.xml'), 'utf8');
/* lastmod seul ne justifie pas un commit : on compare sans les dates */
const sansDate = t => t.replace(/<lastmod>[^<]*<\/lastmod>/g, '');
if (sansDate(ancien) !== sansDate(sitemap) || ecrites || retirees) fs.writeFileSync(path.join(RACINE, 'sitemap.xml'), sitemap);

console.log(`${pages.length} pages produit · ${ecrites} écrites ou mises à jour · ${retirees} retirées`);
