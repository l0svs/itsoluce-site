/* ═══════════════════════════════════════════════════════════
   IT Soluce — boutique en ligne et espace client
   Une seule application pour boutique.html et espace.html
   (window.PAGE = 'boutique' ou 'espace').
   Données : RPC Supabase (catalogue, espace_donnees) et fonction « boutique »
   (commande et paiement Mollie, rétractation, comptes).
   ═══════════════════════════════════════════════════════════ */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
const SB='https://esltsiutcjcwdbhkkvms.supabase.co';
const SK='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzbHRzaXV0Y2pjd2RiaGtrdm1zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3NjM2OTEsImV4cCI6MjA5NzMzOTY5MX0.Sl2cdnqEr7VSBeq1wwMBpfQW9yBB0IG9RkOiZi9GXvo';
const FN=SB+'/functions/v1/boutique';
const PAGE=window.PAGE==='espace'?'espace':'boutique';

/* Session : « Rester connecté » décoché → la session ne survit pas à la fermeture du navigateur. */
const GARDE='itsoluce-garder';
const ls={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}},del:k=>{try{localStorage.removeItem(k)}catch(e){}}};
const stockage={
  getItem:k=>{try{return localStorage.getItem(k)??sessionStorage.getItem(k)}catch(e){return null}},
  setItem:(k,v)=>{try{if(localStorage.getItem(GARDE)==='0'){sessionStorage.setItem(k,v);localStorage.removeItem(k)}else{localStorage.setItem(k,v);sessionStorage.removeItem(k)}}catch(e){}},
  removeItem:k=>{try{localStorage.removeItem(k);sessionStorage.removeItem(k)}catch(e){}}
};
const sb=createClient(SB,SK,{auth:{storageKey:'itsoluce-espace',storage:stockage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});

const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur=v=>(Math.round(Number(v)*100)/100).toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
const eur0=v=>Number.isInteger(Number(v))?Number(v).toLocaleString('fr-BE')+' €':eur(v);
const emailOk=e=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e||'');
const dFr=d=>d?new Date(String(d).slice(0,10)+'T12:00:00').toLocaleDateString('fr-BE',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
const dCourt=d=>d?new Date(String(d).slice(0,10)+'T12:00:00').toLocaleDateString('fr-BE',{day:'2-digit',month:'2-digit'}):'';
const dLong=d=>d?new Date(String(d).slice(0,10)+'T12:00:00').toLocaleDateString('fr-BE',{day:'numeric',month:'long',year:'numeric'}):'';
/* date locale (Bruxelles) d'un horodatage */
const jourDe=ts=>ts?new Date(ts).toLocaleDateString('sv-SE',{timeZone:'Europe/Brussels'}):'';
const I={
 cart:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/></svg>',
 burger:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 8h16M4 16h16"/></svg>',
 x:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
 shield:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z"/><path d="M9 12l2 2 4-4" stroke-linecap="round"/></svg>',
 pin:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
 box:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/></svg>',
 card:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18"/></svg>',
 back:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5M4 4v4.5h4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 bat:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="7" width="16" height="10" rx="2.5"/><path d="M21 10.5v3" stroke-linecap="round"/><rect x="5.5" y="9.5" width="9" height="5" rx="1" fill="currentColor" stroke="none"/></svg>',
 check:'<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
 ok:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
 chat:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12.5a7.5 7.5 0 0 1-11.1 6.6L4 20l1-4.4A7.5 7.5 0 1 1 20 12.5z"/><path d="M9 11h6M9 14h4"/></svg>',
 info:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01" stroke-linecap="round"/></svg>',
 home:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 10.5L12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/></svg>',
 bag:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/></svg>',
 star:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z"/></svg>',
 tool:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></svg>',
 doc:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
 user:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5" stroke-linecap="round"/></svg>',
 out:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/></svg>',
 chev:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
 left:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
 search:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#86868b" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
 truck:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
 refresh:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/></svg>'
};
const HYD='<svg width="60%" height="60%" viewBox="0 0 64 64" fill="none"><rect x="17" y="4" width="30" height="56" rx="7" stroke="#1d1d1f" stroke-width="2.4"/><rect x="21" y="8" width="22" height="48" rx="4" fill="#cfe3f4"/><path d="M24 20l10-8M24 30l16-13M26 40l14-12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
const CAB='<svg width="62%" height="62%" viewBox="0 0 64 64" fill="none" stroke="#1d1d1f" stroke-width="2.4" stroke-linecap="round"><rect x="8" y="6" width="10" height="14" rx="2.5"/><rect x="46" y="44" width="10" height="14" rx="2.5"/><path d="M11 6V2M15 6V2M49 58v4M53 58v4"/><path d="M13 20v8c0 14 38 2 38 16"/></svg>';

Object.assign(I,{
  domicile:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 10.5L12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/></svg>',
  travail:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>',
  tel:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.5c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z"/></svg>',
  mail:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>'
});
I.depot=I.tool;
const LOGO='img/logo-full.png';
const im=(src,cl)=>src?`<img class="pi ${cl||''}" src="${esc(src)}" alt="" loading="lazy">`:'';
function visu(v){if(!v)return '';if(v[0]==='hyd')return HYD;if(v[0]==='cab')return CAB;return im(v[1])}
/* visuel d'une ligne de commande enregistrée */
const visuL=l=>l.type==='protection'?HYD:l.type==='inclus'?CAB:im(l.image);

/* ── Catalogue (base de données) ── */
const ETAT={reco:['Très bon état','Grade A : l’appareil a déjà servi. De légères traces d’usage peuvent être présentes sur l’écran ou la coque.'],neuf:['Neuf','Appareil neuf, dans son emballage d’origine.']};
const GAR={reco:'1 an',neuf:'2 ans'};
const CATN={phones:'Smartphones',coques:'Coques de protection',chargeurs:'Chargeurs',cables:'Câbles',montres:'Montres connectées',tablettes:'Tablettes'};
const etatsDe=p=>[...new Set(p.of.map(o=>o.etat))];
const etatTxt=p=>{const e=etatsDe(p);return e.length>1?'neuf ou reconditionné':e[0]==='neuf'?'neuf':'reconditionné'};
let PH=[],AC=[],PROT=19.95,GRAT=50,DELAI='Expédié sous 2 à 3 jours ouvrables',CAT_OK=false,CAT_ERR=false;
let LIVACC=7.95;
const BP='<img src="/img/transport/bpost.svg" alt="bpost" class="bp" width="48" height="28">';
const LIVR={
 dom:{n:'Livraison à domicile via bpost',d:'Avec signature à la remise · numéro de suivi par e-mail',p:5.95},
 pt:{n:'Point relais bpost',d:'Bureau de poste, point poste ou distributeur bbox 24/7 au choix · numéro de suivi par e-mail',p:4.95},
 main:{n:'Remise en main propre et transfert de vos données',d:'Je vous apporte le smartphone et je transfère vos données depuis l’ancien appareil · Brabant wallon, Charleroi, Namur, Bruxelles',p:85,tel:true}
};
async function chargerCatalogue(){
  const {data,error}=await sb.rpc('boutique_catalogue');
  if(error||!data){CAT_ERR=true;return}
  const par=data.parametres||{};
  PROT=Number(par.protection)||PROT;LIVR.dom.p=Number(par.livraison_domicile)||LIVR.dom.p;LIVACC=Number(par.livraison_accessoires)||LIVACC;LIVR.pt.p=Number(par.livraison_point)||LIVR.pt.p;LIVPTACC=Number(par.livraison_point_accessoires)||LIVPTACC;LIVR.main.p=Number(par.remise_main)||LIVR.main.p;DELAI=par.delai||DELAI;if(par.livraison_gratuite_des!=null)GRAT=Number(par.livraison_gratuite_des)||0;
  PH=(data.PH||[]).map(m=>Object.assign({},m,{of:(m.of||[]).filter(o=>o.st>0).map(o=>Object.assign({img:m.img},o,{prix:Number(o.prix)}))})).filter(m=>m.of.length);
  AC=(data.AC||[]).filter(a=>a.st>0).map(a=>Object.assign({},a,{p:Number(a.p)}));
  CAT_OK=true;
  rafraichirPanier();
}
const minPh=p=>Math.min(...p.of.map(o=>o.prix));
const totStock=p=>p.of.reduce((a,o)=>a+o.st,0);
const acc=id=>AC.find(a=>a.id===id);

/* ── État ── */
const S={panier:[],user:null,d:null};
const STAT={cree:['Paiement en attente','w'],echouee:['Paiement non abouti','g'],annulee:['Annulée','g'],payee:['Payée · en préparation','w'],preparee:['Préparée','b'],expediee:['Expédiée','b'],rdv:['Rendez-vous fixé','b'],livree:['Livrée','ok'],retract:['Rétractation demandée','w'],remboursee:['Remboursée','g']};
const st=s=>STAT[s]||[s,'g'];
const modeCourt=l=>l==='main'?'remise en main propre':'livraison à domicile';

/* ── Panier (ce navigateur, et le compte quand on est connecté) ── */
const K_PANIER='itsoluce-panier';
function panierLire(){try{const p=JSON.parse(ls.get(K_PANIER)||'[]');return Array.isArray(p)?p:[]}catch(e){return []}}
let syncT=null;
function panierSauver(){
  ls.set(K_PANIER,JSON.stringify(S.panier));
  if(!S.user)return;
  const p=S.panier.map(l=>({key:l.key,q:l.q}));
  if(JSON.stringify(p)===JSON.stringify(S.user.meta&&S.user.meta.panier||[]))return;
  clearTimeout(syncT);syncT=setTimeout(()=>sb.auth.updateUser({data:{panier:p}}).then(({data})=>{if(data&&data.user&&S.user)S.user.meta=data.user.user_metadata||{}}).catch(()=>{}),800);
}
/* Prix, stock et existence revérifiés à chaque chargement du catalogue. */
function rafraichirPanier(){
  if(!CAT_OK)return;
  const out=[];
  for(const l of S.panier){
    if(l.lie)continue;
    if(l.tel){
      const p=PH.find(x=>x.id===l.tel),o=p&&p.of.find(x=>x.pid===l.pid);
      if(!o)continue;
      const q=Math.min(l.q,o.st);
      out.push(Object.assign({},l,{p:o.prix,max:o.st,q,v:['img',o.img]}));
      const pr=S.panier.find(x=>x.lie===l.key);
      if(pr)out.push(Object.assign({},pr,{p:PROT,q,max:o.st}));
    }else{
      const a=acc(l.key);if(!a)continue;
      out.push(Object.assign({},l,{p:a.p,max:Math.min(9,a.st),q:Math.min(l.q,a.st),v:['img',a.img]}));
    }
  }
  S.panier=out;panierSauver();majNav();
}
/* Panier gardé sur le compte : fusion à la connexion. */
function fusionPanierCompte(){
  const m=S.user&&S.user.meta&&Array.isArray(S.user.meta.panier)?S.user.meta.panier:[];
  for(const x of m){
    if(S.panier.some(l=>l.key===x.key))continue;
    const parts=String(x.key).split('|');
    if(parts.length>=2&&parts[0]==='t'){
      const pid=parts[1],prot=parts[2]==='prot';
      if(prot)continue;
      const p=PH.find(z=>z.of.some(o=>o.pid===pid));if(!p)continue;const o=p.of.find(z=>z.pid===pid);
      S.panier.push(ligneTel(p,o,x.q));
      const pr=m.find(z=>z.key===x.key+'|prot');if(pr)S.panier.push(ligneProt(p,o,x.key,x.q));
    }else{const a=acc(x.key);if(a)S.panier.push(Object.assign(ligneAcc(a),{q:Math.min(x.q,a.st)}))}
  }
  rafraichirPanier();
}
const ligneTel=(p,o,q)=>({key:'t|'+o.pid,pid:o.pid,tel:p.id,n:p.n,d:`${o.cap} Go · ${ETAT[o.etat||'reco'][0]} · ${o.col}`,p:o.prix,max:o.st,q:q||1,v:['img',p.img],etat:o.etat||'reco'});
const ligneProt=(p,o,key,q)=>({key:key+'|prot',lie:key,n:'Protection d’écran hydrogel posée',d:p.n,p:PROT,max:o.st,q:q||1,v:['hyd']});
function nbPanier(){return S.panier.reduce((a,l)=>a+l.q,0)}
function sousTotal(){return S.panier.reduce((a,l)=>a+l.p*l.q,0)}
const aUnPhone=()=>S.panier.some(l=>l.tel);
const aProt=()=>S.panier.some(l=>l.lie);
function ajouter(l,silence){
  const ex=S.panier.find(x=>x.key===l.key);
  if(ex){if(ex.q>=ex.max){if(!silence)toast('Plus de pièce disponible pour cette version');return false}ex.q++;S.panier.forEach(x=>{if(x.lie===ex.key)x.q=ex.q})}else S.panier.push(Object.assign({q:1},l));
  panierSauver();majNav(true);if(!silence)volerVersPanier();return true;
}
/* ═══ animations ═══ */
const MOINS=matchMedia('(prefers-reduced-motion: reduce)');
let DERNIER=null;
document.addEventListener('pointerdown',e=>{
  DERNIER={x:e.clientX,y:e.clientY,t:Date.now()};
  const b=e.target.closest&&e.target.closest('.btn');
  if(!b||b.disabled||MOINS.matches)return;
  const r=b.getBoundingClientRect(),d=Math.max(r.width,r.height)*2.2,s=document.createElement('span');
  s.className='rip';s.style.cssText=`width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  b.appendChild(s);setTimeout(()=>s.remove(),600);
},{passive:true});
/* le point part du bouton cliqué et rejoint l'icône du panier */
function volerVersPanier(){
  const c=document.querySelector('.nav-cart');if(!c||MOINS.matches||!DERNIER||Date.now()-DERNIER.t>1500||!c.animate)return;
  const r=c.getBoundingClientRect();if(!r.width)return;
  const v=document.createElement('div');v.className='vol';v.style.left=DERNIER.x+'px';v.style.top=DERNIER.y+'px';document.body.appendChild(v);
  const dx=r.left+r.width/2-DERNIER.x,dy=r.top+r.height/2-DERNIER.y;
  v.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${dx*.45}px,${dy*.45-90}px) scale(1.25)`,opacity:1,offset:.45},{transform:`translate(${dx}px,${dy}px) scale(.45)`,opacity:.6}],{duration:650,easing:'cubic-bezier(.5,0,.3,1)'}).onfinish=()=>v.remove();
}
/* apparition au défilement des blocs placés sous l'écran */
const OBS='IntersectionObserver' in window?new IntersectionObserver(es=>es.forEach(x=>{if(x.isIntersecting){x.target.classList.add('vu');OBS.unobserve(x.target)}}),{rootMargin:'0px 0px -8% 0px'}):null;
function animerPage(){
  const m=$('#app').querySelector('main');if(!m||MOINS.matches)return;
  m.classList.add('entre');
  if(!OBS)return;
  const h=innerHeight;let k=0;
  m.querySelectorAll('.cd,.bloc,.acc,.ray,.pk,.adr .a,.dm-l li,.tbl-c tbody tr').forEach(el=>{
    if(el.getBoundingClientRect().top>h){el.classList.add('rv');el.style.setProperty('--rd',(k++%4)*0.06+'s');OBS.observe(el)}
  });
}
function majNav(bump){
  const n=nbPanier(),i=document.querySelector('.nav-cart i');
  if(!i)return;i.textContent=n;i.classList.toggle('v',n>0);
  if(bump){const b=document.querySelector('.nav-cart');b.classList.remove('bump');void b.offsetWidth;b.classList.add('bump')}
}
window.ouvrirPanier=function(){rendrePanier();$('#tiroir').classList.add('on');document.documentElement.classList.add('fige');$('#voile').classList.add('on')};
window.fermer=function(){$('#tiroir').classList.remove('on');document.documentElement.classList.remove('fige');$('#voile').classList.remove('on')};
addEventListener('hashchange',()=>{if(!$('#tiroir')?.classList.contains('on'))document.documentElement.classList.remove('fige')});
function recos(){
  const out=[];
  S.panier.filter(l=>l.tel).forEach(l=>{const p=PH.find(x=>x.id===l.tel);if(!p)return;[p.ch,p.coque].forEach(id=>{const a=acc(id);if(a&&!S.panier.some(x=>x.key===id)&&!out.some(x=>x.id===id))out.push(a)})});
  return out;
}
function ligneAcc(a){return {key:a.id,n:a.n,d:a.pour,p:a.p,max:Math.min(9,a.st),v:['img',a.img]}}
function rendrePanier(){
  const t=$('#tiroir'),n=nbPanier();
  if(!n){t.innerHTML=`<div class="ti-h"><b>Panier</b><button class="x" onclick="fermer()" aria-label="Fermer">${I.x}</button></div><div class="ti-c"><div class="ti-v">${I.cart.replace('width="20" height="20"','width="44" height="44"')}<b>Votre panier est vide</b>Les smartphones reconditionnés partent vite : il y a souvent peu de pièces par version.<br><button class="btn s" onclick="fermer();go('#/')">Voir la boutique</button></div></div>`;return}
  const s=sousTotal(),rc=recos();
  t.innerHTML=`<div class="ti-h"><b>Panier · ${n} article${n>1?'s':''}</b><button class="x" onclick="fermer()" aria-label="Fermer">${I.x}</button></div>
  <div class="ti-c">${S.user?`<div class="sync">${I.ok} Panier enregistré sur votre compte : vous le retrouvez sur tous vos appareils.</div>`:`<div class="sync">${I.info} <span><a href="espace.html#/connexion" onclick="fermer()">Connectez-vous</a> pour garder votre panier sur tous vos appareils.</span></div>`}
  ${S.panier.map((l,i)=>`<div class="li"><div class="im">${visu(l.v)}</div><div class="c"><b>${esc(l.n)}</b><small>${esc(l.d)}</small>${l.tel?'<small>Câble USB-C fourni · chargeur non fourni</small>':''}
    <div class="bas">${l.max>1&&!l.lie?`<div class="qt"><button onclick="qte(${i},-1)" aria-label="Retirer">−</button><span>${l.q}</span><button onclick="qte(${i},1)" ${l.q>=l.max?'disabled':''} aria-label="Ajouter">+</button></div>`:'<span></span>'}<span class="pr">${eur(l.p*l.q)}</span></div>
    <button class="sup" onclick="qte(${i},-99)">Retirer</button></div></div>`).join('')}
  ${rc.length?`<div class="reco"><b>Pour aller avec</b>${rc.map(a=>`<div class="rc"><div class="im">${im(a.img)}</div><div class="c"><b>${esc(a.n)}</b><small>${a.cat==='chargeurs'?'Le chargeur n’est pas fourni avec le smartphone':esc(a.pour)}</small></div><button class="btn s o" onclick="ajoutReco('${esc(a.id)}')">+ ${eur(a.p)}</button></div>`).join('')}</div>`:''}</div>
  <div class="ti-f"><div class="tot"><span>Sous-total</span><span>${eur(s)}</span></div><div class="tot"><span>Livraison</span><span>Choisie à l’étape suivante</span></div>${resteGrat(s)}
  <div class="tot g"><span>Total</span><span>${eur(s)}</span></div>
  <button class="btn" onclick="fermer();go('#/commande')">Commander</button>
  <div class="note">Paiement sécurisé · Bancontact, carte, Apple Pay, Google Pay</div></div>`;
}
window.ajoutReco=function(id){const a=acc(id);if(a)ajouter(ligneAcc(a));rendrePanier()};
window.qte=function(i,d){const l=S.panier[i];if(!l)return;l.q=Math.min(l.max,l.q+d);S.panier.forEach(x=>{if(x.lie===l.key)x.q=Math.max(0,l.q)});if(l.q<=0){S.panier.splice(i,1);if(l.tel)S.panier=S.panier.filter(x=>x.lie!==l.key)}panierSauver();majNav();rendrePanier();if(location.hash.startsWith('#/commande'))rendre(true)};

