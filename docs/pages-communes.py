# ═══════════════════════════════════════════════════════════
#  IT Soluce — pages « Réparation informatique à <commune> »
#
#  Chaque page est une copie exacte de index.html. Seuls changent :
#    - le grand titre : « Réparation informatique à <commune> » ;
#    - la ligne sous le titre : « <commune> et environs » et la région ;
#    - une première question dans la FAQ : « Intervenez-vous à <commune> ? » ;
#    - ce que lit Google : titre d'onglet, description, adresse de la page,
#      zone desservie.
#  Sur l'accueil, chaque commune de « Voir les communes desservies » devient un
#  lien vers sa page (même aspect, souligné au survol), pour les régions de
#  REGIONS_AVEC_PAGE (pour l'instant le Brabant wallon et la province de Namur). Tubize renvoie vers
#  l'accueil, qui vise déjà Tubize : pas de page à part (voir VERS_ACCUEIL).
#
#  La liste des communes est celle de la section Zone de index.html : pour en
#  ajouter ou en retirer une, modifier cette liste puis relancer le script.
#
#  À RELANCER APRÈS CHAQUE MODIFICATION DE index.html, sinon les pages des
#  communes gardent l'ancienne version :
#      python3 docs/pages-communes.py
#  (dossier docs/ : exclu de la publication par _config.yml)
# ═══════════════════════════════════════════════════════════
import glob, html, json, os, re, unicodedata

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://itsoluce.be'
PREFIXE = 'reparation-informatique-'
# Communes sans page à part : l'accueil les vise déjà (titre, adresse). Leur nom
# reste en texte simple dans la liste, sans lien.
VERS_ACCUEIL = {'Tubize'}
# Régions dont les communes ont leur page. Les autres communes de la liste
# restent en texte simple sur l'accueil, sans page.
REGIONS_AVEC_PAGE = {'Brabant wallon', 'Province de Namur'}


def lire(nom):
    with open(os.path.join(RACINE, nom), encoding='utf-8') as f:
        return f.read()


def ecrire(nom, contenu):
    with open(os.path.join(RACINE, nom), 'w', encoding='utf-8') as f:
        f.write(contenu)


def slug(nom):
    a = unicodedata.normalize('NFKD', nom).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', a).strip('-')


def remplacer(s, avant, apres):
    if s.count(avant) != 1:
        raise SystemExit(f'Introuvable ou en double dans index.html : {avant[:80]}')
    return s.replace(avant, apres)


# ── 1. Communes de la section Zone (avec ou sans liens) ──
index = lire('index.html')
debut = index.index('<div class="zone__communes-grid">')
fin = index.index('</details>', debut)
grille = index[debut:fin]
communes = []  # (nom, région)
for region, liste in re.findall(r'<h3>([^<]+)</h3>\s*<p>(.*?)</p>', grille, re.S):
    for nom in re.sub(r'<[^>]+>', '', liste).split(','):
        nom = html.unescape(nom).strip()
        if nom:
            communes.append((nom, html.unescape(region).strip()))
if len({slug(n) for n, _ in communes}) != len(communes):
    raise SystemExit('Deux communes donnent la même adresse de page.')


def lien(nom, region):
    if region not in REGIONS_AVEC_PAGE:
        return html.escape(nom, quote=False)
    # Tubize : texte simple, sans lien. Un lien « Tubize » vers l'accueil, répété sur
    # 66 pages, poussait Google à afficher « Tubize » comme titre de l'accueil.
    if nom in VERS_ACCUEIL:
        return html.escape(nom, quote=False)
    return f'<a href="/{PREFIXE}{slug(nom)}.html">{html.escape(nom, quote=False)}</a>'


# ── 2. Accueil : communes cliquables, adresse officielle de la page ──
nouvelle = grille
for region, liste in re.findall(r'<h3>([^<]+)</h3>\s*<p>(.*?)</p>', grille, re.S):
    noms = [html.unescape(n).strip() for n in re.sub(r'<[^>]+>', '', liste).split(',') if n.strip()]
    reg = html.unescape(region).strip()
    nouvelle = nouvelle.replace(f'<p>{liste}</p>', '<p>' + ', '.join(lien(n, reg) for n in noms) + '</p>', 1)
index = index[:debut] + nouvelle + index[fin:]

CSS_LIENS = ('.zone__communes-grid a { color: inherit; text-decoration: none; }\n'
             '.zone__communes-grid a:hover { color: #0052CC; text-decoration: underline; }\n')
if CSS_LIENS not in index:
    index = remplacer(index, '.zone__base {', CSS_LIENS + '\n.zone__base {')
if '<link rel="canonical"' not in index:
    t = re.search(r'<title>[^<]*</title>\n', index).group(0)  # titre de l'onglet (le premier)
    index = remplacer(index, t, t + f'<link rel="canonical" href="{SITE}/">\n')
ecrire('index.html', index)

