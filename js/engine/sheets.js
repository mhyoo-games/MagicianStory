// 그림 모음: LimeZu Modern Interiors(유료, 출처 limezu.itch.io)로 만든 묶음 그림(assets/lz)을 불러와
// 사람(몸·눈·옷·머리·소품을 겹쳐 그림), 움직이는 물건, 가구·바닥·벽을 꺼내 준다.
// 마법으로 생긴 괴물(슬라임·유령·정령·골렘·용 등)과 마법 탄은 art.js가 코드로 그린다.
import { Pix, hex, shade, tint, makeCanvas } from './pix.js';
import * as ART from './art.js';

export const IMG = {};
export const LZ = {};
const ATLAS = ['props', 'room', 'people', 'anims'];

export async function loadImages(base = '', onP = () => {}) {
  let done = 0; const total = ATLAS.length * 2 + 1;
  const tick = () => onP(++done / total);
  const json = (f) => fetch(`${base}assets/lz/${f}.json`).then((r) => { if (!r.ok) throw new Error('못 불러옴: ' + f); tick(); return r.json(); });
  const img = (f) => new Promise((res, rej) => { const im = new Image(); im.onload = () => { tick(); res(im); }; im.onerror = () => rej(new Error('그림을 못 불러옴: ' + f)); im.src = `${base}assets/lz/${f}.png`; });
  const [skins, ...rest] = await Promise.all([json('skins'), ...ATLAS.map(json), ...ATLAS.map(img)]);
  LZ.skins = skins;
  ATLAS.forEach((k, i) => { LZ[k] = rest[i]; IMG[k] = rest[i + ATLAS.length]; });
}

// ── 기본 도구 ──
export function cv(w, h) { const c = makeCanvas(w, h); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; return c; }
export function crop(name, x, y, w, h, filter) {
  const c = cv(w, h), g = c.getContext('2d'); if (filter) g.filter = filter;
  g.drawImage(IMG[name], x, y, w, h, 0, 0, w, h); return c;
}
// 투명한 가장자리 잘라내기
export function trim(c) {
  const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  const o = cv(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o;
}
export const filt = (f) => (f ? `hue-rotate(${f.hue || 0}deg) saturate(${f.sat ?? 1}) brightness(${f.bright ?? 1})${f.sepia ? ` sepia(${f.sepia})` : ''}` : null);
const pixToC = (p) => p.toCanvas();
const rgb = (s) => (Array.isArray(s) ? s : hex(s));

// ── LimeZu 조각 꺼내기 ──
const PC = new Map();
/** 가구·소품 한 개 ('테마:번호') */
export function lzProp(id) {
  if (PC.has(id)) return PC.get(id);
  const r = LZ.props.sprites[id]; const c = r ? crop('props', r[0], r[1], r[2], r[3]) : cv(16, 16);
  PC.set(id, c); return c;
}
/** 바닥(f:x,y)·벽(w:x,y) 3×2칸 조각 */
export function lzRoom(key) {
  if (PC.has(key)) return PC.get(key);
  const r = LZ.room.sprites[key]; const c = r ? crop('room', r[0], r[1], r[2], r[3]) : cv(48, 32);
  PC.set(key, c); return c;
}
/** 움직이는 물건의 프레임들 */
export function lzAnim(key) {
  const k = 'a:' + key; if (PC.has(k)) return PC.get(k);
  const r = LZ.anims.sprites[key], [fw, fh, n] = LZ.anims.frames[key];
  const out = []; for (let i = 0; i < n; i++) out.push(crop('anims', r[0] + i * fw, r[1], fw, fh));
  PC.set(k, out); return out;
}
/** 테마의 가구 목록 (tall · small · wide · rug) */
export const lzCat = (theme, kind) => (LZ.props.cats[theme] || {})[kind] || [];

// 보스·게임에서 쓰는 특별한 그림
const SPECIAL = {
  pillar: () => trim(lzProp(firstOf('museum', 'tall') || firstOf('generic', 'tall'))),
  boulder: () => trim(lzProp(firstOf('basement', 'small') || firstOf('generic', 'small'))),
  chest: () => trim(lzAnim('safe')[0]),
  fire: () => flame(),
};
function firstOf(theme, kind) { return lzCat(theme, kind)[0]; }
const SC = new Map();
export function special(name) { if (!SC.has(name)) SC.set(name, SPECIAL[name]()); return SC.get(name); }
function flame() {
  const p = new Pix(32, 48);
  p.ellipse(6, 18, 25, 47, [230, 90, 30]); p.ellipse(9, 24, 22, 46, [255, 150, 40]); p.ellipse(12, 31, 19, 45, [255, 220, 110]);
  p.poly([[16, 0], [22, 20], [10, 20]], [255, 150, 40]); p.outline([60, 20, 10, 255]);
  return p.toCanvas();
}

// ── 프레임 묶음 → 한 장짜리 그림판(atlas) ──
// set: { S, anims: { idle: { down:[c], side:[c], up:[c] } ... }, sideOnly, faceLeft }
function finish(set) {
  const all = [];
  for (const a of Object.values(set.anims)) for (const d of Object.keys(a)) for (const c of a[d]) all.push(c);
  const S = set.S, cols = Math.min(16, all.length), rows = Math.ceil(all.length / cols);
  const atlas = cv(cols * S, rows * S), g = atlas.getContext('2d');
  let i = 0; const idx = new Map();
  for (const c of all) { if (idx.has(c)) continue; g.drawImage(c, (i % cols) * S, Math.floor(i / cols) * S); idx.set(c, i); i++; }
  const anims = {};
  for (const [k, a] of Object.entries(set.anims)) { anims[k] = {}; for (const d of Object.keys(a)) anims[k][d] = a[d].map((c) => idx.get(c)); }
  // 발끝·가운데·머리끝 (서 있는 프레임 기준)
  const base = set.anims.idle.down || set.anims.idle.side;
  let foot = 0, top = S, sx = 0, n = 0;
  for (const c of base) {
    const d = c.getContext('2d').getImageData(0, 0, S, S).data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[(y * S + x) * 4 + 3] > 0) { if (y > foot) foot = y; if (y < top) top = y; sx += x; n++; }
  }
  return { ...set, atlas, cols, rows, anims, ax: n ? Math.round(sx / n) + 0.5 : S / 2, ay: foot + 1, top };
}


