import {recordsToLibrary,snapshotToRecords} from './firebase-records.mjs';
const utf8=new TextEncoder();
const fieldsToDoc=x=>({fields:Object.fromEntries(Object.entries(x).map(([k,v])=>[k, typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:{stringValue:v}]))});
const decode=x=>Object.fromEntries(Object.entries(x.fields||{}).map(([k,v])=>[k,'integerValue'in v?Number(v.integerValue):'booleanValue'in v?v.booleanValue:v.stringValue]));
const validGeneration=g=>typeof g==='string'&&/^g_[A-Za-z0-9_-]{16,68}$/.test(g);
const conflict=()=>Object.assign(Error('La libreria su Firebase è cambiata. Le modifiche locali non sono state sovrascritte.'),{code:'conflict'});
const PAGE_SIZE=500;
export const CLOUD_KINDS=['folders','feeds','saved','boards','pins'];
const cloudKinds=new Set(CLOUD_KINDS);
function linkPayload(kind,data){
 if(kind!=='saved'&&kind!=='pins')return data;
 const x=JSON.parse(data);
 x.body='';x.pictures='';
 return JSON.stringify(x);
}
const isLinkRecord=r=>cloudKinds.has(r.kind);
const problem=(code,message)=>Object.assign(Error(message),{code});
const configs=(uid,projectId)=>{
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)||!(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)))throw Error('Configurazione Firebase non valida.');
 const root='projects/'+projectId+'/databases/(default)/documents';
 const path='users/'+uid+'/rootleaf/main';
 return {root,path,base:'https://firestore.googleapis.com/v1/'+root,name:root+'/'+path};
};
const validRevision=r=>Number.isSafeInteger(r)&&r>=1;
function decodeRecord(document, prefix){
 if(!document.name?.startsWith(prefix+'/'))throw Error('Record fuori libreria.');
 const id=document.name.slice(prefix.length+1);
 return {id,...decode(document)};
}
function merge(previous,delta){
 const map=new Map(previous.map(x=>[x.id,x]));
 for(const row of delta)map.set(row.id,row);
 return [...map.values()];
}
function equalPayload(a,b){
 if(a===b)return true;
 try{
  const x=JSON.parse(a),y=JSON.parse(b),xk=Object.keys(x),yk=Object.keys(y);
  return xk.length===yk.length&&xk.every(k=>Object.hasOwn(y,k)&&x[k]===y[k]);
 }catch{return false;}
}
function changes(before,after,rev) {
 const result=[], remaining=new Map(before.map(x=>[x.id,x]));
 for(const r of after){
  const old=remaining.get(r.id);remaining.delete(r.id);
  if(!old||old.deleted||old.kind!==r.kind||!equalPayload(linkPayload(old.kind,old.data),r.data))result.push({...r,rev});
 }
 for(const old of remaining.values())if(!old.deleted)result.push({...old,data:'',deleted:true,rev});
 return result;
}

