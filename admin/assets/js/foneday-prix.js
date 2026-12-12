/* Moteur de prix Foneday partagé (page Devis).
   Copie EXACTE des règles de admin/catalogue.html : mêmes pièces, mêmes
   groupes, même prix client. Toute modification des règles de prix du
   catalogue doit être reportée ici (test d'équivalence : stock-maq/t_fd_equiv.js). */
(function(){
'use strict'
let sb=null,LIV_FONEDAY=null,GRILLE=null
const GRILLE_DEFAUT=[
  {min:0,max:30,coef:1.8,fixe:40},
  {min:30,max:80,coef:1.75,fixe:42},
  {min:80,max:150,coef:0.9,fixe:110},
  {min:150,max:999999,coef:1,fixe:95}
]
function fraisLivraison(){return LIV_FONEDAY??0}
function getGrille(){return Array.isArray(GRILLE)&&GRILLE.length?GRILLE:GRILLE_DEFAUT}
function getPalier(achat){
  const grille=getGrille()
  return grille.find(p=>achat>=p.min&&achat<p.max)||grille[grille.length-1]
}
function arrondiPrix(v){return v>0?Math.round(Math.round(v*100)/100):0}
function calcPrixVente(achat){
  if(achat<=0)return 0
  const cout=achat+fraisLivraison()
  const p=getPalier(cout)
  return arrondiPrix(cout*p.coef+p.fixe)
}
const r2=v=>Math.round(v*100)/100
const QUALITES_RETENUES=['OEM-Equivalent','Service Pack','Pulled A','Refurbished']
const QUALITY_MAP=[['service pack','Service Pack'],['pulled a','Pulled A'],['pulled b','Pulled B'],['pulled c','Pulled C'],['refurbished','Refurbished'],['oem-equivalent','OEM-Equivalent'],['oem equivalent','OEM-Equivalent'],['oem','OEM-Equivalent']]

// ── Libellés des niveaux de qualité (copie de admin/catalogue.html) ──
const NIVEAU_LABEL={oled_rigide:'OLED rigide',oled_souple:'OLED souple',occasion:'Occasion non triée',occasion_b:'Occasion, légères traces',eco:'Compatible neuf',recommande:'Reconditionné',recommande_plus:'Occasion contrôlée',premium:"Pièce d'origine",a_valider:'À valider'}
// Ordre d'affichage : de la meilleure qualité à la moins bonne.
const NIVEAU_ORDRE={premium:0,recommande_plus:1,recommande:2,eco:3,occasion:4,occasion_b:5,oled_souple:6,oled_rigide:7,a_valider:8}

// ── Gammes économiques (copie de admin/catalogue.html) ──
const ANS_ANCIEN=4
const QUALITES_ANCIEN=['FDX ULTRA','Soft','FDX PRO','Pulled','Pulled B']
function niveauAncien(p){
  const q=p.quality,c=p.category
  if(c==='Display')return q==='FDX ULTRA'||q==='Soft'?'oled_souple':q==='FDX PRO'?'oled_rigide':null
  if(c==='Back Cover'||c==='Frame')return q==='Pulled B'?'occasion_b':null
  if(c==='Battery'||c==='Integrated Circuit (IC)')return null
  return q==='Pulled'?'occasion':null
}

// ── Recherche tolérante d'appareil (copie de admin/catalogue.html) ──
const ALIAS_MOTS={ip:['iphone'],iph:['iphone'],ifone:['iphone'],promax:['pro','max'],pm:['pro','max'],sam:['samsung'],sams:['samsung'],ss:['samsung'],xiaomi:['xiaomi'],mi:['mi']}
const MOTS_BRUIT=new Set(['5g','4g','3g','lte','nfc','wifi','gps','for','de','du','pour','ecran','batterie'])
function motsRecherche(s){
  const t=String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\+/g,' plus ')
  return t.match(/\d+g(?![a-z])|\d+(?:[.,]\d+)?|[a-z]+/g)||[]
}
function distanceMots(a,b,max){
  if(Math.abs(a.length-b.length)>max)return max+1
  const d=[];for(let i=0;i<=a.length;i++){d[i]=[i];for(let j=1;j<=b.length;j++)d[i][j]=i?0:j}
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
    const c=a[i-1]===b[j-1]?0:1
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+c)
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1)
  }
  return d[a.length][b.length]
}
function preparerModele(nom,marque,n){
  const m=String(marque||'').replace(/^for\s+/i,'').trim()
  const tous=motsRecherche(nom+' '+m)
  const principaux=motsRecherche(String(nom).replace(/\([^)]*\)/g,' ')).filter(x=>!MOTS_BRUIT.has(x))
  return {nom,marque:m,n:n||0,tous,principaux}
}
// Note d'un mot tapé face aux mots d'un modèle (0 = absent).
function noteMot(q,mots,dernier){
  const num=/^\d/.test(q)
  let best=0
  for(const w of mots){
    let v=0
    if(w===q)v=3
    else if(num){if(dernier&&w.startsWith(q)&&/^\d/.test(w))v=2}
    else if(w.startsWith(q)&&(dernier||q.length>=3))v=2.2
    else if(q.length>=4&&!/^\d/.test(w)&&distanceMots(q,w,q.length>=7?2:1)<=(q.length>=7?2:1))v=1.5
    if(v>best){best=v;if(v===3)break}
  }
  return best
}
function chercherModeles(saisie,modeles,max){
  let q=[];for(const w of motsRecherche(saisie)){if(MOTS_BRUIT.has(w))continue;q.push(...(ALIAS_MOTS[w]||[w]))}
  if(!q.length)return []
  const res=[]
  for(const m of modeles){
    let total=0,ok=true,utilises=0
    for(let i=0;i<q.length;i++){const v=noteMot(q[i],m.tous,i===q.length-1);if(!v){ok=false;break}total+=v}
    if(!ok)continue
    // Mots du modèle non tapés : « iphone 13 » passe avant « iPhone 13 Pro Max ».
    const restants=m.principaux.filter(w=>!q.some(x=>w===x||w.startsWith(x)||(x.length>=4&&distanceMots(x,w,1)<=1))).length
    res.push({m,note:Math.round((total-0.7*restants)*10)/10})
  }
  // À note égale : le nom le plus court, puis le modèle le mieux fourni.
  res.sort((a,b)=>b.note-a.note||a.m.nom.length-b.m.nom.length||b.m.n-a.m.n)
  return res.slice(0,max||8).map(r=>r.m)
}

