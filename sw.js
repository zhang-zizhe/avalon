const version='avalon-static-2.1.0';
const release='2.1.0';
const files=[
  "./",
  "./index.html",
  "./public/style.css",
  "./public/table.css",
  "./public/config.js",
  "./public/en.js",
  "./public/data.js",
  "./public/table.js",
  "./public/reconnect.js",
  "./web/mqtt.min.js",
  "./web/crypto.js",
  "./web/engine.js",
  "./web/online.js",
  "./public/app.js",
  "./public/moon.svg",
  "./public/art/lake.svg",
  "./public/art/title.woff"
];
const urls=files.map(f=>new URL(f,self.registration.scope).href);
async function refresh(cache,url) {
  const source=new URL(url);
  source.searchParams.set('v',version);
  const response=await fetch(source,{cache:'no-cache'});
  if(!response.ok)throw Error('HTTP '+response.status);
  await cache.put(url,response.clone());
  return response;
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(version);
  await Promise.all(urls.map(url=>refresh(cache,url)));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('avalon-static-')&&key!==version)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  // Let a newer HTML release load its own assets even while this worker
  // still controls the tab. Never put invitation URLs in the cache.
  const requested=u.searchParams.get('v');
  if(requested&&requested!==release)return;
  u.search='';
  if(e.request.method!=='GET'||!urls.includes(u.href))return;
  e.respondWith((async()=>{
    const cache=await caches.open(version);
    if(u.pathname.endsWith('/')||/\.(html|js|css)$/.test(u.pathname)){
      try{return await refresh(cache,u.href)}catch{}
    }
    return (await cache.match(u.href))||fetch(e.request);
  })());
});