function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),2800)}
window.menuMob=function(o){$('#drawer').classList.toggle('on',!!o)};
/* Routes : chaque page a les siennes ; les autres ouvrent l'autre page. */
const R_ESPACE=['connexion','inscription','oubli','nouveau-mdp','compte'];
const pageDe=h=>R_ESPACE.includes((h.replace(/^#\/?/,'').split(/[/?]/)[0]))?'espace':'boutique';
window.go=function(h){
  if(pageDe(h)!==PAGE){location.href=(PAGE==='espace'?'boutique.html':'espace.html')+h;return}
  if(location.hash===h)rendre();else location.hash=h;
};

/* ── Navigation du site (même que itsoluce.be) ── */
function nav(act){
  return `<header class="nav"><div class="nav-i">
  <nav class="nav-l"><a href="index.html#services">Services</a><a href="index.html#tarifs">Tarifs</a><a href="boutique.html#/" class="${act==='b'?'on':''}">Boutique</a></nav>
  <a class="nav-logo" href="index.html"><img src="${LOGO}" alt="IT Soluce"></a>
  <div class="nav-r"><a href="index.html#contact">Contact</a><a href="index.html#about">À propos</a><button class="nav-cart" onclick="ouvrirPanier()" aria-label="Panier">${I.cart}<i></i></button>
  <button class="nav-esp" onclick="go(S.user?'#/compte':'#/connexion')">${S.user?esc(S.user.prenom||'Mon espace'):'Espace client'}</button>
  <button class="nav-burger" onclick="menuMob(true)" aria-label="Menu">${I.burger}</button></div></div></header>${/^#\/(panier|commande|merci|retractation)/.test(location.hash)||/^#\/compte\/[a-z]+\//.test(location.hash)?`<button class="retour-h" onclick="history.length>1?history.back():go('#/')" aria-label="Retour"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>Retour</button>`:''}`;
}
window.S=S;
function pied(){return `<footer class="pied"><div class="wr"><b>IT Soluce</b> · Chaussée d’Hondzocht 164, 1480 Tubize · +32 474 05 66 59 · contact@itsoluce.be · N° d’entreprise BE 1027.026.003<br>Prix finals · TVA non applicable, article 56bis du Code de la TVA (régime de la franchise)
<div class="lgl">${LG.ordre.filter(x=>x[0]!=='retractation').map(x=>`<a href="javascript:legal('${x[0]}')">${esc(x[1])}</a>`).join('')}</div></div></footer>`}
const chargement=()=>nav('b')+`<main class="page"><div class="charge" role="status" aria-label="Chargement"><i class="spin"></i></div></main>`;

/* ═════════ BOUTIQUE ═════════ */
let F={cat:'tout',marque:'Toutes',etat:'tous',tri:'pop',q:'',lim:24};
const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim();
const capsTxt=p=>{const c=[...new Set(p.of.map(o=>o.cap))].sort((a,b)=>a-b);return c.join(' ou ')+' Go'};
function vBoutique(){
  if(CAT_ERR)return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>La boutique est momentanément indisponible</h1><p>Réessayez dans quelques minutes, ou appelez-moi au +32 474 05 66 59.</p></div></div></main>`;
  if(!CAT_OK)return chargement();
  const nbC=new Set(AC.filter(a=>a.cat==='coques').map(a=>a.pour)).size;
  const p0=PH.find(p=>p.id==='ap-iphone-16-pro')||PH[0],c0=AC.find(a=>a.cat==='coques'&&a.pho==='Photo de l’article'),h0=AC.find(a=>a.cat==='chargeurs'),k0=AC.find(a=>a.cat==='cables');
  const cats=[['phones',CATN.phones,'Neufs ou reconditionnés, garantis',im('img/b/ray-phone.png'),'Voir les modèles'],['coques',CATN.coques,'iPhone, Samsung, Pixel et bien d’autres',im('img/b/ray-coque.png'),'Trouver la mienne'],['chargeurs',CATN.chargeurs,'Charge rapide USB-C',im('img/b/ray-chargeur.png'),'Découvrir'],['cables',CATN.cables,'USB-C et Lightning',im('img/b/ray-cable.png'),'Découvrir']].concat([['montres','Galaxy Watch et Apple Watch','ray-montre'],['tablettes','iPad et Galaxy Tab récents','ray-tablette']].filter(c=>AC.some(a=>a.cat===c[0])).map(c=>[c[0],CATN[c[0]],c[1],im('img/b/'+c[2]+'.png'),'Découvrir']));
  const q=norm(F.q),cq=F.cat==='coques',ph=F.cat==='tout'||F.cat==='phones';
  const mPh=[...new Set(PH.map(p=>p.m))],mCq=['Apple','Samsung','Google','Xiaomi','Oppo','OnePlus','Huawei','Honor'].filter(m=>AC.some(a=>a.cat==='coques'&&a.marque===m));
  const marques=['Toutes'].concat(cq?mCq:mPh);
  if(!marques.includes(F.marque))F.marque='Toutes';
  let items=[];
  if(ph)items=PH.filter(p=>(F.marque==='Toutes'||p.m===F.marque)&&(F.etat==='tous'||p.of.some(o=>o.etat===F.etat))&&(!q||norm(p.m+' '+p.n).includes(q))).map(p=>({t:'p',o:p,prix:minPh(p)}));
  if(F.cat!=='phones'){
    let ac=AC.filter(a=>F.cat==='tout'?a.cat!=='coques':a.cat===F.cat);
    if(cq)ac=ac.filter(a=>(F.marque==='Toutes'||a.marque===F.marque)&&(!q||norm(a.pour).includes(q)));
    else if(q)ac=ac.filter(a=>norm(a.n+' '+a.pour).includes(q));
    if(cq){const G=new Map();for(const a of ac){const g=G.get(a.pour);if(g){g.v.push(a)}else G.set(a.pour,{a,v:[a]})}
      ac=[...G.values()].map(({a,v})=>Object.assign(Object.create(a),{_v:v,_min:Math.min(...v.map(x=>x.p)),_hex:[...new Set(v.map(x=>COULH[infoAcc(x).col]||'#e5e5ea'))],_types:new Set(v.map(x=>infoAcc(x).type)).size}))}
    if(F.cat==='tout'&&F.marque==='Toutes'&&F.etat==='tous')items=items.concat(ac.map(a=>({t:'a',o:a,prix:a.p})));
    else if(F.cat!=='tout')items=items.concat(ac.map(a=>({t:'a',o:a,prix:a._min||a.p})));
  }
  if(F.tri==='asc')items.sort((a,b)=>a.prix-b.prix);
  if(F.tri==='desc')items.sort((a,b)=>b.prix-a.prix);
  const total=items.length,vus=cq?items.slice(0,F.lim):items;
  const carte=(x,i)=>{
    if(x.t==='p'){const p=x.o,s=totStock(p),plus=p.of.length>1,cols=[...new Set(p.of.map(o=>o.col))],neuf=etatsDe(p).includes('neuf');
      return `<button class="pc" style="--dl:${Math.min(i,12)*.04}s" onclick="go('#/p/${esc(p.id)}')"><div class="img">${!neuf&&s<=2?'<span class="etq d">Plus que '+s+'</span>':neuf&&etatsDe(p).length===1?'<span class="etq n">Neuf</span>':''}${im(p.img)}${cols.length>1?`<div class="pts">${[...new Map(p.of.map(o=>[o.col,o.hex])).values()].map(h=>`<i style="background:${esc(h)}"></i>`).join('')}</div>`:''}</div>
      <div class="tx"><div class="mk">${esc(p.m)} · ${etatTxt(p)}</div><div class="nm">${esc(p.n)}</div><div class="dt">${capsTxt(p)}${cols.length>1?' · '+cols.length+' couleurs':' · '+esc(cols[0])}</div><div class="px">${plus&&new Set(p.of.map(o=>o.prix)).size>1?'<small>dès</small> ':''}<b>${eur0(minPh(p))}</b></div></div></button>`}
    const a=x.o;return `<button class="pc" style="--dl:${Math.min(i,12)*.04}s" onclick="go('#/a/${esc(a.id)}')"><div class="img">${im(a.img,'ac')}</div><div class="tx"><div class="mk">${esc(a.mk)}</div><div class="nm">${esc(a.cat==='coques'?a.pour:a.n)}</div><div class="dt">${a._v?(a._types>1?a._types+' modèles · ':'')+a._hex.length+' coloris':esc(a.cat==='coques'?a.n:a.pour)}</div>${a._v&&a._hex.length>1?`<div class="pts" style="position:static;justify-content:flex-start;margin:6px 0 0">${a._hex.map(h=>`<i style="background:${esc(h)}"></i>`).join('')}</div>`:''}<div class="px">${a._v&&a._v.length>1&&new Set(a._v.map(x=>x.p)).size>1?'<small>dès</small> ':''}<b>${eur(a._v?a._min:a.p)}</b></div></div></button>`;
  };
  const pub=F.cat==='tout'&&!q&&F.marque==='Toutes'&&F.etat==='tous'?`<button class="pub" onclick="filtre('cat','coques')"><div class="vis">${c0?im(c0.img):''}</div><div><b>Coques de protection</b><span>Pour ${nbC} modèles de smartphones · dès ${eur(Math.min(...AC.filter(a=>a.cat==='coques').map(a=>a.p)))}</span></div><em>Trouver la mienne ${I.chev}</em></button>`:'';
  return nav('b')+`<main class="page"><div class="wr">
  <section class="sh"><h1>Boutique</h1><p>Des smartphones <b>neufs</b> et <b>reconditionnés</b>, contrôlés à l’atelier de Tubize avant l’envoi, et les accessoires qui vont avec.</p>
  <div class="engs"><span>${I.shield} Garantie 1 an sur le reconditionné, 2 ans sur le neuf</span><span>${I.bat} Batterie 80 % minimum sur le reconditionné</span><span>${I.truck} Livraison offerte dès ${eur0(GRAT)}</span><span>${I.back} 14 jours pour changer d’avis</span></div></section>
  <div class="rayons r4 n${cats.length}">${cats.map(c=>`<button class="ray ${F.cat===c[0]?'on':''}" onclick="filtre('cat','${F.cat===c[0]?'tout':c[0]}')"><b>${c[1]}</b><small>${c[2]}</small><span class="go">${c[4]} ${I.chev}</span><div class="vis">${c[3]}</div></button>`).join('')}</div>
  <div class="outils">
    <div class="rch">${I.search}<input id="rch" type="search" value="${esc(F.q)}" placeholder="${cq?'Votre modèle : iPhone 13, Galaxy A55…':'Rechercher un modèle'}" oninput="chercher(this.value)" aria-label="Rechercher"></div>
    ${ph?`<div class="segc" role="tablist">${[['tous','Tous'],['neuf','Neuf'],['reco','Reconditionné']].map(e=>`<button role="tab" aria-selected="${F.etat===e[0]}" class="${F.etat===e[0]?'on':''}" onclick="filtre('etat','${e[0]}')">${e[1]}</button>`).join('')}</div>`:''}
    ${F.cat!=='tout'&&F.cat!=='phones'&&F.cat!=='coques'?'':`<div class="chips">${marques.map(m=>`<button class="${F.marque===m?'on':''}" onclick="filtre('marque','${m}')">${m==='Toutes'?'Toutes':m}</button>`).join('')}</div>`}
    <div class="bar"><div class="nb"><b>${total}</b> ${F.cat==='coques'?'modèle'+(total>1?'s':'')+' de smartphone':'produit'+(total>1?'s':'')}${F.cat!=='tout'?` <a class="raz" href="javascript:filtre('cat','tout')">Tout voir ✕</a>`:''}</div>
    <label class="tri"><span>Trier</span><select aria-label="Trier" onchange="filtre('tri',this.value)"><option value="pop" ${F.tri==='pop'?'selected':''}>Les plus demandés</option><option value="asc" ${F.tri==='asc'?'selected':''}>Prix croissant</option><option value="desc" ${F.tri==='desc'?'selected':''}>Prix décroissant</option></select></label></div>
  </div>
  <div id="res">${total?`<div class="grille">${vus.map(carte).join('')}</div>${total>vus.length?`<div class="plus"><p>${vus.length} sur ${total} affichées</p><div class="jauge"><i style="width:${Math.round(vus.length/total*100)}%"></i></div><button onclick="F.lim+=24;rendre(true)">Voir ${Math.min(24,total-vus.length)} coques de plus</button></div>`:''}`:`<div class="vide">Aucun produit pour cette recherche.${cq?'<br>Votre modèle n’y est pas ? Écrivez-moi : je vérifie s’il existe une coque de protection pour lui.':''}</div>`}</div>
  </div></main>`;
}
window.F=F;
window.filtre=function(k,v){
  const maj=()=>{F[k]=v;F.lim=24;if(k==='cat'){F.marque='Toutes';F.q='';if(v!=='phones'&&v!=='tout')F.etat='tous'}};
  if(location.hash!=='#/'&&location.hash!==''){maj();go('#/');return}
  basculer(maj,k==='cat');
};
/* Changement de rayon ou de filtre : les produits sortent, puis les nouveaux entrent en cascade. */
function basculer(maj,rayon){
  const r=$('#res'),doux=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fin=()=>{maj();rendre(true);const n=$('#res'),o=document.querySelector('.outils');
    if(n){n.classList.add('entre-r');setTimeout(()=>n.classList.remove('entre-r'),1200)}
    if(o){o.classList.add('entre-o');setTimeout(()=>o.classList.remove('entre-o'),600)}
    if(rayon&&o){const y=o.getBoundingClientRect().top+window.scrollY-60;if(window.scrollY>y+40||y-window.scrollY>window.innerHeight*.5)window.scrollTo({top:Math.max(0,y-120),behavior:doux?'auto':'smooth'})}};
  if(!r||doux){fin();return}
  r.classList.add('sort');setTimeout(fin,190);
}
let rchT=null;
window.chercher=function(v){F.q=v;F.lim=24;clearTimeout(rchT);rchT=setTimeout(()=>{const el=$('#rch'),pos=el?el.selectionStart:0;rendre(true);const n=$('#rch');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}},180)};

/* fiche smartphone */
let P={};
/* offre choisie : état → capacité → couleur, parmi les offres réellement en stock */
function offreP(p){
  const E=etatsDe(p);if(!E.includes(P.etat))P.etat=E.includes('reco')?'reco':E[0];
  const oe=p.of.filter(o=>o.etat===P.etat),C=[...new Set(oe.map(o=>o.cap))].sort((a,b)=>a-b);if(!C.includes(P.cap))P.cap=C[0];
  const oc=oe.filter(o=>o.cap===P.cap);if(!oc.some(o=>o.col===P.col))P.col=oc[0].col;
  return {o:oc.find(o=>o.col===P.col),E,C,oe,oc};
}
function vPhone(id){
  if(!CAT_OK)return CAT_ERR?vBoutique():chargement();
  const p=PH.find(x=>x.id===id);
  if(!p)return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>Ce smartphone n’est plus disponible</h1><p>Les reconditionnés existent souvent en un seul exemplaire.</p><div class="acts"><button class="btn" onclick="go('#/')">Voir la boutique</button></div></div></div></main>`;
  if(P.id!==id)P={id,coque:false,ch:false,prot:false};
  const {o,E,C,oe,oc}=offreP(p),neuf=o.etat==='neuf',k=acc(p.coque),c=acc(p.ch),e=ETAT[o.etat];
  const total=o.prix+(P.coque&&k?k.p:0)+(P.ch&&c?c.p:0)+(P.prot?PROT:0);
  const minE=et=>Math.min(...p.of.filter(x=>x.etat===et).map(x=>x.prix)),minC=cp=>Math.min(...oe.filter(x=>x.cap===cp).map(x=>x.prix));
  const eq=(cle,img,titre,sous,prix)=>`<label class="eq ${P[cle]?'on':''}"><input type="checkbox" ${P[cle]?'checked':''} onchange="setP('${cle}',this.checked)"><div class="im">${img}</div><span><b>${titre}</b><small>${sous}</small></span><em>+ ${eur(prix)}</em></label>`;
  return nav('b')+`<main class="page"><div class="wr">
  <nav class="fil" aria-label="Fil d’Ariane"><button class="fr" onclick="history.length>1?history.back():go('#/')" aria-label="Retour">${I.chev}</button><a href="#/">Boutique</a><i>/</i><a href="javascript:filtre('cat','phones')">${CATN.phones}</a><i>/</i><span>${esc(p.n)}</span></nav>
  <div class="fp">
   <div class="gal"><div class="big">${im(o.img||p.img)}</div><span class="pho">${o.img?'Photo du modèle en '+esc(o.col):p.ill?'Illustration du modèle, non contractuelle':'Photo du modèle · couleur non contractuelle'}${neuf?'':' · l’appareil livré est en grade A'}</span></div>
   <div class="fi">
    <div class="mk">${esc(p.m)} · ${neuf?'neuf':'reconditionné'}</div><h1>${esc(p.n)}</h1>
    <div class="sous">${o.cap} Go · ${e[0]} · ${esc(o.col)}</div>
    <div class="prix"><b>${eur0(o.prix)}</b><small>Prix final</small></div>
    <div class="dispo ${!neuf&&o.st<=1?'w':''}"><i></i>${!neuf&&o.st<=1?'Dernière pièce dans cette version':'Disponible'} · ${esc(DELAI)}</div>
    ${E.length>1?`<div class="opt"><b>État</b><div class="choix">${['neuf','reco'].filter(x=>E.includes(x)).map(x=>`<button class="ch etat ${P.etat===x?'on':''}" onclick="setP('etat','${x}')"><span><b>${ETAT[x][0]}</b><small>${x==='neuf'?'Garantie 2 ans':'Grade A · garantie 1 an'}</small></span><em>dès ${eur0(minE(x))}</em></button>`).join('')}</div><div class="etat-txt">${e[1]}${neuf?'':' Batterie : 80 % de capacité minimum.'}</div></div>`:`<div class="opt"><b>État</b><div class="choix"><button class="ch etat on"><span><b>${e[0]}</b><small>${neuf?'Garantie 2 ans':'Grade A · garantie 1 an'}</small></span><em>${eur0(o.prix)}</em></button></div><div class="etat-txt">${e[1]}${neuf?'':' Batterie : 80 % de capacité minimum.'}</div></div>`}
    <div class="opt"><b>Capacité</b><div class="choix">${C.map(cp=>`<button class="ch ${P.cap===cp?'on':''}" onclick="setP('cap',${cp})"><b>${cp} Go</b><small>${C.length>1&&oe.filter(x=>x.cap===cp).length>1?'dès ':''}${eur0(minC(cp))}</small></button>`).join('')}</div></div>
    <div class="opt"><b>Couleur <span>${esc(o.col)}</span></b><div class="coul">${oc.map((x,i)=>`<button class="sw ${P.col===x.col?'on':''}" style="background:${esc(x.hex)}" onclick="setCol(${i})" aria-label="${esc(x.col)}" title="${esc(x.col)}"></button>`).join('')}</div>${oe.length>oc.length?`<div class="etat-txt">Autres couleurs disponibles dans une autre capacité.</div>`:''}</div>
    <div class="eqp"><b>Équipez-le dès la livraison</b>
     ${eq('prot',HYD,'Protection d’écran hydrogel posée','Film découpé sur mesure pour '+(/^[AEIOUiaeiou]/.test(p.n)?'l’':'le ')+esc(p.n)+', posé avant l’envoi, sans bulle.',PROT)}
     ${k?eq('coque',im(k.img),'Coque de protection','NovaNL · pour '+esc(k.pour),k.p):''}
     ${c?eq('ch',im(c.img),esc(c.n),'Le chargeur n’est pas fourni avec le smartphone.',c.p):''}
    </div>
    <div class="cta"><button class="btn l" onclick="ajoutPhone()">Ajouter au panier · ${eur(total)}</button></div>
    <div class="rassure">
     <div>${I.shield}<p><b>Garantie ${GAR[o.etat]}</b><span>Défaut de conformité : réparation ou remplacement, sans frais.</span></p></div>
     ${neuf?`<div>${I.check.replace('width="28" height="28"','width="18" height="18"')}<p><b>Neuf, scellé</b><span>Dans son emballage d’origine, jamais utilisé.</span></p></div>`:`<div>${I.bat}<p><b>Batterie 80 % minimum</b><span>Capacité contrôlée avant l’envoi.</span></p></div>`}
     <div>${I.box}<p><b>Dans la boîte</b><span>${neuf?'Le contenu d’origine du fabricant.':'Le smartphone, réinitialisé, et un câble USB-C.'} Chargeur non fourni.</span></p></div>
    </div>
    <div class="acc">
     <details open><summary>Caractéristiques</summary><table class="specs">${[['Marque',p.m],['Modèle',p.n],['Capacité',o.cap+' Go'],['Couleur',o.col],['État',neuf?'neuf':'reconditionné, grade A']].map(s=>`<tr><th>${esc(s[0])}</th><td>${esc(s[1])}</td></tr>`).join('')}</table></details>
     ${neuf?'':`<details><summary>Comment c’est contrôlé</summary><ul><li>Écran et tactile</li><li>Appareils photo avant et arrière, micros, haut-parleurs</li><li>Wi-Fi, Bluetooth, réseau, recharge</li><li>Batterie : 80 % de capacité minimum</li><li>Données effacées, aucun compte ${p.m==='Apple'?'iCloud':'Google ou Samsung'} lié</li></ul></details>`}
     <details><summary>Livraison</summary><p>Livraison via bpost en Belgique : ${eur(LIVR.dom.p)}, offerte dès ${eur0(GRAT)} d’achat.<br>${esc(DELAI)}, avec un numéro de suivi envoyé par e-mail.<br>Ou remise en main propre avec transfert de vos données (${eur0(LIVR.main.p)}) en Brabant wallon, à Charleroi, Namur et Bruxelles.</p></details>
     <details><summary>Retours et garantie</summary><p>Vous avez 14 jours après réception pour vous rétracter, sans justification.<br>Les frais de renvoi sont à votre charge.<br>La protection d’écran posée et le transfert de données, une fois réalisés à votre demande, ne sont pas remboursables.<br>${neuf?'Garantie légale de conformité de deux ans.':'Garantie légale de conformité d’un an : ce smartphone est un bien d’occasion (reconditionné).'}<br><a href="javascript:legal('cgv')">Conditions générales de vente</a></p></details>
    </div>
   </div>
  </div></div></main>`;
}
window.setP=function(k,v){P[k]=v;rendre(true)};
window.setCol=function(i){const p=PH.find(x=>x.id===P.id);if(!p)return;const {oc}=offreP(p);if(oc[i]){P.col=oc[i].col;rendre(true)}};
window.ajoutPhone=function(){
  const p=PH.find(x=>x.id===P.id);if(!p)return;const {o}=offreP(p);
  const l=ligneTel(p,o);
  if(!ajouter(l))return;
  if(P.prot&&!S.panier.some(x=>x.lie===l.key)){const t=S.panier.find(x=>x.key===l.key);S.panier.push(ligneProt(p,o,l.key,t.q));panierSauver()}
  const k=acc(p.coque),c=acc(p.ch);
  if(P.coque&&k)ajouter(ligneAcc(k),true);
  if(P.ch&&c)ajouter(ligneAcc(c),true);
  ouvrirPanier();
};
/* fiche accessoire */
const COULH={noir:'#1d1d1f',blanc:'#f5f5f0',rose:'#e9a7c4',rouge:'#c9302c',vert:'#3d6b52','bleu nuit':'#1f2b47',gris:'#8e8e93',graphite:'#3a3a3c',titane:'#b9b4ab'};
function infoAcc(a){
  const out={type:'',col:'',pf:[],sp:[]};
  if(a.cat==='coques'){
    const m=(a.n||'').match(/^Coque de protection\s*(.*?)(?:\s·\s(.+))?$/)||[];
    out.type=(m[1]||'').trim();out.col=m[2]||'';
    const ms=/MagSafe/.test(out.type),si=/silicone/i.test(out.type);
    out.pf=[si?'Silicone doux au toucher, agréable en main':'TPU souple : protège sans masquer la couleur du smartphone',
      'Conçue pour '+a.pour+' : découpes ajustées aux boutons, à la prise et aux appareils photo',
      ms?'Aimants MagSafe intégrés : chargeurs et accessoires MagSafe restent compatibles':'Protège le dos, les bords et les coins des chocs du quotidien'];
    out.sp=[['Type','Coque de protection'],['Matière',si?'Silicone':'TPU (polyuréthane thermoplastique)'],['Compatibilité',a.pour],['Couleur',out.col?out.col[0].toUpperCase()+out.col.slice(1):'Incolore'],...(/^iPhone/.test(a.pour)?[['MagSafe',ms?'Oui, aimants intégrés':'Non']]:[]),['État','Neuf'],['Livraison','Sans boîte']];
  }
  if(a.c&&typeof a.c==='object'){if(Array.isArray(a.c.pf))out.pf=a.c.pf;if(Array.isArray(a.c.sp))out.sp=a.c.sp}
  return out;
}
function vAcc(id){
  if(!CAT_OK)return CAT_ERR?vBoutique():chargement();
  const a=acc(id);
  if(!a)return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>Cet accessoire n’est plus disponible</h1><div class="acts"><button class="btn" onclick="go('#/')">Voir la boutique</button></div></div></div></main>`;
  const f=infoAcc(a),reco=/^Reconditionn/.test(a.pour||''),cq=a.cat==='coques';
  const soeurs=cq?AC.filter(x=>x.cat==='coques'&&x.pour===a.pour):[];
  const types=[...new Map(soeurs.map(x=>{const t=infoAcc(x).type;return [t,x]})).entries()];
  const memeType=soeurs.filter(x=>infoAcc(x).type===f.type);
  const titre=cq?'Coque '+f.type+' pour '+a.pour:a.n;
  return nav('b')+`<main class="page"><div class="wr">
  <nav class="fil" aria-label="Fil d’Ariane"><button class="fr" onclick="history.length>1?history.back():go('#/')" aria-label="Retour">${I.chev}</button><a href="#/">Boutique</a><i>/</i><a href="javascript:filtre('cat','${esc(a.cat)}')">${CATN[a.cat]||''}</a><i>/</i><span>${esc(cq?a.pour:a.n)}</span></nav>
  <div class="fp">
   <div class="gal"><div class="big ac">${im(a.img)}</div><span class="pho">${esc(a.pho||'Photo de l’article')}</span></div>
   <div class="fi">
    <div class="mk">${esc(a.mk)} · ${reco?'reconditionné':'neuf'}</div><h1>${esc(titre)}</h1>
    <div class="sous">${cq?(f.col?esc(f.col[0].toUpperCase()+f.col.slice(1)):'Incolore'):esc(a.pour||'')}</div>
    <div class="prix"><b>${eur(a.p)}</b><small>Prix final, TVA comprise</small></div>
    <div class="dispo ${a.st<=2?'w':''}"><i></i>${a.st<=2?'Plus que '+a.st+' en stock':'En stock'} · ${esc(DELAI)}</div>
    ${types.length>1?`<div class="opt"><b>Modèle</b><div class="choix">${types.map(([t,x])=>`<button class="ch ${t===f.type?'on':''}" onclick="go('#/a/${esc(x.id)}')"><b>${esc(t[0].toUpperCase()+t.slice(1))}</b><small>${eur(x.p)}</small></button>`).join('')}</div></div>`:''}
    ${memeType.length>1?`<div class="opt"><b>Couleur <span>${esc(f.col?f.col[0].toUpperCase()+f.col.slice(1):'Incolore')}</span></b><div class="coul">${memeType.map(x=>{const c=infoAcc(x).col;return `<button class="sw ${x.id===a.id?'on':''}" style="background:${esc(COULH[c]||'#e5e5ea')}" onclick="go('#/a/${esc(x.id)}')" aria-label="${esc(c)}" title="${esc(c)}"></button>`}).join('')}</div></div>`:''}
    ${f.pf.length?`<ul class="pf">${f.pf.map(t=>`<li>${I.ok}<span>${esc(t)}</span></li>`).join('')}</ul>`:''}
    <div class="cta"><button class="btn l" onclick="ajoutAcc('${esc(a.id)}')">Ajouter au panier · ${eur(a.p)}</button></div>
    <div class="rassure">
     <div>${I.shield}<p><b>Garantie ${reco?GAR.reco:GAR.neuf}</b><span>Défaut de conformité : réparation ou remplacement, sans frais.</span></p></div>
     <div>${I.truck}<p><b>Livraison via bpost</b><span>${eur(LIVACC)}, offerte dès ${eur0(GRAT)} d’achat · ${esc(DELAI)}.</span></p></div>
     <div>${I.back}<p><b>14 jours pour changer d’avis</b><span>Rétractation sans justification après réception.</span></p></div>
    </div>
    <div class="acc">
     ${f.sp.length?`<details open><summary>Caractéristiques</summary><table class="specs">${f.sp.map(s=>`<tr><th>${esc(s[0])}</th><td>${esc(s[1])}</td></tr>`).join('')}</table></details>`:''}
     ${a.d?`<details ${f.sp.length?'':'open'}><summary>Description</summary><p>${esc(a.d).replace(/\n/g,'<br>')}</p></details>`:''}
     <details><summary>Livraison</summary><p>Livraison via bpost en Belgique : ${eur(LIVACC)}, offerte dès ${eur0(GRAT)} d’achat.<br>${esc(DELAI)}, avec un numéro de suivi envoyé par e-mail.</p></details>
     <details><summary>Retours et garantie</summary><p>Vous avez 14 jours après réception pour vous rétracter, sans justification.<br>Les frais de renvoi sont à votre charge.<br>Garantie légale de conformité de ${reco?'un an : cet article est un bien d’occasion (reconditionné).':'deux ans.'}<br><a href="javascript:legal('cgv')">Conditions générales de vente</a></p></details>
    </div>
   </div>
  </div></div></main>`;
}
window.ajoutAcc=function(id){const a=acc(id);if(a&&ajouter(ligneAcc(a)))ouvrirPanier()};

/* ═════════ COMMANDE ═════════ */
let C={livr:'dom',creer:true,err:{},pts:null,pt:null};
let LIVPTACC=6.95;
const prixLivr=(k,s)=>k==='dom'||k==='pt'?(GRAT>0&&s>=GRAT?0:k==='pt'?(aUnPhone()?LIVR.pt.p:LIVPTACC):(aUnPhone()?LIVR.dom.p:LIVACC)):LIVR[k].p;
const txtLivr=(k,s)=>prixLivr(k,s)===0?'Offerte':eur(prixLivr(k,s));
const resteGrat=s=>GRAT>0&&s<GRAT?`<div class="note" style="text-align:left;margin-top:6px">Plus que ${eur(GRAT-s)} pour la livraison offerte.</div>`:'';
function modes(){return Object.entries(LIVR).filter(([k,l])=>!l.tel||aUnPhone())}
const adrDefaut=()=>{const a=S.user&&Array.isArray(S.user.adresses)?S.user.adresses:[];return a.find(x=>x.defaut)||a[0]||null};
const decoupe=adr=>{const m=String(adr||'').match(/^(.*),\s*([1-9]\d{3})\s+(.+)$/);return m?{rue:m[1].trim(),cp:m[2],ville:m[3].trim()}:null};
function vCommande(){
  if(!CAT_OK)return CAT_ERR?vBoutique():chargement();
  if(!S.panier.length)return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>Votre panier est vide</h1><p>Ajoutez un produit pour passer commande.</p><div class="acts"><button class="btn" onclick="go('#/')">Voir la boutique</button></div></div></div></main>`;
  if(!modes().some(([k])=>k===C.livr))C.livr='dom';
  const s=sousTotal(),port=prixLivr(C.livr,sousTotal()),u=S.user,e=C.err,hyd=aProt();
  const etapes=['Coordonnées','Livraison','Paiement'];
  const recap=`<aside class="recap"><b>Récapitulatif</b>${S.panier.map(l=>`<div class="li"><div class="im">${visu(l.v)}</div><div class="c"><b>${esc(l.n)}${l.q>1?' × '+l.q:''}</b><small>${esc(l.d)}</small>${l.tel?'<small>Câble USB-C fourni</small>':''}</div><span class="pr" style="font-size:14px;font-weight:600">${eur(l.p*l.q)}</span></div>`).join('')}
    <div class="tot" style="margin-top:12px"><span>Sous-total</span><span>${eur(s)}</span></div><div class="tot"><span>${C.livr==='main'?'Remise en main propre et transfert':LIVR[C.livr].n}</span><span>${txtLivr(C.livr,s)}</span></div><div class="tot g"><span>Total</span><span>${eur(s+port)}</span></div>${C.livr==='dom'||C.livr==='pt'?resteGrat(s):''}
    <div class="paie"><span>Bancontact</span><span>Visa</span><span>Mastercard</span><span>Apple Pay</span><span>Google Pay</span><span>Belfius</span></div></aside>`;
  const coord=u?`<div class="cpt"><div class="av">${esc((u.prenom||'?')[0])}${esc((u.nom||' ')[0])}</div><div><b>${esc((u.prenom+' '+u.nom).trim())}</b><small>${esc(u.email)}${u.tel?' · '+esc(u.tel):''}</small></div></div>
    ${!u.tel||!u.prenom||!u.nom?`<div class="fg" style="margin-top:12px">${!u.prenom?`<div class="f"><label for="c-pr">Prénom</label><input id="c-pr" value="${esc(C.pr||'')}" class="${e.pr?'err':''}" autocomplete="given-name"></div>`:''}${!u.nom?`<div class="f"><label for="c-nm">Nom</label><input id="c-nm" value="${esc(C.nm||'')}" class="${e.nm?'err':''}" autocomplete="family-name"></div>`:''}${!u.tel?`<div class="f"><label for="c-tl">Téléphone</label><input id="c-tl" type="tel" value="${esc(C.tl||'')}" class="${e.tl?'err':''}" placeholder="0470 12 34 56" autocomplete="tel"></div>`:''}</div>`:''}`
   :`<div class="alerte i">${I.info}<span>Déjà client ? <a href="espace.html#/connexion?retour=commande">Connectez-vous</a> pour retrouver vos adresses et suivre la commande dans votre espace.</span></div>
    <div class="fg"><div class="f"><label for="c-pr">Prénom</label><input id="c-pr" value="${esc(C.pr||'')}" class="${e.pr?'err':''}" autocomplete="given-name"></div><div class="f"><label for="c-nm">Nom</label><input id="c-nm" value="${esc(C.nm||'')}" class="${e.nm?'err':''}" autocomplete="family-name"></div>
    <div class="f"><label for="c-em">E-mail</label><input id="c-em" type="email" value="${esc(C.em||'')}" class="${e.em?'err':''}" autocomplete="email">${e.em?'<span class="msg">Adresse e-mail invalide</span>':''}</div><div class="f"><label for="c-tl">Téléphone</label><input id="c-tl" type="tel" value="${esc(C.tl||'')}" class="${e.tl?'err':''}" placeholder="0470 12 34 56" autocomplete="tel"></div></div>
    <div style="margin-top:14px"><label class="mode ${!C.creer?'on':''}"><input type="radio" name="cpt" ${!C.creer?'checked':''} onchange="lireC();C.creer=false;C.err={};rendre(true)"><span><b>Commander sans compte</b><small>La facture et un lien de suivi du colis vous sont envoyés par e-mail.</small></span></label><label class="mode ${C.creer?'on':''}"><input type="radio" name="cpt" ${C.creer?'checked':''} onchange="lireC();C.creer=true;C.err={};rendre(true)"><span><b>Créer mon espace client</b><small>En plus : toutes vos commandes, factures et garanties au même endroit.</small></span></label></div>
    ${C.creer?`<div class="f" style="margin-top:12px"><label for="c-pw">Choisissez un mot de passe</label><div class="mdp"><input id="c-pw" type="password" value="${esc(C.pw||'')}" class="${e.pw?'err':''}" autocomplete="new-password" oninput="force(this.value,'fc')"><button type="button" onclick="voirMdp(this)">Afficher</button></div><div class="force" id="fc">${'<i></i>'.repeat(4)}</div>${e.pw?'<span class="msg">8 caractères minimum, avec minuscule, majuscule, chiffre et symbole</span>':'<span class="aide">8 caractères minimum, avec minuscule, majuscule, chiffre et symbole.</span>'}</div>`:''}`;
  const ent=(u&&u.meta&&u.meta.entreprise)||{};
  if(C.pro==null)C.pro=!!ent.tva;if(C.so==null&&ent.societe)C.so=ent.societe;if(C.tva==null&&ent.tva)C.tva=ent.tva;
  const pro=`<div class="tc" role="radiogroup" aria-label="Type d’achat"><label class="${!C.pro?'on':''}"><input type="radio" name="tc" ${!C.pro?'checked':''} onchange="lireC();C.pro=false;C.err={};rendre(true)">Particulier</label><label class="${C.pro?'on':''}"><input type="radio" name="tc" ${C.pro?'checked':''} onchange="lireC();C.pro=true;C.err={};rendre(true)">Entreprise</label></div>
    ${C.pro?`<div class="fg" style="margin-bottom:14px"><div class="f"><label for="c-so">Nom de l’entreprise</label><input id="c-so" value="${esc(C.so||'')}" class="${e.so?'err':''}" autocomplete="organization"></div><div class="f"><label for="c-tva">Numéro de TVA</label><input id="c-tva" value="${esc(C.tva||'')}" class="${e.tva?'err':''}" placeholder="BE0123.456.789" onblur="verifierTva(this.value)">${e.tva?'<span class="msg">Numéro de TVA invalide</span>':''}</div></div><div id="tva-i">${C.tvaInfo||''}</div>`:''}`;
  const ad=adrDefaut();
  let adr='';
  if(ad&&decoupe(ad.adr)&&!C.autreAdr)adr=`<div class="cpt" style="margin-top:12px;background:#fff;border:1px solid var(--ln2)">${I.home}<div><b>${esc(ad.lib||'Adresse')}</b><small>${esc(ad.adr)}</small></div><button onclick="lireC();C.autreAdr=true;rendre(true)">Modifier</button></div>`;
  else adr=`<div class="fg" style="margin-top:14px"><div class="f p"><label for="c-ad">Adresse</label><input id="c-ad" value="${esc(C.ad||'')}" class="${e.ad?'err':''}" autocomplete="street-address" placeholder="Rue et numéro"></div><div class="f"><label for="c-cp">Code postal</label><input id="c-cp" value="${esc(C.cp||'')}" class="${e.cp?'err':''}" inputmode="numeric" maxlength="4" autocomplete="postal-code"></div><div class="f"><label for="c-vi">Ville</label><input id="c-vi" value="${esc(C.vi||'')}" class="${e.vi?'err':''}" autocomplete="address-level2"></div></div>`;
  if(C.livr==='pt'){
    const cpDef=C.cpPt||C.cp||(ad&&decoupe(ad.adr)?decoupe(ad.adr).cp:'');
    adr=`<div class="ptr ${e.pt?'err':''}"><b>Choisissez votre point relais bpost</b><div class="ptr-q"><input id="c-cpt" value="${esc(cpDef)}" inputmode="numeric" maxlength="4" placeholder="Code postal" aria-label="Code postal du point relais" onkeydown="if(event.key==='Enter')chercherPoints()"><button type="button" onclick="chercherPoints()">Chercher</button></div>
    ${C.ptsErr?`<div class="msg">${esc(C.ptsErr)}</div>`:''}${C.pts===false?'<div class="note" style="text-align:left">Recherche…</div>':''}
    ${Array.isArray(C.pts)&&C.pts.length?'<div id="ptmap" class="ptmap" role="application" aria-label="Carte des points relais bpost"></div>':''}
    ${Array.isArray(C.pts)?(C.pts.length?ptsVus().map(x=>`<label class="pt ${C.pt&&C.pt.id===x.id?'on':''}"><input type="radio" name="pt" ${C.pt&&C.pt.id===x.id?'checked':''} onchange="choisirPoint(${x.id})"><span><b>${esc(joli(x.nom))}</b><small>${esc(joli(x.adresse))}${x.distance!=null?' · '+(x.distance<1000?x.distance+' m':(x.distance/1000).toFixed(1).replace('.',',')+' km'):''}${x.bbox?' · ouvert 24 h/24':''}</small></span></label>`).join(''):'<div class="note" style="text-align:left">Aucun point relais trouvé : essayez un code postal voisin.</div>'):''}${Array.isArray(C.pts)&&C.pts.length>ptsVus().length?`<button type="button" class="pt-plus" onclick="lireC();C.ptTous=true;rendre(true)">Voir d’autres points (${C.pts.length-ptsVus().length})</button>`:''}</div>
    <p class="note" style="text-align:left;margin:14px 0 0">${C.pro?'Adresse de l’entreprise, pour la facture :':'Votre adresse, pour la facture :'}</p>`+adr;
  }
  if(C.livr==='main')adr+=`<div class="alerte i" style="margin-top:12px">${I.info}<span>Je vous contacte par téléphone sous 24 heures pour convenir du rendez-vous.<br>Le jour du rendez-vous, prévoyez votre ancien appareil chargé et son code de déverrouillage.</span></div>`;
  const serv=C.pro?[]:[hyd?'la protection d’écran soit posée':'',C.livr==='main'?'le transfert de mes données soit réalisé':''].filter(Boolean);
  const corps=`<div class="bloc"><b>1. Vos coordonnées</b>${pro}${coord}</div>
   <div class="bloc"><b>2. Livraison</b>${modes().map(([k,l])=>`<label class="mode ${C.livr===k?'on':''}"><input type="radio" name="lv" ${C.livr===k?'checked':''} onchange="lireC();C.err={};C.livr='${k}';rendre(true);${k==='pt'?'if(C.pts==null)chercherPoints()':''}"><span>${k==='dom'||k==='pt'?BP:''}<b>${l.n}</b><small>${l.d}</small></span><em>${txtLivr(k,s)}</em></label>`).join('')}${adr}</div>
   <div class="bloc"><b>3. Paiement</b><p style="font-size:14px;color:var(--t2)">Vous êtes redirigé vers la page de paiement sécurisée de Mollie : Bancontact, carte bancaire, Apple Pay, Google Pay ou Belfius.</p>
    <label class="coche"><input type="checkbox" id="c-cgv" ${C.cgv?'checked':''} onchange="C.cgv=this.checked;if(C.err.cgv){delete C.err.cgv;lireC();rendre(true)}"><span>J’accepte les <a href="javascript:legal('cgv')">conditions générales de vente</a>, dont la garantie légale d’un an sur les smartphones reconditionnés (biens d’occasion) et de deux ans sur les produits neufs.<br>J’ai lu la <a href="javascript:legal('confidentialite')">politique de confidentialité</a>.</span></label>${e.cgv?'<div class="f"><span class="msg" style="margin-top:6px">Merci d’accepter les conditions pour continuer.</span></div>':''}
    ${serv.length?`<label class="coche"><input type="checkbox" id="c-ser" ${C.ser?'checked':''} onchange="C.ser=this.checked;if(C.err.ser){delete C.err.ser;lireC();rendre(true)}"><span>Je demande que ${serv.join(' et ')} avant la fin du délai de rétractation, et je reconnais qu’une fois réalisé${serv.length>1?'s, ces services ne sont plus remboursables':', ce service n’est plus remboursable'}.</span></label>${e.ser?'<div class="f"><span class="msg" style="margin-top:6px">Nécessaire pour réaliser ce service.</span></div>':''}`:''}
    ${C.errSrv?`<div class="alerte e" style="margin-top:14px">${I.info}<span>${esc(C.errSrv)}</span></div>`:''}
    ${C.errCompte?`<div class="alerte e" style="margin-top:14px">${I.info}<span>Cette adresse e-mail est liée à un espace client.<br>Connectez-vous pour commander.<br><a href="espace.html#/connexion?retour=commande">Se connecter</a> · <a href="espace.html#/oubli">Mot de passe oublié</a></span></div>`:''}
    <button class="btn" id="b-payer" style="width:100%;margin-top:16px" onclick="payer()">Commander et payer ${eur(s+port)}</button></div>`;
  return nav('b')+`<main class="page"><div class="wr"><div class="co"><div><h1>Commande</h1><div class="etp">${etapes.map((x,i)=>`<span class="${i===0&&u?'fait':i===0?'on':''}">${x}</span>`).join('')}</div>${corps}</div>${recap}</div></div></main>`;
}
const joli=t=>String(t||'').toLowerCase().replace(/(^|[\s'(\/-])([a-zà-ÿ])/g,(m,x,y)=>x+y.toUpperCase()).replace(/\bBbox\b/g,'bbox');
function ptsVus(){const l=C.pts||[];if(C.ptTous)return l;const v=l.slice(0,3);if(C.pt&&!v.some(x=>x.id===C.pt.id)){const x=l.find(y=>y.id===C.pt.id);if(x)v.push(x)}return v}
let LF=null,CARTE=null;
function chargerLeaflet(){if(window.L&&window.L.map)return Promise.resolve();if(LF)return LF;
  LF=new Promise((ok,ko)=>{const c=document.createElement('link');c.rel='stylesheet';c.href='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';document.head.appendChild(c);
    const j=document.createElement('script');j.src='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';j.onload=ok;j.onerror=()=>{LF=null;ko()};document.head.appendChild(j)});return LF}
async function carte(){
  const el=document.getElementById('ptmap');if(!el||!Array.isArray(C.pts))return;
  const l=C.pts.filter(x=>isFinite(x.lat)&&isFinite(x.lng)&&x.lat);if(!l.length){el.remove();return}
  try{await chargerLeaflet()}catch(e){el.remove();return}
  if(!document.body.contains(el))return;
  if(CARTE){CARTE.remove();CARTE=null}
  const Lf=window.L;
  const m=Lf.map(el,{scrollWheelZoom:false,zoomControl:true,attributionControl:true});CARTE=m;m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  Lf.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);
  const pin=on=>Lf.divIcon({className:'',html:`<span class="pin ${on?'on':''}"></span>`,iconSize:[26,34],iconAnchor:[13,34]});
  const b=[];l.forEach(x=>{const on=C.pt&&C.pt.id===x.id;b.push([x.lat,x.lng]);
    Lf.marker([x.lat,x.lng],{icon:pin(on),zIndexOffset:on?1000:0,title:joli(x.nom)}).addTo(m).on('click',()=>choisirPoint(x.id))});
  if(C.pt&&isFinite(C.pt.lat))m.setView([C.pt.lat,C.pt.lng],15);else m.fitBounds(b,{padding:[24,24],maxZoom:15});
}
window.chercherPoints=async function(){
  lireC();const el=document.getElementById('c-cpt'),cp=el?el.value.trim():'';C.cpPt=cp;C.ptsErr='';
  if(!/^[1-9]\d{3}$/.test(cp)){C.ptsErr='Indiquez un code postal belge (4 chiffres).';rendre(true);return}
  C.pts=false;C.ptTous=false;rendre(true);
  try{const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+SK},body:JSON.stringify({action:'points',cp})});
    const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Recherche impossible pour le moment.');C.pts=j.points||[];
    if(C.pt&&!C.pts.some(x=>x.id===C.pt.id))C.pt=null}
  catch(x){C.pts=null;C.ptsErr=x.message}
  rendre(true)};
window.choisirPoint=function(id){lireC();C.pt=(C.pts||[]).find(x=>x.id===id)||null;if(C.err.pt)delete C.err.pt;rendre(true)};
function lireC(){['pr','nm','em','tl','pw','ad','cp','vi','so','tva'].forEach(k=>{const el=document.getElementById('c-'+k);if(el)C[k]=k==='pw'?el.value:el.value.trim()})}
window.lireC=lireC;
/* N° de TVA : contrôle en direct, et information Peppol pour les entreprises belges. */
window.verifierTva=async function(v){
  const n=(v||'').replace(/[^A-Za-z0-9]/g,'');if(n.length<9){C.tvaInfo='';const z=$('#tva-i');if(z)z.innerHTML='';return}
  let h='';
  try{
    const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+SK},body:JSON.stringify({action:'tva',tva:v})});
    const j=await r.json();
    if(j.valide===false)h=`<div class="alerte e" style="margin:0 0 14px">${I.info}<span>Ce numéro de TVA n’existe pas.<br>Vérifiez-le (ex. : BE0123.456.789).</span></div>`;
    else if(j.inscrit)h=`<div class="alerte i" style="margin:0 0 14px">${I.info}<span>Votre entreprise est inscrite sur Peppol.<br>La facture lui sera transmise automatiquement via Peppol après le paiement.</span></div>`;
    else if(j.belge&&j.inscrit===false)h=`<div class="alerte i" style="margin:0 0 14px">${I.info}<span>La facture au nom de l’entreprise vous sera envoyée en PDF par e-mail après le paiement.</span></div>`;
  }catch{}
  C.tvaInfo=h;const z=$('#tva-i');if(z)z.innerHTML=h;
};
window.payer=async function(){
  lireC();const e={},u=S.user;C.errSrv='';C.errCompte=false;
  const prenom=u&&u.prenom?u.prenom:C.pr,nom=u&&u.nom?u.nom:C.nm,tel=u&&u.tel?u.tel:C.tl,email=u?u.email:(C.em||'').toLowerCase();
  if(!prenom)e.pr=1;if(!nom)e.nm=1;if(!u&&!emailOk(email))e.em=1;if(!tel||tel.replace(/\D/g,'').length<9)e.tl=1;
  if(!u&&C.creer&&!mdpOk(C.pw))e.pw=1;
  const ad=adrDefaut(),dec=ad&&!C.autreAdr?decoupe(ad.adr):null;
  const rue=dec?dec.rue:C.ad,cp=dec?dec.cp:C.cp,ville=dec?dec.ville:C.vi;
  if(!rue||rue.length<3)e.ad=1;if(!/^[1-9]\d{3}$/.test(cp||''))e.cp=1;if(!ville)e.vi=1;
  if(!C.cgv)e.cgv=1;
  if(C.livr==='pt'&&!C.pt)e.pt=1;
  if(!C.pro&&(aProt()||C.livr==='main')&&!C.ser)e.ser=1;
  const tvaN=(C.tva||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase(),tvaV=/^[01]\d{9}$/.test(tvaN)?'BE'+tvaN:tvaN;
  if(C.pro){if(!C.so)e.so=1;if(!/^[A-Z]{2}[0-9A-Z]{8,12}$/.test(tvaV)||(tvaV.startsWith('BE')&&!/^BE[01]\d{9}$/.test(tvaV)))e.tva=1}
  C.err=e;if(Object.keys(e).length){rendre(true);toast('Quelques informations manquent');return}
  const b=$('#b-payer');if(b){b.disabled=true;b.textContent='Redirection vers le paiement…'}
  const lignes=S.panier.filter(l=>!l.lie).map(l=>({id:l.tel?l.pid:l.key,q:l.q,prot:!!(l.tel&&S.panier.some(x=>x.lie===l.key))}));
  try{
    const {data:{session}}=await sb.auth.getSession();
    const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+(session?session.access_token:SK)},
      body:JSON.stringify({action:'commande',lignes,livraison:C.livr,point_id:C.livr==='pt'&&C.pt?C.pt.id:undefined,cgv:true,consentement:!!C.ser||!!C.pro,type:C.pro?'entreprise':'particulier',societe:C.pro?C.so:undefined,tva:C.pro?tvaV:undefined,prenom,nom,email,telephone:tel,rue,cp,ville,creer_compte:!u&&C.creer,mdp:!u&&C.creer?C.pw:undefined})});
    const j=await r.json().catch(()=>({}));
    if(r.status===409){C.errCompte=true;rendre(true);return}
    if(!r.ok||!j.url)throw new Error(j.error||'Erreur technique, réessayez ou appelez-moi au +32 474 05 66 59.');
    ls.set('itsoluce-commande',JSON.stringify({id:j.id,k:j.jeton,creer:!u&&C.creer,email}));
    location.href=j.url;
  }catch(x){C.errSrv=x.message;rendre(true);if(CAT_OK)chargerCatalogue().then(()=>rendre(true))}
};