// ── Modèle exact et exclusions (copie de admin/catalogue.html) ──
const MODELE_MODIFIERS=['pro max','pro','plus','ultra','mini','max','fe','note','edge','lite','se']
function correspondModeleExact(texte,requete){
  if(!texte||!requete)return true
  const t=texte.toLowerCase()
  const q=requete.toLowerCase().trim()
  const idx=t.indexOf(q)
  if(idx===-1)return true // ne contient meme pas la requete, laisse passer (matche via un autre champ)
  const suite=t.slice(idx+q.length).trim()
  if(!suite)return true // rien apres = correspondance exacte
  for(const mod of MODELE_MODIFIERS){
    if(suite.startsWith(mod)&&!q.includes(mod))return false
  }
  return true
}
function filtrerModeleExact(rows,qModele){
  if(!qModele||qModele.length<2)return rows
  return rows.filter(r=>correspondModeleExact(r.suitable_for||r.title||'',qModele))
}

// Exclusions de variantes non retenues par Linton, meme quand leur "quality"
// brute passe le filtre global (ex: Batterie "Without BMS" est classee
// OEM-Equivalent mais ne doit jamais s'afficher).
function exclusionsQualite(row,ancien){
  const t=(row.title||'').toLowerCase()
  // Gammes économiques : seulement pour un appareil ancien, selon la catégorie.
  if(QUALITES_ANCIEN.includes(row.quality))return !!ancien&&niveauAncien(row)!=null
  if(t.includes('fdx')&&row.category!=='Battery')return false // marque interne Foneday ; batteries FDX autorisées
  if(row.category==='Battery'){
    if(t.includes('without bms')||t.includes('high capacity'))return false
  }
  return true
}

