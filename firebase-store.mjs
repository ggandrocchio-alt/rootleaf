import {recordsToLibrary,snapshotToRecords} from './firebase-records.mjs';
const utf8=new TextEncoder();
const fieldsToDoc=x=>({fields:Object.fromEntries(Object.entries(x).map(([k,v])=>[k, typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:{stringValue:v}]))});
const decode=x=>Object.fromEntries(Object.entries(x.fields||{}).map(([k,v])=>[k,'integerValue'in v?Number(v.integerValue):'booleanValue'in v?v.booleanValue:v.stringValue]));
const validGeneration=g=>typeof g==='string'&&/^g_[A-Za-z0-9_-]{16,68}$/.test(g);
const conflict=()=>Object.assign(Error('La libreria su Firebase è cambiata. Le modifiche locali non sono state sovrascritte.'),{code:'conflict'});
const timeout=(outer)=>outer?AbortSignal.any([outer,AbortSignal.timeout(35000)]):AbortSignal.timeout(35000);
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
  if(!old||old.deleted||old.kind!==r.kind||!equalPayload(old.data,r.data))result.push({...r,rev});
 }
 for(const old of remaining.values())if(!old.deleted)result.push({...old,data:'',deleted:true,rev});
 return result;
}

export function openFirebaseLibrary({getIdToken,uid,projectId,cache,signal,fetcher=globalThis.fetch}) {
 const {root,path,base,name}=configs(uid,projectId);
 let state=null;
 async function call(suffix,body){
  signal?.throwIfAborted();
  const token=await getIdToken();
  if(!token)throw Error('Accedi con Google per usare Firebase.');
  signal?.throwIfAborted();
  const res=await fetcher(base+suffix,{method:body?'POST':'GET',signal:timeout(signal),cache:'no-store',
   headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(res.status===404&&!body)return null;
  if(!res.ok){
   const code=(await res.json().catch(()=>({})))?.error?.status;
   if(['ABORTED','FAILED_PRECONDITION','ALREADY_EXISTS'].includes(code))throw conflict();
   if([401,403].includes(res.status))throw Error('Questo account non ha accesso alla libreria Firebase.');
   if(res.status===429)throw Error('Limite Firebase raggiunto. Le modifiche non sono state inviate.');
   throw Error('Firebase non disponibile ('+res.status+').');
  }
  return res.json();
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
  const filters=after?[condition('GREATER_THAN',after),condition('LESS_THAN_OR_EQUAL',h.revision)]:[condition('LESS_THAN_OR_EQUAL',h.revision)];
  const rows=await call('/'+parent+':runQuery',{structuredQuery:{from:[{collectionId:'records'}],
   where:filters.length===1?filters[0]:{compositeFilter:{op:'AND',filters}},
   orderBy:[{field:{fieldPath:'rev'},direction:'ASCENDING'}]}});
  if(!Array.isArray(rows))throw Error('Risposta Firebase non valida.');
  return rows.filter(x=>x.document).map(x=>decodeRecord(x.document,prefix));
 }
 async function remember(next){
  signal?.throwIfAborted();state=next;
  // A cache error is not a failed cloud operation.
  if(cache)try{await cache.put(next);}catch{}
  signal?.throwIfAborted();
 }
 async function read(){
  let candidate=state;
  if(!candidate&&cache)try{candidate=await cache.get();}catch{}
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
   return {library,revision:h.revision};
  }
  throw conflict();
 }
 async function write(library,expectedRevision){
  const result=await read();
  if(!result||result.revision!==expectedRevision)throw conflict();
  const local=state, next=await snapshotToRecords(library);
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
 return {read,write};
}
