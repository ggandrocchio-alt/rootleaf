import config from './firebase-config.mjs';
export const configured = !!(config?.apiKey && config?.authDomain && config?.projectId && config?.appId);
const sdkUrl='https://www.gstatic.com/firebasejs/11.10.0/';
export async function startGoogleAuth(onSession) {
 if(!configured)return null;
 const [appSdk,authSdk]=await Promise.all([
  import(sdkUrl+'firebase-app.js'),import(sdkUrl+'firebase-auth.js')
 ]);
 const app=appSdk.initializeApp(config,'rootleaf');
 const auth=authSdk.getAuth(app);
 try{await authSdk.setPersistence(auth,authSdk.browserLocalPersistence);}catch{await authSdk.setPersistence(auth,authSdk.inMemoryPersistence);}
 const provider=new authSdk.GoogleAuthProvider();
 provider.setCustomParameters({prompt:'select_account'});
 let first;
 const ready=new Promise(resolve=>{first=resolve;});
 const unsub=authSdk.onAuthStateChanged(auth,user=>{
  onSession(user?{uid:user.uid,projectId:config.projectId,getIdToken:()=>user.getIdToken()}:null);
  first();
 });
 await ready;
 return {signIn:()=>authSdk.signInWithPopup(auth,provider),signOut:()=>authSdk.signOut(auth),close:unsub};
}
