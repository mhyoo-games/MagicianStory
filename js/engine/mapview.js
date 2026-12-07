// 지역 맵 그리기 (LimeZu Modern Interiors): 바닥은 한 장의 그림판에 바닥 타일을 깔고, 벽(WALL)은 2칸 높이 벽면 + 어두운 천장,
// 가구·소품은 세운 그림판으로 세운다. 지역마다 모습은 assets/lz/skins.json.
import * as THREE from 'three';
import { THEMES } from '../data/world.js';
import { G as T_G, PATH, WATER, WALL, VOID, LAVA, ICE, WIND, FLOOR, STONE, tileAt } from '../mapgen.js';
import { LZ, cv, crop, trim, filt, Pix, hex, shade, lzProp, lzRoom, lzAnim, lzCat } from './sheets.js';
import { sprite, canvasTex, PX } from './models.js';

const T = 16;
function hsh(x, y) { return (((x * 73856093) ^ (y * 19349663)) >>> 0) % 997; }
export const skinOf = (A) => (LZ.skins.skins[A.id] || LZ.skins.skins.t_lumina);

export function buildMapView(A) {
  const root = new THREE.Group();
  const th0 = THEMES[A.theme], sk = skinOf(A);
  const view = { root, gates: {}, objs: {}, finds: {}, updaters: [], fades: [], theme: th0, cave: !!(A.cave || th0.indoor), dark: A.cave ? 1 - (th0.amb ?? 0.7) * 0.6 : th0.indoor ? 0.5 : 0, lightCol: th0.light || '#ffd8a8' };
  const ground = paintGround(A, sk, th0);
  const gm = new THREE.Mesh(new THREE.PlaneGeometry(A.w, A.h), new THREE.MeshBasicMaterial({ map: canvasTex(ground) }));
  gm.rotation.x = -Math.PI / 2; gm.position.set(A.w / 2, 0, A.h / 2); root.add(gm);
  view.bg = sk.void || '#14101a';
  overlays(A, view);
  propsView(A, th0, sk, view);
  view.update = (dt, t, focus) => {
    for (const u of view.updaters) u(dt, t);
    for (const f of view.fades) {
      const behind = focus.z < f.z - 0.2 && focus.z > f.z - f.h && Math.abs(focus.x - f.x) < f.w / 2 + 0.2;
      const want = behind ? 0.42 : 1; f.k += (want - f.k) * Math.min(1, dt * 9);
      const tr = f.k < 0.98; f.m.transparent = tr; f.m.opacity = f.k; f.m.alphaTest = tr ? 0.05 : 0.5; f.m.depthWrite = !tr;
    }
    for (const gt of Object.values(view.gates)) if (gt.open < gt.target) { gt.open = Math.min(1, gt.open + dt * 1.2); gt.grp.position.y = -gt.open * 3; gt.grp.visible = gt.open < 1; }
  };
  return view;
}

