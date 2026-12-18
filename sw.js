const version='tp-golf-west-16';
const root=self.registration.scope;
const files=['./', ...Array.from({length:18},(_,i)=>(i+1)+'.jpg'),'manifest.webmanifest','tp180.png','tp192.png','tp512.png'].map(p=>new URL(p,root).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(version);
 for(let i=0;i<files.length;i+=5) await Promise.all(files.slice(i,i+5).map(async url=>{
  const r=await fetch(url,{cache:'reload',credentials:'same-origin'});
  if(!r.ok) throw Error('HTTP '+r.status);
  if(url===root){if(!(await r.clone().text()).includes('id="tpInstall"')) throw Error('shell')}
  else if(url.endsWith('webmanifest')) await r.clone().json();
  else if(!r.headers.get('content-type')?.startsWith('image/')) throw Error('image');
  await cache.put(url,r);
 }));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await self.clients.claim();
 for(const k of await caches.keys()) if(k.startsWith('tp-golf-west-')&&k!==version) await caches.delete(k);
})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==self.location.origin)return;
 const key=e.request.mode==='navigate'&&[root,root+'index.html'].includes(u.origin+u.pathname)?root:u.href;
 if(files.includes(key))e.respondWith(caches.open(version).then(async c=>await c.match(key)||fetch(e.request)));
});
self.addEventListener('message',e=>{
 if(e.data!=='verify')return;
 e.waitUntil((async()=>{
 const c=await caches.open(version);
 const absent=[];
 for(const url of files)if(!await c.match(url))absent.push(url);
 if(absent.length){await c.addAll(absent.map(u=>new Request(u,{cache:'reload'})))}
 for(const url of files)if(!await c.match(url))throw Error();
 e.ports[0].postMessage(true)
 })().catch(()=>e.ports[0].postMessage(false)));
});
