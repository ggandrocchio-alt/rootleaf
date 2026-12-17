import {configured, startGoogleAuth} from './firebase-auth.mjs';
import {empty,parseLibrary,exportLibrary,normalizedUrl,nextId,identity,kindFor,youtubeId,mergeEntries,descendants} from './model.mjs';
import {parseFeed,parseOpml,safeBody} from './reader.mjs';
import {collectLocal,attachLocal,sharedLibrary} from './local-history.mjs';
const $=s=>document.querySelector(s), E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]), Q=E;
const paths={feed:'<path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><circle cx="5" cy="19" r="1"/>',pin:'<path d="m16 3 5 5-4 1-3 5v4l-3-3-5 5 5-5-3-3h4l5-3z"/>',archive:'<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8m-9 4h4"/>',gear:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="var(--surface)"/><circle cx="15" cy="12" r="2" fill="var(--surface)"/><circle cx="9" cy="18" r="2" fill="var(--surface)"/>',menu:'<path d="M4 6h16M4 12h12M4 18h8"/>',plus:'<path d="M12 5v14M5 12h14"/>',refresh:'<path d="M20 5v5h-5m5 0a8 8 0 1 0 0 6"/>',folder:'<path d="M3 6h7l2 2h9v12H3z"/>',search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',back:'<path d="m14 6-6 6 6 6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',check:'<path d="m5 12 4 4L19 6"/>',link:'<path d="M10 13a4 4 0 0 0 6 1l4-4a4 4 0 0 0-6-6l-2 2m2 5a4 4 0 0 0-6-1l-4 4a4 4 0 0 0 6 6l2-2"/>',video:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',audio:'<path d="M4 13v-2a8 8 0 0 1 16 0v2m-16 0h4v6H4zm12 0h4v6h-4z"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m3 17 6-6 4 4 3-3 5 5"/><circle cx="15" cy="8" r="1"/>',book:'<path d="M12 6C8 3 4 4 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6 0-9 2zm0 0v14"/>',download:'<path d="M12 4v11m-4-4 4 4 4-4M4 17v3h16v-3"/>'};
Object.assign(paths,{more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',filter:'<path d="M3 5h18l-7 8v5l-4 2v-7z"/>',bookmark:'<path d="M6 4h12v16l-6-4-6 4z"/>',restore:'<path d="M5 13v7h14v-7m-14 1h4m6 0h4m-7 2V4m-4 4 4-4 4 4"/>'});
const ico=n=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">'+(paths[n]||paths.link)+'</svg>';
const btn=(a,icon,label,cls='',i='')=>'<button type="button" class="icon-btn '+cls+'" data-do="'+a+'" data-id="'+Q(i)+'" title="'+Q(label)+'" aria-label="'+Q(label)+'">'+ico(icon)+(cls.includes('icon-only')?'':'<span>'+E(label)+'</span>')+'</button>';
const labels={feed:'Feed',boards:'Bacheche',archive:'Archivio',settings:'Impostazioni'};
const navIcons={feed:'feed',boards:'pin',archive:'archive',settings:'gear'};
let library=empty(), db, tab='feed', selected=0, board=0, folderFilter=0, archiveTab='entries', view='list', lane='all', mediaType='all', search='', page=1, active=null, busy=false, fileType='', installPrompt, utterance, toastTimer;
let presentation={theme:'dark',view:'compact'};
try{presentation={...presentation,...JSON.parse(localStorage.getItem('rootleaf-web-view')||'{}')};}catch{}
view=presentation.view==='titles'?'compact':['list','grid','cards','compact'].includes(presentation.view)?presentation.view:'compact';
let showFilters=false,showSearch=false,refreshText='',refreshingPull=false;
const openedLibraries=new Set();let firstSession=true;
document.documentElement.dataset.theme=presentation.theme==='light'?'light':'dark';
const commitView=()=>{try{localStorage.setItem('rootleaf-web-view',JSON.stringify(presentation));}catch{}};
const news=()=>library.feeds.filter(x=>!x.archived);
const entryKind=x=>x.kind&&x.kind!=='link'?x.kind:kindFor(x.url||x.link||'',x.play_url||'');
const getFeed=id=>library.feeds.find(x=>x.id===+id);
const getBoard=id=>library.boards.find(x=>x.id===+id);
const titleKind=k=>({youtube:'YouTube',video:'Video',podcast:'Podcast',audio:'Podcast',image:'Immagine',article:'Articolo',tv:'TV', 'tv-vod':'Video',magnet:'Torrent',gif:'GIF',link:'Link'})[k]||'Risorsa';
const iconKind=k=>['youtube','video','tv','tv-vod'].includes(k)?'video':['audio','podcast'].includes(k)?'audio':['gif','image'].includes(k)?'image':k==='article'?'book':'link';
const matchKind=(k,pattern)=>pattern==='all'||(pattern==='podcast'?['audio','podcast'].includes(k):pattern==='image'?['image','gif'].includes(k):pattern===k);
const date=t=>t?new Date(t<10_000_000_000?t*1000:t).toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric'}):'';
const when=t=>t<10_000_000_000?t*1000:t;
const summary=body=>String(body||'').slice(0,2000).replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|lt|gt|quot);/g,' ').replace(/\s+/g,' ').trim();
const locKey=x=>x.kind+':'+(x.play_url||x.link||x.url||x.key||'');
const types=(compact=false)=>Object.keys(labels).map(n=>'<button class="navbtn '+(tab===n?'selected':'')+'" data-do="nav" data-id="'+n+'" '+(tab===n?'aria-current="page"':'')+' aria-label="'+Q(labels[n])+'" title="'+Q(labels[n])+'">'+ico(navIcons[n])+(compact?'':'<span>'+E(labels[n])+'</span>')+'</button>').join('');
const msg=t=>{clearTimeout(toastTimer);$('#toast').textContent=t;toastTimer=setTimeout(()=>$('#toast').textContent='',4500);};
const emptyPanel=(h,p,action='')=>'<div class="empty"><img src="./icon.svg" alt=""><h2>'+E(h)+'</h2><p>'+E(p)+'</p>'+action+'</div>';
let authControls, epoch=0, controller=new AbortController(), cloud=null, cloudRevision=0;
let accountStatus=configured?'Verifica dell’accesso…':'', loadingAccount=configured, currentUid=null, saving=false;
let cachedReadOnly=false;
let cacheKey='main', sessionForRefresh=null;
function readLocal(key){
 return new Promise((resolve,reject)=>{const r=db.transaction('state').objectStore('state').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
}
function putLocal(key,data){
 return new Promise((resolve,reject)=>{
  try{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(data,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);}
  catch(e){reject(e);}
 });
}
function clearPrivateView(){
 refreshText='';refreshingPull=false;
 ++operation;pendingFeed=null;pendingImport=null;pinFrom=null;fileType='';
 $('#file').value='';escapeDialog();$('#dialog-body').replaceChildren();
 clearTimeout(toastTimer);$('#toast').textContent='';
 if(location.hash==='#lettura')history.replaceState(null,'',location.pathname+location.search);
}
async function setAccount(session){
 const token=++epoch;
 controller.abort();controller=new AbortController();
 sessionForRefresh=session;cloud=null;cloudRevision=0;currentUid=session?.uid??null;
 cacheKey=currentUid?'cloud:'+currentUid:'main';library=empty();
 loadingAccount=true;cachedReadOnly=false;accountStatus='Caricamento della libreria…';saving=false;busy=false;
 clearPrivateView();to('settings');
 let replica;
 try{
  if(session){
   const {openFirebaseLibrary}=await import('./firebase-store.mjs');
   if(token!==epoch)return;
   const key=cacheKey+':records';
   let history=await readLocal(key+':history').catch(()=>null);
   if(!history){
    const cached=await readLocal(key).catch(()=>null);
    if(cached?.records?.some(r=>r.kind==='articles'))try {
     const {recordsToLibrary}=await import('./firebase-records.mjs');
     history=collectLocal(recordsToLibrary(cached.records));
     if(token===epoch)await putLocal(key+':history',history);
    }catch{}
   }
   if(token!==epoch)return;
   const cache={get:()=>readLocal(key),put:value=>{if(token===epoch)return putLocal(key,value);}};
   const checkpoint={get:()=>readLocal(key+':partial'),put:value=>{if(token===epoch)return putLocal(key+':partial',value);}};
   replica=openFirebaseLibrary({...session,cache,checkpoint,signal:controller.signal,onProgress:count=>{
    if(token!==epoch)return;
    accountStatus='Sincronizzazione di fonti e salvati: '+count.toLocaleString('it-IT')+' elementi letti…';
    const node=$('#cloud-status');if(node)node.textContent=accountStatus;
   }});
   const state=await replica.read();
   if(token!==epoch)return;
   if(!state){accountStatus='Libreria Firebase non ancora attivata per questo account.';return;}
   library=parseLibrary(attachLocal(state.library,history));cloud=replica;cloudRevision=state.revision;
  }else if(db){
   const prior=await readLocal('main');
   if(token!==epoch)return;
   if(prior)library=parseLibrary(prior);
  }
  accountStatus=session?'Libreria Firebase collegata':'Modalità ospite · dati solo su questo browser';
 }catch(err){
  if(token!==epoch)return;
  accountStatus=!session?'Dati locali non disponibili.':
   ['auth','network','service','quota','conflict'].includes(err?.code)?err.message:
   'Non sono riuscito a leggere la libreria Firebase. Riprova con «Rileggi Firebase».';
  if(replica?.readCached&&['network','service','quota','conflict'].includes(err?.code)){
   const cached=await replica.readCached();
   if(cached&&token===epoch){
    const history=await readLocal(cacheKey+':records:history').catch(()=>null);
    if(token!==epoch)return;
    library=parseLibrary(attachLocal(cached,history));
    cachedReadOnly=true;
    accountStatus+=' È disponibile l’ultima copia salvata in questo browser, in sola lettura.';
   }
  }
 }finally{
  if(token===epoch){loadingAccount=false;
   const enter=firstSession&&!cachedReadOnly&&(!currentUid||cloud);
   firstSession=false;
   if(enter)to('feed');else render();
   if(enter)refreshOnOpen();
  }
 }
}
async function change(mutator){
 if(!db||loadingAccount||currentUid&&!cloud)throw Error('La libreria non è disponibile.');
 if(saving)throw Error('Salvataggio in corso. Riprova tra poco.');
 const token=epoch, snap=structuredClone(library), replica=cloud;
 const result=mutator(snap);
 saving=true;
 try{
  if(replica){
   const history=collectLocal(snap), historyKey=cacheKey+':records:history';
   const before=sharedLibrary(library),after=sharedLibrary(snap);
   if(exportLibrary(before)===exportLibrary(after)){
    await putLocal(historyKey,history);
    if(token!==epoch)throw new DOMException('Sessione cambiata','AbortError');
    library=snap;
   }else{
    const state=await replica.write(after,cloudRevision);
    if(token!==epoch)throw new DOMException('Sessione cambiata','AbortError');
    library=parseLibrary(attachLocal(state.library,history));cloudRevision=state.revision;
    try{await putLocal(historyKey,history);}catch{}
   }
  }else{
   await putLocal('main',snap);
   if(token!==epoch)throw new DOMException('Sessione cambiata','AbortError');
   library=snap;
  }
  return result;
 }catch(err){
  if(token!==epoch)throw new DOMException('Sessione cambiata','AbortError');
  if(err.code==='conflict'){accountStatus='La libreria su Firebase è cambiata. Rileggila prima di riprovare.';}
  throw err;
 }finally{if(token===epoch)saving=false;}
}
function pickData(k,id){
 if(k==='article')return library.articles[+id];
 return library[k]?.[+id];
}
function opts(items,sel){return items.map(([v,n])=>'<option value="'+Q(v)+'"'+(String(v)===String(sel)?' selected':'')+'>'+E(n)+'</option>').join('');}
function folderOptions(){const list=[[1,'Tutte le fonti · Radice']];function walk(n,d){if(d>75)return;for(const f of library.folders.filter(x=>x.parent===n)){list.push([f.id,'  '.repeat(d)+f.name]);walk(f.id,d+1);}}walk(1,0);return list;}
function sidebar(){
 const tree=(parent=1,d=0)=>{
  if(d>75)return '';
  const feeds=news().filter(x=>x.folder===parent).map(f=>'<div class="source"><button class="navbtn '+(selected===f.id&&tab==='feed'?'selected':'')+'" data-do="source" data-id="'+f.id+'">'+ico('feed')+'<span>'+E(f.name)+'</span></button></div>').join('');
  return library.folders.filter(x=>x.parent===parent).map(f=>'<details open class="source"><summary>'+ico('folder')+' '+E(f.name)+'</summary><div class="sub">'+tree(f.id,d+1)+'</div></details>').join('')+feeds;
 };
 $('#rail').innerHTML='<div class="brand"><img src="./icon.svg" alt="">Rootleaf</div><nav>'+types()+'</nav><div class="section-label">Fonti seguite</div><div class="sources"><button class="navbtn '+(tab==='feed'&&!selected?'selected':'')+'" data-do="source" data-id="0">'+ico('feed')+'Tutti i feed</button>'+tree()+'</div><div class="foot secondary">Rootleaf Web · Libreria sul dispositivo</div>';
 $('#mobile').classList.toggle('nav-compact',tab==='feed'||!!active);$('#mobile').innerHTML=types(tab==='feed'||!!active);
}
function head(k,title,sub,buttons){
 $('#top').innerHTML='<div class="topline"><div><div class="eyebrow">'+E(k)+'</div><h1>'+E(title)+'</h1>'+(sub?'<p class="secondary">'+E(sub)+'</p>':'')+'</div><div class="toolbar">'+btn('drawer','menu','Fonti','mobile-only icon-only')+buttons+'</div></div>';
}
const showing=(u)=>normalizedUrl(u).startsWith('https:');
const layouts=[['compact','Lista compatta'],['list','Rivista'],['cards','Schede'],['grid','Griglia']];
function flatbar(title,actions,reader=false){
 $('#top').innerHTML='<div class="flatbar'+(reader?' reading-bar':'')+'">'+actions[0]+'<h1>'+E(title)+'</h1>'+actions.slice(1).join('')+'</div>';
}
const flat=(action,icon,label,active=false,id='')=>btn(action,icon,label,'flat icon-only'+(active?' flat-active':''),id);
function feedControls(){
 return '<div class="feed-controls"'+(showFilters?'':' hidden')+'><select id="kind" aria-label="Tipo di risorsa">'+opts([['all','Tutti i tipi'],['article','Articoli'],['youtube','YouTube'],['video','Video'],['podcast','Podcast'],['image','Immagini']],mediaType)+'</select>'+
 (!selected&&library.folders.length?'<select id="folder-filter" aria-label="Cartella">'+opts([[0,'Tutte le cartelle'],...folderOptions().slice(1)],folderFilter)+'</select>':'')+'</div>'+
 '<div class="feed-controls"'+(showSearch||search?'':' hidden')+'><input id="query" type="search" aria-label="Cerca per titolo o fonte" placeholder="Cerca per titolo o fonte" value="'+Q(search)+'"></div>';
}
const filterBar=()=>'<div class="filters"><input id="query" type="search" aria-label="Cerca per titolo o fonte" placeholder="Cerca per titolo o fonte" value="'+Q(search)+'">'+(tab==='feed'?'<select id="lane" aria-label="Stato">'+opts([['all','Tutti'],['unread','Da leggere']],lane)+'</select>':'')+'<select id="kind" aria-label="Tipo di risorsa">'+opts([['all','Tutti i tipi'],['article','Articoli'],['youtube','YouTube'],['video','Video'],['podcast','Podcast'],['image','Immagini']],mediaType)+'</select>'+(tab==='feed'&&!selected&&library.folders.length?'<select id="folder-filter" aria-label="Cartella">'+opts([[0,'Tutte le cartelle'],...folderOptions().slice(1)],folderFilter)+'</select>':'')+'<select id="view" aria-label="Visualizzazione">'+opts(layouts,view)+'</select></div>';
function card(x,type,id,caption,archived=false){
 let k=entryKind(x);
 let cover=x.cover||x.preview||(k==='image'||k==='gif'?x.url:'');
 if(!cover&&k==='youtube'){const y=youtubeId(x.link||x.url||x.play_url);if(y)cover='https://i.ytimg.com/vi/'+y+'/mqdefault.jpg';}
 const rowId=type+'_'+id;
 if(view==='compact'&&(tab==='feed'||tab==='archive'))return '<article class="compactrow'+(x.seen?' read':'')+'"><button class="compact-open" data-do="read" data-id="'+rowId+'"><strong>'+E(entryTitle(x))+'</strong> <span class="compact-meta">'+(k==='article'&&tab==='feed'?'':ico(iconKind(k))+' ')+E([caption||titleKind(k),date(x.published||x.savedAt)].filter(Boolean).join(' · '))+'</span></button>'+flat('item-menu','more','Opzioni: '+entryTitle(x),false,rowId)+'</article>';
 return '<article class="feedcard'+(x.seen?' read':'')+'">'+(showing(cover)?'<img class="preview" alt="" loading="lazy" referrerpolicy="no-referrer" src="'+Q(normalizedUrl(cover))+'">':'')+'<button class="art" data-do="read" data-id="'+rowId+'"><span class="meta tag-'+Q(k)+'">'+ico(iconKind(k))+' '+E([titleKind(k),caption,date(x.published||x.savedAt)].filter(Boolean).join(' · '))+'</span><strong>'+E(x.title||x.url||'Senza titolo')+'</strong>'+(x.body?'<span class="blurb">'+E(summary(x.body))+'</span>':'')+'</button><div class="actions">'+(type==='article'?btn('seen','check',x.seen?'Segna da leggere':'Segna come letto','icon-only',rowId):'')+btn('item-menu','gear','Opzioni','icon-only',rowId)+'</div></article>';
}
function listInto(rows){
 const dest=$('#items');if(!dest)return;
 const total=Math.max(1,Math.ceil(rows.length/36));page=Math.min(page,total);
 if(!rows.length){dest.innerHTML=emptyPanel('Nessuna voce da mostrare','Prova a cambiare i filtri o aggiorna le fonti.');return;}
 dest.innerHTML='<div class="items '+view+'">'+rows.slice((page-1)*36,page*36).map(render=>render()).join('')+'</div>'+(total>1?'<div class="pages">'+(page>1?btn('page','back','Precedente','',page-1):'')+'<span>'+page+' / '+total+'</span>'+(page<total?btn('page','grid','Successiva','',page+1):'')+'</div>':'');
}
function renderItems(){
 const lower=search.toLocaleLowerCase('it');
 const match=(...v)=>!lower||v.some(x=>String(x||'').toLocaleLowerCase('it').includes(lower));
 const folders=folderFilter?descendants(library.folders,folderFilter):null;
 if(tab==='feed'||(tab==='archive'&&archiveTab==='entries')){
  const index=new Map(library.feeds.map(x=>[x.id,x]));
  const rows=library.articles.map((a,i)=>[a,i]).filter(([a])=>{
   const f=index.get(a.source);
   return f&&(tab==='archive'?(a.archived||(selected&&f.archived&&f.id===selected)):(!a.archived&&!f.archived&&(!selected||f.id===selected)&&(!folders||folders.has(f.folder))&&(lane!=='unread'||!a.seen)))&&matchKind(entryKind(a),mediaType)&&match(a.title,f.name);
  }).sort((a,b)=>when(b[0].published)-when(a[0].published)).map(([a,i])=>()=>card(a,'article',i,index.get(a.source)?.name));
  if(tab==='archive'){
   for(const set of ['pins','saved'])library[set].forEach((a,i)=>{if(a.archived&&matchKind(entryKind(a),mediaType)&&match(a.title,a.url))rows.push(()=>card(a,set,i,a.board_id?getBoard(a.board_id)?.name:'Salvato'));});
  }
  listInto(rows);
 }else if(tab==='boards'&&board){
  listInto(library.pins.map((a,i)=>[a,i]).filter(([a])=>a.board_id===board&&!a.archived&&matchKind(entryKind(a),mediaType)&&match(a.title,a.url)).sort((a,b)=>b[0].savedAt-a[0].savedAt).map(([a,i])=>()=>card(a,'pins',i,'')));
 }
}
function render(){
 sidebar();
 const c=$('#content');
 if(active){renderReader();return;}
 if(tab!=='settings'&&currentUid&&!cloud&&!cachedReadOnly){
  head('La tua libreria',labels[tab],accountStatus,'');
  c.innerHTML=loadingAccount?'':emptyPanel('Libreria non disponibile','Le tue fonti non sono state cancellate.',btn('google-sync','refresh','Rileggi Firebase')+btn('nav','gear','Impostazioni','','settings'));return;
 }
 if(tab==='feed'){
  const f=getFeed(selected);
  flatbar(f?.name||'Tutti i feed',[flat('drawer','menu','Fonti'),flat('toggle-lane','bookmark',lane==='unread'?'Mostra tutti':'Mostra solo da leggere',lane==='unread'),flat('toggle-filters','filter','Filtri',showFilters||mediaType!=='all'||folderFilter>0),flat('toggle-search','search','Cerca nel feed',showSearch||!!search),flat('refresh','refresh','Aggiorna i feed',busy),flat('add-feed','plus','Aggiungi feed'),flat('feed-menu','more','Azioni del feed')]);
  if(!news().length){c.innerHTML=emptyPanel('La tua rassegna comincia qui','Aggiungi un feed o importa le fonti che segui già su Android.',btn('add-feed','plus','Aggiungi il primo feed','solid')+btn('settings-import','download','Importa da Rootleaf'));return;}
  c.innerHTML=(cachedReadOnly?'<p class="secondary feed-notice">Copia locale · sola lettura</p>':'')+feedControls()+'<div class="feed-results"><div class="pull-overlay" aria-hidden="true"><div class="pull-bubble"><span class="spinner"></span><span id="pull-progress"></span></div></div><div class="status feed-notice" id="progress" role="status"></div><div id="items"></div></div>';
  showRefreshStatus();
 }else if(tab==='boards'){
  const b=getBoard(board);
  head('Da tenere a portata di mano',b?.name||'Bacheche',b?'Le risorse che hai raccolto':library.boards.length+' bacheche',b?btn('all-boards','back','Bacheche')+btn('add-pin','plus','Salva link','solid'):btn('add-board','plus','Nuova bacheca','solid'));
  if(!b){c.innerHTML=library.boards.length?'<div class="items grid">'+library.boards.map(b=>'<button class="panel" data-do="board" data-id="'+b.id+'"><span class="meta">'+ico('pin')+' Bacheca</span><h2>'+E(b.name)+'</h2><span class="secondary">'+library.pins.filter(x=>x.board_id===b.id&&!x.archived).length+' risorse</span></button>').join('')+'</div>':emptyPanel('Crea la prima bacheca','Raccogli articoli, podcast, video, immagini e link in un posto solo.',btn('add-board','plus','Nuova bacheca','solid'));return;}
  c.innerHTML=filterBar()+'<div id="items"></div>';
 }else if(tab==='archive'){
  head('Da conservare','Archivio','Fonti e risorse tolte dalla vista principale.', '');
  const toggles='<div class="toolbar">'+btn('archive-view','book','Risorse',archiveTab==='entries'?'soft':'','entries')+btn('archive-view','feed','Fonti',archiveTab==='sources'?'soft':'','sources')+'</div><br>';
  if(archiveTab==='sources'){
   const archived=library.feeds.filter(x=>x.archived);
   c.innerHTML=toggles+(archived.length?archived.map(f=>'<div class="panel"><h2>'+E(f.name)+'</h2><div class="actions">'+btn('archived-source','feed','Apri feed','',f.id)+btn('archive-feed','restore','Ripristina','',f.id)+'</div></div>').join(''):emptyPanel('Nessuna fonte archiviata','Le fonti archiviate restano qui e non compaiono nella rassegna.'));
   return;
  }
  c.innerHTML=toggles+filterBar()+'<div id="items"></div>';
 }else{
  head('La tua libreria','Impostazioni',currentUid?(cloud?'Firebase sincronizza fonti, cartelle e link salvati. Gli articoli scaricati restano in questo browser.':cachedReadOnly?'Stai visualizzando l’ultima copia locale.':'Nessuna modifica verrà inviata finché la libreria non sarà collegata.'):'I dati dell’ospite restano nel browser fino a quando li esporti.','');
  const account=configured?'<div class="panel"><h2>Account Google</h2><p class="secondary">Versione web: Sync 6</p><p id="cloud-status" role="status">'+E(accountStatus)+'</p>'+(authControls?currentUid?btn('google-sync','refresh','Rileggi Firebase')+btn('google-out','close','Esci da Google'):loadingAccount?'':btn('google-in','link','Accedi con Google','solid'):'')+'</div>':'';
  c.innerHTML=account+'<div class="panel"><h2>Libreria Android</h2><p>Importa il JSON di Rootleaf (versione 5) oppure un OPML. Il file esportato è leggibile da Rootleaf Android. Su web il passaggio è manuale: il file su Drive non viene modificato da solo.</p><div class="actions">'+(currentUid?'':btn('import-json','folder','Importa JSON'))+btn('export-json','download','Esporta JSON')+btn('import-opml','feed','Importa OPML')+btn('export-opml','download','Esporta OPML')+'</div></div><div class="panel"><h2>Aspetto e installazione</h2><label>Tema <select id="theme">'+opts([['dark','Scuro'],['light','Chiaro']],presentation.theme)+'</select></label><p>Su Android o Mac usa «Installa» nel menu del browser; su iPhone usa Safari → Condividi → Aggiungi alla schermata Home.</p>'+(installPrompt?btn('install','download','Installa Rootleaf','solid'):'')+'</div><div class="panel"><h2>Organizza le fonti</h2><p>Le cartelle sono visibili nel menu Fonti. Puoi creare sottocartelle o spostare una fonte dalla sua scheda.</p><div>'+btn('add-folder','folder','Nuova cartella')+'</div></div>';
 }
 renderItems();
}
function escapeDialog(){if($('#dialog').open)$('#dialog').close();}
function dialog(title,content){
 $('#dialog-body').innerHTML='<div class="dialog-head"><h2>'+E(title)+'</h2>'+btn('close','close','Chiudi','icon-only')+'</div><div class="dialog-content">'+content+'</div>';
 if(!$('#dialog').open)$('#dialog').showModal();
}
const entryLink=x=>normalizedUrl(x.link||x.url||x.play_url);
const entryTitle=x=>x.title||x.url||'Senza titolo';
function renderReader(){
 const [type,id]=active.split('_'), x=pickData(type,id);
 if(!x){active=null;render();return;}
 const y=youtubeId(x.link||x.url||x.play_url), k=entryKind(x);
 const src=normalizedUrl(x.play_url||x.url||(k!=='article'?x.link:''));
 const link=entryLink(x), valid=src.startsWith('https:');
 const isPodcast=!y&&valid&&['podcast','audio'].includes(k);
 const media=(y?'<div class="media"><iframe title="Player YouTube" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube-nocookie.com/embed/'+y+'"></iframe></div>':valid&&['podcast','audio','video','tv-vod'].includes(k)?'<div class="media'+(isPodcast?' podcast-dock':'')+'" aria-label="'+(isPodcast?'Lettore podcast':'Lettore video')+'"><'+(['audio','podcast'].includes(k)?'audio':'video')+' controls playsinline preload="metadata" src="'+Q(src)+'"></'+(['audio','podcast'].includes(k)?'audio':'video')+'></div>':valid&&['gif','image'].includes(k)?'<div class="media"><img alt="" src="'+Q(src)+'" referrerpolicy="no-referrer"></div>':'');
 flatbar(titleKind(k),[flat('back-reader','back','Torna alla lista'),flat('reader-menu','more','Azioni dell’articolo',false,active)],true);
 $('#content').innerHTML='<article class="detail'+(isPodcast?' has-podcast':'')+'"><h1>'+E(entryTitle(x))+'</h1><p class="reader-byline">'+E([getFeed(x.source)?.name,date(x.published||x.savedAt)].filter(Boolean).join(' · '))+'</p>'+media+'<div id="reading" class="reader-body"></div>'+(x.body?'':(!media?'<p class="secondary">La fonte non ha incluso il testo. Segui il link all’originale, se disponibile.</p>':''))+'</article>';
 if(x.body)$('#reading').append(safeBody(x.body,link||undefined));
 const m=$('.media video,.media audio');
 if(m){const mediaEpoch=epoch;const pos='rootleaf-pos:'+(currentUid?'cloud:'+currentUid+':':'')+locKey(x);let last=0;try{last=+(localStorage.getItem(pos)||0);}catch{}
  m.addEventListener('loadedmetadata',()=>{if(last>0&&Number.isFinite(m.duration)&&last<m.duration-5)m.currentTime=last;},{once:true});
  m.addEventListener('timeupdate',()=>{if(mediaEpoch!==epoch)return;const t=m.currentTime;if(Math.abs(last-t)<4)return;last=t;try{localStorage.setItem(pos,String(t));}catch{}});
  m.addEventListener('ended',()=>{if(mediaEpoch!==epoch)return;try{localStorage.removeItem(pos);}catch{}});
 }
}
async function load(id, signal=controller.signal){
 const input=String(id??'').trim();
 if(/^@[\p{L}\p{M}\d_.-]{1,60}$/u.test(input))id='https://www.youtube.com/'+input;
 let target=/^r\/[A-Za-z0-9_]+\/?$/.test(id)?'https://www.reddit.com/'+id.replace(/\/$/,'')+'/new/.rss':normalizedUrl(/^https?:\/\//i.test(id)?id:'https://'+id);
 if(!target)throw Error('Inserisci l’indirizzo HTTPS del feed.');
 // Older subscriptions synced from Android can still contain an HTTP URL.
 if(target.startsWith('http:'))target='https:'+target.slice(5);
 if(!target.startsWith('https:'))throw Error('Inserisci l’indirizzo HTTPS del feed.');
 const proxy=location.hostname.endsWith('.chatgpt.site')?new URL('/api/feed',location.origin).href:'https://rootleaf.mixedhen128.chatgpt.site/api/feed';
 const request=proxy+'?'+new URLSearchParams({url:target});
 let result;
 for(let attempt=0;attempt<2;attempt++){
  signal.throwIfAborted();
  try{
   const res=await fetch(request,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal});
   if([502,503,504].includes(res.status)){await res.body?.cancel().catch(()=>{});throw new TypeError('Proxy non disponibile');}
   const out=await res.json().catch(()=>null);
   if(out&&typeof out.error==='string'&&!res.ok)throw Error(out.error);
   if(!res.ok||!out||typeof out.xml!=='string'||typeof out.url!=='string')throw new TypeError('Risposta del proxy non valida');
   result=out;break;
  }catch(error){
   if(signal.aborted||error.name==='AbortError')throw error;
   if(!(error instanceof TypeError))throw error;
   if(attempt===1){
    const failure=Error('Non riesco a raggiungere il servizio dei feed. Le voci già scaricate restano disponibili.');
    failure.code='feed-connection';throw failure;
   }
   await new Promise(resolve=>setTimeout(resolve,450));
  }
 }
 return parseFeed(result.xml,result.url);
}
let pendingFeed=null, operation=0;
function addFeedDialog(){
 pendingFeed=null;operation++;
 dialog('Aggiungi feed','<form data-form="preview"><label>Indirizzo RSS, RSSHub o YouTube<input name="url" required placeholder="URL del canale, del video o @handle" maxlength="2048"></label><button class="solid">Cerca anteprima</button></form><div id="feed-preview" role="status"></div>');
}
function showRefreshStatus(){
 const p=$('#progress');if(p)p.textContent=refreshText;
 const bubble=$('.pull-overlay');if(!bubble)return;
 bubble.classList.toggle('running',refreshingPull);
 if(!refreshingPull){bubble.style.removeProperty('--pull');bubble.classList.remove('dragging');}
 const caption=$('#pull-progress');if(caption)caption.textContent=refreshingPull?refreshText:'';
}
function refreshOnOpen(){
 if(!db||loadingAccount||cachedReadOnly||!navigator.onLine||!news().length||openedLibraries.has(cacheKey)||currentUid&&!cloud)return;
 openedLibraries.add(cacheKey);
 void refresh({all:true,quiet:true}).catch(()=>{});
}
async function refresh({all=false,pull=false,quiet=false}={}){
 if(busy||cachedReadOnly||loadingAccount||currentUid&&!cloud)return;
 if(!navigator.onLine)throw Error('Sei offline: puoi continuare a leggere le voci già caricate.');
 const folders=folderFilter&&!selected?descendants(library.folders,folderFilter):null;
 const feeds=news().filter(x=>all||((!selected||x.id===selected)&&(!folders||folders.has(x.folder))));
 if(!feeds.length)return;
 const token=epoch, signal=controller.signal;busy=true;refreshingPull=pull;let done=0,added=0,errors=[];
 const write=()=>{refreshText='Aggiornamento: '+done+' / '+feeds.length+' · '+Math.round(done/feeds.length*100)+'%';showRefreshStatus();};
 write();
 try{
  for(const f of feeds){
   try{const p=await load(f.url,signal);if(token!==epoch)return;added+=await change(d=>d.feeds.some(x=>x.id===f.id&&x.url===f.url&&!x.archived)?mergeEntries(d,f.id,p.articles):0);}
   catch(err){if(token!==epoch)return;errors.push(f.name+': '+err.message);}
   ++done;write();
  }
  if(!active&&tab==='feed')renderItems();
  refreshText=added+' nuove voci'+(errors.length?' · '+errors.length+' fonti non aggiornate. '+errors[0]:'');
  if(!quiet)msg(refreshText);
 }finally{if(token===epoch){busy=false;refreshingPull=false;showRefreshStatus();}}
}
function exportFile(name,type,content){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function opml(){
 const walk=(p,d=0)=>d>100?'':library.folders.filter(f=>f.parent===p).map(f=>'<outline text="'+Q(f.name)+'">'+walk(f.id,d+1)+'</outline>').join('')+news().filter(f=>f.folder===p).map(f=>'<outline text="'+Q(f.name)+'" title="'+Q(f.name)+'" type="rss" xmlUrl="'+Q(f.url)+'"/>').join('');
 return '<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>Rootleaf</title></head><body>'+walk(1)+'</body></opml>';
}
function stopSpeech(){if(utterance){window.speechSynthesis?.cancel();utterance=null;}}
function to(t){stopSpeech();showFilters=false;showSearch=false;tab=t;selected=0;board=0;archiveTab='entries';page=1;folderFilter=0;search='';mediaType='all';lane='all';active=null;$('#rail').classList.remove('open');$('#mobile-scrim').hidden=true;render();window.scrollTo(0,0);}
function savePrompt(x){
 if(!library.boards.length){dialog('Salva in bacheca','<form data-form="new-board-then-pin"><label>Nome della nuova bacheca<input name="name" required maxlength="400"></label><button class="solid">Crea e salva</button></form>');return;}
 dialog('Salva in bacheca','<form data-form="save-item"><label>Scegli dove salvare<select name="board">'+opts(library.boards.map(b=>[b.id,b.name]),board)+'</select></label><button class="solid">Salva</button></form>');
}
let pinFrom='';
async function click(a,id){
 switch(a){
  case 'google-in':return authControls?.signIn();
  case 'google-sync':{if(!saving&&!loadingAccount&&sessionForRefresh)return setAccount(sessionForRefresh);return;}
  case 'google-out':{
   ++epoch;controller.abort();cloud=null;sessionForRefresh=null;library=empty();
   loadingAccount=true;accountStatus='Disconnessione…';clearPrivateView();to('settings');
   try{await authControls?.signOut();}
   catch{accountStatus='Disconnessione non riuscita. Riprova.';render();}
   return;
  }
  case 'nav':return to(id);
  case 'source':to('feed');selected=+id;return render();
  case 'drawer':$('#rail').classList.toggle('open');$('#mobile-scrim').hidden=!$('#rail').classList.contains('open');return;
  case 'toggle-lane':lane=lane==='unread'?'all':'unread';page=1;return render();
  case 'toggle-filters':showFilters=!showFilters;return render();
  case 'toggle-search':showSearch=!showSearch;if(!showSearch){search='';page=1;}render();if(showSearch)$('#query')?.focus();return;
  case 'feed-menu':{
   const f=getFeed(selected);
   return dialog('Azioni del feed','<label>Visualizzazione<select id="view">'+opts(layouts,view)+'</select></label>'+(f?'<div class="actions">'+btn('move-feed','folder','Sposta in cartella','',f.id)+btn('archive-feed','archive','Archivia fonte','',f.id)+'</div>':''));
  }
  case 'reader-menu':{
   const x=pickData(...id.split('_'));if(!x)return;
   const url=entryLink(x);return dialog('Azioni dell’articolo','<div class="actions">'+(url?'<a class="icon-btn" href="'+Q(url)+'" target="_blank" rel="noopener noreferrer">'+ico('link')+(youtubeId(url)?'Apri in YouTube':'Apri originale')+'</a>':'')+(x.body&&'speechSynthesis' in window?btn('speak','audio','Ascolta il testo'):'')+btn('item-menu','more','Salva o archivia','',id)+'</div>');
  }
  case 'add-feed':return addFeedDialog();
  case 'refresh':if(cachedReadOnly){msg('Rileggi Firebase prima di aggiornare le fonti.');return;}return refresh();
  case 'page':page=+id;renderItems();$('#items')?.scrollIntoView();return;
  case 'close':return escapeDialog();
  case 'board':to('boards');board=+id;return render();
  case 'all-boards':return to('boards');
  case 'archive-view':archiveTab=id;selected=0;search='';page=1;return render();
  case 'archived-source':archiveTab='entries';selected=+id;page=1;search='';render();msg('Mostro le voci di '+getFeed(id)?.name);return;
  case 'back-reader':active=null;stopSpeech();if(location.hash==='#lettura')history.back();render();return;
  case 'settings-import':return to('settings');
  case 'read':{
   stopSpeech();active=id;if(location.hash!=='#lettura')history.pushState(null,'','#lettura');
   const [kind,p]=id.split('_');const row=pickData(kind,p);
   const token=epoch;
   render();window.scrollTo(0,0);
   if(row&&!row.seen&&kind==='article'&&!cachedReadOnly){
    try{await change(d=>d.articles[+p].seen=true);}
    catch{if(token===epoch)msg('Articolo aperto; non è stato possibile salvarlo come letto.');}
   }
   return;
  }
  case 'seen':{
   const [kind,p]=id.split('_');
   if(kind==='article')await change(d=>{const x=d.articles[+p];if(x)x.seen=!x.seen;});
   escapeDialog();if(!active)return renderItems();
  }
  case 'item-menu':{
   const [kind,p]=id.split('_'), x=pickData(kind,p);
   if(!x)return;
   return dialog(entryTitle(x),'<div class="actions">'+btn('pin-item','pin','Salva in bacheca','',id)+(kind==='article'?btn('seen','check',x.seen?'Segna da leggere':'Segna come letto','',id):'')+btn('archive-item',x.archived?'restore':'archive',x.archived?'Ripristina':'Archivia','',id)+'</div>');
  }
  case 'pin-item':pinFrom=id;return savePrompt(pickData(...id.split('_')));
  case 'archive-item':{
   const [kind,p]=id.split('_'), key=kind==='article'?'articles':kind;
   await change(d=>{const x=d[key]?.[+p];if(x)x.archived=!x.archived;});
   escapeDialog();if(!active)renderItems();return msg('Archivio aggiornato.');
  }
  case 'archive-feed':{
   await change(d=>{const f=d.feeds.find(x=>x.id===+id);if(f)f.archived=!f.archived;});selected=0;render();return msg('Stato della fonte aggiornato.');
  }
  case 'move-feed':{
   const f=getFeed(id);if(!f)return;
   return dialog('Sposta fonte','<form data-form="move-feed"><input type="hidden" name="id" value="'+f.id+'"><label>Cartella<select name="folder">'+opts(folderOptions(),f.folder)+'</select></label><button class="solid">Sposta</button></form>');
  }
  case 'add-folder':return dialog('Nuova cartella','<form data-form="folder"><label>Nome<input name="name" required maxlength="65"></label><label>Posizione<select name="parent">'+opts(folderOptions(),1)+'</select></label><button class="solid">Crea cartella</button></form>');
  case 'add-board':return dialog('Nuova bacheca','<form data-form="board"><label>Nome<input name="name" required maxlength="400"></label><button class="solid">Crea bacheca</button></form>');
  case 'add-pin':return dialog('Salva link','<form data-form="pin"><label>Link completo<input type="url" name="url" required maxlength="2048" placeholder="https://…"></label><label>Titolo facoltativo<input name="title" maxlength="400"></label><button class="solid">Salva in bacheca</button></form>');
  case 'import-json':if(currentUid)throw Error('L’importazione sostitutiva è disponibile solo come ospite.');
  case 'import-opml':fileType=a;$('#file').value='';$('#file').click();return;
  case 'export-json':exportFile('Radice - Libreria.json','application/json',exportLibrary(library));return;
  case 'export-opml':exportFile('Rootleaf.opml','text/xml',opml());return;
  case 'install':if(installPrompt){await installPrompt.prompt();installPrompt=null;render();}return;
  case 'speak':{
   escapeDialog();if(utterance){stopSpeech();return msg('Lettura interrotta.');}
   const node=$('#reading'), text=node?.innerText.trim();
   if(!text)return;
   const english=/\b(the|and|with|from|this|that)\b/gi, italian=/\b(il|della|questa|anche|che|sono)\b/gi;
   const language=(text.match(english)||[]).length>(text.match(italian)||[]).length?'en':'it';
   const parts=text.match(/[^]{1,400}(?:\s|$)|[^]{1,400}/g)||[];let index=0;
   const next=()=>{if(index>=parts.length){utterance=null;return;}const u=new SpeechSynthesisUtterance(parts[index++]);u.lang=language;u.onend=()=>{if(utterance===u)next();};u.onerror=()=>{if(utterance===u){utterance=null;msg('Voce del dispositivo non disponibile.');}};utterance=u;speechSynthesis.speak(u);};
   next();return msg('Lettura avviata. Tocca «Ascolta» per interrompere.');
  }
 }
}
function addPin(d,boardId,x){
 const url=entryLink(x);if(!url)throw Error('Questa risorsa non ha un link da salvare.');
 if(d.pins.some(p=>p.board_id===boardId&&identity(p.url)===identity(url)))throw Error('Il link è già in questa bacheca.');
 const kind=x.kind||kindFor(url,x.play_url);
 const media=normalizedUrl(x.play_url)||url;
 d.pins.push({board_id:boardId,url:['video','audio','podcast'].includes(kind)?media:url,title:entryTitle(x).slice(0,4096),kind,preview:x.cover||x.preview||'',savedAt:Date.now(),archived:false,body:x.body||'',pictures:x.pictures||'',seen:false});
}
let pendingImport;
async function submit(form){
 const values=new FormData(form), get=k=>String(values.get(k)||'').trim();
 switch(form.dataset.form){
  case 'preview':{
   const elem=$('#feed-preview'), token=++operation;
   elem.textContent='Verifico il feed…';form.querySelector('button').disabled=true;
   try{
    const p=await load(get('url'));if(token!==operation||!elem.isConnected)return;
    pendingFeed=p;
    elem.innerHTML='<h3>'+E(p.title)+'</h3><p class="secondary">'+E(p.articles.length)+' voci disponibili</p>'+(p.articles.length?'<ul>'+p.articles.slice(0,5).map(x=>'<li>'+E(x.title)+'</li>').join('')+'</ul>':'<p class="secondary">Il feed è valido, ma al momento è vuoto.</p>')+'<form data-form="follow"><label>Cartella<select name="folder">'+opts(folderOptions(),1)+'</select></label><button class="solid">Segui</button></form>';
   }catch(err){if(elem.isConnected&&token===operation){elem.textContent=err.message;
     if(err.code==='feed-connection'&&!location.hostname.endsWith('.chatgpt.site')){
      const alternative=document.createElement('a');alternative.href='https://rootleaf.mixedhen128.chatgpt.site/';
      alternative.target='_blank';alternative.rel='noopener noreferrer';alternative.textContent='Apri Rootleaf su ChatGPT Sites';
      const p=document.createElement('p');p.append(alternative);elem.append(p);
     }
    }}
   finally{form.querySelector('button').disabled=false;}
   return;
  }
  case 'follow':{
   const p=pendingFeed;if(!p)return;
   const id=await change(d=>{
    if(d.feeds.some(f=>identity(f.url)===identity(p.url)))throw Error('Segui già questo feed. Controlla anche le fonti in Archivio.');
    const id=nextId(d.feeds);const folder=+get('folder');
    d.feeds.push({id,folder:folder===1||d.folders.some(f=>f.id===folder)?folder:1,name:p.title,url:p.url,archived:false});
    mergeEntries(d,id,p.articles);return id;
   });
   escapeDialog();to('feed');selected=id;render();return msg('Feed aggiunto.');
  }
  case 'folder':{
   const n=get('name').replace(/\s+/g,' ').slice(0,65);if(!n)throw Error('Scegli un nome.');
   const p=+get('parent');await change(d=>{if(d.folders.some(x=>x.parent===p&&x.name.toLowerCase()===n.toLowerCase()))throw Error('Esiste già una cartella con questo nome.');d.folders.push({id:nextId(d.folders),parent:p,name:n});});
   escapeDialog();render();return msg('Cartella creata.');
  }
  case 'move-feed':
   await change(d=>{const f=d.feeds.find(x=>x.id===+get('id'));if(f)f.folder=+get('folder');});
   escapeDialog();render();return msg('Fonte spostata.');
  case 'board':case 'new-board-then-pin':{
   const n=get('name');if(!n)throw Error('Scegli un nome.');
   const item=pinFrom&&pickData(...pinFrom.split('_'));
   const id=await change(d=>{if(d.boards.some(x=>x.name.toLowerCase()===n.toLowerCase()))throw Error('Esiste già una bacheca con questo nome.');const id=nextId(d.boards);d.boards.push({id,name:n});if(form.dataset.form==='new-board-then-pin'&&item)addPin(d,id,item);return id;});
   escapeDialog();if(!active){to('boards');board=id;render();}return msg('Bacheca creata.');
  }
  case 'pin':{
   const url=normalizedUrl(get('url'));if(!url)throw Error('Inserisci un link HTTP o HTTPS valido.');
   await change(d=>addPin(d,board,{url,title:get('title')||new URL(url).hostname}));
   escapeDialog();renderItems();return msg('Risorsa salvata.');
  }
  case 'save-item':{
   const x=pickData(...pinFrom.split('_'));if(!x)return;
   await change(d=>addPin(d,+get('board'),x));escapeDialog();return msg('Risorsa salvata.');
  }
  case 'replace-json':{
   if(!pendingImport)return;
   if(busy)throw Error('Aspetta che finisca l’aggiornamento dei feed.');
   if(!db)throw Error('Lo spazio locale del browser non è disponibile.');
   if(currentUid)throw Error('L’importazione sostitutiva è disponibile solo come ospite.');
   const copy=pendingImport;try{await change(d=>Object.assign(d,copy));}finally{if(pendingImport===copy)pendingImport=null;}
   escapeDialog();to('feed');return msg('Libreria Android importata.');
  }
 }
}
let gesture=null;
const clearGesture=()=>{gesture=null;if(!refreshingPull)showRefreshStatus();};
const contentNode=$('#content');
contentNode.addEventListener('touchstart',e=>{
 if(tab!=='feed'||active||busy||cachedReadOnly||loadingAccount||!navigator.onLine||scrollY>0||e.touches.length!==1||$('#dialog').open||$('#rail').classList.contains('open'))return;
 if(e.target.closest('input,select,iframe,a,video,audio'))return;
 const t=e.touches[0];gesture={x:t.clientX,y:t.clientY,id:t.identifier,mode:null,last:0};
},{passive:true});
contentNode.addEventListener('touchmove',e=>{
 if(!gesture||e.touches.length!==1||busy||tab!=='feed'||active){clearGesture();return;}
 const t=e.touches[0];if(t.identifier!==gesture.id){clearGesture();return;}
 const dx=t.clientX-gesture.x,dy=t.clientY-gesture.y;
 if(!gesture.mode&&Math.hypot(dx,dy)>10){
  if(dy>Math.abs(dx)*1.3)gesture.mode='pull';
  else if(dx>Math.abs(dy)*1.65&&matchMedia('(max-width:730px)').matches)gesture.mode='drawer';
  else{clearGesture();return;}
 }
 if(!gesture.mode)return;
 if(e.cancelable)e.preventDefault();
 gesture.last=gesture.mode==='pull'?dy:dx;
 if(gesture.mode==='pull'){
  const bubble=$('.pull-overlay');
  if(bubble){bubble.classList.toggle('dragging',dy>10);bubble.style.setProperty('--pull',Math.round(Math.max(0,Math.min(1,(dy-10)/66))*46)+'px');}
 }
},{passive:false});
contentNode.addEventListener('touchend',()=>{
 const g=gesture;
 if(g?.mode==='pull'&&g.last>=76){gesture=null;void refresh({pull:true}).catch(e=>{clearGesture();msg(e.message);});}
 else{clearGesture();if(g?.mode==='drawer'&&g.last>=64)void click('drawer');}
},{passive:true});
contentNode.addEventListener('touchcancel',clearGesture,{passive:true});
$('#mobile-scrim').addEventListener('click',()=>click('drawer'));
addEventListener('popstate',()=>{if(active&&location.hash!=='#lettura'){active=null;stopSpeech();render();}});
document.addEventListener('click',e=>{const b=e.target.closest('button[data-do]');if(!b)return;click(b.dataset.do,b.dataset.id).catch(err=>{if(err.name!=='AbortError')msg(err.message);});});
document.addEventListener('submit',e=>{if(!e.target.dataset.form)return;e.preventDefault();submit(e.target).catch(err=>{if(err.name!=='AbortError')msg(err.message);});});
document.addEventListener('input',e=>{if(e.target.id==='query'){search=e.target.value;page=1;renderItems();}});
document.addEventListener('change',e=>{
 const id=e.target.id,v=e.target.value;if(id==='view'&&layouts.some(([key])=>key===v)){view=v;presentation.view=v;commitView();}
 else if(id==='lane')lane=v;else if(id==='kind')mediaType=v;else if(id==='folder-filter')folderFilter=+v;
 else if(id==='theme'){presentation.theme=v;document.documentElement.dataset.theme=v;commitView();return;}else return;
 page=1;renderItems();
});
$('#file').addEventListener('change',async e=>{
 const file=e.target.files[0],token=epoch,mode=fileType;if(!file)return;
 if(file.size>64*1024*1024)return msg('Il file supera il limite di 64 MB.');
 try{
  const raw=await file.text();if(token!==epoch)return;
  if(mode==='import-opml'){
   const n=await change(d=>parseOpml(raw,d,nextId));render();return msg(n+' fonti aggiunte. Apri Feed e premi Aggiorna.');
  }
  pendingImport=parseLibrary(JSON.parse(raw));
  dialog('Importa libreria Android','<p>Il file contiene <strong>'+pendingImport.feeds.length+' fonti</strong> e <strong>'+pendingImport.articles.length+' articoli</strong>. L’importazione sostituisce la copia in questo browser, non il file su Drive. Esporta prima la copia web se vuoi conservarla.</p><div>'+btn('export-json','download','Scarica copia web')+'</div><form data-form="replace-json"><button class="solid">Importa e sostituisci copia locale</button></form>');
 }catch(err){if(token===epoch&&err.name!=='AbortError')msg(err.message);}
});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if(tab==='settings')render();});
window.addEventListener('online',()=>{if(!active)msg('Connessione ripristinata.');});
if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('../sw.js',import.meta.url)).catch(()=>{});
if(location.hash==='#lettura')history.replaceState(null,'',location.pathname+location.search);
try{
 db=await new Promise((resolve,reject)=>{const r=indexedDB.open('rootleaf-web',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 if(!configured){const prior=await readLocal('main');if(prior)library=parseLibrary(prior);queueMicrotask(refreshOnOpen);}
 else{
  authControls=await startGoogleAuth(session=>{void setAccount(session);});
 }
}catch{loadingAccount=false;accountStatus='Accesso Google non disponibile.';msg(configured?'Accesso Google non disponibile.':'Non riesco ad aprire i dati salvati in questo browser.');}
render();
