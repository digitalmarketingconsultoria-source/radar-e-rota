const C='mapa-radares-v66';
const APP=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','maplibre-gl.js','maplibre-gl.css'];
const LIB=['https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js','https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(APP).then(()=>Promise.all(LIB.map(u=>fetch(u,{mode:'cors'}).then(r=>r.ok&&c.put(u,r)).catch(()=>{}))))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k.startsWith('mapa-radares-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// tenta a rede por no máximo 3 s; sem sinal, abre a cópia guardada no celular
const comPrazo=(p,ms)=>new Promise((ok,no)=>{const h=setTimeout(()=>no(new Error('prazo')),ms);p.then(r=>{clearTimeout(h);ok(r)},e=>{clearTimeout(h);no(e)})});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET')return;
  const meu=u.origin===location.origin, lib=u.hostname==='unpkg.com';
  if(!meu&&!lib)return;
  if(meu&&u.pathname.endsWith('radares-base.json')){e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));return}
  if(meu&&(e.request.mode==='navigate'||u.pathname.endsWith('index.html')||u.pathname.endsWith('/'))){
    const rede=fetch(u.href,{cache:'no-cache'}).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put('index.html',cp))}return r});
    e.respondWith(comPrazo(rede,3000).catch(()=>caches.match('index.html').then(m=>m||rede)));return}
  e.respondWith(caches.match(e.request,{ignoreSearch:meu}).then(m=>m||fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r})));
});
