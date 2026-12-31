// Atualiza radares-base.json uma vez por semana (GitHub Actions).
// Fontes abertas: lista oficial da Prefeitura de Curitiba (Setran, fiscalização eletrônica)
// e OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL) para Curitiba e região metropolitana.
// Nada vem de apps proprietários.
import fs from 'node:fs';

const ARQ = 'radares-base.json';
const BBOX = [-50.1, -26.05, -48.85, -24.95]; // oeste, sul, leste, norte (Curitiba e RMC)
const UA = 'radar-e-rota/1.0 (app pessoal; atualizacao semanal)';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

let velho = {};
try { velho = JSON.parse(fs.readFileSync(ARQ, 'utf8')); } catch (e) {}

const ent = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&ccedil;/g, 'ç').replace(/&atilde;/g, 'ã').trim();

async function curitiba() {
  const U = 'https://transito.curitiba.pr.gov.br/fiscalizacaoeletronica';
  let h;
  try {
    const r = await fetch(U, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error('Curitiba HTTP ' + r.status);
    h = await r.text();
  } catch (e) {
    console.log('fetch Curitiba falhou:', e.message, e.cause && (e.cause.code || e.cause.message));
    const { execFileSync } = await import('node:child_process');
    h = execFileSync('curl', ['-sS', '-L', '-m', '90', '-A', UA, U], { encoding: 'utf8', maxBuffer: 5e7 });
  }
  const q = "(?:'|&#39;|&#039;|&apos;)";
  const re = new RegExp('verNoMapa\\(' + q + '(-?[\\d.]+)' + q + ',\\s*' + q + '(-?[\\d.]+)' + q + '\\)', 'g');
  let m, prev = 0; const out = [];
  while ((m = re.exec(h))) {
    const ch = h.slice(prev, m.index); prev = re.lastIndex;
    const sp = [...ch.matchAll(/icn-velocidade-(\d+)/g)].map(x => +x[1]);
    const vel = /title=.Velocidade controlada/.test(ch);
    const sin = /title=.(Avan(ç|&#231;|&ccedil;)o de sinal|Parada na faixa)/.test(ch);
    const g = k => { const x = [...ch.matchAll(new RegExp('lbl' + k + '_\\d+[^>]*>([^<]*)', 'g'))].pop(); return x ? ent(x[1]) : ''; };
    if (!vel && !sin) continue; // só velocidade e sinal vermelho (faixa exclusiva, peso etc. ficam de fora)
    const lat = +m[1], lon = +m[2];
    if (!(lat < -24 && lat > -27 && lon < -48 && lon > -51)) continue;
    out.push([g('Identificacao'), lat, lon, vel && sp.length ? sp[sp.length - 1] : 0, g('Local')]);
  }
  if (out.length < 50) throw new Error('Curitiba: poucos radares lidos (' + out.length + ')');
  return out;
}

const parseLim = v => { if (!v) return 0; const m = String(v).match(/\d+/); if (!m) return 0; let n = +m[0]; if (/mph/.test(v)) n = Math.round(n * 1.609); return n; };

async function osm() {
  const [w, s, e, n] = BBOX, b = `(${s},${w},${n},${e})`;
  const q = `[out:json][timeout:180];(node["highway"="speed_camera"]${b};node["enforcement"="maxspeed"]${b};relation["enforcement"="maxspeed"]${b};relation["enforcement"="traffic_signals"]${b};node["speed_camera"]${b};);out body;>;out skel qt;`;
  for (const u of OVERPASS) {
    try {
      const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA } });
      if (!r.ok) continue;
      const j = await r.json(); if (!j || !j.elements) continue;
      const nodes = {}; j.elements.filter(x => x.type === 'node').forEach(x => nodes[x.id] = x);
      const out = {};
      j.elements.forEach(x => {
        if (x.type === 'node' && x.tags && (x.tags.highway === 'speed_camera' || x.tags.enforcement === 'maxspeed' || x.tags.speed_camera)) out['n' + x.id] = ['n' + x.id, x.lat, x.lon, parseLim(x.tags.maxspeed), x.tags.direction || ''];
        if (x.type === 'relation' && x.members) { const dev = x.members.find(mm => mm.role === 'device' && mm.type === 'node') || x.members.find(mm => mm.type === 'node'); const nd = dev && nodes[dev.ref]; if (nd && !out['n' + nd.id]) out['r' + x.id] = ['r' + x.id, nd.lat, nd.lon, parseLim(x.tags && x.tags.maxspeed), '']; }
      });
      return Object.values(out);
    } catch (e) { console.log('overpass falhou', u, e.message); }
  }
  throw new Error('OpenStreetMap indisponível');
}

const novo = { v: 1, bbox: BBOX, atualizado: velho.atualizado || null, oficial: velho.oficial || [], oficialData: velho.oficialData || null, osm: velho.osm || [], osmData: velho.osmData || null,
  fontes: { oficial: 'Prefeitura de Curitiba, Setran: transito.curitiba.pr.gov.br/fiscalizacaoeletronica', osm: '© colaboradores do OpenStreetMap, ODbL (openstreetmap.org/copyright)' } };
const hoje = new Date().toISOString().slice(0, 10);
let mudou = false;
try { const c = await curitiba(); console.log('Curitiba:', c.length); novo.oficial = c; novo.oficialData = hoje; mudou = true; } catch (e) { console.log('Curitiba falhou:', e.message, e.cause && (e.cause.code || e.cause.message)); }
try { const o = await osm(); console.log('OSM:', o.length); novo.osm = o; novo.osmData = hoje; mudou = true; } catch (e) { console.log('OSM falhou:', e.message); }
if (!mudou) { console.log('Nada atualizado'); process.exit(0); }
novo.atualizado = hoje;
// quantos radares entraram e saíram desde a última lista (para o aviso no celular)
const dif = (a, b) => { const A = new Set((a || []).map(x => String(x[0]))), B = new Set((b || []).map(x => String(x[0]))); let n = 0, s = 0; B.forEach(x => { if (!A.has(x)) n++; }); A.forEach(x => { if (!B.has(x)) s++; }); return [n, s]; };
const [on_, os_] = dif(velho.osm, novo.osm), [fn_, fs_] = dif(velho.oficial, novo.oficial);
novo.mud = { novos: on_ + fn_, sairam: os_ + fs_, de: velho.atualizado || null };
console.log('mudou', novo.mud);
fs.writeFileSync(ARQ, JSON.stringify(novo));
console.log('ok', novo.oficial.length, novo.osm.length);
