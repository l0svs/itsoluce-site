/* ═══════════════════════════════════════════════════════════
   IT Soluce — Garanties (source unique : vue Supabase « garanties »)

   Une garantie n'existe que pour une facture réellement encaissée
   (payée, non supprimée, non annulée par une note de crédit totale) :
   - réparation : garantie commerciale (réglage « garantie_mois », 3 mois
     par défaut), à partir de la restitution de l'appareil ;
   - produit vendu : garantie légale, 2 ans neuf, 1 an reconditionné, à
     partir de la livraison (boutique) ou de l'encaissement (sur place).
   Le calcul est fait en base : Gestion, Réparations, Clients, le tableau
   de bord et l'espace client affichent donc exactement les mêmes dates.
   ═══════════════════════════════════════════════════════════ */
(function(){
  'use strict'
  const TYPES={
    reparation:{l:'Réparation',court:'Réparation',legal:'Garantie commerciale'},
    vente_neuf:{l:'Produit neuf',court:'Neuf',legal:'Garantie légale'},
    vente_reco:{l:'Produit reconditionné',court:'Reconditionné',legal:'Garantie légale'}
  }
  const BIENTOT=15
  const jour0=x=>{const d=new Date(x);d.setHours(0,0,0,0);return d}
  // Les dates de la vue sont des « date » SQL (AAAA-MM-JJ) : lues en heure locale.
  const dateLocale=s=>{if(!s)return null;const [a,m,j]=String(s).slice(0,10).split('-').map(Number);return new Date(a,m-1,j)}

  /** Complète une ligne de la vue : dates JS, jours restants, avancement. */
  function enrichir(g){
    const debut=dateLocale(g.debut),fin=dateLocale(g.fin)
    let jours=null,pct=0
    if(debut&&fin){
      jours=Math.round((jour0(fin)-jour0(new Date()))/86400000)
      const total=Math.max(1,Math.round((jour0(fin)-jour0(debut))/86400000))
      pct=Math.max(0,Math.min(100,(jours/total)*100))
    }
    const etat=g.etat==='attente'?'attente':(jours!=null&&jours>=0?'active':'expiree')
    return Object.assign({},g,{_debut:debut,_fin:fin,_jours:jours,_pct:pct,_etat:etat,
      _bientot:etat==='active'&&jours<=BIENTOT,_type:TYPES[g.type]||TYPES.vente_neuf})
  }

  /** Charge les garanties (toutes, ou filtrées : {reparation_id}, {client_id}, {facture_id}). */
  async function charger(sb,filtre){
    let q=sb.from('garanties').select('*').order('debut',{ascending:false,nullsFirst:true}).limit(5000)
    if(filtre&&filtre.reparation_id!=null)q=q.eq('reparation_id',filtre.reparation_id)
    if(filtre&&filtre.client_id!=null)q=q.eq('client_id',filtre.client_id)
    if(filtre&&filtre.facture_id!=null)q=q.eq('facture_id',filtre.facture_id)
    if(filtre&&filtre.cle)q=q.eq('cle',filtre.cle)
    const {data,error}=await q
    if(error)throw new Error(error.message)
    return (data||[]).map(enrichir)
  }

  /** La garantie « réparation » d'un dossier, ou null s'il n'a pas de facture encaissée. */
  async function duDossier(sb,repId){
    const l=(await charger(sb,{reparation_id:repId})).filter(g=>g.type==='reparation')
    return l[0]||null
  }

  /** Un dossier est un retour sous garantie (rien à facturer). */
  const estRetour=r=>!!(r&&(r.garantie_de_id||r.garantie_facture_id))

  /** Texte court de l'état, pour une pastille. */
  function libelle(g){
    if(g._etat==='attente')return g.type==='reparation'?'Démarre à la restitution':'Démarre à la livraison'
    if(g._etat==='expiree')return 'Terminée le '+g._fin.toLocaleDateString('fr-BE')
    return 'Jusqu’au '+g._fin.toLocaleDateString('fr-BE')
  }

  /** Ouvre un dossier de retour sous garantie à partir d'une garantie active. */
  async function ouvrirRetour(sb,g,symptome){
    if(!g||g._etat!=='active')throw new Error('Cette garantie n’est pas active.')
    const [fRes,rRes]=await Promise.all([
      sb.from('factures').select('id,numero,client_id,client_nom,client_email,client_telephone').eq('id',g.facture_id).maybeSingle(),
      g.reparation_id?sb.from('reparations').select('id,numero,client_id,client_nom,client_email,client_telephone,appareil,modele').eq('id',g.reparation_id).maybeSingle():Promise.resolve({data:null})
    ])
    if(fRes.error)throw new Error(fRes.error.message)
    const f=fRes.data,o=rRes.data
    if(!f)throw new Error('Facture introuvable.')
    const s=String(symptome||'').trim().slice(0,500)||'à préciser'
    const origine=g.type==='reparation'&&o?`dossier ${o.numero}`:`facture ${f.numero}`
    const fin=g._fin.toLocaleDateString('fr-BE')
    const res=await sb.from('reparations').insert({
      garantie_de_id:g.type==='reparation'&&o?o.id:null,
      garantie_facture_id:f.id,
      client_id:(o&&o.client_id)||f.client_id||null,
      client_nom:(o&&o.client_nom)||f.client_nom||'Client',
      client_email:(o&&o.client_email)||f.client_email||null,
      client_telephone:(o&&o.client_telephone)||f.client_telephone||null,
      appareil:o?o.appareil||null:null,
      modele:o?o.modele||null:String(g.objet||'').slice(0,120)||null,
      panne_description:`Retour sous garantie (${origine}) : ${s}`,
      statut:'recu',prix_devis:0,prix_final:0,piece_id:null,cout_pieces:0,pieces:[],
      notes:`${g._type.legal} ${g._type.l.toLowerCase()} — facture ${f.numero}, garantie jusqu’au ${fin}.`,
      updated_at:new Date().toISOString()
    }).select().single()
    if(res.error)throw new Error(res.error.message)
    return res.data
  }

  window.Garanties={TYPES,BIENTOT,charger,duDossier,estRetour,libelle,ouvrirRetour,enrichir}
})()
