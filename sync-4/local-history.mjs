import {identity} from './model.mjs';
function feedKey(f){return identity(f?.url||'');}
const pinKey=(name,url)=>JSON.stringify([String(name||'').trim().normalize('NFC').toLowerCase(),identity(url)]);
export function collectLocal(library){
 const links=new Map(library.feeds.map(x=>[x.id,feedKey(x)]));
 const boards=new Map(library.boards.map(x=>[x.id,x.name]));
 return {
  articles:library.articles.flatMap(x=>links.get(x.source)?[{url:links.get(x.source),row:x}]:[]),
  saved:library.saved.filter(x=>x.body||x.pictures).map(x=>[identity(x.url),{body:x.body,pictures:x.pictures}]),
  pins:library.pins.filter(x=>x.body||x.pictures).map(x=>[pinKey(boards.get(x.board_id),x.url),{body:x.body,pictures:x.pictures}])
 };
}
export function attachLocal(library,local){
 if(!local)return library;
 const links=new Map(library.feeds.map(x=>[feedKey(x),x.id]));
 const boards=new Map(library.boards.map(x=>[x.id,x.name]));
 const articles=(local.articles||[]).flatMap(({url,row})=>links.has(url)?[{...row,source:links.get(url)}]:[]);
 const saved=new Map(local.saved||[]),pins=new Map(local.pins||[]);
 return {...library,articles,saved:library.saved.map(x=>({...x,...saved.get(identity(x.url))})),
  pins:library.pins.map(x=>({...x,...pins.get(pinKey(boards.get(x.board_id),x.url))}))};
}
export function sharedLibrary(library){
 return {...library,articles:[],saved:library.saved.map(x=>({...x,body:'',pictures:''})),pins:library.pins.map(x=>({...x,body:'',pictures:''}))};
}