// ── Type de réparation et groupe (copie de admin/catalogue.html) ──
const MOTS_QUALITE=/\b(oem-?equivalent|oem|service pack|pulled|refurbished|calibrated|used|original|eu-?version|eu version)\b/g
const COULEURS=/\b(black|white|silver|gold|graphite|lavender|cream|red|green|blue|sky|deep|cosmic|orange|purple|pink|yellow|grey|gray|phantom|titanium|natural|desert|teal|ultramarine|midnight|starlight|mist|burgundy|lime|violet|icy|jet|navy|mint|bronze|copper|beige)\b/g
function typeReparation(p){
  const t=(p.title||'').toLowerCase(), c=p.category||'Autre'
  const r=(cle,lib)=>({cle,lib})
  if(c==='Display')return /housing|with frame|pre-?assembled/.test(t)&&!/without frame/.test(t)?r('ecran-chassis','Écran complet avec châssis'):r('ecran','Écran')
  if(c==='Battery')return r('batterie','Batterie')
  if(c==='Back Cover')return /housing/.test(t)?r('chassis-arriere','Châssis arrière complet'):r('vitre-arriere','Vitre arrière')
  if(c==='Camera'){
    if(/front/.test(t))return r('cam-avant','Caméra avant')
    if(/ultra wide/.test(t))return r('cam-ultra-grand-angle','Caméra arrière ultra grand-angle')
    if(/periscope/.test(t))return r('cam-periscope','Caméra arrière périscope')
    if(/telephoto/.test(t))return r('cam-tele','Caméra arrière téléobjectif')
    return r('cam-arriere','Caméra arrière principale')
  }
  if(c==='Charging Connector'){
    if(/solder|pieces/.test(t))return r('charge-souder','Connecteur de charge à souder')
    if(/board/.test(t))return r('charge-carte','Carte de charge')
    return r('charge','Connecteur de charge')
  }
  if(c==='Power/volume'){
    if(/cable|flex/.test(t))return r('nappe-boutons','Nappe des boutons')
    if(/power/.test(t))return r('bouton-power','Bouton power')
    if(/volume/.test(t))return r('bouton-volume','Bouton volume')
  }
  if(c==='Speakers/loud'){
    if(/earpiece/.test(t))return r('ecouteur','Écouteur interne')
    if(/loud/.test(t))return r('haut-parleur','Haut-parleur')
  }
  if(c==='Frame')return r('chassis','Châssis')
  if(c==='Camera Lens')return r('lentille','Lentille caméra')
  // Repli : même titre une fois retirés qualité, couleurs, modèle et marque.
  const base=t.replace(/\([^)]*\)/g,' ').replace(MOTS_QUALITE,' ').replace(COULEURS,' ')
    .split(/[^a-z0-9]+/).filter(w=>w&&w!=='for'&&!/\d/.test(w)&&!['samsung','galaxy','apple','iphone','xiaomi','redmi','huawei','google','pixel','oneplus','ultra','pro','max','plus','mini','lite','fe','series'].includes(w))
    .sort().join(' ')
  return r('autre:'+base,'')
}
function cleGroupe(p){
  const marque=(p.model_brand||'').replace(/^for\s+/i,'').trim().toLowerCase()
  return [p.category||'Autre',marque,typeReparation(p).cle].join('|')
}

// ── Niveau affiché (copie de admin/catalogue.html) ──
function niveauAffiche(p){
  // Batteries FDX autorisées : la synchro les marque encore « à valider », on les affiche comme les autres batteries OEM.
  const t=String(p.title||'').toLowerCase()
  if(p.category==='Battery'&&p.quality==='OEM-Equivalent'&&t.includes('fdx')&&!/without bms|high capacity/.test(t))return 'eco'
  return (QUALITES_ANCIEN.includes(p.quality)&&niveauAncien(p))||p.niveau||'a_valider'}