export function openFirebaseLibrary({getIdToken,uid,projectId,cache,checkpoint,onProgress,signal,fetcher=globalThis.fetch}) {
 const {root,path,base,name}=configs(uid,projectId);
 let state=null;
 async function call(suffix,body){
  if(signal?.aborted)throw signal.reason;
  let token;
  try{token=await getIdToken();}catch(err){
   if(signal?.aborted)throw signal.reason;
   if(/network/.test(err?.code||''))throw problem('network','Connessione a Firebase non disponibile. Riprova con «Rileggi Firebase».');
   throw problem('auth','Sessione Google non valida. Esci e accedi di nuovo.');
  }
  if(!token)throw problem('auth','Accedi con Google per usare Firebase.');
  if(signal?.aborted)throw signal.reason;
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(cancel,45000);
  try{
   const res=await fetcher(base+suffix,{method:body?'POST':'GET',signal:controller.signal,cache:'no-store',
    headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(res.status===404&&!body)return null;
   if(!res.ok){
    const code=(await res.json().catch(()=>({})))?.error?.status;
    if(['ABORTED','FAILED_PRECONDITION','ALREADY_EXISTS'].includes(code))throw conflict();
    if([401,403].includes(res.status))throw problem('auth','Questo account non ha accesso alla libreria Firebase. Usa lo stesso account Google con cui l’hai attivata.');
    if(res.status===429||code==='RESOURCE_EXHAUSTED')throw problem('quota','Firebase ha raggiunto il limite di letture. I dati non sono stati modificati; riprova dopo il ripristino della quota.');
    throw problem('service','Firebase non disponibile ('+res.status+'). Riprova con «Rileggi Firebase».');
   }
   return await res.json();
  }catch(err){
   if(signal?.aborted)throw signal.reason;
   if(controller.signal.aborted)throw problem('network','Firebase non ha risposto in tempo. Riprova con «Rileggi Firebase».');
   if(err instanceof TypeError)throw problem('network','Connessione a Firebase non disponibile. Riprova con «Rileggi Firebase».');
   throw err;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
 }
 async function head(){
  const doc=await call('/'+path);
  if(!doc)return null;
  const h=decode(doc);
  if(h.version!==1||!validRevision(h.revision)||!validGeneration(h.generation)||!doc.updateTime)throw Error('La libreria Firebase ha un formato non supportato.');
  return {...h,updateTime:doc.updateTime};
 }
 const genPath=g=>path+'/generations/'+g;
 async function query(h,after) {
  const parent=genPath(h.generation), prefix=root+'/'+parent+'/records';
  const condition=(op,v)=>({fieldFilter:{field:{fieldPath:'rev'},op,value:{integerValue:String(v)}}});
  const filters=[condition('GREATER_THAN',after),condition('LESS_THAN_OR_EQUAL',h.revision)];
  const onlyLinks={fieldFilter:{field:{fieldPath:'kind'},op:'IN',value:{arrayValue:{values:CLOUD_KINDS.map(stringValue=>({stringValue}))}}}};
  // Cold bootstrap uses only the single-field kind index. Incremental pulls use the
  // existing revision index; any article changes made by an old client are discarded.
  const orderBy=[...(after?[{field:{fieldPath:'rev'},direction:'ASCENDING'}]:[]),{field:{fieldPath:'__name__'},direction:'ASCENDING'}];
  let saved=null;
  try{saved=await checkpoint?.get();}catch{}
  const usable=saved?.key===h.updateTime&&saved.generation===h.generation&&saved.after===after&&saved.scope==='links'
   &&Array.isArray(saved.records)&&Array.isArray(saved.cursor)&&saved.cursor.length===orderBy.length;
  const records=usable?saved.records:[];
  let cursor=usable?saved.cursor:null;
  if(records.length)onProgress?.(records.length);
  for(;;){
   const rows=await call('/'+parent+':runQuery',{structuredQuery:{from:[{collectionId:'records'}],
    where:after?{compositeFilter:{op:'AND',filters}}:onlyLinks,
    orderBy,
    limit:PAGE_SIZE,...(cursor?{startAt:{values:cursor,before:false}}:{})}});
   if(!Array.isArray(rows)||rows.some(x=>x.error))throw problem('service','Firebase ha interrotto la lettura. Riprova con «Rileggi Firebase».');
   const docs=rows.filter(x=>x.document).map(x=>x.document);
   records.push(...docs.map(d=>decodeRecord(d,prefix)).filter(isLinkRecord));
   if(docs.length)onProgress?.(records.length);
   if(docs.length<PAGE_SIZE)return records;
   const last=docs.at(-1), next=[...(after?[{integerValue:last.fields.rev.integerValue}]:[]),{referenceValue:last.name}];
   if(cursor?.at(-1)?.referenceValue===last.name)throw Error('Paginazione Firebase non valida.');
   cursor=next;
   if(signal?.aborted)throw signal.reason;
   try{await checkpoint?.put({key:h.updateTime,generation:h.generation,after,records,cursor,scope:'links'});}catch{}
  }
 }
 async function remember(next){
  if(signal?.aborted)throw signal.reason;state=next;
  // A cache error is not a failed cloud operation.
  if(cache)try{await cache.put(next);}catch{}
  if(signal?.aborted)throw signal.reason;
 }
 async function read(){
  let candidate=state;
  if(!candidate&&cache)try{candidate=await cache.get();}catch{}
  // Old installations may already have the full history. Keep it local, but exclude it
  // from the shared projection so it can never turn into cloud writes or deletions.
  if(Array.isArray(candidate?.records)&&candidate.records.some(r=>!isLinkRecord(r))){
   candidate={...candidate,records:candidate.records.filter(isLinkRecord)};
  }
  for(let i=0;i<3;i++){
   const h=await head();if(!h){state=null;return null;}
   const usable=candidate?.generation===h.generation&&candidate.revision<=h.revision&&Array.isArray(candidate.records);
   if(usable&&candidate.revision===h.revision){
    const library=recordsToLibrary(candidate.records);state=candidate;return {library,revision:h.revision};
   }
   const records=merge(usable?candidate.records:[],await query(h,usable?candidate.revision:0));
   // Filtered queries alone can't guarantee a coherent snapshot if a concurrent update moved a record
   // to a newer revision while the query was running. Confirm the head after the query.
   const observed=await head();
   if(!observed||observed.generation!==h.generation||observed.revision!==h.revision)continue;
   const library=recordsToLibrary(records);
   await remember({generation:h.generation,revision:h.revision,records});
   try{await checkpoint?.put(null);}catch{}
   return {library,revision:h.revision};
  }
  throw conflict();
 }
 async function write(library,expectedRevision){
  const result=await read();
  if(!result||result.revision!==expectedRevision)throw conflict();
  const local=state, next=(await snapshotToRecords({...library,articles:[]})).filter(isLinkRecord)
   .map(r=>({...r,data:linkPayload(r.kind,r.data)}));
  const delta=changes(local.records,next,expectedRevision+1);
  if(!delta.length)return result;
  const h=await head();
  if(!h||h.revision!==expectedRevision||h.generation!==local.generation)throw conflict();
  const {revision,...current}=h;delete current.updateTime;
  const writes=[{update:{name,...fieldsToDoc({...current,revision:expectedRevision+1})},currentDocument:{updateTime:h.updateTime}}];
  for(const {id,...record} of delta)writes.push({update:{name:root+'/'+genPath(h.generation)+'/records/'+id,...fieldsToDoc(record)}});
  const request={writes};
  if(delta.length>400||utf8.encode(JSON.stringify(request)).length>8*1024*1024)throw Error('Troppe modifiche per un unico salvataggio. Nessun dato Firebase è stato modificato.');
  await call(':commit',request);
  const records=merge(local.records,delta);
  await remember({generation:h.generation,revision:expectedRevision+1,records});
  return {library:recordsToLibrary(records),revision:expectedRevision+1};
 }
 async function readCached(){
  if(!cache)return null;
  try{
   const item=await cache.get();
   if(signal?.aborted||!item||!validGeneration(item.generation)||!validRevision(item.revision))return null;
   return recordsToLibrary(item.records.filter(isLinkRecord));
  }catch{return null;}
 }
 return {read,write,readCached};
}
