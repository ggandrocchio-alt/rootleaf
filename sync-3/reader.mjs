import {kindFor,normalizedUrl} from './model.mjs';
const utf=(text)=>String(text||'').trim();
const safeText=(text)=>String(text||'').slice(0,512000);
const children=(el,tag)=>[...el.children].filter(x=>x.localName.toLowerCase()===tag);
const child=(el,...names)=>names.map(n=>children(el,n)[0]).find(Boolean);
const val=(el,...names)=>utf(child(el,...names)?.textContent);
const href=(el,base)=>normalizedUrl(el?.getAttribute('href')||el?.textContent,base);
const rootXml=(xml)=>{
 if(/<!(?:doctype|entity)\b/i.test(xml))throw Error('Il documento XML contiene dichiarazioni non supportate.');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.querySelector('parsererror'))throw Error('XML non valido.');
 return doc.documentElement;
};
export function parseFeed(xml,base){
 const root=rootXml(xml),tag=root.localName.toLowerCase();
 if(!['feed','rss','rdf'].includes(tag))throw Error('Il documento non è un feed RSS o Atom.');
 const channel=tag==='feed'?root:child(root,'channel');if(!channel)throw Error('Feed non valido.');
 const records=tag==='feed'?children(root,'entry'):children(tag==='rdf'?root:channel,'item');
 const articles=records.slice(0,2000).map(e=>{
  const link=href(children(e,'link').find(x=>(x.getAttribute('rel')||'alternate')==='alternate'),base);
  const enc=child(e,'enclosure')||children(e,'link').find(x=>x.getAttribute('rel')==='enclosure')||[...e.getElementsByTagNameNS('*','content')].find(x=>x.hasAttribute('url')&&/^(?:video|audio)\//i.test(x.getAttribute('type')||''));
  const media=normalizedUrl(enc?.getAttribute('url')||enc?.getAttribute('href'),base);
  const thumb=[...e.getElementsByTagNameNS('*','thumbnail')][0];const cover=normalizedUrl(thumb?.getAttribute('url'),base);
  const stamp=Date.parse(val(e,'published','pubdate','updated','date'));
  const body=child(e,'encoded','content','description','summary');
  const html=body?.children.length?[...body.childNodes].map(n=>new XMLSerializer().serializeToString(n)).join(''):body?.textContent;
  const title=val(e,'title').slice(0,4096)||'Senza titolo';
  return {key:(val(e,'id','guid')||link||media||title+' '+(stamp||'')).slice(0,8192), title,body:safeText(html),link:link||media,published:Number.isFinite(stamp)&&stamp>0?stamp:0,kind:kindFor(link,media,enc?.getAttribute('type')||''),play_url:media,cover};
 });
 return {title:val(channel,'title').slice(0,400)||new URL(base).hostname,description:val(channel,'description','subtitle').slice(0,4000),articles,url:base};
}
export function parseOpml(xml,data,next){
 const root=rootXml(xml);if(root.localName.toLowerCase()!=='opml')throw Error('Non è un file OPML.');
 const body=child(root,'body');if(!body)throw Error('File OPML senza voci.');
 const visited=new Set(data.feeds.map(x=>x.url));
 let result=0;
 const walk=(el,folder,depth)=>{
  if(depth>70||data.feeds.length>=24000||data.folders.length>=24000)return;
  for(const node of children(el,'outline')){
   const raw=node.getAttribute('xmlUrl')||node.getAttribute('xmlurl');
   const url=normalizedUrl(raw);
   const title=(node.getAttribute('title')||node.getAttribute('text')||'Fonti').trim().replace(/\s+/g,' ').slice(0,65)||'Fonti';
   if(url&&!visited.has(url)){visited.add(url);data.feeds.push({id:next(data.feeds),folder,name:title,url,archived:false});result++;}
   else if(!raw&&children(node,'outline').length){
    let item=data.folders.find(f=>f.parent===folder&&f.name===title);
    if(!item){item={id:next(data.folders),parent:folder,name:title};data.folders.push(item);}
    walk(node,item.id,depth+1);
   }
  }
 };
 walk(body,1,0);return result;
}
const allowed=new Set('p h1 h2 h3 h4 h5 h6 blockquote br hr b u i s strong em code pre ul ol li dl dt dd figure figcaption img a div span table tbody td tr th'.split(' '));
const removed=new Set(['script','style','iframe','video','audio','svg','canvas','math','template','form','input','button','object','embed','meta','link','base']);
export function safeBody(raw,base){
 const template=document.createElement('template');template.innerHTML=String(raw||'');
 const out=document.createDocumentFragment();
 const copy=(node,dest,depth=0)=>{
  if(depth>70)return;
  if(node.nodeType===3){dest.append(document.createTextNode(node.data));return;}
  if(node.nodeType!==1||removed.has(node.localName))return;
  const tag=node.localName;
  if(!allowed.has(tag)){for(const n of node.childNodes)copy(n,dest,depth+1);return;}
  const el=document.createElement(tag);
  if(tag==='a'){
   const u=normalizedUrl(node.getAttribute('href'),base);if(u){el.href=u;el.target='_blank';el.rel='noopener noreferrer';}
  }
  if(tag==='img'){
   const u=normalizedUrl(node.getAttribute('src')||node.getAttribute('data-src'),base);
   if(!u||!u.startsWith('https:'))return;
   el.src=u;el.alt=node.getAttribute('alt')||'';el.loading='lazy';el.referrerPolicy='no-referrer';
  }
  for(const n of node.childNodes)copy(n,el,depth+1);
  dest.append(el);
 };
 for(const n of template.content.childNodes)copy(n,out);
 return out;
}