// ── Prix client : marché iServices, prix de base, prix par pièce (copie de admin/catalogue.html) ──
const POSITION=0.15, MARGE_MIN=40, MARGE_MARCHE=0.25
const PETITES=['ecouteur','haut-parleur','micro','boutons','capteur','antenne','jack','vibreur']
const CAT_PETITES=['Speakers/loud','Headphone/mic','Wifi/Antenna/Bluetooth','Home button','Buzzer','Power/volume','Flash/Sensor','NFC','Earphones']
const GRANDES=['ecran','batterie','charge','vitre-arriere','chassis-arriere','cam-arriere','cam-avant','chassis']
const sous9=v=>Math.max(9,Math.floor((v+1)/10)*10-1), sur9=v=>Math.ceil((v+1)/10)*10-1
const eurN=v=>(Math.round(v*100)/100).toLocaleString('fr-BE',{minimumFractionDigits:Math.round(v*100)%100?2:0,maximumFractionDigits:2})+' €'
const sgn=v=>(v>=0?'+':'')+eurN(v)
const NIV={l4:['Très rentable','#10b981'],l3:['Rentable','#22c55e'],l2:['Peu rentable','#f59e0b'],l1:['À perte','#ef4444']}
const niveauMarge=m=>m>=100?'l4':m>=MARGE_MIN?'l3':m>=0?'l2':'l1'
const mediane=a=>{a=[...a].sort((x,y)=>x-y);const n=a.length;return n?(n%2?a[(n-1)/2]:(a[n/2-1]+a[n/2])/2):null}
let _marche={},_marcheModele=''
// Désignation iServices → type de réparation du catalogue.
function cleIServ(nom){
  const n=String(nom||'').toLowerCase()
  if(/origin/.test(n))return null // tarif « Original » d'iServices : jamais utilisé comme référence
  if(/transfert|nettoyage|intervention|liquide|diagnostic|logiciel|donn[ée]es|sauvegarde/.test(n))return null
  if(/^verre \/ [ée]cran|^[ée]cran/.test(n))return 'ecran'
  if(/^lcd/.test(n))return 'lcd' // dalle seule : utilisée seulement sans tarif écran complet
  if(/^batterie/.test(n))return 'batterie'
  if(/sans fil/.test(n))return null // chargement sans fil : autre réparation que le port de charge
  if(/charge/.test(n))return 'charge'
  if(/coque arri[eè]re compl|couverture m[ée]tallique/.test(n))return 'chassis-arriere'
  if(/couverture arri[eè]re|vitre arri[eè]re|quatri[eè]me de couverture/.test(n))return 'vitre-arriere'
  if(/objectif/.test(n))return 'lentille'
  if(/cam[ée]ra (frontale|avant)/.test(n))return 'cam-avant'
  if(/cam[ée]ra/.test(n))return 'cam-arriere'
  if(/r[ée]cepteur|[ée]couteur/.test(n))return 'ecouteur'
  if(/haut.?parleur|colonne/.test(n))return 'haut-parleur'
  if(/micro/.test(n))return 'micro'
  if(/bouton/.test(n))return 'boutons'
  if(/capteur/.test(n))return 'capteur'
  if(/antenne/.test(n))return 'antenne'
  if(/vibration/.test(n))return 'vibreur'
  if(/audio|jack/.test(n))return 'jack'
  return null
}
const cleMarche=(type,p)=>/^charge/.test(type.cle)?'charge':/^bouton|nappe-boutons/.test(type.cle)?'boutons'
  :/^cam-(ultra|tele|periscope)/.test(type.cle)?'cam-arriere'
  :p.category==='Flash/Sensor'?'capteur':p.category==='Buzzer'?'vibreur':type.cle==='ecran-chassis'?'ecran':type.cle