// ───────── 바닥 그림판 ─────────
const CEIL = '#2a2430', CEIL_EDGE = '#4e4558';
function paintGround(A, sk, th) {
  const W = A.w, H = A.h, c = cv(W * T, H * T), g = c.getContext('2d');
  const D = LZ.skins.defaults;
  const floor = lzRoom('f:' + sk.floor), path = lzRoom('f:' + (sk.path || sk.floor)), ice = lzRoom('f:' + D.ice), stone = lzRoom('f:' + D.stone), wall = lzRoom('w:' + sk.wall);
  const k = (x, y) => tileAt(A, x, y);
  const lay = (blk, x, y) => g.drawImage(blk, (x % 3) * T, (y % 2) * T, T, T, x * T, y * T, T, T);
  const isOpen = (kk) => kk !== WALL && kk !== VOID;
  const town = A.kind === 'town';
  const houseSpot = (x, y) => town && !(x <= 0 || y <= 1 || x >= W - 1 || y >= H - 2);
  // 1) 바닥
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const kk = A.t[y * W + x];
    if (kk === WATER || kk === LAVA) { liquid(g, x, y, kk === LAVA, sk, k(x, y - 1) !== kk); continue; }
    if (kk === VOID) { voidCell(g, x, y, sk, th, k(x, y - 1)); continue; }
    if (kk === ICE) { lay(ice, x, y); continue; }
    if (kk === STONE) { lay(stone, x, y); continue; }
    if (kk === WALL) { if (houseSpot(x, y)) lay(floor, x, y); continue; }
    lay(kk === PATH && town ? path : floor, x, y);
    if (kk === PATH && !town) { g.fillStyle = 'rgba(40,24,40,0.07)'; g.fillRect(x * T, y * T, T, T); }
  }
  // 디딤판 테두리
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A.t[y * W + x] === STONE) {
    g.fillStyle = 'rgba(0,0,0,0.5)'; if (k(x, y + 1) !== STONE) g.fillRect(x * T, y * T + T - 3, T, 3); if (k(x - 1, y) !== STONE) g.fillRect(x * T, y * T, 1, T); if (k(x + 1, y) !== STONE) g.fillRect(x * T + T - 1, y * T, 1, T); if (k(x, y - 1) !== STONE) g.fillRect(x * T, y * T, T, 1);
  }
  // 2) 벽: 바닥 바로 위 두 칸은 벽면(아래칸 = 걸레받이, 위칸 = 윗단), 그 위는 천장
  const inW = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? true : A.t[y * W + x] === WALL && !houseSpot(x, y);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inW(x, y) || x < 0) continue;
    if (x >= W || y >= H) continue;
    let d = 1; while (y + d < H && inW(x, y + d)) d++;
    const open = y + d < H;
    if (open && d <= 2) {
      g.drawImage(wall, T, d === 1 ? T : 0, T, T, x * T, y * T, T, T);
      // 벽이 끝나는 옆면에 그림자
      g.fillStyle = 'rgba(0,0,0,0.35)';
      if (!inW(x - 1, y)) g.fillRect(x * T, y * T, 2, T);
      if (!inW(x + 1, y)) g.fillRect(x * T + T - 2, y * T, 2, T);
      continue;
    }
    g.fillStyle = CEIL; g.fillRect(x * T, y * T, T, T);
    g.fillStyle = CEIL_EDGE;
    if (!inW(x - 1, y)) g.fillRect(x * T, y * T, 3, T);
    if (!inW(x + 1, y)) g.fillRect(x * T + T - 3, y * T, 3, T);
    if (!inW(x, y - 1)) g.fillRect(x * T, y * T, T, 3);
    if (open && d === 3) { g.fillStyle = '#6a6070'; g.fillRect(x * T, y * T + T - 2, T, 2); } // 벽 윗단 가장자리
  }
  // 벽에 붙여 세운 가구 (벽 칸 위에 그려서 길을 막지 않는다)
  const along = (sk.props || []).flatMap((t) => [...lzCat(t, 'tall'), ...lzCat(t, 'wide')]).filter((id) => { const r = LZ.props.sprites[id]; return r && r[3] >= 20 && r[3] <= 52 && r[2] <= 64; });
  if (along.length) {
    let nextX = 2;
    for (let x = 1; x < W - 1; x++) for (let y = 2; y < H; y++) {
      if (!inW(x, y) || inW(x, y + 1) || y + 1 >= H) continue;
      if (x < nextX || town && y > 3) continue;
      const hh = hsh(x * 3, y * 5 + A.w);
      if (hh % 3) continue;
      const id = along[hh % along.length], im = lzProp(id);
      const wcells = Math.ceil(im.width / T); let ok = true;
      for (let k = 0; k < wcells; k++) if (!inW(x + k, y) || inW(x + k, y + 1)) ok = false;
      if (!ok) continue;
      g.drawImage(im, x * T + Math.floor((wcells * T - im.width) / 2), y * T + T - im.height + 2);
      nextX = x + wcells + 1 + (hh % 3);
    }
  }
  // 벽 아래 바닥에 진 그림자
  for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) if (isOpen(A.t[y * W + x]) && inW(x, y - 1)) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x * T, y * T, T, 4); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x * T, y * T + 4, T, 3); }
  // 3) 바람길 (환풍구 바람)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A.t[y * W + x] === WIND) { g.fillStyle = 'rgba(220,255,240,0.25)'; g.fillRect(x * T, y * T, T, T); g.fillStyle = 'rgba(60,70,80,0.5)'; if ((x + y) % 4 === 0) g.fillRect(x * T + 3, y * T + 3, 10, 10); }
  // 4) 바닥 깔개 (러그·매트) — 꽃 자리에 가끔
  const rugs = (sk.props || []).flatMap((t) => lzCat(t, 'rug'));
  if (rugs.length) for (const p of A.props) if (p.kind === 'flower' && (p.v + p.x * 3 + p.y) % 11 === 0) {
    const r = lzProp(rugs[(p.x * 7 + p.y) % rugs.length]); if (r.width > 40 || r.height > 40) continue;
    g.globalAlpha = 0.95; g.drawImage(r, p.x * T, p.y * T); g.globalAlpha = 1;
  }
  return c;
}
// 낭떠러지: 옥상이면 아래로 보이는 밤 도시, 아니면 깜깜한 구멍
function voidCell(g, x, y, sk, th, up) {
  const X = x * T, Y = y * T, h = hsh(x, y);
  g.fillStyle = sk.void || '#07050a'; g.fillRect(X, Y, T, T);
  if (sk.void) { if (h % 3 === 0) { g.fillStyle = ['#ffe8a0', '#a0d0ff', '#ffb070'][h % 3 === 0 ? (h >> 2) % 3 : 0]; g.fillRect(X + (h % 13), Y + ((h >> 3) % 13), 2, 2); } }
  if (up !== VOID && up !== WALL) { g.fillStyle = 'rgba(120,120,140,0.9)'; g.fillRect(X, Y, T, 3); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(X, Y + 3, T, 3); }
}
// 물 · 용암: 물결무늬를 직접 찍는다
function liquid(g, x, y, lava, sk, shore) {
  const X = x * T, Y = y * T, h = hsh(x, y);
  const base = lava ? ['#c8401a', '#e8641e', '#ff9a2a', '#ffd860'] : sk.murky ? ['#3a5a4a', '#4a6e58', '#6a8e70', '#9ab8a0'] : ['#2e6ec8', '#3c86de', '#64a8ee', '#bfe4ff'];
  g.fillStyle = base[0]; g.fillRect(X, Y, T, T);
  g.fillStyle = base[1]; for (let i = 0; i < 4; i++) { const yy = (i * 4 + (h % 3)) % 16; g.fillRect(X + ((h >> i) % 6), Y + yy, 8 + (i % 3) * 2, 2); }
  g.fillStyle = base[2]; for (let i = 0; i < 3; i++) { const xx = (h * (i + 3)) % 13, yy = (h * (i + 7)) % 14; g.fillRect(X + xx, Y + yy, lava ? 2 : 3, 1); }
  if (lava) { g.fillStyle = base[3]; g.fillRect(X + (h % 12), Y + ((h >> 2) % 12), 2, 2); g.fillStyle = 'rgba(60,20,10,0.5)'; if (h % 3 === 0) g.fillRect(X + (h % 9), Y + ((h >> 3) % 10), 5, 3); }
  if (shore) { g.fillStyle = lava ? 'rgba(60,16,8,0.7)' : 'rgba(10,30,60,0.45)'; g.fillRect(X, Y, T, 3); g.fillStyle = lava ? 'rgba(255,230,120,0.5)' : 'rgba(255,255,255,0.35)'; g.fillRect(X, Y + 4, T, 1); }
}
function overlays(A, view) {
  const cells = (kind) => { const out = []; for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) if (A.t[y * A.w + x] === kind) out.push([x, y]); return out; };
  const flat = (list, m, uvK) => {
    const geo = new THREE.BufferGeometry(), p = [], uv = [], ix = []; let v = 0;
    for (const [x, y] of list) { p.push(x, 0.02, y, x + 1, 0.02, y, x + 1, 0.02, y + 1, x, 0.02, y + 1); if (uvK) uv.push(x / 2, y / 2, (x + 1) / 2, y / 2, (x + 1) / 2, (y + 1) / 2, x / 2, (y + 1) / 2); ix.push(v, v + 2, v + 1, v, v + 3, v + 2); v += 4; }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (uvK) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix);
    const o = new THREE.Mesh(geo, m); view.root.add(o); return o;
  };
  const lava = cells(LAVA);
  if (lava.length) { const m = new THREE.MeshBasicMaterial({ color: '#ff6a20', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }); flat(lava, m); view.updaters.push((dt, t) => { m.opacity = 0.14 + Math.sin(t * 2.2) * 0.1; }); }
  const wind = cells(WIND);
  if (wind.length) {
    const c = cv(32, 32), g = c.getContext('2d'); g.fillStyle = '#e8fff6';
    for (const [yy, xx] of [[8, 4], [22, 16]]) { g.fillRect(xx, yy, 12, 2); g.fillRect(xx, yy - 2, 2, 2); g.fillRect(xx, yy + 2, 2, 2); g.fillRect(xx + 2, yy - 4, 2, 2); g.fillRect(xx + 2, yy + 4, 2, 2); }
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
    flat(wind, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.75, depthWrite: false }), 1);
    view.updaters.push((dt, t) => { tex.offset.x = (t * 1.6) % 1; });
  }
  const water = cells(WATER);
  if (water.length) { const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending }); flat(water, m); view.updaters.push((dt, t) => { m.opacity = 0.04 + Math.sin(t * 1.3) * 0.04; }); }
}

