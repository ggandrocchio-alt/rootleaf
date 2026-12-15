export const format='radice-rss-library';
export const names=['folders','feeds','articles','saved','tvLists','tvChannels','boards','pins'];
export const shapes={
 folders:'id parent name',feeds:'id folder name url archived',articles:'source key title body link published seen kind play_url cover archived',
 saved:'url title body savedAt seen pictures archived',tvLists:'id name url archived',tvChannels:'list_id title group_name url archived',boards:'id name',
 pins:'board_id url title kind preview savedAt archived body pictures seen'
};
const numbers=new Set('id parent folder source published savedAt list_id board_id'.split(' '));
const flags=new Set(['seen','archived']);
const time=new Set(['published','savedAt']);
const cap=(k)=>['articles','pins','tvChannels'].includes(k)?150000:24000;
const max=(k)=>k==='name'?400:k==='key'?8192:['body','pictures'].includes(k)?512000:['url','link','play_url','cover','preview'].includes(k)?32768:4096;
export const empty=()=>Object.fromEntries([['format',format],['version',5],...names.map(n=>[n,[]])]);
export function parseLibrary(raw){
 if(!raw||![format,'radice-rss-backup'].includes(raw.format)||raw.version!==5)throw Error('Serve un file di libreria o backup Rootleaf versione 5.');
 const out=empty();
 for(const kind of names){
  if(!Array.isArray(raw[kind])||raw[kind].length>cap(kind))throw Error('Sezione non valida: '+kind);
  for(const item of raw[kind]){
   if(!item||typeof item!=='object'||Array.isArray(item))throw Error('Voce non valida: '+kind);
   const fields={};
   for(const k of shapes[kind].split(' ')){
    const v=item[k]??(flags.has(k)?false:numbers.has(k)?0:'');
    if(numbers.has(k)?!Number.isSafeInteger(v)||v<(time.has(k)?0:1):flags.has(k)?typeof v!=='boolean':typeof v!=='string'||v.length>max(k))throw Error('Campo non valido: '+kind+'.'+k);
    fields[k]=v;
   }
   out[kind].push(fields);
  }
  if(out[kind].some(r=>Object.hasOwn(r,'id'))&&new Set(out[kind].map(r=>r.id)).size!==out[kind].length)throw Error('Identificativi duplicati: '+kind);
 }
 const folders=new Map(out.folders.map(x=>[x.id,x.parent]));
 if(folders.has(1))throw Error('Cartella radice non valida.');
 for(const id of folders.keys()){
  let current=id;const visited=new Set();
  while(current!==1){if(!folders.has(current)||visited.has(current)||visited.size>100)throw Error('Gerarchia cartelle non valida.');visited.add(current);current=folders.get(current);}
 }
 const sets=Object.fromEntries(['feeds','boards','tvLists'].map(k=>[k,new Set(out[k].map(x=>x.id))]));
 if(out.feeds.some(x=>x.folder!==1&&!folders.has(x.folder))||out.articles.some(x=>!sets.feeds.has(x.source))||out.pins.some(x=>!sets.boards.has(x.board_id))||out.tvChannels.some(x=>!sets.tvLists.has(x.list_id)))throw Error('Il file contiene riferimenti mancanti.');
 return out;
}
export function normalizedUrl(input,base){
 try{const u=new URL(String(input||''),base);if(!input||!['https:','http:'].includes(u.protocol)||u.username||u.password)return '';return u.href;}catch{return '';}
}
export function youtubeId(input){
 const safe=normalizedUrl(input);if(!safe)return '';
 const u=new URL(safe),p=u.pathname.split('/'), h=u.hostname;
 const v=h==='youtu.be'?p[1]:['www.youtube.com','youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(h)?p[1]==='watch'?u.searchParams.get('v'):['shorts','embed','live'].includes(p[1])?p[2]:null:null;
 return /^[\w-]{11}$/.test(v||'')?v:'';
}
export const nextId=(list)=>list.reduce((max,x)=>Math.max(max,x.id),1)+1;
export const identity=(url)=>{const s=normalizedUrl(url);if(!s)return String(url||'');const u=new URL(s);u.hash='';return u.href;};
export const mergeEntries=(data,source,entries)=>{
 const keys=new Set(data.articles.filter(a=>a.source===source).map(a=>a.key));let count=0;
 for(const entry of entries){if(keys.has(entry.key))continue;keys.add(entry.key);data.articles.push({...entry,source,seen:false,archived:false});count++;}
 return count;
};
export function kindFor(link,media='',type=''){
 if(youtubeId(link)||youtubeId(media))return 'youtube';
 if(/^audio\//i.test(type)||/\.(?:mp3|m4a|ogg|opus|aac|wav)(?:[?#]|$)/i.test(media||link))return 'podcast';
 if(/^video\//i.test(type)||/\.(?:mp4|webm|mov|m4v|m3u8)(?:[?#]|$)/i.test(media||link))return 'video';
 if(/^image\//i.test(type)||/\.(?:gif|webp|png|jpe?g|avif)(?:[?#]|$)/i.test(media||link))return 'image';
 return 'article';
}
export function exportLibrary(data){
 const portable=parseLibrary(data);
 portable.articles=portable.articles.map(x=>['article','video','podcast','youtube','torrent'].includes(x.kind)?x:{...x,kind:'article'});
 portable.pins=portable.pins.filter(x=>!['tv','tv-vod'].includes(x.kind))
   .map(x=>['link','image','gif','video','torrent'].includes(x.kind)?x:{...x,kind:'link'});
 const text=JSON.stringify(portable);
 if(new TextEncoder().encode(text).length>64*1024*1024)throw Error('La libreria supera il limite di 64 MB.');
 return text;
}
export function descendants(folders,id){
 const found=new Set([id]);for(let i=0;i<101;i++){const n=found.size;for(const f of folders)if(found.has(f.parent))found.add(f.id);if(n===found.size)break;}return found;
}