const libRep=(type,p)=>type.lib||(p.category==='Buzzer'?'Vibreur':p.category)
// Prix iServices actifs du modèle recherché. Le rapprochement des noms
// (ex. « iPad 9 10.2 (2021) » ↔ « iPad 10.2 (2021) ») se fait en base : prix_marche_pour.
async function chargerMarche(nom){
  const n=String(nom||'').trim()
  _marche={};_marcheModele=n
  if(!n)return
  const {data,error}=await sb.rpc('prix_marche_pour',{nom:n})
  if(error||!Array.isArray(data))return
  for(const r of data){const k=cleIServ(r.reparation);if(!k)continue
    const R=Number(r.prix);if(!(R>0))continue
    if(!_marche[k]||R<_marche[k].R)_marche[k]={R,nom:r.reparation,vu:r.vu_le}}
  if(!_marche.ecran&&_marche.lcd)_marche.ecran=_marche.lcd
  delete _marche.lcd
}
function refMarche(type,p){
  const k=cleMarche(type,p),m=_marche[k]
  if(m)return{R:m.R,nom:m.nom}
  if(GRANDES.includes(k))return{}
  // Estimation seulement pour une petite pièce interne (pas pour adhésif, vis, tiroir SIM, circuit…)
  if(!PETITES.includes(k)&&!CAT_PETITES.includes(p.category))return{}
  const est=mediane(PETITES.map(x=>_marche[x]?.R).filter(Boolean))
  return est?{est,nom:'médiane des petites pièces iServices de ce modèle'}:{}
}
// Prix de base de la réparation (identique pour toutes les pièces qui le permettent).
function prixBase(ref,couts,achatMax){
  const plancher=sur9(Math.min(...couts)+MARGE_MIN)
  if(!ref.R&&ref.est){const c=sous9(ref.est*(1-POSITION));return c>=plancher?{prix:c,src:'estime'}:{prix:plancher,src:'estime'}}
  if(!ref.R)return{prix:Math.max(sur9(calcPrixVente(achatMax)),plancher),src:'grille'}
  const cible=sous9(ref.R*(1-POSITION)),plafond=sous9(ref.R-1)
  if(cible>=plancher)return{prix:cible,src:'marche'}
  return{prix:Math.min(plancher,plafond),src:plancher<=plafond?'ajuste':'limite'}
}
// Prix pour une pièce donnée : on garde le prix de base tant qu'il laisse 40 €.
function prixPiece(pg,cout,ref){
  if(pg.prix-cout>=MARGE_MIN)return{prix:pg.prix,etat:'base'}
  const voulu=sur9(cout+MARGE_MIN)
  const base=ref.R||ref.est
  if(!base)return{prix:voulu,etat:'ajuste'}
  const plafond=sous9(base*(1+MARGE_MARCHE))
  if(voulu<=plafond)return{prix:voulu,etat:'ajuste'}
  return{prix:Math.max(pg.prix,plafond),etat:'hors'}
}

// ── Couleurs (copie de admin/catalogue.html) ──
function tech(p){const t=p.title||'',x=[]
  if(/soft oled/i.test(t))x.push('Soft OLED');else if(/hard oled/i.test(t))x.push('Hard OLED');else if(/in-cell/i.test(t))x.push('In-Cell')
  const m=t.match(/\b(LTPO|LTPS)\b/i);if(m)x.push(m[1].toUpperCase())
  if(/calibrated used|\bused\b/i.test(t))x.push('calibrée')
  if(/^fdx/i.test(t))x.unshift(t.match(/^FDX \w+/i)[0])
  const lot=t.match(/\b(\d+)\s*pieces\b/i);if(lot&&+lot[1]>1)x.push('Lot de '+lot[1])
  if(/soldering required/i.test(t))x.push('à souder')
  return x.join(' · ')}
const techSans=p=>{const t=tech(p),q=(p.quality||'').toLowerCase();return t.toLowerCase().startsWith(q)?t.slice(q.length).replace(/^ · /,''):t}
/* ─── Couleurs : Foneday a une référence par couleur pour la même pièce.
   Même qualité, même prix et même titre hors couleur : une seule ligne,
   la couleur se choisit dans la ligne (+ Stock, Panier et dossier suivent ce choix). */