// ───────── 세워 놓는 그림 ─────────
const SPR = new Map();
function spr(key, make) { if (!SPR.has(key)) SPR.set(key, make()); return SPR.get(key); }
function stand(view, c, x, z, o = {}) {
  const s = sprite(c, { sink: o.sink ?? 2 / PX });
  if (o.fade) { s.material = s.material.clone(); view.fades.push({ x, z, w: s.userData.w, h: s.userData.h, m: s.material, k: 1 }); }
  s.position.set(x, 0, z); view.root.add(s); return s;
}
const pool = (sk, kind) => (sk.props || []).flatMap((t) => lzCat(t, kind));
function propsView(A, th, sk, view) {
  const tall = pool(sk, 'tall'), small = pool(sk, 'small'), wide = pool(sk, 'wide');
  const books = lzCat('classroom_and_library', 'tall');
  const pick = (list, p, salt = 0) => list[((p.v ?? 0) * 31 + p.x * 7 + p.y * 13 + salt) % list.length];
  for (const p of A.props) {
    const x = p.x + 0.5, z = p.y + 0.85;
    const tallOrWide = () => ((p.x + p.y) % 4 === 0 && wide.length ? pick(wide, p) : pick(tall.length ? tall : small, p));
    if (p.kind === 'tree') stand(view, lzProp(tallOrWide()), x, z, { fade: 1, sink: 0 });
    else if (p.kind === 'bush') stand(view, lzProp(pick(small.length ? small : tall, p, 3)), x, z, { fade: 1, sink: 0 });
    else if (p.kind === 'rock') stand(view, lzProp(pick(small.length ? small : tall, p, 5)), x, z, { sink: 0 });
    else if (p.kind === 'spire' || p.kind === 'stalagmite') stand(view, lzProp(pick(tall.length ? tall : small, p, 7)), x, z, { fade: 1, sink: 0 });
    else if (p.kind === 'icerock') stand(view, spr('ice' + pick(tall, p, 9), () => refilter(lzProp(pick(tall, p, 9)), { hue: 180, sat: 0.4, bright: 1.45 })), x, z, { sink: 0 });
    else if (p.kind === 'shelf') stand(view, lzProp(pick(books.length ? books : tall, p)), x, z, { fade: 1, sink: 0 });
    else if (p.kind === 'brazier') {
      // 퍼즐 촛대: 꺼지면 회색, 켜지면 촛불이 흔들린다
      const g = new THREE.Group(); g.position.set(x, 0, z - 0.3);
      const fr = lzAnim('candle'), off = spr('candle_off', () => refilter(fr[0], { sat: 0, bright: 0.45 }));
      const big = (c) => spr('cbig' + fr.indexOf(c) + (c === off ? 'o' : ''), () => { const o = cv(c.width * 2, c.height * 2), og = o.getContext('2d'); og.imageSmoothingEnabled = false; og.drawImage(c, 0, 0, o.width, o.height); return o; });
      const cand = sprite(big(off), { sink: 0 }); g.add(cand);
      const glow = sprite(glowDot('#ffc870'), { anchor: 'center', blend: 1, add: 1, scale: 2 }); glow.position.set(0, 1.9, 0.05); glow.visible = false; g.add(glow);
      const num = labelSprite('?'); num.position.set(0, 2.9, 0.05); num.visible = false; g.add(num);
      view.root.add(g);
      let lit = false, fi = -1;
      view.updaters.push((dt, t) => { if (!lit) return; const f = Math.floor(t * 8) % fr.length; if (f !== fi) { fi = f; cand.material.map = canvasTex(big(fr[f])); } glow.material.opacity = 0.6 + Math.sin(t * 9) * 0.2; });
      (view.objs[p.puzzle] = view.objs[p.puzzle] || []).push({ kind: 'brazier', g, fire: glow, num, x: p.x, y: p.y, light(on) { lit = !!on; glow.visible = lit; if (!lit) cand.material.map = canvasTex(big(off)); } });
    } else if (p.kind === 'crystal') {
      // 퍼즐 수정 → 옛날 텔레비전: 꺼지면 어둡고, 켜지면 화면이 반짝인다
      const fr = lzAnim('tv2'), off = spr('tv_off', () => refilter(fr[0], { sat: 0, bright: 0.4 }));
      const g = new THREE.Group(); g.position.set(x, 0, z);
      const tv = sprite(off, { sink: 0, scale: 1.3 }); g.add(tv);
      const glow = sprite(glowDot('#7ad8ff'), { anchor: 'center', blend: 1, add: 1, scale: 1.8 }); glow.position.set(0, 1.4, 0.05); glow.visible = false; g.add(glow);
      view.root.add(g);
      let on = false, fi = -1;
      view.updaters.push((dt, t) => { if (!on) return; const f = Math.floor(t * 6 + p.x) % fr.length; if (f !== fi) { fi = f; tv.material.map = canvasTex(fr[f]); } glow.material.opacity = 0.5 + Math.sin(t * 4 + p.x) * 0.25; });
      (view.objs[p.puzzle] = view.objs[p.puzzle] || []).push({ kind: 'crystal', g, x: p.x, y: p.y, setOn(val) { on = !!val; glow.visible = on; if (!on) tv.material.map = canvasTex(off); } });
    } else if (p.kind === 'warpstone') {
      // 순간이동 비석 → 마법 엘리베이터
      const g = new THREE.Group(); g.position.set(x, 0, z);
      const fr = lzAnim('elevator');
      const el = sprite(fr[0], { sink: 0, scale: 1.6 }); g.add(el);
      const glow = sprite(glowDot('#8ad8ff'), { anchor: 'center', blend: 1, add: 1, scale: 2.4 }); glow.position.set(0, 3.1, 0.05); g.add(glow);
      view.root.add(g);
      let fi = 0;
      view.updaters.push((dt, t) => { const cyc = (t * 4) % 40; const f = cyc < fr.length ? Math.floor(cyc) : cyc < 20 ? fr.length - 1 : Math.max(0, fr.length - 1 - Math.floor(cyc - 20)); if (f !== fi) { fi = f; el.material.map = canvasTex(fr[Math.min(fr.length - 1, f)]); } glow.material.opacity = 0.55 + Math.sin(t * 2) * 0.3; });
    }
  }
  for (const s of A.signs) stand(view, spr(s.tablet ? 'tablet' : 'sign', () => (s.tablet ? tablet() : sign())), s.x + 0.5, s.y + 0.8, { sink: 0 });
  for (const f of A.finds) {
    const g = new THREE.Group(); g.position.set(f.x, 0, f.y + 0.3);
    if (f.pet) g.add(sprite(lzAnim('toybox')[0], { sink: 0 }));
    else if (f.id.startsWith('herb')) g.add(sprite(spr('herb', () => refilter(lzProp(pool(sk, 'small')[0] || lzCat('generic', 'small')[0]), { hue: 90, bright: 1.25, sat: 1.4 })), { sink: 0 }));
    else if (f.id.startsWith('trav')) g.add(sprite(spr('trav', () => frozenMan()), { sink: 0 }));
    const sp = sprite(glowDot('#fff6a0'), { anchor: 'center', blend: 1, add: 1, scale: 0.9 }); sp.position.set(0, 2.1, 0.1); g.add(sp);
    view.root.add(g); view.finds[f.id] = g;
    view.updaters.push((dt, t) => { sp.position.y = 2.1 + Math.sin(t * 3) * 0.15; sp.material.opacity = 0.6 + Math.sin(t * 5) * 0.3; });
  }
  for (const h of A.houses) {
    const c = spr('house_' + h.kind + A.id, () => (h.kind === 'tower' ? examHall(sk) : booth(h.kind, sk)));
    const zz = h.kind === 'tower' ? h.y + 2.95 : h.y + 1.95;
    stand(view, c, h.x + 0.5, zz, { fade: 1, sink: 0 });
    if (h.role && h.role !== 'exam') { const ic = { 'shop:potion': '🧪', 'shop:staff': '📖', 'shop:cloth': '👕', 'shop:general': '🎒', smith: '🔧', pet: '🐾', quest: '📜' }[h.role]; if (ic) { const sg = labelSprite(ic, true); sg.position.set(h.x + 0.5 + 3.1, 2.4, zz + 0.1); view.root.add(sg); } }
  }
  for (const [x, y] of A.lamps || []) {
    stand(view, spr('lamp', () => lampPost()), x + 0.5, y + 0.8, { sink: 0 });
    const gl = sprite(glowDot('#ffd890'), { anchor: 'center', blend: 1, add: 1, scale: 1.8 }); gl.position.set(x + 0.5, 2.25, y + 0.85); view.root.add(gl);
  }
  for (const g of A.gates) {
    const grp = new THREE.Group();
    for (let y = g.y0; y <= g.y1; y++) { const s = sprite(spr(g.boss ? 'bars_b' : 'bars', () => bars(!!g.boss)), { sink: 0 }); s.position.set(g.x + 0.5, 0, y + 0.9); grp.add(s); }
    view.root.add(grp); view.gates[g.puzzle] = { grp, open: 0, target: 0 };
  }
}
// 상가 가게 한 칸 (집 자리 7×4칸): 차양 + 벽 + 가게 가구
const AWN = { potion: ['#e05a5a', '#fff4f0'], staff: ['#6a5ac8', '#f4f0ff'], cloth: ['#d870a8', '#fff0f8'], general: ['#4a9ad8', '#f0f8ff'], smith: ['#6a6a78', '#e8e8f0'], pet: ['#f0a040', '#fff8e8'], hall: ['#8a6a4a', '#f8f0e0'], house: ['#5ab08a', '#f0fff8'] };
function booth(kind, sk) {
  const W = 112, H = 96, c = cv(W, H), g = c.getContext('2d');
  const th = LZ.skins.shops[kind] || 'generic';
  const wall = lzRoom('w:' + sk.wall);
  for (let x = 0; x < W; x += T) { g.drawImage(wall, T, 0, T, T, x, 22, T, T); g.drawImage(wall, T, T, T, T, x, 38, T, T); }
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 22, 2, 32); g.fillRect(W - 2, 22, 2, 32);
  // 가게 가구: 양옆에 큰 것, 가운데 넓은 것(계산대)
  const tall = lzCat(th, 'tall'), wide = lzCat(th, 'wide'), small = lzCat(th, 'small');
  const put = (id, cx, by) => { if (!id) return; const s = lzProp(id); g.drawImage(s, Math.round(cx - s.width / 2), by - s.height); };
  const h = hsh(kind.length, sk.floor[0] + sk.floor[1]);
  put(tall[h % Math.max(1, tall.length)], 16, 86); put(tall[(h + 3) % Math.max(1, tall.length)], W - 16, 86);
  put(wide[h % Math.max(1, wide.length)] || small[0], W / 2, 92);
  // 줄무늬 차양 + 간판 줄
  const [a, b] = AWN[kind] || AWN.house;
  for (let x = 0; x < W; x += 8) { g.fillStyle = (x / 8) % 2 ? b : a; g.fillRect(x, 8, 8, 12); g.beginPath(); g.arc(x + 4, 20, 4, 0, Math.PI); g.fill(); }
  g.fillStyle = shadeHex(a, 0.6); g.fillRect(0, 4, W, 4);
  g.fillStyle = 'rgba(24,16,24,1)'; g.fillRect(0, 3, W, 1);
  return c;
}
// 시험장 건물 입구 (탑 자리 5×6칸)
function examHall(sk) {
  const W = 80, H = 112, c = cv(W, H), g = c.getContext('2d');
  const wall = lzRoom('w:' + sk.wall);
  for (let y = 24; y < H; y += T) for (let x = 0; x < W; x += T) g.drawImage(wall, T, y >= H - T ? T : 0, T, T, x, y, T, T);
  const p = new Pix(W, H), O = [24, 16, 24, 255];
  p.poly([[0, 26], [40, 2], [79, 26]], [70, 80, 160]); p.rect(0, 24, 79, 27, [56, 64, 140]);
  p.rect(24, 70, 55, H - 1, [60, 50, 70]); p.rect(26, 72, 53, H - 1, [140, 170, 210]); p.rect(39, 72, 40, H - 1, [60, 50, 70]);
  for (const x of [28, 42]) p.rect(x, 76, x + 9, 96, [190, 220, 245]);
  p.rect(18, 40, 61, 56, [250, 236, 190]); p.rect(20, 42, 59, 54, [70, 80, 160]);
  p.disc(40, 8, 3, [255, 230, 140]);
  p.outline(O); g.drawImage(p.toCanvas(), 0, 0);
  g.fillStyle = '#fff4c8'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('시험장', 40, 52);
  return c;
}
const shadeHex = (h, k) => { const [r, gg, b] = hex(h); return `rgb(${r * k | 0},${gg * k | 0},${b * k | 0})`; };
function refilter(c, f) { if (!f) return c; const o = cv(c.width, c.height), g = o.getContext('2d'); g.filter = filt(f); g.drawImage(c, 0, 0); return o; }
const DOTS = new Map();
export function glowDot(col) {
  if (DOTS.has(col)) return DOTS.get(col);
  const c = cv(16, 16), g = c.getContext('2d'), [r, gg, b] = hex(col);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5) / 8; if (d < 1) { g.fillStyle = `rgba(${r},${gg},${b},${(Math.round((1 - d) * 4) / 4).toFixed(2)})`; g.fillRect(x, y, 1, 1); } }
  DOTS.set(col, c); return c;
}

