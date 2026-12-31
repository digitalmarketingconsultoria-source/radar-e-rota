const C='mapa-radares-v67',META='mapa-radares-meta';
const APP=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','maplibre-gl.js','maplibre-gl.css'];
const LIB=['https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js','https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(APP).then(()=>Promise.all(LIB.map(u=>fetch(u,{mode:'cors'}).then(r=>r.ok&&c.put(u,r)).catch(()=>{}))))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k!==META&&k.startsWith('mapa-radares-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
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

// Aviso no celular quando os radares de Curitiba e região mudam (lista de toda segunda)
async function metaLe(){try{const c=await caches.open(META);const r=await c.match('aviso');return r?await r.json():{}}catch(e){return {}}}
async function metaGrava(o){const c=await caches.open(META);await c.put('aviso',new Response(JSON.stringify(o),{headers:{'Content-Type':'application/json'}}))}
async function checaRadares(teste){const m=await metaLe();if(!m.on&&!teste)return;let j=null;
  if(!teste){try{const r=await fetch('radares-base.json',{cache:'no-cache'});j=await r.json()}catch(e){return}if(!j||!j.atualizado||j.atualizado===m.at)return}
  const n=teste?3:((j.mud&&j.mud.novos)||0),s=teste?1:((j.mud&&j.mud.sairam)||0);
  if(!teste){m.at=j.atualizado;await metaGrava(m);if(!n&&!s)return}
  const corpo=(teste?'Teste: ':'')+(n===1?'1 radar novo':n+' radares novos')+' e '+(s===1?'1 saiu':s+' saíram')+' em Curitiba e região. Toque para abrir o mapa.';
  await self.registration.showNotification('Radar & Rota: radares atualizados',{body:corpo,icon:'icon-192.png',badge:'icon-192.png',tag:'radares',lang:'pt-BR'})}
self.addEventListener('periodicsync',e=>{if(e.tag==='radares')e.waitUntil(checaRadares())});
self.addEventListener('message',e=>{if(e.data==='testeAviso')e.waitUntil(checaRadares(true));else if(e.data==='checarRadares')e.waitUntil(checaRadares())});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l)if(c.url.indexOf('/radar-e-rota/')>=0&&'focus' in c)return c.focus();return clients.openWindow('./')}))});