// ─────────── 사람: LimeZu 부품을 겹친다 ───────────
// 부품 한 겹 = 384×96 (줄 0 가만히 24칸 · 줄 1 걷기 24칸 · 줄 2 아픔 12칸), 프레임 16×32
// 방향 순서: 오른쪽 · 위 · 왼쪽 · 아래 (6칸씩, 아픔은 3칸씩)
const near = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
function partsOf(prefix) { return Object.keys(LZ.people.sprites).filter((k) => k.startsWith(prefix)).sort(); }
function hashN(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
function layer(part) { const r = LZ.people.sprites[part]; return r ? crop('people', r[0], r[1], r[2], r[3]) : null; }
// 밝기를 살려 원하는 색으로 칠하기 (은발 → 아무 색 머리)
function recolor(c, col, keepDark = 60) {
  const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue; const L = lum([d[i], d[i + 1], d[i + 2]]);
    if (L < keepDark) continue; // 테두리
    const k = Math.min(1.25, L / 190);
    d[i] = Math.min(255, col[0] * k); d[i + 1] = Math.min(255, col[1] * k); d[i + 2] = Math.min(255, col[2] * k);
  }
  g.putImageData(im, 0, 0); return c;
}
function closest(prefix, field, want) {
  let best = null, bd = 1e9;
  for (const p of partsOf(prefix)) { const m = LZ.people.meta[p]; if (!m || !m[field]) continue; const dd = near(m[field], want); if (dd < bd) { bd = dd; best = p; } }
  return { part: best, dist: bd };
}
// 겉모습(look) → 부품 고르기
export function recipe(look) {
  const seed = hashN(JSON.stringify(look));
  const skin = rgb(look.skin || '#f6d3b3');
  const body = closest('Body', 'skin', skin);
  const r = { body: body.part, bodyTint: body.dist > 2400 ? skin : null, eyes: partsOf('Eyes')[seed % 4] };
  // 옷: 로브가 있으면 긴 겉옷 쪽, 아니면 윗옷·아랫도리 색에 가장 가까운 것
  const top = rgb(look.robe || look.shirt || '#8a6a4a'), bot = rgb(look.robe || look.pants || '#4a4038');
  let best = null, bd = 1e9;
  for (const p of partsOf('Outfit')) { if (!look.mask && p.startsWith('Outfit_30_')) continue; /* 얼굴을 가리는 옷은 일부러 고를 때만 */ const m = LZ.people.meta[p]; const dd = near(m.top, top) + near(m.bot, bot) * 0.6; if (dd < bd) { bd = dd; best = p; } }
  r.outfit = best;
  if (look.hair !== null && !look.skinTex && look.face !== 'skull') {
    const hairs = partsOf('Hairstyle').filter((p) => !!LZ.people.meta[p]?.long === !!(look.hairLong || look.hairStyle === 'long'));
    r.hair = hairs[seed % hairs.length]; r.hairCol = rgb(look.hair || '#5a3a2a');
  }
  const acc = [];
  if (look.hat) acc.push(['Accessory_19_Party_Cone_01', rgb(look.hat)]);
  else if (look.hood) acc.push(['Accessory_11_Beanie_01', rgb(look.hood)]);
  if (look.helm) acc.push(['Accessory_06_Policeman_Hat_01', null]);
  if (look.crown) acc.push(['Accessory_19_Party_Cone_03', rgb(look.crown)]);
  if (look.glasses) acc.push(['Accessory_15_Glasses_01', null]);
  if (look.face === 'beard' || look.beard) acc.push(['Accessory_13_Beard_01', rgb(look.beard || look.hair || '#8a8a8a')]);
  if (look.apron) acc.push(['Accessory_18_Chef_01', null]);
  if (look.face === 'skull' || look.skinTex) acc.push(['Accessory_09_Zombie_Brain_01', null]);
  if (look.tusks || look.face === 'lizard') acc.push(['Accessory_10_Bolt_01', null]);
  r.acc = acc;
  return r;
}
function composeSheet(r) {
  const out = cv(384, 96), g = out.getContext('2d');
  const draw = (c) => c && g.drawImage(c, 0, 0);
  const b = layer(r.body);
  if (b && r.bodyTint) recolor(b, r.bodyTint, 80);
  draw(b); draw(layer(r.eyes)); draw(layer(r.outfit));
  if (r.hair) { const h = layer(r.hair); if (h) draw(recolor(h, r.hairCol)); }
  for (const [p, col] of r.acc) { const a = layer(p); if (a) draw(col ? recolor(a, col) : a); }
  return out;
}
const DIRS = { side: 0, up: 1, down: 3 };
function humanSet(look) {
  const sheet = composeSheet(recipe(look));
  const S = 32, fr = (row, i) => { const c = cv(S, S); c.getContext('2d').drawImage(sheet, i * 16, row * 32, 16, 32, 8, 0, 16, 32); return c; };
  const anims = { idle: {}, walk: {}, run: {}, hit: {}, death: {} };
  for (const [d, k] of Object.entries(DIRS)) {
    anims.idle[d] = [0, 1, 2, 3, 4, 5].map((i) => fr(0, k * 6 + i));
    anims.walk[d] = [0, 1, 2, 3, 4, 5].map((i) => fr(1, k * 6 + i));
    anims.run[d] = anims.walk[d];
    anims.hit[d] = [fr(2, k * 3), fr(2, k * 3 + 1)];
    anims.death[d] = [fr(2, k * 3 + 1), fr(2, k * 3), fr(2, k * 3 + 2)];
  }
  const set = finish({ S, anims, sideOnly: false });
  set.book = look.weapon ? (look.orb || '#b48cff') : null; // 마법사는 떠다니는 마법책
  return set;
}
// 움직이는 물건 → 몬스터·펫 그림
function animSet(key, o = {}) {
  const frames = lzAnim(key), fw = frames[0].width, fh = frames[0].height, S = Math.max(fw, fh);
  const fit = frames.map((c) => { const o2 = cv(S, S); o2.getContext('2d').drawImage(c, Math.round((S - fw) / 2), S - fh); return o2; });
  if (o.tint) { const t = hex(o.tint); for (const c of fit) { const g = c.getContext('2d'), im = g.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 150; for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, Math.round(t[k] * l)); } g.putImageData(im, 0, 0); } }
  const list = o.from != null ? fit.slice(o.from, o.to) : fit;
  const walk = o.walkFrom != null ? fit.slice(o.walkFrom, o.walkTo) : list;
  return finish({ S, anims: { idle: { side: list }, run: { side: walk }, walk: { side: walk }, death: { side: [list[0]] }, hit: { side: [list[0]] } }, sideOnly: true, faceLeft: !!o.faceLeft });
}