/* Retour de Mollie : état réel de la commande, relu sur le serveur. */
let M={};
function vMerci(id,k){
  if(!id||!k)return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>Commande introuvable</h1><div class="acts"><button class="btn" onclick="go('#/')">Retour à la boutique</button></div></div></div></main>`;
  if(M.id!==id){M={id,k,d:null,err:null,essais:0};lireMerci()}
  if(M.err)return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>Commande introuvable</h1><p>${esc(M.err)}</p><div class="acts"><button class="btn" onclick="go('#/')">Retour à la boutique</button></div></div></div></main>`;
  const c=M.d;
  if(!c)return chargement();
  if(c.statut==='cree')return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>Vérification du paiement…</h1><p>Commande ${esc(c.numero)}.<br>${M.essais>=10?'Le paiement n’est pas encore confirmé. Vous recevrez un e-mail dès qu’il le sera.':'Un instant, je vérifie votre paiement auprès de Mollie.'}</p>${M.essais>=10?`<div class="acts"><button class="btn g" onclick="M={};rendre()">Vérifier à nouveau</button></div>`:''}</div></div></main>`;
  if(c.statut==='echouee'||c.statut==='annulee')return nav('b')+`<main class="page"><div class="wr"><div class="merci"><h1>Le paiement n’a pas abouti</h1><p>Commande ${esc(c.numero)} : aucun montant n’a été débité.<br>Votre panier est intact : vous pouvez réessayer.</p><div class="acts"><button class="btn" onclick="go('#/commande')">Revenir à la commande</button><button class="btn g" onclick="go('#/')">Retour à la boutique</button></div></div></div></main>`;
  const m=c.livraison==='main',pend=(()=>{try{return JSON.parse(ls.get('itsoluce-commande')||'null')}catch(e){return null}})();
  return nav('b')+`<main class="page"><div class="wr"><div class="merci"><div class="ck">${I.check}</div><h1>${['payee','preparee'].includes(c.statut)?'Merci, c’est commandé':'Commande '+esc(c.numero)}</h1><p>Commande ${esc(c.numero)}${c.methode?' payée par '+esc(c.methode):' payée'} · ${eur(c.total)}.<br>La facture (PDF), les conditions de vente et votre lien de suivi partent par e-mail à ${esc(c.email)}.</p>
  ${!['payee','preparee'].includes(c.statut)?`<div class="alerte i" style="margin-top:14px;text-align:left">${I.info}<span>État actuel : ${esc(st(c.statut)[0])}${c.suivi?` · colis n° ${esc(c.suivi)}`:''}.</span></div>`:''}
  <div class="bloc"><b>Et maintenant ?</b><ol class="suite">${m?'<li>Je prépare votre smartphone et je le contrôle une dernière fois.</li><li>Je vous contacte par téléphone sous 24 heures pour convenir du rendez-vous.</li><li>Je vous l’apporte et je transfère vos données sur place.</li>':`<li>Je prépare votre commande et je la contrôle une dernière fois.</li><li>Elle est expédiée sous 2 à 3 jours ouvrables : vous recevez le numéro de suivi par e-mail.</li>${c.livraison==='pt'?`<li>Livraison au point relais bpost ${esc(c.point_nom||'')}.<br>bpost vous prévient dès que le colis vous attend.</li>`:'<li>Livraison via bpost à votre adresse.</li>'}`}</ol></div>
  ${pend&&pend.id===id&&pend.creer&&!S.user?`<div class="alerte ok" style="margin-top:14px;text-align:left">${I.ok}<span>Votre espace client est créé.<br>Connectez-vous avec ${esc(c.email)} et votre mot de passe pour suivre la commande.</span></div>`:''}
  <div class="acts">${S.user?`<button class="btn" onclick="go('#/compte/commandes/${esc(c.numero)}')">Suivre ma commande</button>`:`<a class="btn" href="suivi.html#${esc(M.id)}.${esc(M.k)}">Suivre ma commande</a>`}<button class="btn g" onclick="go('#/')">Continuer mes achats</button></div></div></div></main>`;
}
window.M=M;
async function lireMerci(){
  const id=M.id;
  try{
    const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+SK},body:JSON.stringify({action:'statut',id:M.id,k:M.k})});
    const j=await r.json().catch(()=>({}));
    if(M.id!==id)return;
    if(!r.ok){M.err=j.error||'Commande introuvable.';rendre(true);return}
    M.d=j;
    if(j.statut!=='cree'&&j.statut!=='echouee'&&j.statut!=='annulee'){
      // payée : le panier est vidé
      const pend=(()=>{try{return JSON.parse(ls.get('itsoluce-commande')||'null')}catch(e){return null}})();
      if(pend&&pend.id===id&&!pend.vide){S.panier=[];panierSauver();majNav();pend.vide=true;ls.set('itsoluce-commande',JSON.stringify(pend))}
    }
    rendre(true);
    if(j.statut==='cree'&&M.essais<10){M.essais++;setTimeout(()=>{if(M.id===id)lireMerci()},3000)}
  }catch(e){if(M.id===id){M.err='Connexion impossible. Réessayez.';rendre(true)}}
}

/* ═════════ Droit de rétractation (depuis l'espace client uniquement) ═════════ */
let RT={};
function vRetract(q){
  if(RT.ok){const d=RT.ok;return nav('')+`<main class="page"><div class="wr"><div class="merci"><div class="ck">${I.check}</div><h1>Rétractation enregistrée</h1><p>Nous avons bien reçu votre rétractation pour la commande ${esc(d.cmd)}, le ${esc(d.quand)}.<br>Un accusé de réception vient d’être envoyé à ${esc(d.em)}.</p>
   <div class="bloc"><b>Et maintenant ?</b><ol class="suite"><li>Renvoyez le produit dans les 14 jours, à IT Soluce, Chaussée d’Hondzocht 164, 1480 Tubize.<br>Les frais de renvoi sont à votre charge.</li><li>Pour un smartphone : réinitialisez-le et retirez votre compte iCloud, Google ou Samsung.</li><li>Vous êtes remboursé au plus tard 14 jours après votre rétractation, dès que le produit est reçu ou que vous prouvez son envoi.</li></ol></div>
   <div class="acts">${S.user?`<button class="btn" onclick="RT={};go('#/compte/commandes')">Mes commandes</button>`:''}<button class="btn g" onclick="RT={};go('#/')">Retour à la boutique</button></div></div></div></main>`+pied()}
  const u=S.user,e=RT.err||{};
  if(!u)return nav('')+`<main class="page"><div class="wr"><div class="retr"><h1>Droit de rétractation</h1><p class="lead">Vous avez 14 jours après la réception pour changer d’avis, sans justification.<br>Cette démarche se fait depuis votre espace client, sur la commande concernée.</p>
   <div class="bloc"><p style="font-size:14px;margin-bottom:14px">Votre espace client est créé automatiquement à chaque commande.<br>Le lien d’accès vous a été envoyé par e-mail avec la confirmation de commande.</p>
   <button class="btn" style="width:100%" onclick="go('#/connexion')">Me connecter à mon espace client</button>
   <button class="btn g" style="width:100%;margin-top:8px" onclick="go('#/oubli')">Recevoir un lien pour choisir mon mot de passe</button></div></div></div></main>`;
  if(RT.cmd===undefined){RT.cmd=(q.cmd||'').toUpperCase();RT.nm=u?(u.prenom+' '+u.nom).trim():'';RT.em=u?u.email:'';RT.tout=true}
  const mine=u&&S.d?(S.d.commandes||[]).filter(c=>['payee','preparee','expediee','rdv','livree'].includes(c.statut)):[];
  if(mine.length&&!mine.some(c=>c.numero===RT.cmd))RT.cmd=mine[0].numero;
  return nav('')+`<main class="page"><div class="wr"><div class="retr"><button class="ret" onclick="go('#/compte/commandes')">${I.left} Mes commandes</button><h1>Droit de rétractation</h1><p class="lead">Vous avez 14 jours après la réception pour changer d’avis, sans justification.<br>Remplissez ce formulaire, puis confirmez : vous recevez un accusé de réception par e-mail.</p>
   <div class="bloc"><div class="f"><label for="r-nm">Nom et prénom</label><input id="r-nm" value="${esc(RT.nm||'')}" class="${e.nm?'err':''}" autocomplete="name"></div>
   <div class="f"><label for="r-em">E-mail pour l’accusé de réception</label><input id="r-em" type="email" value="${esc(RT.em||'')}" class="${e.em?'err':''}" autocomplete="email">${e.em?'<span class="msg">Adresse e-mail invalide</span>':''}</div>
   <div class="f"><label for="r-cmd">Numéro de commande</label>${mine.length?`<select id="r-cmd">${mine.map(c=>{const l=(c.lignes||[]).filter(x=>x.type!=='inclus');return `<option value="${esc(c.numero)}" ${RT.cmd===c.numero?'selected':''}>${esc(c.numero)} · ${esc(l[0]?l[0].nom:'')}${l.length>1?' + '+(l.length-1):''}</option>`}).join('')}</select>`:`<input id="r-cmd" value="${esc(RT.cmd||'')}" class="${e.cmd?'err':''}" placeholder="BTQ-0000">${e.cmd?'<span class="msg">Aucune commande de votre espace ne peut faire l’objet d’une rétractation</span>':''}`}</div>
   <div class="f"><label>Rétractation pour</label><div class="radio-l"><label class="${RT.tout?'on':''}"><input type="radio" name="r-t" ${RT.tout?'checked':''} onchange="lireR();RT.tout=true;rendre(true)">Toute la commande</label><label class="${!RT.tout?'on':''}"><input type="radio" name="r-t" ${!RT.tout?'checked':''} onchange="lireR();RT.tout=false;rendre(true)">Certains articles</label></div>
   ${RT.tout?'':`<textarea id="r-art" rows="3" class="${e.art?'err':''}" placeholder="Quels articles ?">${esc(RT.art||'')}</textarea>${e.art?'<span class="msg">Précisez les articles concernés</span>':''}`}</div>
   ${RT.errSrv?`<div class="alerte w">${I.info}<span>${esc(RT.errSrv)}</span></div>`:''}
   <button class="btn" id="b-retr" style="width:100%;margin-top:6px" onclick="confRetract()">Confirmer la rétractation</button></div>
   <p style="font-size:13px;color:var(--t2)">Vous pouvez aussi utiliser le <a href="javascript:legal('retractation')">formulaire de rétractation</a> ou écrire à contact@itsoluce.be.</p></div></div></main>`;
}
function lireR(){['nm','em','cmd','art'].forEach(k=>{const el=document.getElementById('r-'+k);if(el)RT[k]=el.value.trim()})}
window.lireR=lireR;
window.confRetract=async function(){
  lireR();RT.errSrv='';const e={};if(!RT.nm)e.nm=1;if(!emailOk(RT.em))e.em=1;if(!/^BTQ-\d{4,}$/i.test(RT.cmd||''))e.cmd=1;if(!RT.tout&&!RT.art)e.art=1;
  RT.err=e;if(Object.keys(e).length){rendre(true);toast('Quelques informations manquent');return}
  const b=$('#b-retr');if(b){b.disabled=true;b.textContent='Envoi…'}
  try{
    const {data:{session}}=await sb.auth.getSession();
    const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+(session?session.access_token:SK)},body:JSON.stringify({action:'retractation',nom:RT.nm,email:RT.em,numero:RT.cmd.toUpperCase(),tout:RT.tout,articles:RT.art||''})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(j.error||'Erreur technique. Écrivez-moi à contact@itsoluce.be.');
    RT.ok={cmd:j.numero,em:RT.em,quand:j.quand};window.scrollTo(0,0);if(S.user)chargerEspace();rendre();
  }catch(x){RT.errSrv=x.message;rendre(true)}
};

/* ═════════ ESPACE CLIENT : accès ═════════ */
let L={};
function authCadre(form){
  return nav('')+`<main class="auth"><section class="auth-v"><div><h2>Votre espace IT Soluce</h2><ul>
   <li>${I.bag}<span>Vos commandes de la boutique et leur suivi</span></li><li>${I.star}<span>Votre Pack Sérénité : ce qu’il vous reste, en un coup d’œil</span></li><li>${I.tool}<span>Vos réparations en cours et passées</span></li><li>${I.doc}<span>Toutes vos factures et vos garanties</span></li></ul></div>
   <small>IT Soluce · Tubize</small></section>
  <section class="auth-f"><div class="af">${form}</div></section></main>`;
}
const msgL=()=>L.msg?`<div class="alerte ${L.msg[0]}">${L.msg[0]==='ok'?I.ok:I.info}<span>${L.msg[1]}</span></div>`:'';
function vConnexion(q){
  const e=L.err||{};
  return authCadre(`<h1>Connexion</h1><p>Accédez à vos commandes, votre pack et vos factures.</p>
   ${msgL()}
   <form onsubmit="event.preventDefault();connecter('${esc(q&&q.retour||'')}')" novalidate>
   <div class="f"><label for="l-em">E-mail</label><input id="l-em" type="email" autocomplete="email" value="${esc(L.em||'')}" class="${e.em?'err':''}">${e.em?'<span class="msg">Adresse e-mail invalide</span>':''}</div>
   <div class="f"><label for="l-pw">Mot de passe</label><div class="mdp"><input id="l-pw" type="password" autocomplete="current-password" class="${e.pw?'err':''}"><button type="button" onclick="voirMdp(this)">Afficher</button></div>${e.pw?`<span class="msg">${e.pw}</span>`:''}</div>
   <div class="lien-l"><label><input type="checkbox" id="l-rc" ${ls.get(GARDE)==='0'?'':'checked'}> Rester connecté</label><a href="#/oubli">Mot de passe oublié ?</a></div>
   <button class="btn" type="submit" id="b-con">Se connecter</button></form>
   <div class="bas-l">Pas encore de compte ? <a href="#/inscription${q&&q.retour?'?retour='+esc(q.retour):''}">Créer mon espace</a></div>`);
}
window.voirMdp=function(b){const i=b.previousElementSibling;i.type=i.type==='password'?'text':'password';b.textContent=i.type==='password'?'Afficher':'Masquer'};
async function appel(action,corps){
  const {data:{session}}=await sb.auth.getSession();
  const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+(session?session.access_token:SK)},body:JSON.stringify(Object.assign({action},corps))});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||'Erreur technique, réessayez.');
  return j;
}
window.connecter=async function(r){
  const em=$('#l-em').value.trim().toLowerCase(),pw=$('#l-pw').value;L.em=em;L.err={};L.msg=null;
  if(!emailOk(em))L.err.em=1;
  if(!pw)L.err.pw='Saisissez votre mot de passe';
  if(Object.keys(L.err).length){rendre(true);return}
  ls.set(GARDE,$('#l-rc')&&$('#l-rc').checked?'1':'0');
  const b=$('#b-con');b.disabled=true;
  const {error}=await sb.auth.signInWithPassword({email:em,password:pw});
  if(error){
    if(/confirm/i.test(error.message))L.msg=['i','Votre adresse n’est pas encore confirmée : ouvrez le lien reçu à l’inscription, ou choisissez un mot de passe avec « Mot de passe oublié ? ».'];
    else L.err.pw='E-mail ou mot de passe incorrect.';
    rendre(true);return;
  }
  await apresConnexion();L={};toast('Bonjour '+(S.user&&S.user.prenom||''));
  go(r==='commande'?'#/commande':'#/compte');
};
window.lienMagique=async function(){
  const em=$('#l-em').value.trim().toLowerCase();L.em=em;
  if(!emailOk(em)){L.err={em:1};rendre(true);return}
  L.err={};const b=$('#b-lien');b.disabled=true;
  try{await appel('lien',{email:em});L.msg=['ok',`Si un espace ou un dossier client existe pour ${esc(em)}, un lien de connexion vient d’être envoyé.<br>Il est valable 1 heure. Pensez à regarder dans les indésirables.`]}
  catch(x){L.msg=['i',esc(x.message)]}
  rendre(true);
};
function vInscription(q){
  const e=L.err||{};
  if(L.fait)return authCadre(`<h1>Vérifiez vos e-mails</h1><p>Un lien de confirmation vient d’être envoyé à <b>${esc(L.fait)}</b>.<br>Ouvrez-le pour activer votre espace : vous serez connecté directement.</p>
    <div class="alerte i">${I.info}<span>Rien reçu après 5 minutes ? Regardez dans les indésirables.<br>Si un espace existe déjà avec cette adresse, vous recevez à la place un lien pour choisir votre mot de passe.</span></div>
    <button class="btn g" style="width:100%" onclick="L={};go('#/connexion')">Retour à la connexion</button>`);
  return authCadre(`<h1>Créer mon espace</h1><p>Gratuit. Une seule adresse e-mail pour la boutique, les réparations et le pack.</p>
   <form onsubmit="event.preventDefault();inscrire('${esc(q&&q.retour||'')}')" novalidate>
   <div class="fg"><div class="f"><label for="i-pr">Prénom</label><input id="i-pr" value="${esc(L.pr||'')}" class="${e.pr?'err':''}" autocomplete="given-name"></div><div class="f"><label for="i-nm">Nom</label><input id="i-nm" value="${esc(L.nm||'')}" class="${e.nm?'err':''}" autocomplete="family-name"></div></div>
   <div class="f" style="margin-top:12px"><label for="i-em">E-mail</label><input id="i-em" type="email" value="${esc(L.em||'')}" class="${e.em?'err':''}" autocomplete="email">${e.em?`<span class="msg">${e.em}</span>`:'<span class="aide">Déjà client à l’atelier ? Utilisez la même adresse : vos réparations et votre pack apparaîtront tout seuls.</span>'}</div>
   <div class="f"><label for="i-tl">Téléphone <span style="color:var(--t3)">(facultatif)</span></label><input id="i-tl" type="tel" value="${esc(L.tl||'')}" autocomplete="tel"></div>
   <div class="f"><label for="i-pw">Mot de passe</label><div class="mdp"><input id="i-pw" type="password" autocomplete="new-password" oninput="force(this.value,'fi')" class="${e.pw?'err':''}"><button type="button" onclick="voirMdp(this)">Afficher</button></div><div class="force" id="fi">${'<i></i>'.repeat(4)}</div><ul class="regles" id="ri"><li>8 caractères minimum</li><li>Une minuscule et une majuscule</li><li>Un chiffre</li><li>Un symbole (! ? - _ …)</li></ul></div>
   <label class="coche"><input type="checkbox" id="i-cg" ${L.cg?'checked':''} onchange="L.cg=this.checked;const m=this.closest('label').nextElementSibling;if(this.checked&&m&&m.querySelector('.msg'))m.remove()"><span>J’accepte les <a href="javascript:legal('utilisation')">conditions d’utilisation de l’espace client</a>.<br>J’ai lu la <a href="javascript:legal('confidentialite')">politique de confidentialité</a>.</span></label>${e.cg?'<div class="f"><span class="msg">Obligatoire pour créer le compte</span></div>':''}
   
   ${L.errSrv?`<div class="alerte w" style="margin-top:12px">${I.info}<span>${esc(L.errSrv)}</span></div>`:''}
   <button class="btn" type="submit" id="b-ins" style="margin-top:16px">Créer mon espace</button></form>
   <div class="bas-l">Déjà un compte ? <a href="#/connexion">Se connecter</a></div>`);
}
// Même règle que la politique de mots de passe du projet Supabase.
const SYMB=/[!@#$%^&*()_+\-=\[\]{};'\\:"|<>?,./`~]/;
const mdpOk=v=>!!v&&v.length>=8&&v.length<=72&&/[a-z]/.test(v)&&/[A-Z]/.test(v)&&/\d/.test(v)&&SYMB.test(v);
window.force=function(v,id){
  const r=[v.length>=8,/[a-z]/.test(v)&&/[A-Z]/.test(v),/\d/.test(v),SYMB.test(v)];
  const n=r.filter(Boolean).length,coul=['var(--d)','var(--w)','#d4a20b','var(--ok)'];
  const f=document.getElementById(id);if(f)[...f.children].forEach((i,k)=>i.style.background=k<n?coul[n-1]:'');
  const ul=document.getElementById('ri');if(ul)[...ul.children].forEach((li,k)=>li.classList.toggle('ok',r[k]));
};
window.inscrire=async function(r){
  const v=k=>$('#i-'+k).value.trim();L.pr=v('pr');L.nm=v('nm');L.em=v('em').toLowerCase();L.tl=v('tl');L.cg=$('#i-cg').checked;L.nv=false;L.errSrv='';const pw=$('#i-pw').value;const e={};
  if(!L.pr)e.pr=1;if(!L.nm)e.nm=1;
  if(!emailOk(L.em))e.em='Adresse e-mail invalide';
  if(!mdpOk(pw))e.pw=1;if(!L.cg)e.cg=1;
  L.err=e;if(Object.keys(e).length){rendre(true);if(e.pw)toast('Mot de passe : 8 caractères minimum, avec minuscule, majuscule, chiffre et symbole');return}
  const b=$('#b-ins');b.disabled=true;
  try{await appel('inscription',{prenom:L.pr,nom:L.nm,email:L.em,telephone:L.tl,mdp:pw,conditions:true,nouveautes:L.nv});L={fait:L.em};rendre()}
  catch(x){L.errSrv=x.message;rendre(true)}
};
function vOubli(){
  const e=L.err||{};
  if(L.envoye)return authCadre(`<h1>Vérifiez vos e-mails</h1><p>Si un compte existe pour <b>${esc(L.em)}</b>, un lien pour choisir un nouveau mot de passe vient d’être envoyé. Il est valable 1 heure.</p>
    <div class="alerte i">${I.info}<span>Rien reçu après 5 minutes ? Regardez dans les indésirables, puis <a href="javascript:L.envoye=false;rendre(true)">renvoyez le lien</a>.</span></div>
    <button class="btn g" style="width:100%" onclick="L={};go('#/connexion')">Retour à la connexion</button>`);
  return authCadre(`<h1>Mot de passe oublié</h1><p>Indiquez votre e-mail : vous recevrez un lien pour en choisir un nouveau.</p>
   ${msgL()}
   <form onsubmit="event.preventDefault();oubli()" novalidate><div class="f"><label for="o-em">E-mail</label><input id="o-em" type="email" value="${esc(L.em||'')}" class="${e.em?'err':''}" autocomplete="email">${e.em?'<span class="msg">Adresse e-mail invalide</span>':''}</div>
   <button class="btn" type="submit" id="b-oub">Envoyer le lien</button></form><div class="bas-l"><a href="#/connexion">Retour à la connexion</a></div>`);
}
window.oubli=async function(){
  L.em=$('#o-em').value.trim().toLowerCase();L.err={};L.msg=null;if(!emailOk(L.em)){L.err.em=1;rendre(true);return}
  $('#b-oub').disabled=true;
  try{await appel('mdp_oubli',{email:L.em});L.envoye=true}catch(x){L.msg=['i',esc(x.message)]}
  rendre(true);
};
function vNouveau(){
  if(!S.user)return authCadre(`<h1>Lien expiré</h1><p>Ce lien a expiré ou a déjà été utilisé.</p><button class="btn" style="width:100%" onclick="L={};go('#/oubli')">Recevoir un nouveau lien</button>`);
  const e=L.err||{};
  return authCadre(`${L.bienvenue?`<h1>Choisissez votre mot de passe</h1><p>Bienvenue dans votre espace IT Soluce.<br>Choisissez un mot de passe pour ${esc(S.user.email)} : il vous servira pour vos prochaines connexions.</p>`:`<h1>Nouveau mot de passe</h1><p>Pour ${esc(S.user.email)}.</p>`}
   <form onsubmit="event.preventDefault();nouveauMdp()" novalidate>
   <div class="f"><label for="n-p1">Nouveau mot de passe</label><div class="mdp"><input id="n-p1" type="password" autocomplete="new-password" oninput="force(this.value,'fn')" class="${e.p1?'err':''}"><button type="button" onclick="voirMdp(this)">Afficher</button></div><div class="force" id="fn">${'<i></i>'.repeat(4)}</div><ul class="regles" id="ri"><li>8 caractères minimum</li><li>Une minuscule et une majuscule</li><li>Un chiffre</li><li>Un symbole (! ? - _ …)</li></ul></div>
   <div class="f"><label for="n-p2">Confirmer</label><input id="n-p2" type="password" autocomplete="new-password" class="${e.p2?'err':''}">${e.p2?'<span class="msg">Les deux mots de passe sont différents</span>':''}</div>
   ${L.errSrv?`<div class="alerte w">${I.info}<span>${esc(L.errSrv)}</span></div>`:''}
   <button class="btn" type="submit" id="b-nmdp">Enregistrer et me connecter</button></form>`);
}
window.nouveauMdp=async function(){
  const a=$('#n-p1').value,b=$('#n-p2').value;L.err={};L.errSrv='';if(!mdpOk(a))L.err.p1=1;else if(a!==b)L.err.p2=1;
  if(Object.keys(L.err).length){rendre(true);if(L.err.p1)toast('8 caractères minimum, avec minuscule, majuscule, chiffre et symbole');return}
  $('#b-nmdp').disabled=true;
  const {error}=await sb.auth.updateUser({password:a});
  if(error){L.errSrv=/different|same/i.test(error.message)?'Choisissez un mot de passe différent de l’ancien.':'Impossible d’enregistrer ce mot de passe. Réessayez.';rendre(true);return}
  L={};toast('Mot de passe enregistré · vous êtes connecté');go('#/compte');
};
window.deco=async function(retour){await sb.auth.signOut();S.user=null;S.d=null;toast('Vous êtes déconnecté');go(typeof retour==='string'?retour:'#/connexion')};

