import config from './firebase-config.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {initializeAuth,inMemoryPersistence,browserPopupRedirectResolver,GoogleAuthProvider,signInWithPopup,signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

const login=document.querySelector('#login'),status=document.querySelector('#status');
const enc=new TextEncoder();
const b64=data=>btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
let callback,state,publicKey,auth;
try{
 const params=new URLSearchParams(location.hash.slice(1));
 history.replaceState(null,'',location.pathname);
 state=params.get('state');const key=params.get('key');const port=Number(params.get('port'));
 if(params.get('v')!=='1'||!state||!/^[A-Za-z0-9_-]{43}$/.test(state)||!key||!/^[A-Za-z0-9_-]{350,700}$/.test(key)||!Number.isInteger(port)||port<1024||port>65535)throw Error('invalid');
 callback='http://127.0.0.1:'+port+'/rootleaf/oauth';
 publicKey=await crypto.subtle.importKey('spki',decode(key),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 const app=initializeApp(config,'rootleaf-desktop-login');
 auth=initializeAuth(app,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
 login.disabled=false;status.textContent='Connessione pronta.';
}catch{status.textContent='Richiesta non valida. Chiudi questa pagina e riprova dall’app Rootleaf.';}
login.addEventListener('click',async()=>{
 login.disabled=true;status.textContent='Scegli il tuo account Google…';
 try{
  const provider=new GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  const result=await signInWithPopup(auth,provider);
  const credential=GoogleAuthProvider.credentialFromResult(result);
  const token=credential?.idToken;
  if(typeof token!=='string'||token.length<10||token.length>12000)throw Error('missing');
  const raw=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12));
  const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const wrapped=await crypto.subtle.encrypt({name:'RSA-OAEP'},publicKey,raw);
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(state)},aes,enc.encode(JSON.stringify({token,state})));
  await signOut(auth).catch(()=>{});
  status.textContent='Accesso ricevuto. Torna a Rootleaf.';
  const fragment=new URLSearchParams({v:'1',state,key:b64(wrapped),iv:b64(iv),data:b64(ciphertext)});
  location.replace(callback+'#'+fragment.toString());
 }catch{
  await signOut(auth).catch(()=>{});
  status.textContent='Accesso interrotto o non riuscito. Riprova.';
  login.disabled=false;
 }
});
