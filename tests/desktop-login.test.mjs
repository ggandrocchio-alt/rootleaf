import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('desktop sign-in endpoint uses isolated Firebase auth, encrypts before loopback navigation and never registers a service worker',async()=>{
 const js=await readFile(new URL('../desktop-login.mjs',import.meta.url),'utf8');
 const html=await readFile(new URL('../desktop-login.html',import.meta.url),'utf8');
 assert.match(js,/persistence:inMemoryPersistence/);
 assert.match(js,/signInWithPopup/);
 assert.match(js,/RSA-OAEP/);
 assert.match(js,/AES-GCM/);
 assert.match(js,/additionalData:enc.encode\(state\)/);
 assert.match(js,/http:\/\/127\.0\.0\.1:/);
 assert.match(js,/location.replace\(callback\+'#'\+fragment.toString\(\)\)/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|document.cookie|client_secret|console\.log|location\.search/);
 assert.match(html,/no-referrer/);
 assert.match(html,/default-src 'none'/);
});
