const cacheName='payday-shell-v14';
const urls=['./','./index.html','./app.mjs','./vault.mjs','./engine.mjs','./charts.mjs','./language.mjs','./style.css','./apple-touch-icon.png','./icon-192.png','./icon-512.png','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(urls)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('payday-shell-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith(caches.open(cacheName).then(async c=>(await c.match(e.request))||fetch(e.request).catch(async error=>{if(e.request.mode==='navigate')return c.match('./index.html');throw error})))});
