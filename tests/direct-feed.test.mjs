import test from 'node:test';
import assert from 'node:assert/strict';
import {directFeedTarget,fetchDirectFeed} from '../sync-4/public-feed.mjs';
test('uses public HTTPS without credentials; canonicalizes known YouTube channel IDs',()=>{
 assert.equal(directFeedTarget('http://example.org/rss'),'https://example.org/rss');
 const id='UCabcdefghijklmnopqrstuv';
 assert.equal(directFeedTarget('https://www.youtube.com/channel/'+id+'/videos'),'https://www.youtube.com/feeds/videos.xml?channel_id='+id);
 for(const target of ['https://localhost/a','https://192.168.0.1/a','https://secret.office.internal/rss','https://a:b@example.org/rss','https://example.org:8080/rss'])assert.throws(()=>directFeedTarget(target),/pubblico/);
 assert.throws(()=>directFeedTarget('@example'),/indirizzo Atom/);
});
test('requests the actual source, never a proxy and never credentials',async()=>{
 const target='https://example.org/rss';
 const result=await fetchDirectFeed(target,{request:async (url,opt)=>{
  assert.equal(url,target);assert.equal(opt.mode,'cors');assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'error');
  return new Response('<rss version="2.0"><channel/></rss>');
 }});
 assert.match(result.xml,/^<rss/);assert.equal(result.url,target);
});
test('does not silently fall back to another origin when direct access fails',async()=>{
 let calls=0;
 await assert.rejects(fetchDirectFeed('https://example.org/rss',{request:async()=>{calls++;throw new TypeError('Failed to fetch');}}),{code:'feed-direct'});
 assert.equal(calls,1);
});