/* ═════════ Données du compte ═════════ */
function userDe(u){
  const m=u.user_metadata||{},c=S.d&&S.d.client;
  const [p0,...n0]=String(c&&c.nom||'').trim().split(/\s+/);
  let adresses=Array.isArray(m.adresses)?m.adresses:[];
  if(!adresses.length&&c&&c.adresse)adresses=[{lib:'Domicile',adr:c.adresse,defaut:true,client:true}];
  return {id:u.id,email:String(u.email||'').toLowerCase(),prenom:m.prenom||p0||'',nom:m.nom||n0.join(' ')||'',tel:m.telephone||(c&&c.telephone)||'',adresses,meta:m};
}
async function chargerEspace(){
  const {data,error}=await sb.rpc('espace_donnees');
  if(!error)S.d=data||null;
  const {data:{user}}=await sb.auth.getUser();
  if(user)S.user=userDe(user);
}
async function apresConnexion(){
  await chargerEspace();
  if(CAT_OK)fusionPanierCompte();
}

/* ═════════ ESPACE CLIENT : tableau de bord ═════════ */
const ONG=[['apercu','Aperçu','home'],['commandes','Commandes','bag'],['pack','Pack Sérénité','star'],['reparations','Réparations','tool'],['factures','Factures','doc'],['demandes','Demandes','chat'],['adresses','Adresses','pin'],['profil','Profil et sécurité','user']];
const REP={attente_reception:['En attente de réception','w'],recu:['Reçu à l’atelier','b'],attente:['En attente','w'],encours:['En cours','b'],pret:['Prêt','ok'],rendu:['Rendu','ok'],non_reparable:['Non réparable','g'],annule:['Annulé','g']};
const TYPES={domicile:'À domicile',travail:'Sur le lieu de travail',depot:"Dépôt à l'atelier",non_utilisee:'Intervention du mois non utilisée'};
const ANCIENNES=['3m','6m','12m'];
const remiseTxt=p=>ANCIENNES.includes(p.formule)?'Pièces −10 %':(p.formule==='mobile'?'−20 %':'−20 % au-delà');
const ajMois=(d,k)=>{const [y,m,j]=d.split('-').map(Number);const fin=new Date(Date.UTC(y,m-1+k+1,0)).getUTCDate();return new Date(Date.UTC(y,m-1+k,Math.min(j,fin))).toISOString().slice(0,10)};
const lendemain=d=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+1);return x.toISOString().slice(0,10)};
const mesCmds=()=>S.d&&S.d.commandes?S.d.commandes:[];
const articles=c=>(c.lignes||[]).filter(l=>l.type!=='inclus');
const nbAutres=c=>articles(c).length-1;
/* lignes affichées : câble « inclus » sous chaque smartphone */
const lignesAff=c=>(c.lignes||[]);
function suivi(c){
  const re=c.livraison==='main';
  if(c.livraison==='place')return `<div class="suivi"><div class="f">Payée<small>${c.paye_le?dCourt(jourDe(c.paye_le)):''}</small></div><div class="c f">Remise sur place<small>${c.livree_le?dCourt(jourDe(c.livree_le)):''}</small></div></div>`;
  const et=re?[['Payée',c.paye_le],['Préparée',null],['Rendez-vous',null],['Remise',c.livree_le]]:[['Payée',c.paye_le],['Préparée',null],['Expédiée',c.expediee_le],['Livrée',c.livree_le]];
  const pos={payee:0,preparee:1,expediee:2,rdv:2,livree:3,retract:3,remboursee:3}[c.statut]??0;
  return `<div class="suivi">${et.map((x,i)=>`<div class="${i<pos?'f':i===pos?'c f':''}">${x[0]}<small>${x[1]&&i<=pos?dCourt(jourDe(x[1])):''}</small></div>`).join('')}</div>`;
}
const lienSuivi=n=>`https://track.bpost.cloud/btr/web/#/search?itemCode=${encodeURIComponent(n)}&lang=fr`;
function packCarte(p,d){
  if(!p)return `<div class="cd" style="--dl:${d}s"><div class="cd-t"><b>Pack Sérénité</b></div><p style="font-size:14px;color:var(--t2)">Vous n’avez pas encore de pack. À partir de 69 € par an : protections d’écran, transfert de données et −20 % sur les réparations.</p><a class="btn s o" style="margin-top:12px" href="pack.html">Découvrir les packs</a></div>`;
  const e=p.etat||{},hRest=Math.max(0,(p.hydrogels_total||0)-(e.hydrogels_utilises||0));
  let s1;
  if(e.par_mois)s1=`<div><small>Intervention du mois</small><b>${e.mois_utilisee?'Utilisée':'Disponible'}</b></div>`;
  else if(p.formule==='mobile')s1=`<div><small>Transfert offert</small><b>${e.restantes>0?'Disponible':'Utilisé'}</b></div>`;
  else s1=`<div><small>Interventions</small><b>${e.restantes??0} <em>sur ${p.interventions_total}</em></b></div>`;
  let frise='';
  if(e.par_mois&&p.date_debut&&p.date_fin){
    const auj=new Date().toISOString().slice(0,10),cases=[];let cur=0;
    for(let k=0;k<24;k++){const deb=ajMois(p.date_debut,k);if(deb>=p.date_fin)break;const fin=ajMois(p.date_debut,k+1);
      const u=(p.journal||[]).some(j=>j.decompte&&j.date>=deb&&j.date<fin),c=auj>=deb&&auj<fin;if(c)cur=k+1;
      cases.push(`<li class="${u?'u':c?'c':'p'}"></li>`)}
    frise=`<div class="pk-m"><small>${cur?'Mois '+cur+' sur '+cases.length:'Vos '+cases.length+' mois'}</small><ol>${cases.join('')}</ol></div>`;
  }
  return `<div class="pk" style="--dl:${d}s"><div class="pk-t"><b>${esc(p.nom)}</b><span>Actif jusqu’au ${dFr(p.date_fin)}</span></div>
     <div class="pk-s">${s1}<div><small>Protections d’écran</small><b>${p.hydrogels_total?`${hRest} <em>sur ${p.hydrogels_total}</em>`:'—'}</b></div><div><small>Main-d’œuvre</small><b>${remiseTxt(p)}</b></div></div>
     ${frise}
     <div class="acts"><button onclick="go('#/compte/pack');setTimeout(ouvrirDemande,50)">Demander une intervention</button><button class="t" onclick="go('#/compte/pack')">Détail du pack</button></div></div>`;
}
/* garantie boutique : 1 an sur le reconditionné, 2 ans sur le neuf, à partir de la remise du produit */
function garantieCmd(k,pu){
  const dep=k.livree_le?jourDe(k.livree_le):null;
  const ne=articles(k).some(l=>!(l.tel&&l.etat==='reco'));
  if(!dep)return (pu?'1 an sur le smartphone reconditionné':'')+(pu&&ne?' · ':'')+(ne?'2 ans sur les produits neufs':'')+'<br>À partir de la réception';
  const t=[];if(pu)t.push('Smartphone reconditionné : jusqu’au '+dFr(ajMois(dep,12)));if(ne)t.push((pu?'Produits neufs':'Jusqu’au')+(pu?' : jusqu’au ':' ')+dFr(ajMois(dep,24)));
  return t.join('<br>');
}
/* rétractation possible : commande payée, pas encore reçue ou reçue depuis 14 jours au plus */
const annulable=k=>['payee','preparee','rdv'].includes(k.statut)&&k.livraison!=='place';
window.annulerCmd=async function(num,btn){
  if(!confirm(`Annuler la commande ${num} ?\nVous êtes remboursé intégralement et automatiquement, sur le moyen de paiement utilisé.`))return
  btn.disabled=true
  try{
    const {data:{session}}=await sb.auth.getSession();
    const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+(session?session.access_token:SK)},body:JSON.stringify({action:'annulation',numero:num})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(j.error||'Erreur technique. Écrivez-moi à contact@itsoluce.be.');
    toast(`Commande annulée · remboursement de ${eur(j.montant)} lancé`);if(S.user)await chargerEspace();rendre();
  }catch(x){btn.disabled=false;toast(x.message)}
};
const retractable=k=>['payee','preparee','expediee','rdv'].includes(k.statut)||(k.statut==='livree'&&(!k.livree_le||(Date.now()-new Date(k.livree_le).getTime())<=15*864e5));
const packActif=()=>S.d&&(S.d.packs||[]).find(p=>p.statut==='actif'&&!(p.etat&&p.etat.expire));
function vCompte(tab,sub,q){
  q=q||{};
  if(!S.user)return vConnexion({});
  const u=S.user,d=S.d||{},mc=mesCmds(),enCours=mc.filter(c=>['payee','preparee','expediee','rdv'].includes(c.statut)),pk=packActif();
  const fs=(d.factures||[]),dOuv=(d.demandes||[]).filter(x=>x.statut!=='traitee').length;
  const menu=`<aside class="menu"><div class="qui"><div class="av">${esc((u.prenom||u.email||'?')[0].toUpperCase())}${esc((u.nom||' ')[0])}</div><div><b>${esc((u.prenom+' '+u.nom).trim()||u.email)}</b><small>${esc(u.email)}</small></div></div>
   <nav>${ONG.map(o=>`<a href="#/compte/${o[0]}" class="${tab===o[0]?'on':''}">${I[o[2]]}${o[1]}${o[0]==='commandes'&&enCours.length?`<em>${enCours.length}</em>`:''}${o[0]==='demandes'&&dOuv?`<em>${dOuv}</em>`:''}</a>`).join('')}<hr><a class="pan" href="javascript:ouvrirPanier()">${I.cart}Panier${nbPanier()?`<em>${nbPanier()}</em>`:''}</a><a href="javascript:deco()" class="dec">${I.out}Se déconnecter</a></nav></aside>`;
  let c='';
  const ligneFac=f=>`<li><button class="ligne" onclick="voirFacture(${Number(f.id)})"><div class="ic g">${I.doc}</div><div class="c"><b>${f.type==='note_credit'?'Note de crédit':'Facture'} ${esc(f.numero)}</b><small>${dFr(f.date)}${f.notes&&/commande BTQ/.test(f.notes)?' · boutique':''}</small></div><span class="m">${eur(f.total)}</span><span class="chev">${I.chev}</span></button></li>`;
  const ligneRep=(r,avecLien)=>`<li><div class="ic${['rendu','non_reparable','annule'].includes(r.statut)?' g':''}">${I.tool}</div><div class="c"><b>${esc([r.appareil,r.modele].filter(Boolean).join(' '))}${r.panne?' · '+esc(String(r.panne).slice(0,60)):''}</b><small>${esc(r.numero||'')} · ${r.statut==='rendu'&&r.date_fin?'rendu le '+dFr(r.date_fin):'déposé le '+dFr(r.date)}${r.garantie_fin?` · <span class="${r.sous_garantie?'gar':''}">${r.sous_garantie?'garantie jusqu’au ':'garantie terminée le '}${dFr(r.garantie_fin)}</span>`:''}${avecLien&&r.numero?` · <a href="#/compte/demandes?rep=${encodeURIComponent(r.numero)}">Signaler un problème</a>`:''}</small></div><span class="pill ${(REP[r.statut]||['',''])[1]}">${esc((REP[r.statut]||[r.statut])[0])}</span></li>`;
  if(tab==='apercu'){
    const ec=enCours[0],reps=(d.reparations||[]);
    c=`<h1>Bonjour ${esc(u.prenom||'')}</h1><p class="lead">${ec?'Une commande est en cours.':'Tout est à jour.'}${pk?' Votre pack est actif.':''}</p>
    <div class="ec-g">
     ${ec?`<div class="cd p" style="--dl:0s"><div class="cd-t"><b>Commande ${esc(ec.numero)}</b><span class="pill ${st(ec.statut)[1]}">${st(ec.statut)[0]}</span></div>
      <div class="cmd-l"><div class="im">${visuL(articles(ec)[0]||{})}</div><div><b>${esc((articles(ec)[0]||{}).nom||'')}${nbAutres(ec)>0?' + '+nbAutres(ec)+' article'+(nbAutres(ec)>1?'s':''):''}</b><small>${eur(ec.total)} · ${modeCourt(ec.livraison)}</small></div></div>
      ${suivi(ec)}${ec.suivi?`<div class="trk"><span>Colis n° <b>${esc(ec.suivi)}</b></span><a href="${lienSuivi(ec.suivi)}" target="_blank" rel="noopener">Suivre le colis</a></div>`:''}
      <div style="margin-top:12px"><button class="btn s g" onclick="go('#/compte/commandes/${esc(ec.numero)}')">Voir le détail</button></div></div>`:''}
     ${packCarte(pk,.06)}
     <div class="cd" style="--dl:.12s"><div class="cd-t"><b>Réparations</b><a href="#/compte/reparations">Tout voir</a></div>${reps.length?`<ul class="lst">${reps.slice(0,2).map(r=>ligneRep(r)).join('')}</ul>`:'<p style="font-size:14px;color:var(--t2)">Aucune réparation pour l’instant.</p>'}</div>
     <div class="cd" style="--dl:.18s"><div class="cd-t"><b>Dernières factures</b><a href="#/compte/factures">Tout voir</a></div>${fs.length?`<ul class="lst">${fs.slice(0,3).map(ligneFac).join('')}</ul>`:'<p style="font-size:14px;color:var(--t2)">Aucune facture.</p>'}</div>
    </div>`;
  }else if(tab==='commandes'&&sub){
    const k=mc.find(x=>x.numero===sub);
    if(!k)c=`<button class="ret" onclick="go('#/compte/commandes')">${I.left} Mes commandes</button><h1>Commande introuvable</h1>`;
    else{const re=k.livraison==='main',pu=articles(k).some(l=>l.tel&&l.etat==='reco');
    c=`<button class="ret" onclick="go('#/compte/commandes')">${I.left} Mes commandes</button>
     <div class="det-h"><div><h1>Commande ${esc(k.numero)}</h1><p class="lead">Passée le ${dFr(jourDe(k.date))} · ${eur(k.total)}</p></div><span class="pill ${st(k.statut)[1]}">${st(k.statut)[0]}</span></div>
     <div class="ec-g"><div class="cd p">${suivi(k)}${k.suivi?`<div class="trk"><span>Colis n° <b>${esc(k.suivi)}</b></span><a href="${lienSuivi(k.suivi)}" target="_blank" rel="noopener">Suivre le colis</a></div>`:''}${re&&k.statut==='rdv'?`<div class="alerte ok" style="margin:14px 0 0">${I.ok}<span>Rendez-vous fixé : je vous apporte le smartphone et je transfère vos données sur place.</span></div>`:''}</div>
     <div class="cd p"><div class="cd-t"><b>Articles</b></div>${lignesAff(k).map(l=>`<div class="li" style="border-color:var(--ln3)"><div class="im">${visuL(l)}</div><div class="c"><b>${esc(l.nom)}${l.q>1?' × '+l.q:''}</b><small>${esc(l.detail||'')}</small></div>${l.type==='inclus'?'<span class="inclus">Inclus</span>':`<span class="pr" style="font-weight:600;font-size:14px">${eur(l.prix*l.q)}</span>`}</div>`).join('')}
      ${k.livraison==='place'?'':`<div class="tot" style="margin-top:12px"><span>${re?'Remise en main propre et transfert':k.livraison==='pt'?'Point relais bpost':'Livraison via bpost'}</span><span>${eur(k.port)}</span></div>`}<div class="tot g" style="margin-bottom:0"><span>Total payé</span><span>${eur(k.total)}</span></div></div>
     ${k.livraison==='place'?`<div class="cd"><div class="cd-t"><b>Achat sur place</b></div><p style="font-size:14px">Remis en main propre et payé sur place le ${dFr(jourDe(k.paye_le||k.date))}.</p></div>`:''}<div class="cd" ${k.livraison==='place'?'hidden':''}><div class="cd-t"><b>${re?'Rendez-vous':'Livraison'}</b></div><p style="font-size:14px">${esc(k.adresse)}${re?'<br><span style="color:var(--t2)">Remise du smartphone et transfert de vos données sur place.</span>':''}</p></div>
     <div class="cd"><div class="cd-t"><b>Documents et aide</b></div><ul class="lst">${k.facture_id?`<li><button class="ligne" onclick="voirFacture(${Number(k.facture_id)})"><div class="ic g">${I.doc}</div><div class="c"><b>Facture</b><small>Télécharger le PDF</small></div><span class="chev">${I.chev}</span></button></li>`:''}
      <li><button class="ligne" onclick="go('#/compte/demandes?cmd=${esc(k.numero)}')"><div class="ic g">${I.chat}</div><div class="c"><b>Signaler un problème</b><small>Sur un appareil reçu, ou pour demander une réparation</small></div><span class="chev">${I.chev}</span></button></li>
      ${annulable(k)?`<li><button class="ligne" onclick="annulerCmd('${esc(k.numero)}',this)"><div class="ic g">${I.x}</div><div class="c"><b>Annuler ma commande</b><small>Possible tant que le colis n’est pas parti · remboursement automatique</small></div><span class="chev">${I.chev}</span></button></li>`:''}
      ${retractable(k)&&!annulable(k)?`<li><button class="ligne" onclick="go('#/retractation?cmd=${esc(k.numero)}')"><div class="ic g">${I.back}</div><div class="c"><b>Droit de rétractation</b><small>14 jours après la réception</small></div><span class="chev">${I.chev}</span></button></li>`:''}
      <li><div class="ligne"><div class="ic g">${I.shield}</div><div class="c"><b>Garantie</b><small>${garantieCmd(k,pu)}</small></div></div></li></ul></div></div>`;}
  }else if(tab==='commandes'){
    c=`<h1>Commandes</h1><p class="lead">${mc.length} commande${mc.length>1?'s':''} sur la boutique.</p><div class="cd" style="margin-top:20px">${mc.length?`<table class="tbl-c"><thead><tr><th>Commande</th><th class="hm">Date</th><th>Articles</th><th>Statut</th><th class="r">Total</th></tr></thead><tbody>
     ${mc.map(k=>`<tr class="cl" onclick="go('#/compte/commandes/${esc(k.numero)}')"><td><b>${esc(k.numero)}</b></td><td class="hm">${dCourt(jourDe(k.date))}</td><td>${esc((articles(k)[0]||{}).nom||'')}${nbAutres(k)>0?' +'+nbAutres(k):''}</td><td><span class="pill ${st(k.statut)[1]}">${st(k.statut)[0]}</span></td><td class="r"><b>${eur(k.total)}</b></td></tr>`).join('')}</tbody></table>`:`<p style="color:var(--t2);font-size:14px">Pas encore de commande. <a href="boutique.html#/">Voir la boutique</a></p>`}</div>`;
  }else if(tab==='pack'){
    const packs=d.packs||[],journal=packs.flatMap(p=>(p.journal||[]).map(j=>Object.assign({},j,{pack:p.nom}))).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    c=`<h1>Pack Sérénité</h1><p class="lead">${pk?'Votre formule et ce qu’il vous reste.':'Vous n’avez pas de pack actif.'}</p><div class="ec-g"><div style="grid-column:1/-1">${packCarte(pk,0)}</div>
     ${pk?`<div style="grid-column:1/-1" id="demande"></div>`:''}
     ${journal.length?`<div class="cd p"><div class="cd-t"><b>Historique du pack</b></div><ul class="lst">${journal.map(j=>`<li><div class="ic">${I[j.type]||I.star}</div><div class="c"><b>${j.hydrogels&&!j.decompte&&/^protection d.[ée]cran pos[ée]e/i.test(j.description||'')?'Protection d’écran':esc(TYPES[j.type]||'Intervention')}</b><small>${esc(j.description||'')} · ${dFr(j.date)}${packs.length>1?' · '+esc(j.pack):''}</small></div></li>`).join('')}</ul></div>`:''}
     ${packs.length?`<div class="cd p"><div class="cd-t"><b>Mes packs</b></div><ul class="lst">${packs.map(p=>{const s=p.statut==='retracte'?['Rétracté','g']:p.statut==='annule'?['Annulé','g']:p.etat&&p.etat.expire?['Terminé','g']:['En cours','ok'];return `<li><div class="ic">${I.star}</div><div class="c"><b>${esc(p.nom)}</b><small>${p.date_debut?`Du ${dFr(p.date_debut)} au ${dFr(p.date_fin)}`:''}</small></div><span class="pill ${s[1]}">${s[0]}</span></li>`}).join('')}</ul></div>`:''}</div>`;
  }else if(tab==='reparations'){
    const reps=d.reparations||[];
    c=`<h1>Réparations</h1><p class="lead">Les réparations faites à l’atelier, liées à votre e-mail.<br>Garantie de 3 mois sur chaque réparation, à partir du jour où l’appareil vous est rendu.</p><div class="cd" style="margin-top:20px">${reps.length?`<ul class="lst">${reps.map(r=>ligneRep(r,true)).join('')}</ul>`:'<p style="color:var(--t2);font-size:14px">Aucune réparation liée à cette adresse e-mail.</p>'}</div>`;
  }else if(tab==='factures'){
    c=`<h1>Factures</h1><p class="lead">Boutique, réparations et pack, au même endroit.</p><div class="cd" style="margin-top:20px">${fs.length?`<ul class="lst">${fs.map(ligneFac).join('')}</ul>`:'<p style="color:var(--t2);font-size:14px">Aucune facture.</p>'}</div>`;
  }else if(tab==='demandes'){
    const ds=d.demandes||[];
    if(DM.ouvert===undefined)DM.ouvert=!ds.length||!!(q.cmd||q.rep);
    if(q.cmd&&DM.lie===undefined)DM.lie='c:'+q.cmd;
    if(q.rep&&DM.lie===undefined)DM.lie='r:'+q.rep;
    c=`<h1>Demandes</h1><p class="lead">Un problème sur un appareil reçu ou réparé, une demande de réparation, une question.<br>Je vous réponds par e-mail, et la réponse s’affiche aussi ici.</p>
     <div class="ec-g">${DM.ouvert?formDemande():`<div style="grid-column:1/-1"><button class="btn s" onclick="DM.ouvert=true;rendre(true)">Nouvelle demande</button></div>`}
     <div class="cd p"><div class="cd-t"><b>Mes demandes</b></div>${ds.length?`<ul class="lst dm-l">${ds.map(x=>`<li><div class="ic${x.statut==='traitee'?' g':''}">${I.chat}</div><div class="c"><b>${esc(TDEM[x.type]||'Demande')} · ${esc(x.numero)}</b><small>${[x.commande?'Commande '+esc(x.commande):'',x.reparation?'Réparation '+esc(x.reparation):'',x.appareil?esc(x.appareil):''].filter(Boolean).join(' · ')}${x.commande||x.reparation||x.appareil?' · ':''}${dFr(jourDe(x.date))}</small><p class="dm-t">${esc(x.description||'')}</p>${x.reponse?`<div class="dm-r"><b>Réponse d’IT Soluce</b>${esc(x.reponse)}</div>`:''}</div><span class="pill ${(SDEM[x.statut]||['',''])[1]}">${esc((SDEM[x.statut]||[x.statut])[0])}</span></li>`).join('')}</ul>`:'<p style="color:var(--t2);font-size:14px">Aucune demande pour l’instant.</p>'}</div></div>`;
  }else if(tab==='adresses'){
    const A=u.adresses||[];
    c=`<h1>Adresses</h1><p class="lead">Utilisées pour les livraisons et les déplacements.</p><div class="adr" style="margin-top:20px">${A.map((a,i)=>AD.i===i?formAdr(a):`<div class="a">${a.defaut?'<span class="pill g">Par défaut</span>':''}<b>${esc(a.lib||'Adresse')}</b>${esc((u.prenom+' '+u.nom).trim())}<br>${esc(a.adr)}<div class="ac">${a.defaut?'':`<button onclick="adrDefautSet(${i})">Par défaut</button>`}<button onclick="AD={i:${i}};rendre(true)">Modifier</button><button onclick="adrSuppr(${i})">Supprimer</button></div></div>`).join('')}${AD.i===-1?formAdr({}):`<button class="add" onclick="AD={i:-1};rendre(true)">+ Ajouter une adresse</button>`}</div>`;
  }else if(tab==='profil'){
    const m=u.meta||{};
    c=`<h1>Profil et sécurité</h1><p class="lead">Vos informations et votre mot de passe.</p><div class="ec-g">
     <div class="cd"><div class="cd-t"><b>Informations</b></div><div class="fg"><div class="f" style="margin-bottom:10px"><label for="p-pr">Prénom</label><input id="p-pr" value="${esc(u.prenom)}" autocomplete="given-name"></div><div class="f" style="margin-bottom:10px"><label for="p-nm">Nom</label><input id="p-nm" value="${esc(u.nom)}" autocomplete="family-name"></div></div><div class="f" style="margin-bottom:10px"><label>E-mail</label><input value="${esc(u.email)}" type="email" disabled><span class="aide">Pour changer d’adresse e-mail, écrivez-moi à contact@itsoluce.be.</span></div><div class="f" style="margin-bottom:14px"><label for="p-tl">Téléphone</label><input id="p-tl" value="${esc(u.tel)}" type="tel" autocomplete="tel"></div><button class="btn s" onclick="profilEnr(this)">Enregistrer</button></div>
     <div class="cd"><div class="cd-t"><b>Entreprise (facultatif)</b></div><p style="font-size:13.5px;color:var(--t2);margin-bottom:12px">Pour recevoir vos factures au nom de votre entreprise.<br>Si elle est inscrite sur Peppol, la facture lui est transmise automatiquement.</p><div class="f" style="margin-bottom:10px"><label for="p-so">Nom de l’entreprise</label><input id="p-so" value="${esc((m.entreprise&&m.entreprise.societe)||'')}" autocomplete="organization"></div><div class="f" style="margin-bottom:14px"><label for="p-tva">Numéro de TVA</label><input id="p-tva" value="${esc((m.entreprise&&m.entreprise.tva)||'')}" placeholder="BE0123.456.789"></div><button class="btn s" onclick="entrepriseEnr(this)">Enregistrer</button></div>
     <div class="cd"><div class="cd-t"><b>Mot de passe</b></div><div class="f" style="margin-bottom:10px"><label for="p-pa">Mot de passe actuel</label><input id="p-pa" type="password" autocomplete="current-password"></div><div class="f" style="margin-bottom:14px"><label for="p-pn">Nouveau mot de passe</label><input id="p-pn" type="password" autocomplete="new-password"><span class="aide">8 caractères minimum, avec minuscule, majuscule, chiffre et symbole.</span></div><button class="btn s" onclick="mdpChanger(this)">Changer le mot de passe</button><p style="font-size:13px;color:var(--t2);margin-top:12px">Pas encore de mot de passe, ou oublié ? <a href="javascript:mdpLien()">Recevoir un lien pour en choisir un</a></p></div>
     <div class="cd"><div class="cd-t"><b>Notifications</b></div><div class="reg"><div><b>Suivi des commandes</b><small>E-mail à chaque étape</small></div><label class="sw2"><input type="checkbox" ${m.notif_suivi===false?'':'checked'} onchange="prefEnr('notif_suivi',this.checked)"><i></i></label></div><div class="reg"><div><b>Rappels du pack</b><small>Bilan santé, protections restantes</small></div><label class="sw2"><input type="checkbox" ${m.notif_pack===false?'':'checked'} onchange="prefEnr('notif_pack',this.checked)"><i></i></label></div><div class="reg"><div><b>Nouveautés de la boutique</b><small>1 e-mail par mois maximum</small></div><label class="sw2"><input type="checkbox" ${m.nouveautes?'checked':''} onchange="prefEnr('nouveautes',this.checked)"><i></i></label></div></div>
     <div class="cd"><div class="cd-t"><b>Mes données</b></div><p style="font-size:13.5px;color:var(--t2);margin-bottom:12px">Téléchargez vos données ou supprimez votre espace. Les factures restent conservées pendant la durée imposée par la loi.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn s g" onclick="exporter()">Télécharger mes données</button><button class="btn s g" style="color:var(--d)" onclick="supprimerEspace(this)">Supprimer mon espace</button></div></div>
     <div class="cd p" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><b style="font-size:15px">Connecté sur cet appareil</b><div style="font-size:13px;color:var(--t2)">Pensez à vous déconnecter sur un ordinateur partagé.</div></div><button class="btn s o" onclick="deco()">Se déconnecter</button></div></div>`;
  }
  return nav('')+`<main class="page"><div class="wr"><div class="ec">${menu}<section>${c}</section></div></div></main>`;
}
/* demandes : problème, réparation, question */
let DM={};
const TDEM={probleme:'Problème sur un appareil',reparation:'Demande de réparation',question:'Question'};
const SDEM={recue:['Reçue','w'],en_cours:['En cours','b'],traitee:['Traitée','ok']};
function formDemande(){
  const d=S.d||{},e=DM.err||{},ty=DM.type||(DM.lie&&DM.lie[0]==='r'?'probleme':'probleme');
  const cmds=mesCmds().filter(k=>!['cree','echouee','annulee'].includes(k.statut)),reps=d.reparations||[];
  const opts=[['','Aucune en particulier']].concat(cmds.map(k=>['c:'+k.numero,'Commande '+k.numero+' · '+((articles(k)[0]||{}).nom||'')]),reps.filter(r=>r.numero).map(r=>['r:'+r.numero,'Réparation '+r.numero+' · '+[r.appareil,r.modele].filter(Boolean).join(' ')]));
  return `<form class="cd p dem" style="grid-column:1/-1" onsubmit="event.preventDefault();envoyerDemande()" novalidate><div class="cd-t"><b>Nouvelle demande</b>${(S.d&&(S.d.demandes||[]).length)?`<a href="javascript:DM={ouvert:false};rendre(true)">Fermer</a>`:''}</div>
   <div class="f"><label>Type de demande</label><div class="radio-l">${Object.keys(TDEM).map(k=>`<label class="${ty===k?'on':''}"><input type="radio" name="dm-ty" value="${k}" ${ty===k?'checked':''} onchange="lireDm();DM.type='${k}';rendre(true)">${k==='probleme'?'Signaler un problème':k==='reparation'?'Demander une réparation':'Poser une question'}</label>`).join('')}</div></div>
   <div class="fg"><div class="f"><label for="dm-li">Concerne</label><select id="dm-li" onchange="lireDm();majAppareil()">${opts.map(o=>`<option value="${esc(o[0])}" ${(DM.lie||'')===o[0]?'selected':''}>${esc(o[1])}</option>`).join('')}</select></div>
   <div class="f"><label for="dm-ap">Appareil</label><input id="dm-ap" value="${esc(DM.ap!==undefined?DM.ap:appareilDe(DM.lie))}" maxlength="120" placeholder="Ex. iPhone 13, PC portable HP"></div></div>
   <div class="f"><label for="dm-de">Description</label><textarea id="dm-de" rows="4" maxlength="2000" class="${e.de?'err':''}" placeholder="${ty==='question'?'Votre question':'Ce qui se passe, depuis quand, ce que vous avez déjà essayé'}">${esc(DM.de||'')}</textarea>${e.de?'<span class="msg">Décrivez la demande en quelques mots (10 caractères minimum)</span>':''}</div>
   <div class="f"><label>Je préfère être contacté par</label><div class="radio-l">${[['email','E-mail'],['telephone','Téléphone']].map(o=>`<label class="${(DM.ct||'email')===o[0]?'on':''}"><input type="radio" name="dm-ct" value="${o[0]}" ${(DM.ct||'email')===o[0]?'checked':''} onchange="lireDm();DM.ct='${o[0]}';rendre(true)">${o[1]}</label>`).join('')}</div>${(DM.ct==='telephone'&&!(S.user&&S.user.tel))?'<span class="aide">Ajoutez votre numéro dans Profil et sécurité, ou indiquez-le dans la description.</span>':''}</div>
   ${DM.errSrv?`<div class="alerte w">${I.info}<span>${esc(DM.errSrv)}</span></div>`:''}
   <button class="btn" id="b-dm" type="submit">Envoyer la demande</button></form>`;
}
function appareilDe(v){
  if(!v)return '';const n=v.slice(2);
  if(v[0]==='c'){const k=mesCmds().find(x=>x.numero===n);const a=k?articles(k).find(l=>l.tel)||articles(k)[0]:null;return a?a.nom:''}
  const r=((S.d||{}).reparations||[]).find(x=>x.numero===n);return r?[r.appareil,r.modele].filter(Boolean).join(' '):'';
}
window.lireDm=function(){const li=$('#dm-li'),ap=$('#dm-ap'),de=$('#dm-de');if(li)DM.lie=li.value;if(ap)DM.ap=ap.value;if(de)DM.de=de.value};
window.majAppareil=function(){const a=appareilDe(DM.lie);if(a){DM.ap=a;$('#dm-ap').value=a}};
window.envoyerDemande=async function(){
  lireDm();DM.errSrv='';const de=(DM.de||'').trim(),e={};if(de.length<10)e.de=1;DM.err=e;
  if(e.de){rendre(true);toast('Décrivez la demande en quelques mots');return}
  const b=$('#b-dm');b.disabled=true;b.textContent='Envoi…';
  const li=DM.lie||'';
  try{
    const j=await appel('demande',{type:DM.type||'probleme',description:de,appareil:(DM.ap!==undefined?DM.ap:appareilDe(li)).trim(),commande:li[0]==='c'?li.slice(2):'',reparation:li[0]==='r'?li.slice(2):'',contact:DM.ct||'email'});
    await chargerEspace();DM={ouvert:false};history.replaceState(null,'','#/compte/demandes');rendre(true);
    toast('Demande '+(j.numero||'')+' envoyée · accusé de réception par e-mail');
  }catch(x){DM.errSrv=x.message;rendre(true)}
};
/* adresses */
let AD={};
function formAdr(a){const d=decoupe(a.adr)||{};return `<div class="a" style="grid-column:1/-1"><div class="fg"><div class="f"><label for="a-lb">Nom de l’adresse</label><input id="a-lb" value="${esc(a.lib||'Domicile')}"></div><div class="f p"><label for="a-ru">Rue et numéro</label><input id="a-ru" value="${esc(d.rue||'')}" autocomplete="street-address"></div><div class="f"><label for="a-cp">Code postal</label><input id="a-cp" value="${esc(d.cp||'')}" inputmode="numeric" maxlength="4"></div><div class="f"><label for="a-vi">Ville</label><input id="a-vi" value="${esc(d.ville||'')}"></div></div><div class="ac"><button onclick="adrEnr()">Enregistrer</button><button onclick="AD={};rendre(true)">Annuler</button></div></div>`}
async function majMeta(data,msg){
  const {data:r,error}=await sb.auth.updateUser({data});
  if(error){toast('Enregistrement impossible. Réessayez.');return false}
  S.user=userDe(r.user);if(msg)toast(msg);return true;
}
window.adrEnr=async function(){
  const lib=$('#a-lb').value.trim()||'Adresse',rue=$('#a-ru').value.trim(),cp=$('#a-cp').value.trim(),vi=$('#a-vi').value.trim();
  if(rue.length<3||!/^[1-9]\d{3}$/.test(cp)||vi.length<2){toast('Indiquez la rue et le numéro, le code postal (4 chiffres) et la ville');return}
  const A=(S.user.adresses||[]).filter(a=>!a.client).map(a=>Object.assign({},a)),n={lib,adr:`${rue}, ${cp} ${vi}`,defaut:false};
  if(AD.i>=0&&A[AD.i])A[AD.i]=Object.assign(A[AD.i],n,{defaut:A[AD.i].defaut});else A.push(n);
  if(!A.some(a=>a.defaut))A[0].defaut=true;
  if(await majMeta({adresses:A},'Adresse enregistrée')){AD={};rendre(true)}
};
window.adrSuppr=async function(i){const A=(S.user.adresses||[]).filter(a=>!a.client).filter((a,k)=>k!==i);if(A.length&&!A.some(a=>a.defaut))A[0].defaut=true;if(await majMeta({adresses:A},'Adresse supprimée'))rendre(true)};
window.adrDefautSet=async function(i){const A=(S.user.adresses||[]).filter(a=>!a.client).map((a,k)=>Object.assign({},a,{defaut:k===i}));if(await majMeta({adresses:A},'Adresse par défaut modifiée'))rendre(true)};
window.entrepriseEnr=async function(b){
  const so=$('#p-so').value.trim().slice(0,120),n=$('#p-tva').value.replace(/[^A-Za-z0-9]/g,'').toUpperCase(),tva=/^[01]\d{9}$/.test(n)?'BE'+n:n;
  if(!so!==!tva){toast('Indiquez le nom de l’entreprise et le numéro de TVA');return}
  if(tva&&(!/^[A-Z]{2}[0-9A-Z]{8,12}$/.test(tva)||(tva.startsWith('BE')&&!/^BE[01]\d{9}$/.test(tva)))){toast('Numéro de TVA invalide');return}
  b.disabled=true;const ok=await majMeta({entreprise:so?{societe:so,tva}:null},so?'Entreprise enregistrée':'Entreprise retirée');b.disabled=false;if(ok){C.pro=null;C.so=null;C.tva=null;rendre(true)}
};
window.profilEnr=async function(b){b.disabled=true;const ok=await majMeta({prenom:$('#p-pr').value.trim(),nom:$('#p-nm').value.trim(),telephone:$('#p-tl').value.trim()},'Informations enregistrées');b.disabled=false;if(ok)rendre(true)};
window.prefEnr=function(k,v){majMeta({[k]:v},'Préférence enregistrée')};
window.mdpChanger=async function(b){
  const a=$('#p-pa').value,n=$('#p-pn').value;
  if(!mdpOk(n)){toast('Nouveau mot de passe : 8 caractères minimum, avec minuscule, majuscule, chiffre et symbole');return}
  b.disabled=true;
  const {error:e1}=await sb.auth.signInWithPassword({email:S.user.email,password:a});
  if(e1){b.disabled=false;toast('Mot de passe actuel incorrect');return}
  const {error}=await sb.auth.updateUser({password:n});b.disabled=false;
  if(error){toast('Impossible d’enregistrer ce mot de passe');return}
  $('#p-pa').value='';$('#p-pn').value='';toast('Mot de passe modifié');
};
window.mdpLien=async function(){try{await appel('mdp_oubli',{email:S.user.email});toast('Lien envoyé à '+S.user.email)}catch(x){toast(x.message)}};
window.exporter=function(){
  const d={exporte_le:new Date().toISOString(),compte:{email:S.user.email,prenom:S.user.prenom,nom:S.user.nom,telephone:S.user.tel,adresses:S.user.adresses,preferences:{suivi:S.user.meta.notif_suivi!==false,pack:S.user.meta.notif_pack!==false,nouveautes:!!S.user.meta.nouveautes}},donnees:S.d};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));a.download='mes-donnees-itsoluce.json';document.body.appendChild(a);a.click();a.remove();
};
window.supprimerEspace=async function(b){
  if(!confirm('Supprimer définitivement votre espace client ?\nVos factures restent conservées pendant la durée imposée par la loi.'))return;
  b.disabled=true;
  try{await appel('supprimer_compte',{});await sb.auth.signOut();S.user=null;S.d=null;toast('Votre espace a été supprimé');go('#/connexion')}
  catch(x){b.disabled=false;toast(x.message)}
};
/* demande d'intervention (pack) */
window.ouvrirDemande=function(){
  const el=document.getElementById('demande');if(!el)return;
  el.innerHTML=`<form class="cd dem" id="fDem"><div class="cd-t"><b>Demander une intervention</b></div><div class="f"><label for="msg">Votre demande (appareil, problème, disponibilités)</label><textarea id="msg" maxlength="1500"></textarea></div>
    <button class="btn s" id="bDem">Envoyer la demande</button><div id="rDem"></div></form>`;
  $('#msg').focus();
  $('#fDem').onsubmit=async e=>{
    e.preventDefault();const b=$('#bDem'),r=$('#rDem'),m=$('#msg').value.trim();if(!m){toast('Décrivez votre demande');return}b.disabled=true;
    const {error}=await sb.rpc('espace_demande',{p_message:m});
    if(error){r.innerHTML=`<div class="alerte w" style="margin-top:10px">${I.info}<span>${esc(error.message)}</span></div>`;b.disabled=false;return}
    el.innerHTML=`<div class="alerte ok">${I.ok}<span>Demande envoyée.<br>Je vous recontacte rapidement pour fixer un rendez-vous.</span></div>`;
  };
};
/* facture consultable (comme l'espace client précédent) */
const dureeH=v=>{const m=Math.round((Number(v)||0)*60),h=Math.floor(m/60),r=m%60;return h?`${h} h${r?' '+String(r).padStart(2,'0'):''}`:`${r} min`};
window.voirFacture=async function(id){
  const w=window.open('','_blank');
  try{
    const {data:{session}}=await sb.auth.getSession();
    const r=await fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:SK,Authorization:'Bearer '+(session?session.access_token:SK)},body:JSON.stringify({action:'facture',facture:id})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.pdf)throw new Error(j.error||'Document introuvable');
    const b=Uint8Array.from(atob(j.pdf),c=>c.charCodeAt(0)),u=URL.createObjectURL(new Blob([b],{type:'application/pdf'}));
    if(w)w.location.href=u;else location.href=u;
  }catch(e){if(w)w.close();toast(e.message||'Document introuvable')}
};window._voirFactureHtml=async function(id){
  const {data:f,error}=await sb.rpc('espace_facture',{p_id:id});
  if(error||!f){toast('Document introuvable');return}
  const en=f.entreprise||{},nc=f.type==='note_credit';
  const mention=!en.finance_mention_tva||/^TVA non applicable,? (art\.|article) 56bis/i.test(en.finance_mention_tva)?'Régime particulier de franchise des petites entreprises':en.finance_mention_tva;
  $('#fac').innerHTML=`<div class="fac-top"><div><img src="img/logo-full.png" alt="IT Soluce"><div style="margin-top:8px">${esc(en.entreprise_nom||'IT Soluce')}<br>${esc(en.entreprise_adresse||'')}<br>${en.entreprise_bce?'N° d’entreprise : '+esc(en.entreprise_bce)+'<br>':''}${esc(en.entreprise_telephone||'')} · ${esc(en.entreprise_email||'')}</div></div>
    <div style="text-align:right"><h2>${nc?'Note de crédit':'Facture'} ${esc(f.numero)}</h2>Date : ${dFr(f.date_emission)}${f.origine?`<br>Sur la facture ${esc(f.origine)}`:''}${!nc&&f.statut==='payee'&&f.date_paiement?`<br>Payée le ${dFr(f.date_paiement)}`:''}</div></div>
    <div><b>Client</b><br>${f.client_societe?esc(f.client_societe)+'<br>':''}${esc(f.client_nom)}<br>${esc(f.client_adresse||'')}${f.client_tva?'<br>TVA : '+esc(f.client_tva):''}</div>
    <table><tr><th>Description</th><th class="n">Qté</th><th class="n">Prix</th><th class="n">Total</th></tr>
    ${(f.lignes||[]).map(l=>`<tr><td>${esc(l.description)}</td><td class="n">${l.unite==='h'?dureeH(l.quantite):esc(l.quantite)}</td><td class="n">${eur(l.prix_unitaire)}${l.unite==='h'?'/h':''}</td><td class="n">${eur(l.total)}</td></tr>`).join('')}
    ${Number(f.remise)>0?`<tr><td colspan="3">Remise</td><td class="n">− ${eur(f.remise)}</td></tr>`:''}
    <tr><td colspan="3" class="tot">Total</td><td class="n tot">${eur(f.total)}</td></tr></table>
    ${f.motif_credit?`<div>Motif : ${esc(f.motif_credit)}</div>`:''}
    <div class="pied">${esc(mention)}.<br>Copie consultable en ligne de votre ${nc?'note de crédit':'facture'}.</div>
    <div class="fac-acts"><button class="btn o" onclick="fermerFac()">Fermer</button><button class="btn" onclick="window.print()">Imprimer / PDF</button></div>`;
  $('#ovFac').classList.add('open');
};
window.fermerFac=()=>$('#ovFac').classList.remove('open');