function artSet(frames, o = {}) {
  const S = frames[0].w;
  const cs = frames.map((p) => { const q = p.flipX ? p : p; if (o.outline !== false) q.outline([20, 14, 20, 255]); return pixToC(q); });
  const set = { S, anims: { idle: { side: o.still ? [cs[0]] : cs }, run: { side: cs }, walk: { side: cs }, death: { side: [cs[0]] }, hit: { side: [cs[0]] } }, sideOnly: true, faceLeft: o.faceLeft !== false };
  return finish(set);
}

// ─────────── 몬스터 ───────────

// 사람 꼴이 아닌 것 중 LimeZu 움직이는 물건으로 바꾼 것 [물건, 크기]
const MON_LZ = {
  book_mimic: ['spellbook', 1.1], forbidden_book: ['spellbook', 2.4],
  totem: ['pentacle', 1.4], blood_barrel: ['cauldron', 1.2], brazier: ['candle', 1.3], rod: ['server', 1.1],
  phylactery: ['fishtank', 1.1], clock: ['cuckoo', 1.4],
};
const C = (h) => (h ? hex(h) : null);
function creatureFrames(m) {
  const c = C(m.c) || [140, 140, 140], c2 = C(m.c2);
  const f4 = (fn) => [0, 1, 2, 3].map(fn);
  switch (m.t) {
    case 'slime': return f4((f) => ART.slime({ c, acc: m.crown ? 'crown' : m.glow ? (m.c === '#e05a30' ? 'flame' : 'spark') : null }, f));
    case 'mushroom': return f4((f) => ART.mushroom({ c }, f));
    case 'beast': return f4((f) => ART.beast({ head: m.head, c, belly: c2, wings: m.wings ? C(m.wings) : m.head === 'drake' ? shade(c, 0.6) : null, mane: m.mane ? c2 : null, tail: m.head === 'wolf' ? 'bushy' : m.head === 'scorp' ? 'stinger' : m.head === 'lizard' || m.head === 'drake' ? 'long' : 'tuft', spikes: m.head === 'drake' ? [120, 30, 30] : null, headC: m.head === 'griffin' ? c2 : null }, f));
    case 'flyer': return f4((f) => ART.flyer({ kind: m.kind, c, wing: c2 }, f));
    case 'golem': return f4((f) => ART.golem({ c, deco: m.crystal ? 'ice' : m.lava ? 'lava' : m.gear ? 'gear' : m.rune ? 'rune' : null, eye: m.rune ? C(m.rune) : null }, f));
    case 'ghost': return f4((f) => ART.ghost({ c, deco: m.clock ? 'clock' : null }, f));
    case 'book': return f4((f) => ART.mimic({ c }, f));
    case 'dragon': return f4((f) => ART.dragon({ c, belly: c2 }, f, 64));
    default: return [objPix(m)];
  }
}
// 보스가 만드는 물건 (토템 · 통 · 피뢰침 · 영혼 그릇 · 시계 · 얼음 결정 · 화로)
function objPix(m) {
  const p = new Pix(32, 32), c = C(m.c) || [120, 120, 120], gl = C(m.glow) || [255, 220, 120];
  if (m.t === 'totem') { p.rect(12, 6, 19, 30, c); for (const y of [10, 20]) { p.rect(11, y, 20, y + 1, shade(c, 0.6)); p.point(13, y - 2, [255, 70, 40]); p.point(18, y - 2, [255, 70, 40]); } p.poly([[15, 0], [18, 4], [15, 7], [12, 4]], gl); }
  else if (m.t === 'barrel') { p.ellipse(8, 10, 23, 30, c); p.rect(8, 15, 23, 16, [60, 60, 66]); p.rect(8, 24, 23, 25, [60, 60, 66]); p.ellipse(10, 9, 21, 13, gl); }
  else if (m.t === 'rod') { p.rect(15, 6, 16, 30, c); p.rect(13, 28, 18, 30, shade(c)); p.disc(16, 5, 3, gl); p.point(15, 4, [255, 255, 255]); }
  else if (m.t === 'orb') { p.disc(16, 14, 8, c); p.disc(16, 14, 6, shade(gl, 0.6)); p.disc(14, 12, 2, gl); p.rect(12, 24, 19, 26, [80, 70, 90]); }
  else if (m.t === 'clockObj') { p.rect(15, 18, 16, 30, [90, 70, 50]); p.disc(16, 11, 8, [240, 230, 200]); p.ellipse(8, 3, 23, 18, c, 1); p.line(16, 11, 16, 6, [40, 30, 20]); p.line(16, 11, 20, 11, [40, 30, 20]); }
  else if (m.t === 'crystal') { p.poly([[16, 1], [24, 14], [16, 30], [8, 14]], c); p.poly([[16, 3], [19, 14], [16, 26], [12, 14]], tint(c, 0.5)); }
  else if (m.t === 'brazier') { p.rect(9, 12, 22, 15, c); p.poly([[9, 15], [22, 15], [18, 21], [13, 21]], shade(c)); p.rect(14, 21, 17, 30, shade(c, 0.6)); p.rect(11, 29, 20, 30, shade(c, 0.6)); }
  else p.disc(16, 16, 8, c);
  return p;
}
const cache = new Map();
export function monsterSet(id, model) {
  const key = 'm:' + id; if (cache.has(key)) return cache.get(key);
  let set;
  if (MON_LZ[id]) { set = animSet(MON_LZ[id][0]); set.scale = MON_LZ[id][1]; }
  else if (model.t === 'human') { set = humanSet({ ...model, weapon: model.weapon && /staff|wand/.test(model.weapon) ? model.weapon : null }); set.scale = (model.scale || 1) * 1.0; }
  else { const fr = creatureFrames(model); set = artSet(fr, { still: fr.length === 1 }); set.scale = (model.scale || 1) * (model.t === 'dragon' ? 0.55 : 0.95); }
  set.ghost = !!model.ghostly;
  cache.set(key, set); return set;
}
export function heroSet(look) { const key = 'h:' + JSON.stringify(look); if (!cache.has(key)) cache.set(key, humanSet(look)); return cache.get(key); }
export function npcSet(id, look) {
  const key = 'n:' + id; if (cache.has(key)) return cache.get(key);
  const set = humanSet(look || {}); set.scale = 1;
  cache.set(key, set); return set;
}

