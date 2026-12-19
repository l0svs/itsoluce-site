/* Animation de chargement commune : s'affiche au centre de l'écran pendant les appels réseau qui durent plus de 150 ms */
(function(){
  const st=document.createElement('style');
  st.textContent='.att{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.55);opacity:0;pointer-events:none;transition:opacity .2s}.att.on{opacity:1;pointer-events:auto}.att i{width:42px;height:42px;border-radius:50%;border:3px solid rgba(0,85,204,.15);border-top-color:#0055cc;animation:att-t .8s linear infinite}@keyframes att-t{to{transform:rotate(360deg)}}';
  document.head.appendChild(st);
  const el=document.createElement('div');el.className='att';el.setAttribute('role','status');el.setAttribute('aria-label','Chargement');el.innerHTML='<i></i>';
  const add=()=>document.body.appendChild(el);document.body?add():document.addEventListener('DOMContentLoaded',add);
  let n=0,t=null;
  const on=()=>{n++;if(!t)t=setTimeout(()=>el.classList.add('on'),150)};
  const off=()=>{n=Math.max(0,n-1);if(!n){clearTimeout(t);t=null;el.classList.remove('on')}};
  window.attente={on,off};
  const f=window.fetch.bind(window);
  /* window.attenteMuette : la page est déjà affichée (fiche produit générée), le chargement se fait sans voile */
  window.fetch=function(u){const s=String(u&&u.url||u);if(window.attenteMuette||/data\.json|\.(png|webp|jpg|svg|woff2?)$/.test(s))return f.apply(null,arguments);on();return f.apply(null,arguments).finally(off)};
})();
/* Retour arrière par glissement depuis le bord gauche (téléphone) */
(function(){
  let x0=null,y0=0;
  addEventListener('touchstart',e=>{const t=e.touches[0];x0=t.clientX<28?t.clientX:null;y0=t.clientY},{passive:true});
  addEventListener('touchend',e=>{if(x0===null)return;const t=e.changedTouches[0];if(t.clientX-x0>80&&Math.abs(t.clientY-y0)<60&&history.length>1)history.back();x0=null},{passive:true});
})();