/* ═════════ Textes légaux (source unique : /assets/legal.json) ═════════ */
const LG={ordre:[['mentions','Mentions légales'],['cgv','Conditions générales de vente'],['retractation','Formulaire de rétractation'],['service','Conditions de service'],['utilisation','Conditions d’utilisation'],['confidentialite','Confidentialité'],['cookies','Cookies']],textes:null};
const chargerLegal=fetch('assets/legal.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{if(j){LG.ordre=j.ordre;LG.textes=j.textes;LG.id=j.identite;LG.v=j.version}}).catch(()=>{});
window.legal=async function(k){
  await chargerLegal;
  const d=LG.textes&&LG.textes[k];
  const b=d?d.b.replace(/\{ID\}/g,LG.id||'').replace(/\{MAJ\}/g,LG.v||''):'<p>Ce texte est momentanément indisponible.<br>Écrivez-moi à contact@itsoluce.be pour le recevoir.</p>';
  $('#lgv').innerHTML=`<div class="lgb" role="dialog" aria-modal="true" aria-label="${esc(d?d.t:'')}"><button class="x" onclick="fermerLegal()" aria-label="Fermer">${I.x}</button><h2>${esc(d?d.t:'')}</h2><div class="lgc">${b}</div><div class="lg-n">${LG.ordre.filter(x=>x[0]!==k&&x[0]!=='retractation').map(x=>`<a href="javascript:legal('${x[0]}')">${esc(x[1])}</a>`).join('')}</div></div>`;
  $('#lgv').classList.add('on');$('#lgv').scrollTop=0;document.body.style.overflow='hidden';
};
window.fermerLegal=function(){$('#lgv').classList.remove('on');document.body.style.overflow=''};

/* ═════════ Routeur ═════════ */
function parse(){const h=location.hash.slice(1)||'/';const [p,qs]=h.split('?');const q={};if(qs)qs.split('&').forEach(x=>{const [a,b]=x.split('=');q[a]=decodeURIComponent(b||'')});return {parts:p.split('/').filter(Boolean),q}}
let PRET=false;
function lignes(){document.querySelectorAll('.pitch,.acc p,.acc li,.rassure span,.alerte span,.merci p,.cd p,.fi :is(p,li,span,small,div):not(:has(*))').forEach(el=>{if(el.dataset.l)return;el.dataset.l=1;el.innerHTML=el.innerHTML.replace(/([a-zà-ÿ0-9)»%])\. (?=[A-ZÀ-Ý])/g,'$1.<br>')})}
window.lignes=lignes;
function rendre(garder){
  const {parts,q}=parse();const r=parts[0]||'';let html;
  const y=window.scrollY;
  if(/^#[ti]=/.test(location.hash)){$('#app').innerHTML=chargement();return}
  if(pageDe('#/'+r)!==PAGE&&r!==''){location.replace((PAGE==='espace'?'boutique.html':'espace.html')+location.hash);return}
  if(!PRET)html=chargement();
  else if(PAGE==='espace'){
    if(r==='inscription')html=S.user?vCompte('apercu'):vInscription(q);
    else if(r==='oubli')html=vOubli();
    else if(r==='nouveau-mdp')html=vNouveau();
    else if(r==='compte'||(r===''&&S.user))html=S.user?vCompte(parts[1]||'apercu',parts[2],q):vConnexion(q);
    else html=S.user?vCompte('apercu'):vConnexion(q);
  }else{
    if(r==='p')html=vPhone(parts[1]);
    else if(r==='a')html=vAcc(parts[1]);
    else if(r==='commande')html=vCommande();
    else if(r==='merci')html=vMerci(parts[1],parts[2]);
    else if(r==='retractation')html=vRetract(q);
    else html=vBoutique();
  }
  $('#app').innerHTML=html;lignes();
  if(document.getElementById('ptmap'))carte();
  majNav();
  window.scrollTo(0,garder===true?y:0);
  if(PRET&&garder!==true)animerPage();
}
window.rendre=rendre;
window.addEventListener('hashchange',()=>{fermer();menuMob(false);const h=location.hash;if(!h.startsWith('#/compte/demandes'))DM={};if(!h.startsWith('#/p/'))P={};if(!h.startsWith('#/retractation'))RT={};if(!h.startsWith('#/connexion')&&!h.startsWith('#/inscription')&&!h.startsWith('#/oubli')&&!h.startsWith('#/nouveau'))L={};if(!h.startsWith('#/compte/adresses'))AD={};rendre()});
document.addEventListener('input',e=>{const t=e.target;if(t.classList&&t.classList.contains('err')){t.classList.remove('err');const f=t.closest('.f'),m=f&&f.querySelector('.msg');if(m)m.remove()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){fermer();menuMob(false);fermerLegal();fermerFac()}});
$('#voile').onclick=fermer;
Object.defineProperty(window,'C',{get:()=>C,set:v=>{C=v}});
Object.defineProperty(window,'P',{get:()=>P,set:v=>{P=v}});
Object.defineProperty(window,'L',{get:()=>L,set:v=>{L=v}});
Object.defineProperty(window,'DM',{get:()=>DM,set:v=>{DM=v}});
Object.defineProperty(window,'AD',{get:()=>AD,set:v=>{AD=v}});
Object.defineProperty(window,'RT',{get:()=>RT,set:v=>{RT=v}});
Object.defineProperty(window,'M',{get:()=>M,set:v=>{M=v}});

/* ═════════ Démarrage ═════════ */
async function demarrer(){
  S.panier=panierLire();
  rendre();
  // Lien reçu par e-mail : #t=<jeton>&ty=signup|recovery|magiclink
  const h=new URLSearchParams(location.hash.slice(1));
  const t=h.get('t');let suite=null;
  if(t){
    const ty=h.get('ty')||'magiclink';
    history.replaceState(null,'',location.pathname);
    const {error}=await sb.auth.verifyOtp({token_hash:t,type:ty==='signup'?'signup':ty==='recovery'?'recovery':'magiclink'});
    if(error){L.msg=['i',ty==='recovery'?'Ce lien a expiré ou a déjà été utilisé. Demandez-en un nouveau.':'Ce lien a expiré ou a déjà été utilisé.<br>Connectez-vous, ou utilisez « Mot de passe oublié ? ».'];suite=ty==='recovery'?'#/oubli':'#/connexion'}
    else suite=ty==='recovery'?'#/nouveau-mdp':'#/compte';
    if(!error&&ty==='signup')toast('Adresse confirmée · bienvenue');
  }
  // Lien d'accès envoyé avec une commande ou une facture : #i=<jeton> (30 jours)
  const inv=h.get('i');
  if(inv&&!t){
    history.replaceState(null,'',location.pathname);
    try{
      const j=await appel('activer',{i:inv});
      if(j.t){
        await sb.auth.signOut().catch(()=>{});
        const {error}=await sb.auth.verifyOtp({token_hash:j.t,type:'recovery'});
        if(error){L.em=j.email;L.msg=['i','Ce lien a déjà été utilisé.<br>Connectez-vous, ou utilisez « Mot de passe oublié ? ».'];suite='#/connexion'}
        else{L.bienvenue=true;suite='#/nouveau-mdp'}
      }else if(j.deja){
        const {data:{session:s0}}=await sb.auth.getSession();
        if(s0&&s0.user&&String(s0.user.email).toLowerCase()===String(j.email).toLowerCase())suite='#/compte';
        else{await sb.auth.signOut().catch(()=>{});L.em=j.email;L.msg=['i','Votre mot de passe est déjà choisi.<br>Connectez-vous avec votre adresse e-mail et votre mot de passe.'];suite='#/connexion'}
      }else if(j.expire){L.em=j.email;L.msg=['i','Ce lien d’accès a expiré (30 jours).<br>Demandez un lien pour choisir votre mot de passe ci-dessous.'];suite='#/oubli'}
    }catch(x){L.msg=['i',esc(x.message)+'<br>Connectez-vous, ou utilisez « Mot de passe oublié ? ».'];suite='#/connexion'}
  }
  // Ancien lien de la page « merci » du Pack Sérénité : ?email=…&bienvenue=1
  const qs=new URLSearchParams(location.search);
  if(qs.get('bienvenue')==='1'){L.em=(qs.get('email')||'').slice(0,160);L.msg=['ok','Merci pour votre achat.<br>Un lien de connexion vous a été envoyé par e-mail : ouvrez-le pour accéder à votre espace.']}
  if(qs.toString())history.replaceState(null,'',location.pathname+location.hash);
  const {data:{session}}=await sb.auth.getSession();
  await Promise.all([chargerCatalogue(),session?chargerEspace():null]);
  if(S.user)fusionPanierCompte();
  PRET=true;
  if(suite&&location.hash!==suite)location.hash=suite;else rendre();
}
sb.auth.onAuthStateChange((ev)=>{if(ev==='SIGNED_OUT'){S.user=null;S.d=null;if(PRET)rendre(true)}});
demarrer();