export function petSet(p) {
  const key = 'p:' + p.id; if (cache.has(key)) return cache.get(key);
  const c = hex(p.c), c2 = hex(p.c2 || '#ffffff');
  let frames, sc = 0.55;
  const cat = (pal, mod) => [0, 1, 2, 3].map((f) => { const q = ART.cat(pal, f); if (mod) mod(q, f); return q; });
  if (p.lz) { const set = animSet(p.lz, p.lzo || {}); set.scale = p.lzScale || 0.9; cache.set(key, set); return set; }
  if (p.model === 'cat') { const set = animSet('cat', p.id === 'carrot' ? {} : { tint: p.c }); set.scale = 0.75; if (p.glow) set.glow = p.glow; cache.set(key, set); return set; }
  if (p.model === 'cat_old') frames = cat({ base: c, dark: p.stripes ? hex(p.stripes) : shade(c, 0.7), belly: c2, pattern: p.stripes ? 'stripes' : 'none', eye: p.eye ? hex(p.eye) : null });
  else if (p.model === 'fox') frames = cat({ base: c, dark: shade(c, 0.6), belly: c2, pattern: 'none' }, (q, f) => { q.ellipse(25, 14, 31, 20, c); q.ellipse(29, 14, 31, 17, c2); });
  else if (p.model === 'bunny') frames = cat({ base: c, dark: shade(c, 0.85), belly: c2, pattern: 'none' }, (q, f) => { const b = [0, -1, 0, -1][f]; q.rect(4, -1 + b, 5, 6 + b, c); q.rect(9, -1 + b, 10, 6 + b, c); q.rect(4, 1 + b, 4, 5 + b, hex('#f0a8c0')); q.rect(9, 1 + b, 9, 5 + b, hex('#f0a8c0')); });
  else if (p.model === 'slime') { frames = [0, 1, 2, 3].map((f) => ART.slime({ c }, f)); sc = 0.5; }
  else if (p.model === 'wisp') { frames = [0, 1, 2, 3].map((f) => ART.flyer({ kind: 'wisp', c }, f)); sc = 0.6; }
  else if (p.model === 'golem') { frames = [0, 1, 2, 3].map((f) => ART.golem({ c, deco: 'rune' }, f)); sc = 0.5; }
  else if (p.model === 'dragon') { frames = [0, 1, 2, 3].map((f) => ART.dragon({ c, belly: c2 }, f, 32)); sc = 0.8; }
  else if (p.model === 'owl' || p.model === 'bird') frames = [0, 1, 2, 3].map((f) => { const q = new Pix(32, 32), y = [0, -1, -2, -1][f] + 6, w = [0, -3, -5, -2][f]; q.ellipse(9, 8 + y, 22, 22 + y, c); q.ellipse(12, 13 + y, 19, 22 + y, c2); q.poly([[9, 14 + y], [3, 10 + y + w], [6, 19 + y]], shade(c, 0.8)); q.poly([[22, 14 + y], [28, 10 + y + w], [25, 19 + y]], shade(c, 0.8)); const ec = p.model === 'owl' ? [240, 160, 30] : [20, 20, 20]; q.rect(12, 11 + y, 13, 12 + y, ec); q.rect(18, 11 + y, 19, 12 + y, ec); q.poly([[15, 14 + y], [16, 16 + y], [17, 14 + y]], [240, 180, 50]); if (p.model === 'owl') { q.poly([[10, 9 + y], [10, 5 + y], [13, 8 + y]], c); q.poly([[21, 9 + y], [21, 5 + y], [18, 8 + y]], c); } return q; });
  else if (p.model === 'turtle') frames = [0, 1, 2, 3].map((f) => { const q = new Pix(32, 32), b = f % 2; q.ellipse(6, 16, 25, 27, c2); for (const [x, y] of [[10, 19], [15, 18], [20, 19], [13, 22], [18, 22]]) q.rect(x, y, x + 2, y + 1, shade(c2, 0.75)); q.ellipse(1 + b, 18, 8 + b, 24, c); q.point(3 + b, 20, [20, 20, 20]); q.rect(8, 26, 10, 29, c); q.rect(21, 26, 23, 29, c); return q; });
  else frames = [0, 1, 2, 3].map(() => { const q = new Pix(32, 32); q.disc(16, 20, 6, c); return q; });
  const set = artSet(frames); set.scale = sc;
  if (p.glow) set.glow = p.glow;
  cache.set(key, set); return set;
}

// ─────────── 마법 탄 ───────────
export function projFrames(el, look) {
  const key = 'pr:' + el + look; if (cache.has(key)) return cache.get(key);
  const st = { fireball: 'fire', waterball: 'water', iceshard: 'ice', cutter: 'wind', shadow: 'dark', lightarrow: 'light', thorn: 'wood', rock: 'earth', clock: 'time', spark: 'storm', arrow: 'arrow', basic: null }[look] ?? null;
  const fr = [0, 1, 2, 3].map((f) => { const p = ART.projectile(el in ART.ELEM_PAL ? el : 'arcane', f, st || undefined); if (el === 'enemy') { /* 붉게 */ for (let i = 0; i < p.d.length; i += 4) if (p.d[i + 3]) { const v = (p.d[i] + p.d[i + 1] + p.d[i + 2]) / 3; p.d[i] = Math.min(255, v * 1.3 + 60); p.d[i + 1] = v * 0.45; p.d[i + 2] = v * 0.4; } } return p.toCanvas(); });
  cache.set(key, fr); return fr;
}
export { hex, shade, tint, Pix };