# ── 3. Une page par commune ──
TITRE_ACCUEIL = re.search(r'<title>([^<]*)</title>', index).group(1)
DESC_ACCUEIL = re.search(r'<meta name="description" content="([^"]*)">', index).group(1)
SOUS_TITRE = ('<p class="hero__sub">PC, smartphone, console, tablette<br><span class="hero__zones">'
              'Tubize · Brabant&nbsp;wallon · Charleroi</span><br><span class="hero__zones">Namur · Bruxelles</span></p>')
PREMIERE_FAQ = '    <div class="faq__list reveal-group">\n'

for f in glob.glob(os.path.join(RACINE, PREFIXE + '*.html')):
    os.remove(f)  # une commune retirée de la liste perd aussi sa page

pages = [(nom, region) for nom, region in communes if nom not in VERS_ACCUEIL and region in REGIONS_AVEC_PAGE]
for nom, region in pages:
    fichier = f'{PREFIXE}{slug(nom)}.html'
    url = f'{SITE}/{fichier}'
    n = html.escape(nom, quote=False)  # pas de guillemets dans les noms de communes
    titre = f'Réparation PC et smartphone à {n} | IT Soluce'
    desc = (f'Réparation informatique à {n} : smartphone, PC, tablette et console, '
            f'à domicile ou en dépôt à Tubize. Devis gratuit, garantie 3 mois.')
    p = index
    p = remplacer(p, f'<title>{TITRE_ACCUEIL}</title>', f'<title>{titre}</title>')
    p = remplacer(p, f'<link rel="canonical" href="{SITE}/">', f'<link rel="canonical" href="{url}">')
    p = remplacer(p, f'<meta name="description" content="{DESC_ACCUEIL}">', f'<meta name="description" content="{desc}">')
    p = remplacer(p, f'<meta property="og:url" content="{SITE}/">', f'<meta property="og:url" content="{url}">')
    p = remplacer(p, f'<meta name="twitter:url" content="{SITE}/">', f'<meta name="twitter:url" content="{url}">')
    p = re.sub(r'(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*(">)', lambda m: m.group(1) + titre + m.group(2), p)
    p = re.sub(r'(<meta (?:property="og:description"|name="twitter:description") content=")[^"]*(">)', lambda m: m.group(1) + desc + m.group(2), p)
    p = remplacer(p, '<h1 class="hero__title">Réparation informatique</h1>',
                  f'<h1 class="hero__title">Réparation informatique à {n}</h1>')
    p = remplacer(p, SOUS_TITRE,
                  f'<p class="hero__sub">PC, smartphone, console, tablette<br>{n} et environs<br>'
                  f'<span class="hero__zones">{html.escape(region)}</span></p>')
    # FAQ : la question de la commune en premier
    question = f'Intervenez-vous à {nom} ?'
    reponse = [ 'Oui.',
                f'Je me déplace à votre domicile ou sur votre lieu de travail à {nom}.',
                "Vous pouvez aussi me déposer votre appareil à l'atelier de Tubize, sur rendez-vous." ]
    p = remplacer(p, PREMIERE_FAQ, PREMIERE_FAQ +
                  '\n      <div class="faq__item">\n'
                  f'        <button class="faq__q" type="button">{html.escape(question, quote=False)}</button>\n'
                  '        <div class="faq__a">\n' +
                  ''.join(f'          <p>{html.escape(t, quote=False)}</p>\n' for t in reponse) +
                  '        </div>\n      </div>\n')
    q_json = json.dumps({'@type': 'Question', 'name': question,
                         'acceptedAnswer': {'@type': 'Answer', 'text': ' '.join(reponse)}}, ensure_ascii=False)
    p = remplacer(p, '"@type": "FAQPage",\n  "mainEntity": [\n', '"@type": "FAQPage",\n  "mainEntity": [\n    ' + q_json + ',\n')
    service = json.dumps({'@context': 'https://schema.org', '@type': 'Service',
                          'name': f'Réparation informatique à {nom}',
                          'serviceType': 'Réparation de smartphones, PC, tablettes et consoles',
                          'provider': {'@id': f'{SITE}/#business'},
                          'areaServed': {'@type': 'City', 'name': nom}, 'url': url}, ensure_ascii=False)
    p = remplacer(p, '</head>', f'<script type="application/ld+json">{service}</script>\n</head>')
    ecrire(fichier, p)

# ── 4. Plan du site pour Google ──
plan = lire('sitemap.xml')
plan = re.sub(r'\s*<!-- communes:debut -->.*?<!-- communes:fin -->', '', plan, flags=re.S)
bloc = '\n  <!-- communes:debut -->\n' + ''.join(
    f'  <url>\n    <loc>{SITE}/{PREFIXE}{slug(n)}.html</loc>\n  </url>\n' for n, _ in pages) + '  <!-- communes:fin -->'
plan = remplacer(plan, '\n</urlset>', bloc + '\n</urlset>')
ecrire('sitemap.xml', plan)

print(f'{len(pages)} pages de communes générées ({", ".join(sorted(VERS_ACCUEIL))} : accueil).')
