void (function D2EC_CRAFT_ONLY() {
/* D2 Survivors 獨立裝備手作器（僅保留「打造」分頁） */
if (window.__D2EC_CRAFT_ONLY) return;
if (!document.getElementById('d2-files') && !window.__D2ZH_DESKTOP) {
  console.warn('請在 D2 Survivors 遊戲頁面（https://d2survivors.lol/）執行此程式。');
  return;
}
window.__D2EC_CRAFT_ONLY = true;

const D2EC_SAVE_KEY = 'd2-survivors/save/v1';
const D2EC_FONT = '"Microsoft JhengHei UI", "Microsoft JhengHei", "Noto Sans TC", "PingFang TC", sans-serif';
const D2EC_ONLINE = (() => {
  try { const m = sessionStorage.getItem('d2s:online'); return m === 'softcore' || m === 'hardcore' ? m : ''; } catch (_) { return ''; }
})();

const D2EC_GRID = { columns: 10, rows: 4 };
const D2EC_CRAFT_MAX = 6;
const D2EC_CRAFT_LEVEL = 905;
const D2EC_CRAFT_TIER = ['普通', '魔法', '稀有', '獨特'];
const D2EC_CRAFT_JEWEL = ['Ring', 'Amulet'];
const D2EC_CRAFT_CLS = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', 'warlock'];
const D2EC_CRAFT_CLS_ZH = {
  amazon: '亞馬遜', assassin: '刺客', barbarian: '野蠻人', druid: '德魯伊',
  necromancer: '死靈法師', paladin: '聖騎士', sorceress: '女巫', warlock: '術士'
};

const D2EC_STATE = { world: null, player: null, button: null };
const D2EC = { api: null, overlay: null, sel: null, cat: 'crafted', failed: false };

function d2ecEl(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
}

function d2ecReadSave() {
  try { return JSON.parse(localStorage.getItem(D2EC_SAVE_KEY) || '{}') || {}; } catch (_) { return {}; }
}

function d2ecTr(s) {
  try { return (window.D2I18N && window.D2I18N.translate(s)) || s; } catch (_) { return s; }
}

function d2ecHookGameState() {
  if (D2EC_ONLINE) return;
  if (!Object.prototype.hasOwnProperty.call(Object.prototype, 'tristram')) {
    Object.defineProperty(Object.prototype, 'tristram', {
      configurable: true, enumerable: false,
      get() {
        if (this && Array.isArray(this.pickups) && typeof this.carry === 'function') D2EC_STATE.world = this;
        return undefined;
      },
      set(v) {
        Object.defineProperty(this, 'tristram', { value: v, writable: true, enumerable: true, configurable: true });
      },
    });
  }
  const rawGet = WeakMap.prototype.get;
  WeakMap.prototype.get = function (key) {
    const v = rawGet.call(this, key);
    if (v && key && typeof key === 'object' && key.mastery && key.cls && key.weaponDamage !== undefined && typeof v.crit === 'number') {
      D2EC_STATE.player = key;
    }
    if (key && typeof key === 'object' && key !== D2EC_STATE.world && Array.isArray(key.pickups) && key.player && key.stage) {
      D2EC_STATE.world = key;
    }
    return v;
  };
}

function d2ecIconUrl(rarity, name, base) {
  const art = D2EC_STATE.world && D2EC_STATE.world.art && D2EC_STATE.world.art.items;
  if (!art) return '';
  const one = x => (Array.isArray(x) ? x[0] : x);
  const icon = (rarity === 'unique' && one((art.uniqueIcons || {})[name]))
    || (rarity === 'set' && one((art.setIcons || {})[name]))
    || one((art.icons || {})[base]);
  return (icon && icon.url) || '';
}

function d2ecIcon(rarity, name, base) {
  const url = d2ecIconUrl(rarity, name, base);
  return url ? d2ecEl('img', { src: url, alt: '', draggable: 'false' }) : null;
}

function d2ecNotice(msg) {
  const box = D2EC.overlay;
  if (!box) return;
  const modal = d2ecEl('div', { class: 'd2ec-modal' });
  modal.append(d2ecEl('div', { class: 'd2ec-modal-box', role: 'alertdialog' },
    d2ecEl('p', {}, msg),
    d2ecEl('button', { type: 'button', class: 'd2ec-ok', onclick: () => modal.remove() }, '確定')));
  box.append(modal);
}

function d2ecInventory() {
  const box = D2EC.overlay && D2EC.overlay.querySelector('.d2ec-inv');
  if (!box) return;
  const cls = (D2EC_STATE.player && D2EC_STATE.player.cls) || (D2EC_STATE.world && D2EC_STATE.world.player && D2EC_STATE.world.player.cls);
  const items = (d2ecReadSave().inventoryByClass || {})[cls] || [];
  const { size } = D2EC.api;
  let used = 0;
  const info = d2ecEl('span', { class: 'd2ec-invinfo' });
  const grid = d2ecEl('div', { class: 'd2ec-grid' });
  for (const item of items) {
    if (!item.at) continue;
    const [w, h] = size(item);
    used += w * h;
    const name = d2ecTr(item.name);
    const show = () => { info.textContent = name; };
    const cell = d2ecEl('div', {
      class: 'd2ec-item d2ec-r-' + item.rarity,
      title: name,
      style: `grid-column:${item.at.x + 1}/span ${w};grid-row:${item.at.y + 1}/span ${h}`,
      onmouseenter: show,
      onclick: show,
    }, d2ecIcon(item.rarity, item.name, item.base));
    if (!cell.firstChild) cell.textContent = name;
    grid.append(cell);
  }
  const total = D2EC_GRID.columns * D2EC_GRID.rows;
  box.replaceChildren(
    d2ecEl('div', { class: 'd2ec-invhead' },
      d2ecEl('b', {}, `${d2ecTr(cls ? cls[0].toUpperCase() + cls.slice(1) : '')} 物品欄`),
      d2ecEl('span', {}, `已用 ${used} / ${total} 格`),
      info),
    grid
  );
}

function d2ecLineTexts(stats) {
  const level = (D2EC_STATE.player && D2EC_STATE.player.level) || 1;
  let lines = [];
  try { lines = D2EC.api.lines(stats, level) || []; } catch (_) {}
  return lines.map(x => d2ecTr(x.text));
}

const d2ecCraftKeys = l => {
  const old = /^d:[^|]*$/.test(l.group || '');
  return [l.group, ...l.stats.map(s => old ? 'd:' + s.stat : `d:${s.stat}|${s.param ?? ''}`)];
};

function d2ecCraftMake(sel, lines, seed) {
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  try { return D2EC.api.craftMake(sel.base, sel.cls, { lines, seed: seed >>> 0 }, id, D2EC_CRAFT_LEVEL); } catch (_) { return null; }
}

function d2ecCraftText(sel, line, tier) {
  const it = d2ecCraftMake(sel, [[line.key, tier]], 1);
  if (!it) return null;
  if (line.kind === 'socket') return it.sockets ? `有凹槽（${it.sockets}）` : null;
  return d2ecLineTexts(it.stats.map(s => ({ ...s }))).join('、') || null;
}

function d2ecCraftSeed(sel) {
  let best = null;
  for (let i = 0; i < 200; i++) {
    const seed = Math.floor(Math.random() * 4294967296);
    const it = d2ecCraftMake(sel, [], seed);
    if (!it) break;
    if (!best || (it.defense || 0) > best.defense) best = { seed, defense: it.defense || 0 };
    if (it.defense === undefined) break;
  }
  return best ? best.seed : 1;
}

function d2ecCreateCraft() {
  const sel = D2EC.sel;
  if (!sel || !sel.craft) return;
  const world = D2EC_STATE.world;
  if (!world || typeof world.carry !== 'function') {
    d2ecNotice('還沒抓到遊戲世界，請進入地圖後再試一次。');
    return;
  }
  if (!sel.rows.length) {
    d2ecNotice('請先加入至少一條能力。');
    return;
  }
  const item = sel.make();
  if (!item) {
    d2ecNotice('遊戲不接受這樣的能力組合，沒有建立。');
    return;
  }
  const ready = D2EC.api.normalize(JSON.parse(JSON.stringify(item)));
  if (!ready || !ready.craft) {
    d2ecNotice('遊戲不接受這件打造裝備的資料，沒有建立。');
    return;
  }
  if (!world.carry(ready)) {
    d2ecNotice('物品欄已滿，請整理背包。');
    return;
  }
  d2ecInventory();
  const msg = D2EC.overlay.querySelector('.d2ec-msg');
  msg.textContent = `已放入物品欄：${d2ecTr(ready.name)}`;
  clearTimeout(msg._h);
  msg._h = setTimeout(() => { msg.textContent = ''; }, 3000);
}

function d2ecCraftSelect(def) {
  const box = D2EC.overlay.querySelector('.d2ec-editor');
  const mine = D2EC_STATE.player && D2EC_STATE.player.cls;
  const sel = D2EC.sel = {
    def,
    base: def.base,
    craft: true,
    cls: def.classes.includes(mine) ? mine : def.classes[0],
    rows: [],
  };
  for (const b of D2EC.overlay.querySelectorAll('.d2ec-result')) b.classList.toggle('on', b._def === def);

  const wrap = d2ecEl('div', {});
  const preview = d2ecEl('div', {});
  let pool = [];
  const texts = new Map();

  const text = (line, tier) => {
    const k = `${sel.cls}|${line.key}|${tier}`;
    if (!texts.has(k)) texts.set(k, d2ecCraftText(sel, line, tier));
    return texts.get(k);
  };
  const tiers = line => [0, 1, 2, 3].filter(t => text(line, t) !== null);
  const load = () => {
    try { pool = D2EC.api.craftLines(sel.base, sel.cls).map(l => ({ ...l, top: tiers(l).pop() })).filter(l => l.top !== undefined); } catch (_) { pool = []; }
    sel.rows = sel.rows.filter(r => pool.some(l => l.key === r.key));
  };
  const recipe = () => sel.rows.map(r => [r.key, r.tier]);
  sel.make = () => d2ecCraftMake(sel, recipe(), sel.seed);

  const draw = () => {
    wrap.replaceChildren();
    sel.rows.forEach((r, k) => {
      const line = pool.find(l => l.key === r.key);
      const pick = d2ecEl('select', { style: 'flex: 1; min-width: 0', onchange: e => { r.tier = Number(e.target.value); draw(); } },
        ...tiers(line).map(t => {
          const o = d2ecEl('option', { value: String(t) }, `【${D2EC_CRAFT_TIER[t]}】${text(line, t)}`);
          if (t === r.tier) o.selected = true;
          return o;
        }));
      wrap.append(d2ecEl('label', { class: 'd2ec-row' },
        pick,
        d2ecEl('button', { type: 'button', onclick: e => { e.preventDefault(); sel.rows.splice(k, 1); draw(); } }, '移除')));
    });
    if (!sel.rows.length) wrap.append(d2ecEl('p', { class: 'd2ec-fixed' }, '（還沒有能力，從下面加入，最多 6 條）'));
    if (sel.rows.length < D2EC_CRAFT_MAX) {
      const used = new Set(sel.rows.flatMap(r => d2ecCraftKeys(pool.find(l => l.key === r.key))));
      const free = pool.filter(l => !d2ecCraftKeys(l).some(x => used.has(x)));
      const group = (label, kind) => {
        const list = free.filter(l => l.kind === kind).map(l => [l, text(l, l.top)]).sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'));
        return list.length ? d2ecEl('optgroup', { label: `${label}（${list.length}）` }, ...list.map(([l, t]) => d2ecEl('option', { value: l.key }, t))) : null;
      };
      const add = d2ecEl('select', {
        class: 'd2ec-craft-add',
        style: 'flex: 1; min-width: 0',
        onchange: e => {
          const line = pool.find(l => l.key === e.target.value);
          if (!line) return;
          sel.rows.push({ key: line.key, tier: line.top });
          draw();
        }
      },
        d2ecEl('option', { value: '' }, `加入能力…（第 ${sel.rows.length + 1} 條，共 6 條）`),
        ...[group('專屬能力', 'unique'), group('一般詞綴', 'affix'), group('凹槽', 'socket')].filter(Boolean));
      wrap.append(d2ecEl('label', { class: 'd2ec-row' }, add));
    }
    const it = sel.make();
    preview.replaceChildren(it
      ? d2ecEl('div', {},
          d2ecEl('p', { class: 'd2ec-fixed', style: 'color: #ffa800; font-weight: bold' }, d2ecTr(it.name)),
          d2ecEl('p', { class: 'd2ec-range', style: 'margin: 2px 0' }, d2ecTr(it.base) + (it.defense !== undefined ? `・防禦 ${it.defense}` : '') + (it.sockets ? `・有凹槽（${it.sockets}）` : '')),
          ...d2ecLineTexts(it.stats.map(s => ({ ...s }))).map(t => d2ecEl('p', { class: 'd2ec-fixed' }, t)))
      : d2ecEl('p', { class: 'd2ec-fixed', style: 'color: #ff8a7a' }, '遊戲不接受這樣的組合'));
  };

  const clsRow = d2ecEl('label', { class: 'd2ec-row' },
    d2ecEl('span', { class: 'd2ec-label' }, '用哪個職業打造'),
    d2ecEl('select', { onchange: e => { sel.cls = e.target.value; load(); draw(); } },
      ...def.classes.map(c => {
        const o = d2ecEl('option', { value: c }, D2EC_CRAFT_CLS_ZH[c] || c);
        if (c === sel.cls) o.selected = true;
        return o;
      })));

  sel.seed = d2ecCraftSeed(sel);
  load();
  draw();

  box.replaceChildren(
    d2ecEl('div', { class: 'd2ec-title d2ec-r-crafted' },
      d2ecIcon('crafted', def.name, def.base),
      d2ecEl('div', {}, d2ecEl('b', {}, d2ecTr(def.base)), d2ecEl('small', {}, '打造・工欲善其事'))),
    clsRow,
    d2ecEl('h4', {}, '能力'),
    wrap,
    d2ecEl('p', { class: 'd2ec-range', style: 'margin: 4px 0' }, '跟恰西「工欲善其事」的卡片一樣：每條能力分普通／魔法／稀有／獨特四級，數值由級數決定；同類的能力只能選一條。職業不同，可選的技能類能力也不同。'),
    d2ecEl('h4', {}, '完成的樣子'),
    preview,
    d2ecEl('div', { class: 'd2ec-actions' },
      d2ecEl('button', { type: 'button', class: 'd2ec-ok', onclick: d2ecCreateCraft }, '確定'),
      d2ecEl('button', { type: 'button', onclick: () => { sel.seed = d2ecCraftSeed(sel); draw(); } }, '換名字'),
      d2ecEl('span', { class: 'd2ec-msg' }))
  );
}

async function d2ecLoadCraftApi() {
  if (D2EC.api && D2EC.api.ready) return D2EC.api;
  const urls = [...new Set([
    ...performance.getEntriesByType('resource').map(e => e.name),
    ...[...document.querySelectorAll('script[src]')].map(e => e.src),
    ...[...document.querySelectorAll('link[rel=modulepreload]')].map(e => e.href),
  ])].filter(n => /\/assets\/[^/]+\.js(\?|$)/.test(n) && !/\/ko-/.test(n));

  const exportsAll = [];
  const mods = await Promise.all(urls.map(url => Promise.race([import(url), new Promise((_, no) => setTimeout(no, 3000))]).catch(() => null)));
  for (const m of mods) if (m) exportsAll.push(...Object.values(m));
  const fns = exportsAll.filter(v => typeof v === 'function').map(f => [f, Function.prototype.toString.call(f)]);
  const find = test => (fns.find(([f, src]) => test(src, f)) || [])[0];

  const api = D2EC.api = {
    tables: find(s => /uniques:\w+\.uniques,bases:\w+\.bases/.test(s)),
    normalize: find(s => s.includes("Wirt's Leg") && s.includes('`quest`') && s.includes('stats:')),
    lines: find(s => s.includes('strModEnhancedDamage') && s.includes('priority')),
    size: find(s => /\.size\?\?\[1,1\]/.test(s)),
    baseInfo: find(s => /itype:\w+\.itype/.test(s) && s.includes('bothHands')),
    craftMake: find((s, f) => f.length === 5 && s.includes('rarity:`crafted`') && s.includes('craft:{lines:')),
    craftLines: find((s, f) => f.length === 2 && /return\[\];let \w[\w$]*=[\w$]+\([\w$]+,[\w$]+\)\.map\([\w$]+\)\.filter\(/.test(s) && s.includes('`sockets`')),
    craftBases: find((s, f) => f.length === 1 && s.includes('return[...new Set([...') && /\.map\([\w$]+=>[\w$]+\[1\]\)\.filter\(/.test(s)),
  };

  if (!api.tables || !api.normalize || !api.lines || !api.size || !api.baseInfo || !api.craftMake || !api.craftLines || !api.craftBases) return null;
  const tbl = api.tables();
  if (!tbl || !tbl.bases) return null;

  const by = new Map();
  for (const cls of D2EC_CRAFT_CLS) {
    try {
      for (const base of api.craftBases(cls)) {
        if (!by.has(base)) by.set(base, []);
        by.get(base).push(cls);
      }
    } catch (_) {}
  }
  const items = [...by]
    .filter(([base]) => tbl.bases[base] || api.baseInfo({ base }))
    .map(([base, classes]) => {
      const zh = d2ecTr(base);
      return {
        name: base,
        base,
        rarity: 'crafted',
        classes,
        lvl: 0,
        zh,
        hay: [base, zh, '打造', '手作', '工欲善其事'].join(' ').toLowerCase(),
      };
    });
  items.sort((a, b) => D2EC_CRAFT_JEWEL.includes(b.base) - D2EC_CRAFT_JEWEL.includes(a.base));
  if (!items.length) return null;

  api.cats = [{ id: 'crafted', label: '打造', uniques: items }];
  api.all = items;
  api.ready = true;
  return api;
}

function d2ecSearch() {
  const { overlay, api } = D2EC;
  const list = overlay.querySelector('.d2ec-results');
  const words = overlay.querySelector('.d2ec-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? api.all.filter(d => words.every(w => d.hay.includes(w))) : api.all;
  if (!found.length) {
    list.replaceChildren(d2ecEl('p', { class: 'd2ec-hint' }, '找不到符合的手作底材。'));
    return;
  }
  list.replaceChildren(...found.map(def => {
    const b = d2ecEl('button', { type: 'button', class: 'd2ec-result d2ec-r-crafted', onclick: () => d2ecCraftSelect(def) },
      d2ecIcon('crafted', def.name, def.base),
      d2ecEl('span', {}, def.zh, d2ecEl('small', {}, '打造・工欲善其事')));
    b._def = def;
    b.classList.toggle('on', !!D2EC.sel && D2EC.sel.def === def);
    return b;
  }));
  if (!D2EC.sel) d2ecCraftSelect(found[0]);
}

function d2ecPicker() {
  const { overlay, api } = D2EC;
  if (overlay.querySelector('.d2ec-picker')) return;
  const craftCat = api.cats.find(c => c.id === 'crafted') || api.cats[0];
  const tabs = d2ecEl('div', { class: 'd2ec-tabs' },
    d2ecEl('button', { type: 'button', class: 'on' }, '打造'));
  const slots = d2ecEl('div', { class: 'd2ec-slots' },
    ...craftCat.uniques.map(def => d2ecEl('button', {
      type: 'button',
      class: 'd2ec-slot d2ec-r-crafted',
      onclick: () => {
        picker.remove();
        overlay.querySelector('.d2ec-search').value = def.zh;
        D2EC.sel = null;
        d2ecSearch();
        d2ecCraftSelect(def);
      }
    }, d2ecIcon('crafted', def.name, def.base), d2ecEl('span', {}, def.zh), d2ecEl('small', {}, '打造'))));
  const picker = d2ecEl('div', { class: 'd2ec-picker' },
    d2ecEl('div', { class: 'd2ec-head' },
      d2ecEl('b', {}, '手作挑選'),
      d2ecEl('span', { class: 'd2ec-grow' }),
      d2ecEl('button', { type: 'button', class: 'd2ec-x', 'aria-label': '關閉', onclick: () => picker.remove() }, '×')),
    tabs,
    slots);
  overlay.append(picker);
}

function d2ecClose() {
  if (!D2EC.overlay) return;
  D2EC.overlay.remove();
  D2EC.overlay = null;
  D2EC.sel = null;
}

async function d2ecShow() {
  if (D2EC.overlay) return;
  if (D2EC_ONLINE) {
    alert(`目前是線上遊戲（${D2EC_ONLINE === 'hardcore' ? '專家模式' : '一般模式'}），裝備手作只能在離線遊戲使用。`);
    return;
  }
  const search = d2ecEl('input', {
    type: 'search',
    class: 'd2ec-search',
    placeholder: '搜尋手作底材，例如：Ring / Amulet',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-label': '搜尋手作底材',
  });
  const results = d2ecEl('div', { class: 'd2ec-results' }, d2ecEl('p', { class: 'd2ec-hint' }, '讀取手作資料中…'));
  const overlay = D2EC.overlay = d2ecEl('div', { id: 'd2ec-overlay', role: 'dialog', 'aria-label': '裝備手作' },
    d2ecEl('div', { class: 'd2ec-head' },
      d2ecEl('b', {}, '裝備手作'),
      search,
      d2ecEl('button', {
        type: 'button',
        class: 'd2ec-pick',
        onclick: () => {
          if (D2EC.api && D2EC.api.ready) d2ecPicker();
          else d2ecNotice(D2EC.failed ? '讀不到遊戲的手作資料，請確認遊戲版本或重開頁面。' : '手作資料還在讀取，請稍候再按一次。');
        }
      }, '自行挑選'),
      d2ecEl('button', { type: 'button', class: 'd2ec-x', 'aria-label': '關閉', onclick: d2ecClose }, '×')),
    d2ecEl('div', { class: 'd2ec-main' }, results, d2ecEl('div', { class: 'd2ec-editor' })),
    d2ecEl('div', { class: 'd2ec-inv' }));

  for (const type of ['keydown', 'keyup', 'keypress']) {
    overlay.addEventListener(type, e => {
      e.stopPropagation();
      if (type !== 'keydown' || e.key !== 'Escape') return;
      const top = overlay.querySelector('.d2ec-modal') || overlay.querySelector('.d2ec-picker');
      if (top) top.remove(); else d2ecClose();
    });
  }
  document.body.append(overlay);

  const api = await d2ecLoadCraftApi();
  if (D2EC.overlay !== overlay) return;
  D2EC.failed = !api;
  if (!api) {
    results.replaceChildren(d2ecEl('p', { class: 'd2ec-hint' }, '讀不到遊戲的手作資料，可能是資料還沒載入，或遊戲更新了。'));
    return;
  }
  search.addEventListener('input', d2ecSearch);
  d2ecSearch();
  d2ecInventory();
  search.focus();
}

function d2ecInstallStyle() {
  const style = document.createElement('style');
  style.textContent = `
#d2ec-btn { position: fixed; z-index: 2147483647; display: flex; align-items: center; justify-content: center; gap: 5px;
  min-width: 92px; height: 28px; padding: 0 12px; border-radius: 7px; border: 1px solid #35e0ff;
  color: #e6fbff; background: linear-gradient(135deg, rgba(8,22,40,.96), rgba(18,12,48,.96));
  font: bold 12px ${D2EC_FONT}; letter-spacing: 2px; text-shadow: 0 0 8px #35e0ff;
  box-shadow: 0 0 10px rgba(53,224,255,.55), inset 0 0 12px rgba(53,224,255,.25);
  cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
#d2ec-btn:active { cursor: grabbing; }
#d2ec-overlay { position: fixed; inset: 0; z-index: 2147483647; display: flex; flex-direction: column;
  background: linear-gradient(135deg, rgba(8,22,42,.98), rgba(18,12,48,.98)); font: 14px/1.4 ${D2EC_FONT}; color: #d9f6ff; }
#d2ec-overlay button { padding: 4px 12px; cursor: pointer; color: #e6fbff;
  background: linear-gradient(135deg, rgba(14,42,70,.95), rgba(34,24,80,.95)); border: 1px solid rgba(53,224,255,.6); border-radius: 6px; font: inherit; }
#d2ec-overlay input, #d2ec-overlay select { padding: 4px 6px; color: #e6fbff; background: rgba(2,10,22,.85); border: 1px solid rgba(53,224,255,.45); border-radius: 5px; font: 14px ${D2EC_FONT}; }
#d2ec-overlay .d2ec-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid rgba(53,224,255,.3); }
#d2ec-overlay .d2ec-head b { color: #e6fbff; font-size: 17px; white-space: nowrap; text-shadow: 0 0 8px #35e0ff; }
#d2ec-overlay .d2ec-search { flex: 1; min-width: 0; font-size: 15px; }
#d2ec-overlay .d2ec-pick { flex: none; white-space: nowrap; }
#d2ec-overlay .d2ec-grow { flex: 1; }
#d2ec-overlay button.d2ec-x { flex: none; padding: 0 6px; background: none; border: 0; color: #9af0ff; font-size: 26px; line-height: 1; }
#d2ec-overlay .d2ec-main { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(180px, 2fr) 5fr; }
#d2ec-overlay .d2ec-results { overflow-y: auto; padding: 6px; border-right: 1px solid rgba(53,224,255,.3); }
#d2ec-overlay .d2ec-editor { overflow-y: auto; padding: 8px 14px; }
#d2ec-overlay .d2ec-hint { margin: 8px 4px; color: #8fb6c9; }
#d2ec-overlay button.d2ec-result { display: flex; align-items: center; gap: 8px; width: 100%; margin-bottom: 4px; padding: 3px 6px; text-align: left; background: rgba(0,0,0,.35); border-color: #2e2216; }
#d2ec-overlay button.d2ec-result.on { border-color: #f0c94a; background: rgba(150,120,50,.24); }
#d2ec-overlay .d2ec-result img { flex: none; width: 28px; height: 28px; object-fit: contain; image-rendering: pixelated; }
#d2ec-overlay .d2ec-result span { min-width: 0; }
#d2ec-overlay small { display: block; color: #8fb6c9; font-size: 12px; }
#d2ec-overlay .d2ec-r-crafted { color: #ffa800; }
#d2ec-overlay .d2ec-title { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
#d2ec-overlay .d2ec-title img { max-height: 64px; image-rendering: pixelated; }
#d2ec-overlay .d2ec-title b { font-size: 18px; }
#d2ec-overlay h4 { margin: 10px 0 2px; color: #4bd04b; font-size: 13px; font-weight: normal; }
#d2ec-overlay .d2ec-row { display: flex; align-items: center; gap: 10px; padding: 3px 0; border-bottom: 1px solid #2e2216; }
#d2ec-overlay .d2ec-label { flex: 1; min-width: 0; color: #8f9cff; }
#d2ec-overlay .d2ec-range { flex: none; color: #8fb6c9; font-size: 12px; white-space: nowrap; }
#d2ec-overlay .d2ec-row select { flex: 1; min-width: 0; max-width: 75%; }
#d2ec-overlay .d2ec-fixed { margin: 0; padding: 3px 0; color: #8f9cff; }
#d2ec-overlay .d2ec-actions { position: sticky; bottom: -8px; display: flex; align-items: center; gap: 12px; margin-top: 8px; padding: 6px 0 8px; background: #0a1226; }
#d2ec-overlay button.d2ec-ok { padding: 5px 28px; color: #fff; background: linear-gradient(135deg, #0b5f80, #3a2a9a); border-color: #9af0ff; font-weight: bold; }
#d2ec-overlay .d2ec-msg { color: #8dffcf; }
#d2ec-overlay .d2ec-inv { flex: none; padding: 6px 12px 8px; border-top: 1px solid rgba(53,224,255,.3); background: #0a1226; --d2ec-cell: min(34px, 7.4vh, calc((100vw - 24px) / 10)); }
#d2ec-overlay .d2ec-invhead { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; font-size: 13px; color: #8fb6c9; }
#d2ec-overlay .d2ec-invhead b { color: #9af0ff; font-weight: normal; }
#d2ec-overlay .d2ec-invinfo { color: #e6fbff; }
#d2ec-overlay .d2ec-grid { display: grid; grid-template-columns: repeat(10, var(--d2ec-cell)); grid-template-rows: repeat(4, var(--d2ec-cell)); width: max-content; background-color: #000;
  background-image: linear-gradient(#2e2216 1px, transparent 1px), linear-gradient(90deg, #2e2216 1px, transparent 1px); background-size: var(--d2ec-cell) var(--d2ec-cell); outline: 1px solid #4a3418; }
#d2ec-overlay .d2ec-item { display: grid; place-items: center; overflow: hidden; background: rgba(90,90,180,.22); font-size: 10px; line-height: 1.1; text-align: center; }
#d2ec-overlay .d2ec-item img { max-width: 100%; max-height: 100%; image-rendering: pixelated; pointer-events: none; }
#d2ec-overlay .d2ec-picker { position: absolute; inset: 0; display: flex; flex-direction: column; background: #0a1226; }
#d2ec-overlay .d2ec-tabs { flex: none; display: flex; flex-wrap: wrap; gap: 3px; padding: 6px 12px; border-bottom: 1px solid rgba(53,224,255,.3); }
#d2ec-overlay .d2ec-tabs button { padding: 2px 10px; font-size: 13px; }
#d2ec-overlay .d2ec-tabs button.on { color: #fff; background: linear-gradient(135deg, #0b5f80, #3a2a9a); border-color: #9af0ff; font-weight: bold; }
#d2ec-overlay .d2ec-slots { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); grid-auto-rows: 118px; gap: 4px; padding: 8px 12px; }
#d2ec-overlay button.d2ec-slot { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 2px; overflow: hidden; background: rgba(0,0,0,.55); border-color: transparent; text-align: center; }
#d2ec-overlay button.d2ec-slot:hover { border-color: #7a6a3a; }
#d2ec-overlay .d2ec-slot img { flex: 1; min-height: 0; max-width: 100%; object-fit: contain; image-rendering: pixelated; }
#d2ec-overlay .d2ec-slot span { flex: none; font-size: 13px; line-height: 1.15; }
#d2ec-overlay .d2ec-modal { position: absolute; inset: 0; display: grid; place-items: center; padding: 16px; background: rgba(0,0,0,.75); }
#d2ec-overlay .d2ec-modal-box { width: min(380px, 100%); padding: 16px 18px; background: linear-gradient(135deg, rgba(6,18,36,.96), rgba(16,10,44,.96)); border: 1px solid #35e0ff; border-radius: 10px; }
#d2ec-overlay .d2ec-modal-box p { margin: 0 0 12px; }
@media (max-width: 620px) {
  #d2ec-overlay .d2ec-main { grid-template-columns: 1fr; grid-template-rows: minmax(70px, 2fr) 5fr; }
  #d2ec-overlay .d2ec-results { border-right: 0; border-bottom: 1px solid rgba(53,224,255,.3); }
}
  `;
  document.head.append(style);
}

function d2ecMakeButton() {
  const POS_KEY = 'd2ec:craftButtonPos';
  const btn = D2EC_STATE.button = d2ecEl('button', { id: 'd2ec-btn', type: 'button', title: '點一下開啟裝備手作；按住可拖曳' }, '裝備手作');
  document.body.append(btn);
  let pos = null, drag = null, dragged = false;
  try { const v = JSON.parse(localStorage.getItem(POS_KEY)); if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) pos = v; } catch (_) {}
  const place = () => {
    const w = btn.offsetWidth || 92, h = btn.offsetHeight || 28;
    const p = pos || { x: innerWidth - w - 12, y: 48 };
    btn.style.left = Math.max(0, Math.min(innerWidth - w, p.x)) + 'px';
    btn.style.top = Math.max(0, Math.min(innerHeight - h, p.y)) + 'px';
  };
  btn.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const r = btn.getBoundingClientRect();
    dragged = false;
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: r.left, y: r.top };
    try { btn.setPointerCapture(e.pointerId); } catch (_) {}
  });
  btn.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!dragged && Math.hypot(dx, dy) < 6) return;
    dragged = true;
    pos = { x: drag.x + dx, y: drag.y + dy };
    place();
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    if (dragged) {
      pos = { x: parseFloat(btn.style.left), y: parseFloat(btn.style.top) };
      try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (_) {}
    }
  };
  btn.addEventListener('pointerup', endDrag);
  btn.addEventListener('pointercancel', endDrag);
  btn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    btn.blur();
    if (dragged) { dragged = false; return; }
    d2ecShow();
  });
  const rehome = () => {
    const fs = document.fullscreenElement;
    const home = fs && !/^(CANVAS|VIDEO|IFRAME|IMG)$/.test(fs.tagName) && fs !== document.documentElement ? fs : document.body;
    for (const el of [btn, D2EC.overlay]) if (el && el.parentNode !== home) home.append(el);
    place();
  };
  addEventListener('resize', rehome);
  document.addEventListener('fullscreenchange', rehome);
  setInterval(() => { if (!btn.isConnected) rehome(); }, 1000);
  place();
}

d2ecHookGameState();
d2ecInstallStyle();
d2ecMakeButton();
})();