const MOTS_COUL=new Set(COULEURS.source.match(/\(([^)]*)\)/)[1].split('|'))
const MOD_COUL=['light','dark','space','rose','alpine','sierra','pacific']
const COUL_FR={black:'Noir',white:'Blanc',silver:'Argent',gold:'Or',graphite:'Graphite',lavender:'Lavande',cream:'Crème',red:'Rouge',green:'Vert',blue:'Bleu',orange:'Orange',purple:'Violet',pink:'Rose',yellow:'Jaune',grey:'Gris',gray:'Gris',titanium:'Titane',natural:'Naturel',desert:'Désert',teal:'Bleu sarcelle',ultramarine:'Outremer',midnight:'Minuit',starlight:'Lumière stellaire',violet:'Violet',navy:'Bleu marine',mint:'Menthe',bronze:'Bronze',copper:'Cuivre',beige:'Beige',lime:'Citron vert',burgundy:'Bordeaux'}
const PHR_FR={'light blue':'Bleu clair','dark blue':'Bleu foncé','sky blue':'Bleu ciel','space gray':'Gris sidéral','space grey':'Gris sidéral','black titanium':'Titane noir','white titanium':'Titane blanc','natural titanium':'Titane naturel','desert titanium':'Titane désert','blue titanium':'Titane bleu','rose gold':'Or rose','deep purple':'Violet intense','light green':'Vert clair','light pink':'Rose clair'}
function couleurDe(t){const w=String(t||'').split(/\s+/),est=x=>MOTS_COUL.has(x.toLowerCase())
  for(let i=0;i<w.length;i++){let j=i
    while(j<w.length&&(est(w[j])||(MOD_COUL.includes(w[j].toLowerCase())&&j+1<w.length&&est(w[j+1]))))j++
    if(j>i)return{i,j,txt:w.slice(i,j).join(' ')}}
  return null}
function couleurFr(c){const k=c.toLowerCase();if(PHR_FR[k])return PHR_FR[k]
  const m=k.split(/\s+/);return m.length===1&&COUL_FR[k]?COUL_FR[k]:c.replace(/\b\w/g,x=>x.toUpperCase())}
function fusionCouleurs(L){const out=[],idx={}
  for(const x of L){const c=couleurDe(x.p.title),nom=c?couleurFr(c.txt):''
    const k=c?[x.p.quality,x.achat,x.px,String(x.p.title).split(/\s+/).filter((_,i)=>i<c.i||i>=c.j).join(' ').toLowerCase()].join('|'):null
    if(k&&idx[k]){idx[k].cl.push({sku:x.p.sku,nom});continue}
    const v={...x,cl:c?[{sku:x.p.sku,nom}]:[]};out.push(v);if(k)idx[k]=v}
  return out}

// ── Prix iServices du modèle (copie de admin/catalogue.html) ──
async function chargerMarche(nom){
  const n=String(nom||'').trim()
  _marche={};_marcheModele=n
  if(!n)return
  const {data,error}=await sb.rpc('prix_marche_pour',{nom:n})
  if(error||!Array.isArray(data))return
  for(const r of data){const k=cleIServ(r.reparation);if(!k)continue
    const R=Number(r.prix);if(!(R>0))continue
    if(!_marche[k]||R<_marche[k].R)_marche[k]={R,nom:r.reparation,vu:r.vu_le}}
  if(!_marche.ecran&&_marche.lcd)_marche.ecran=_marche.lcd
  delete _marche.lcd
}

// ── Grille et frais de livraison : mêmes sources que la page Catalogue ──
async function preparer(client){
  sb=client
  try{
    const {data:_g}=await sb.from('settings').select('valeur').eq('cle','finance_grille').maybeSingle()
    if(_g&&_g.valeur){const _p=JSON.parse(_g.valeur);if(Array.isArray(_p)&&_p.length){GRILLE=_p;try{localStorage.setItem('erp-grille',_g.valeur)}catch(e){}}}
  }catch(e){console.warn('Grille tarifaire :',e)}
  if(!GRILLE){try{const g=JSON.parse(localStorage.getItem('erp-grille')||'null');if(Array.isArray(g)&&g.length)GRILLE=g}catch(e){}}
  try{
    const {data:_f,error:_fe}=await sb.from('fournisseurs').select('nom,frais_livraison')
    if(_fe)throw _fe
    const fon=(_f||[]).find(f=>String(f.nom||'').trim().toLowerCase()==='foneday')
    const v=Number(fon?.frais_livraison)
    LIV_FONEDAY=fon&&fon.frais_livraison!=null&&Number.isFinite(v)&&v>=0?v:null
  }catch(e){console.warn('Frais de livraison Foneday :',e)}
}

