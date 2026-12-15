import {parseLibrary, empty, identity, exportLibrary} from './model.mjs';

export const syncKinds = ['folders','feeds','articles','saved','boards','pins'];
const linkFields = {folders:'parent',feeds:'folder',articles:'source',pins:'board_id'};
const targets = {folders:'folders',feeds:'folders',articles:'feeds',pins:'boards'};
const enc = new TextEncoder();
const stableId = async (seed, kind, key) =>
 'r_'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify([seed,kind,key])))),v=>v.toString(16).padStart(2,'0')).join('');

export async function makeSeedRecords(snapshot, migrationId) {
 if(!/^[a-zA-Z0-9_-]{16,80}$/.test(migrationId))throw Error('Identificativo migrazione non valido.');
 return snapshotToRecords(snapshot);
}

export async function snapshotToRecords(snapshot) {
 // IDs match across signed-in clients, irrespective of SQLite/IndexedDB IDs or row order.
 const data=parseLibrary(JSON.parse(exportLibrary(snapshot))), ids=Object.fromEntries(syncKinds.map(kind=>[kind,new Map()])), output=[];
 const folders=new Map(data.folders.map(f=>[f.id,f]));
 const nameKey=s=>s.trim().normalize('NFC').toLowerCase();
 const setId=async(kind,key,id)=>{
  const v=await stableId('rootleaf-v1',kind,key);
  ids[kind].set(id,v);return v;
 };
 async function folderId(id){
  if(id===1)return null;
  if(ids.folders.has(id))return ids.folders.get(id);
  const x=folders.get(id);
  return setId('folders',[await folderId(x.parent),nameKey(x.name)],id);
 }
 for(const f of data.folders)await folderId(f.id);
 const canonical=u=>identity(u);
 await Promise.all(['feeds','boards','saved'].flatMap(kind=>data[kind].map((r,i)=>
  setId(kind,kind==='boards'?nameKey(r.name):canonical(r.url),r.id??i))));
 await Promise.all(['articles','pins'].flatMap(kind=>data[kind].map((r,i)=>
  setId(kind,kind==='articles'?[ids.feeds.get(r.source),r.key]:[ids.boards.get(r.board_id),canonical(r.url)],i))));
 const unique=new Set();
 for(const kind of syncKinds){
  for(const [index,row] of data[kind].entries()){
   const payload={...row};delete payload.id;
   const field=linkFields[kind];
   if(field){payload[field]=(targets[kind]==='folders'&&row[field]===1)?null:ids[targets[kind]].get(row[field]);if(payload[field]===undefined)throw Error('Riferimento non valido.');}
   const data=JSON.stringify(payload);
   if(enc.encode(data).length>850000)throw Error('Una risorsa supera il limite consentito per la sincronizzazione.');
   const id=ids[kind].get(row.id??index);
   if(unique.has(id))throw Error('Risorse duplicate nella libreria.');
   unique.add(id);
   output.push({id,kind,data,rev:1,deleted:false});
  }
 }
 return output;
}

export function recordsToLibrary(records) {
 if(!Array.isArray(records)||records.length>500000)throw Error('Elenco di risorse non valido.');
 const library=empty(), ids=Object.fromEntries(syncKinds.map(kind=>[kind,new Map()])), seen=new Set();
 const alive=records.filter(r=>{
  if(!r||!syncKinds.includes(r.kind)||!/^r_[a-f0-9]{64}$/.test(r.id)||!Number.isSafeInteger(r.rev)||r.rev<1||typeof r.deleted!=='boolean'||seen.has(r.id))throw Error('Record cloud non valido.');
  seen.add(r.id);return !r.deleted;
 });
 for(const r of alive)ids[r.kind].set(r.id,ids[r.kind].size+2);
 for(const r of alive){
  if(typeof r.data!=='string'||enc.encode(r.data).length>850000)throw Error('Contenuto cloud non valido.');
  const payload=JSON.parse(r.data);
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Contenuto cloud non valido.');
  delete payload.id;
  const field=linkFields[r.kind];
  if(field){
   const target=targets[r.kind], ref=payload[field];
   if(ref===null&&target==='folders')payload[field]=1;
   else if(ids[target].has(ref))payload[field]=ids[target].get(ref);
   else throw Error('Riferimento cloud mancante.');
  }
  if(['folders','feeds','boards'].includes(r.kind))payload.id=ids[r.kind].get(r.id);
  library[r.kind].push(payload);
 }
 return parseLibrary(library);
}
