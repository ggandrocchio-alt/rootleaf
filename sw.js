const SCOPE=self.registration.scope;
const PREFIX='rootleaf-pages:'+SCOPE+':';
const CACHE=PREFIX+'3';
const ASSETS=new Set(['./','./index.html','./sincronizzazione.html','./style.css','./sync-3/app.mjs','./sync-3/firebase-auth.mjs','./sync-3/firebase-config.mjs','./sync-3/firebase-store.mjs','./sync-3/firebase-records.mjs','./sync-3/model.mjs','./sync-3/reader.mjs','./icon.svg','./icon-192.png','./icon-512.png','./manifest.webmanifest'].map(x=>new URL(x,SCOPE).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...ASSETS])).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);url.search='';
 if(event.request.method!=='GET'||!ASSETS.has(url.href))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{
   const r=await fetch(event.request);
   if(r.ok&&r.type==='basic') await cache.put(url.href,r.clone());
   return r;
  }catch{return (await cache.match(url.href))||Response.error();}
 })());
});
