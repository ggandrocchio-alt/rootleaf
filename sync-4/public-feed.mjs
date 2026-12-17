// GitHub Pages can read only public feeds that explicitly allow browser requests.
const idPattern=/^UC[A-Za-z0-9_-]{22}$/;
const youtube=/^(?:(?:www|m|music)\.)?youtube\.com$/i;
const maxBytes=2_000_000;
const unapproved=/\.(?:localhost|local|internal|lan|home|test|invalid|example|onion|arpa|nip\.io|sslip\.io)$/i;
function publicHttps(raw){
 let u;
 try{u=new URL(raw);}catch{throw Error('Inserisci l’indirizzo HTTPS del feed.');}
 if(u.protocol==='http:')u.protocol='https:';
 if(u.protocol!=='https:'||u.port||u.username||u.password||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname)||unapproved.test(u.hostname))
  throw Error('Usa un indirizzo HTTPS pubblico, senza credenziali.');
 u.hash='';return u;
}
export function directFeedTarget(value){
 const raw=String(value??'').trim();
 if(!raw||raw.length>2048)throw Error('Inserisci l’indirizzo HTTPS del feed.');
 if(raw.startsWith('@'))throw Error('Su GitHub Pages serve l’indirizzo Atom di YouTube o il link del canale con ID UC…');
 const expanded=/^r\/[A-Za-z0-9_]+\/?$/.test(raw)?'https://www.reddit.com/'+raw.replace(/\/$/,'')+'/new/.rss':/^[a-z][a-z\d+.-]*:\/\//i.test(raw)?raw:'https://'+raw;
 const u=publicHttps(expanded);
 if(youtube.test(u.hostname)){
  const id=u.pathname.match(/^\/channel\/(UC[A-Za-z0-9_-]{22})(?:\/|$)/)?.[1];
  if(idPattern.test(id||''))return 'https://www.youtube.com/feeds/videos.xml?channel_id='+id;
  if(!/^\/(?:xml\/)?feeds\/videos\.xml$/.test(u.pathname))throw Error('Su GitHub Pages serve l’indirizzo Atom di YouTube o il link del canale con ID UC…');
 }else if(u.hostname==='youtu.be')throw Error('Un link video non è un feed. Su GitHub Pages usa l’indirizzo Atom del canale.');
 return u.href;
}
async function readCapped(response){
 if(Number(response.headers.get('content-length'))>maxBytes||!response.body)throw Error('Feed vuoto o più grande di 2 MB.');
 const reader=response.body.getReader(), decoder=new TextDecoder();let n=0,xml='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   n+=value.length;if(n>maxBytes)throw Error('Il feed supera 2 MB.');
   xml+=decoder.decode(value,{stream:true});
  }
  return xml+decoder.decode();
 }finally{await reader.cancel().catch(()=>{});}
}
export async function fetchDirectFeed(input,{signal,request=fetch}={}){
 const url=directFeedTarget(input),host=new URL(url).hostname;
 const local=new AbortController();
 const stop=()=>local.abort(signal?.reason);
 if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
 const timer=setTimeout(()=>local.abort(),15000);
 try{
  const response=await request(url,{mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:local.signal});
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('La fonte ha risposto con errore '+response.status+'.');}
  const xml=await readCapped(response);
  return {xml,url};
 }catch(err){
  if(signal?.aborted)throw signal.reason??err;
  if(local.signal.aborted)throw Error(host+' non ha risposto entro 15 secondi.');
  if(err instanceof TypeError){
   const failure=Error('Non posso leggere direttamente '+host+': la fonte o la rete non permette al browser di accedere al feed. Le voci già scaricate restano disponibili.');
   failure.code='feed-direct';throw failure;
  }
  throw err;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
}