// ── 코드로 그린 작은 물건 (검은 테두리로 에셋과 맞춤) ──
const O = [24, 16, 24, 255];
function sign() { const p = new Pix(16, 20); p.rect(7, 8, 8, 19, [110, 74, 44]); p.rect(1, 2, 14, 10, [176, 128, 76]); p.rect(2, 3, 13, 9, [200, 150, 92]); for (const y of [5, 7]) p.line(4, y, 11, y, [120, 84, 50]); p.outline(O); return p.toCanvas(); }
function tablet() { const p = new Pix(18, 22); p.rect(2, 2, 15, 21, [130, 130, 140]); p.rect(3, 3, 14, 20, [160, 160, 172]); for (let y = 6; y < 18; y += 3) p.line(5, y, 12, y, [90, 150, 220]); p.rect(1, 19, 16, 21, [100, 100, 110]); p.outline(O); return p.toCanvas(); }
function pedestal() { const p = new Pix(18, 12); p.rect(2, 3, 15, 11, [96, 96, 110]); p.rect(3, 3, 14, 5, [130, 130, 148]); p.outline(O); return p.toCanvas(); }
function lampPost() { const p = new Pix(14, 40); p.rect(6, 10, 7, 39, [70, 66, 74]); p.rect(3, 37, 10, 39, [80, 76, 86]); p.poly([[2, 10], [4, 1], [9, 1], [11, 10]], [250, 236, 200]); p.rect(3, 9, 10, 10, [220, 200, 160]); p.outline(O); return p.toCanvas(); }
function bars(boss) { const p = new Pix(16, 40), c = boss ? [140, 90, 220] : [90, 90, 104]; for (const x of [2, 7, 12]) p.rect(x, 4, x + 1, 39, c); p.rect(0, 2, 15, 5, boss ? [90, 50, 150] : [110, 80, 56]); p.rect(0, 20, 15, 21, shade(c, 0.8)); if (boss) for (const x of [4, 9]) p.rect(x, 8, x + 1, 36, [200, 160, 255, 120]); p.outline(O); return p.toCanvas(); }
function shelf(v) { const p = new Pix(16, 34), books = [[168, 60, 60], [60, 90, 160], [70, 140, 80], [200, 168, 80], [140, 90, 168]]; p.rect(0, 0, 15, 33, [110, 74, 46]); for (let k = 0; k < 3; k++) { const y = 3 + k * 10; p.rect(1, y, 14, y + 8, [60, 40, 26]); for (let b = 0; b < 6; b++) p.rect(2 + b * 2, y + 1 + ((b + v) % 2), 3 + b * 2, y + 8, books[(b + k + v) % 5]); } p.outline(O); return p.toCanvas(); }
function warpStone() { const p = new Pix(24, 44); p.ellipse(1, 34, 22, 43, [100, 100, 116]); p.poly([[7, 38], [6, 14], [12, 8], [18, 14], [17, 38]], [130, 130, 146]); p.poly([[9, 36], [9, 15], [12, 11], [12, 36]], [160, 160, 176]); for (let y = 18; y < 34; y += 4) p.line(10, y, 14, y, [120, 210, 255]); p.poly([[12, 0], [16, 5], [12, 10], [8, 5]], [140, 220, 255]); p.point(11, 3, [255, 255, 255]); p.outline(O); return p.toCanvas(); }
function frozenMan() { const p = new Pix(22, 34); p.rect(3, 2, 18, 33, [190, 230, 250, 200]); p.ellipse(7, 4, 14, 12, [240, 210, 180]); p.rect(6, 13, 15, 26, [120, 80, 60]); p.rect(7, 27, 9, 32, [70, 50, 40]); p.rect(12, 27, 14, 32, [70, 50, 40]); for (let y = 4; y < 32; y += 6) p.line(4, y, 6, y - 2, [255, 255, 255]); p.outline([40, 80, 120, 255]); return p.toCanvas(); }
export function labelSprite(text, big) {
  const c = cv(32, 32), g = c.getContext('2d');
  const draw = (tx, col = '#fff') => { g.clearRect(0, 0, 32, 32); g.fillStyle = 'rgba(20,14,30,0.85)'; g.beginPath(); g.arc(16, 16, 13, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 2; g.stroke(); g.font = '16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(tx, 16, 17); };
  draw(text);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Mesh(new THREE.PlaneGeometry(big ? 1.4 : 1.1, big ? 1.4 : 1.1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  s.userData.setText = (tx) => { draw(tx, '#ffe28a'); t.needsUpdate = true; };
  return s;
}