// ── Recherche : même requête et même politique que rechercher() du catalogue ──
async function rechercher(qRaw,modeles){
  qRaw=String(qRaw||'').trim()
  const qLower=qRaw.toLowerCase()
  let qualiteDetectee=null,qModele=qRaw
  for(const [kw,val] of QUALITY_MAP){
    const idx=qLower.indexOf(kw)
    if(idx!==-1){qualiteDetectee=val;qModele=(qRaw.slice(0,idx)+qRaw.slice(idx+kw.length)).trim();break}
  }
  if(qModele.length<2&&!qualiteDetectee)return {vide:true}
  const modele=qModele.length>=2&&modeles.length
    ?(modeles.find(m=>m.nom.toLowerCase()===qModele.toLowerCase())||chercherModeles(qModele,modeles,1)[0]||null):null
  const ancien=true // filtre des 4 ans retiré (comme le catalogue)
  const qualites=ancien?[...QUALITES_RETENUES,...QUALITES_ANCIEN]:QUALITES_RETENUES
  let query=sb.from('foneday_produits').select('*').in('quality',qualites)
  if(modele){
    query=query.ilike('suitable_for',`%${modele.nom.replace(/[%_\\]/g,'')}%`)
  }else if(qModele.length>=2){
    for(const w of qModele.split(/\s+/).map(x=>x.replace(/[,()%*\\"]/g,'')).filter(Boolean))
      query=query.or(`suitable_for.ilike.%${w}%,title.ilike.%${w}%,sku.ilike.%${w}%`)
  }
  if(qualiteDetectee)query=query.eq('quality',qualiteDetectee)
  const {data:dataRaw,error}=await query.order('category').limit(1000)
  if(error)return {error}
  const nomCible=modele?modele.nom.toLowerCase():''
  const filtreModele=rows=>modele?rows.filter(r=>String(r.suitable_for||'').split(',').some(x=>x.trim().toLowerCase()===nomCible)):filtrerModeleExact(rows,qModele)
  const dataPolitique=dataRaw?filtreModele(dataRaw).filter(r=>exclusionsQualite(r,ancien)):[]
  const data=dataPolitique.filter(p=>p.instock)
  const nomAffiche=modele?modele.nom:qRaw
  await chargerMarche(modele?modele.nom:qModele)
  return {data,rupture:dataPolitique.length-data.length,modele:nomAffiche,groupes:grouper(data)}
}

// ── Groupes et prix : même calcul que renderResults() du catalogue (sans pack) ──
function grouper(data){
  const groupes={}
  data.forEach(p=>{const c=cleGroupe(p);(groupes[c]=groupes[c]||[]).push(p)})
  return Object.keys(groupes).sort((a,b)=>a.startsWith('Display')?-1:b.startsWith('Display')?1:a.localeCompare(b)).map(cle=>{
    const g=groupes[cle],type=typeReparation(g[0]),ref=refMarche(type,g[0])
    let L=g.map(p=>{const achat=Number(p.prix_achat)||0;return{p,achat,cout:r2(achat+fraisLivraison())}})
    const pg=prixBase(ref,L.map(x=>x.cout),Math.max(...L.map(x=>x.achat)))
    L.forEach(x=>{const pp=prixPiece(pg,x.cout,ref);x.px=pp.prix;x.etat=pp.etat;x.marge=r2(x.px-x.cout)})
    L.sort((a,b)=>b.marge-a.marge)
    L=fusionCouleurs(L)
    return {cle,lib:libRep(type,g[0]),categorie:g[0].category,prixBase:pg.prix,pieces:L.map(x=>({
      sku:x.p.sku,title:x.p.title,quality:x.p.quality,niveau:niveauAffiche(x.p),niveauLib:NIVEAU_LABEL[niveauAffiche(x.p)]||niveauAffiche(x.p),
      tech:tech(x.p),couleurs:x.cl,prix:x.px,etat:x.etat,titres:Object.fromEntries(g.map(p=>[p.sku,p.title]))}))}
  })
}

async function chargerModeles(){
  const {data,error}=await sb.rpc('foneday_modeles')
  if(error||!Array.isArray(data))return []
  return data.map(x=>preparerModele(x[0],x[1],x[2]))
}

window.FonedayPrix={preparer,rechercher,chargerModeles,chercherModeles,_interne:{calcPrixVente,prixBase,prixPiece,refMarche,typeReparation}}
})()
