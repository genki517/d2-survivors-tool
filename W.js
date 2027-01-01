(() => {
  const APP_NAME = '楓之谷輔助';
  const VERSION = 'V2.7';
  const LAST_JOB_KEY = 'ms:lastJob:v1';
  const bootAt = Date.now();
  const MAX_SLOTS = 20;
  const POS_KEY = 'ms:楓之谷輔助Pos';
  const PREVIEW_POS_KEY = 'ms:楓之谷輔助PreviewPos';
  const PICK_CFG_KEY = 'ms:autoPickCfg:v1_final';
  const MAX_LV_KEY = 'ms:autoPickMaxLv:v1';
  const LEARNED_OPEN_KEY = 'ms:learnedOpen:v1';

  try {
    if (typeof window.__MS_CLEANUP === 'function') {
      window.__MS_CLEANUP();
    }
  } catch (_) {}

  const cleanupFns = [];
  const trackListener = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanupFns.push(() => {
      try {
        target.removeEventListener(type, fn, opts);
      } catch (_) {}
    });
  };

  const purgeLegacyAux = () => {
    for (const id of [
      'ms-tun-wrap',
      'ms-pull-btn',
      'ms-pick-panel',
      'ms-learned-panel',
      'ms-preview-bar',
      'ms-tun-style',
    ]) {
      document.getElementById(id)?.remove();
    }
    document.querySelectorAll('[data-ms-aux], .ms-card-badge').forEach((el) => el.remove());
    document.querySelectorAll('.ms-card-preview-hl').forEach((el) => {
      el.classList.remove('ms-card-preview-hl');
    });
    if (window.__MS_IC_OBS) {
      try {
        window.__MS_IC_OBS.disconnect();
      } catch (_) {}
      window.__MS_IC_OBS = null;
    }
    for (const k of [
      '__MS_TUN_TIMER',
      '__MS_DODGE_BRIDGE_TIMER',
      '__MS_RUN_WATCH_TIMER',
      '__MS_RUN_WATCH_V119',
      '__MS_JOB_WATCH_V124',
    ]) {
      if (window[k]) {
        clearInterval(window[k]);
        window[k] = null;
      }
    }
    window.__MS_AUX = null;
    window.__MS_AUTO_PICK = null;
  };

  purgeLegacyAux();

  window.__MS_CLEANUP = () => {
    while (cleanupFns.length) {
      try {
        cleanupFns.pop()();
      } catch (_) {}
    }
    purgeLegacyAux();
  };

  const escapeHtml = (s = '') =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const normName = (s = '') =>
    String(s || '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/Lv\.?\s*\d+/gi, '')
      .replace(/\s+/g, '')
      .trim()
      .toLowerCase();

  const isEditableTarget = (el) => {
    if (!el || !(el instanceof Element)) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  };

  const isAuxNode = (node) => {
    const el = node instanceof Element ? node : node?.parentElement;
    return Boolean(el?.closest('#ms-tun-wrap, #ms-pick-panel, #ms-learned-panel, #ms-preview-bar, .ms-card-badge, [data-ms-aux]'));
  };

  const isWorldLike = (k) =>
    Boolean(
      k &&
        typeof k === 'object' &&
        k.player &&
        typeof k.player.x === 'number' &&
        typeof k.player.y === 'number' &&
        ('drops' in k ||
          'loot' in k ||
          'lootGear' in k ||
          k.data?.skills ||
          Array.isArray(k.warns) ||
          Array.isArray(k.mobShots))
    );

  const acceptWorld = (k, via) => {
    if (!window.__w) console.log(`[楓之谷輔助] 抓到遊戲資料：${((Date.now() - bootAt) / 1000).toFixed(1)} 秒（${via}）`);
    window.__w = k;
    window.__wSeenAt = Date.now();
  };

  // 不再把「還沒有 player」的物件永久排除：遊戲資料可能在建立途中就被讀到
  const installWorldHook = () => {
    const raw = window.__MS_RAW_WM || {
      get: window.__MS_RAW_WM_GET || WeakMap.prototype.get,
      set: WeakMap.prototype.set,
      has: WeakMap.prototype.has,
    };
    window.__MS_RAW_WM = raw;
    for (const name of ['get', 'set', 'has']) {
      WeakMap.prototype[name] = function (k, ...rest) {
        const out = raw[name].call(this, k, ...rest);
        if (k !== window.__w && k && typeof k === 'object' && k.player && isWorldLike(k)) acceptWorld(k, `WeakMap.${name}`);
        return out;
      };
    }
  };

  // 主動搜尋：遊戲沒有主動經過上面的鉤子時，從 window.app 往下找
  const scanForWorld = () => {
    const seen = new Set();
    const queue = [[window.app, 0]];
    for (let i = 0; i < queue.length && seen.size < 4000; i++) {
      const [o, depth] = queue[i];
      if (!o || typeof o !== 'object' || seen.has(o) || o instanceof Node || ArrayBuffer.isView(o)) continue;
      seen.add(o);
      try {
        if (isWorldLike(o)) return acceptWorld(o, '主動搜尋');
        if (depth >= 5) continue;
        const values = o instanceof Map || o instanceof Set ? o.values() : Object.values(o);
        for (const v of values) if (v && typeof v === 'object') queue.push([v, depth + 1]);
      } catch (_) {}
    }
  };

  installWorldHook();
  const getWorld = () => window.__w || null;

  const JOB_LABELS = {
    fp: '火毒路線',
    il: '冰雷路線',
    bs: '主教/輔助路線',
    hero: '英雄/戰士路線',
    bow: '弓箭手路線',
    shad: '暗影/盜賊路線',
    shadower: '暗影/盜賊路線',
  };

  const formatJobLabel = (job) => {
    if (!job) return '未偵測';
    const low = String(job).toLowerCase();
    return JOB_LABELS[low] ? `${JOB_LABELS[low]} (${job})` : `職業代號 ${job}`;
  };

  function isInStage(w) {
    const p = w?.player;
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return false;
    if (w.gameOver || w.isGameOver || w.ended || w.inLobby || w.lobby) return false;
    return (
      Array.isArray(w.drops) ||
      Array.isArray(w.loot) ||
      Array.isArray(w.lootGear) ||
      Array.isArray(w.mobs) ||
      Array.isArray(w.warns) ||
      Array.isArray(w.mobShots)
    );
  }

  function getHpInfo(w) {
    if (!w) return { ratio: 1, pct: 100 };
    const pairs = [
      ['hp', 'maxHp'],
      ['hp', 'hpMax'],
      ['curHp', 'maxHp'],
      ['life', 'maxLife'],
      ['hp', 'max'],
    ];
    for (const obj of [w.P, w.player, w.stats, w.P?.stats, w.player?.stats, w]) {
      if (!obj || typeof obj !== 'object') continue;
      for (const [a, b] of pairs) {
        if (typeof obj[a] === 'number' && typeof obj[b] === 'number' && obj[b] > 0) {
          const ratio = Math.max(0, Math.min(1, obj[a] / obj[b]));
          return { ratio, pct: Math.round(ratio * 100) };
        }
      }
    }
    return { ratio: 1, pct: 100 };
  }

  const POTION_RE = /(potion|hp|mp|elixir|heal|mana|藥水|補血|補魔|恢復)/i;
  function isPotion(item) {
    if (!item || typeof item !== 'object') return false;
    if (item.isPotion || item.potion) return true;
    const kind = String(item.kind || item.type || item.category || item.slot || '').toLowerCase();
    const name = String(item.name || item.title || item.label || '');
    const id = String(item.id ?? item.itemId ?? item.code ?? '');
    return POTION_RE.test(`${kind} ${name}`) || /^200\d{4}$/.test(id);
  }

  const defaultStore = {
    enabled: false,
    previewPick: true,
    previewSec: 5,
    dodgeEnabled: false,
    dodgeMode: 'pos',
    dodgeMargin: 48,
    dodgeStep: 64,
    dodgeMaxStep: 130,
    hpThresholdPct: 60,
    allowBanReroll: false,
    maxBanPerRun: 2,
    maxRerollPerRound: 2,
    fallbackSlot: 1,
    kindFilter: 'all',
    jobScope: 'current',
    openingByJob: {},
    byJob: {},
  };

  let pickStore = { ...defaultStore, byJob: {}, openingByJob: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(PICK_CFG_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      pickStore = {
        ...defaultStore,
        ...saved,
        previewPick: saved.previewPick !== undefined ? Boolean(saved.previewPick) : true,
        previewSec: 5,
        allowBanReroll: Boolean(saved.allowBanReroll ?? (saved.allowBanCard || saved.allowReroll)),
        byJob: { ...(saved.byJob || {}) },
        openingByJob: { ...(saved.openingByJob || {}) },
      };
    }
  } catch (_) {}

  let maxLvMap = {};
  try {
    const savedLv = JSON.parse(localStorage.getItem(MAX_LV_KEY) || '{}');
    if (savedLv && typeof savedLv === 'object') maxLvMap = savedLv;
  } catch (_) {}

  const saveAllCfg = () => {
    try {
      localStorage.setItem(PICK_CFG_KEY, JSON.stringify(pickStore));
      localStorage.setItem(MAX_LV_KEY, JSON.stringify(maxLvMap));
    } catch (_) {}
  };

  const getJobKey = () => {
    const job = String(getWorld()?.jobBranch || '').toLowerCase();
    try {
      if (job && localStorage.getItem(LAST_JOB_KEY) !== job) localStorage.setItem(LAST_JOB_KEY, job);
      if (job) return job;
      const last = localStorage.getItem(LAST_JOB_KEY);
      if (last) return last;
    } catch (_) {}
    if (job) return job;
    // 第一次使用新版：只有一個職業設過清單時，就用那一個
    const jobs = Object.keys(pickStore.byJob).filter((k) => k !== 'default' && pickStore.byJob[k]?.length);
    return jobs.length === 1 ? jobs[0] : 'default';
  };
  const makeLvKey = (jobKey, name) => `${jobKey}::${name}`;
  const getSavedMaxLv = (jobKey, name) => {
    const v = Number(maxLvMap[makeLvKey(jobKey, name)]);
    return Number.isFinite(v) && v >= 1 && v <= 99 ? v : null;
  };
  const setSavedMaxLv = (jobKey, name, lv) => {
    const clamped = Math.max(1, Math.min(99, Number(lv) || 1));
    maxLvMap[makeLvKey(jobKey, name)] = clamped;
    saveAllCfg();
    return clamped;
  };

  const getBranchNameSet = (w) =>
    new Set(Object.values(w?.talentTree?.nodes || {}).map((n) => normName(n?.name)).filter(Boolean));

  function getMainSlots(persistIfChanged = false) {
    const branchNames = getBranchNameSet(getWorld());
    const k = getJobKey();
    const raw = Array.isArray(pickStore.byJob[k]) ? pickStore.byJob[k] : [];
    let changed = false;
    const normalized = raw
      .slice(0, MAX_SLOTS)
      .map((entry) => {
        const name = typeof entry === 'string' ? entry : String(entry?.name || '');
        if (!name) {
          changed = true;
          return null;
        }
        const savedKind = entry?.kind === 'branch' ? 'branch' : 'main';
        const kind = branchNames.size ? (branchNames.has(normName(name)) ? 'branch' : 'main') : savedKind;
        if (kind !== savedKind) changed = true;
        const qp = Boolean(entry?.qp);
        const qMin = [1, 2, 3, 4, 5].includes(Number(entry?.qMin)) ? Number(entry.qMin) : 2;
        const savedLv = getSavedMaxLv(k, name);
        const entryLv = typeof entry === 'object' ? Number(entry?.maxLv) : NaN;
        const fallbackLv = name === '毒霧' ? 6 : 99;
        const maxLv = savedLv ?? (Number.isFinite(entryLv) && entryLv >= 1 && entryLv <= 99 ? entryLv : fallbackLv);
        if (maxLvMap[makeLvKey(k, name)] !== maxLv) {
          maxLvMap[makeLvKey(k, name)] = maxLv;
          changed = true;
        }
        return { name, kind, maxLv, qp, qMin };
      })
      .filter(Boolean);
    if (persistIfChanged && changed) {
      pickStore.byJob[k] = normalized.map((x) => ({ ...x }));
      saveAllCfg();
    }
    return normalized;
  }

  const getOpeningSkill = () => {
    const val = String(pickStore.openingByJob[getJobKey()] || '').trim();
    return getMainSlots().some((s) => s.name === val) ? val : '';
  };
  const setOpeningSkill = (name) => {
    pickStore.openingByJob[getJobKey()] = String(name || '').trim();
    saveAllCfg();
  };

  function pullPools(w, batchLimit = 350) {
    const p = w?.player;
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return { allowPotions: false, pulled: 0 };
    const hp = getHpInfo(w);
    const allowPotions = hp.pct <= Number(pickStore.hpThresholdPct || 60);
    let pulled = 0;

    const pools = [w.lootGear, w.loot, w.shCoins, w.drops, w.gems, w.expOrbs, w.items].filter(Array.isArray);
    for (const pool of pools) {
      if (!pool.length) continue;
      const isGearOrCoin = pool !== w.drops;
      const limit = isGearOrCoin ? pool.length : Math.min(pool.length, batchLimit);
      for (let i = 0; i < limit; i++) {
        const item = pool[i];
        if (!item || typeof item !== 'object' || item.dead || item.picked || item.collected || item.opened) continue;
        if (typeof item.x !== 'number' || typeof item.y !== 'number') continue;
        if (pool === w.drops && !allowPotions && isPotion(item)) continue;
        if ('pull' in item) item.pull = true;
        if ('magnet' in item) item.magnet = true;
        item.x = p.x;
        item.y = p.y;
        pulled++;
      }
    }
    if (typeof w.magnetT === 'number' && w.magnetT < 2) w.magnetT = 2;
    return { allowPotions, pulled };
  }

  function sendKey(key, code, keyCode) {
    const opts = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true };
    document.dispatchEvent(new KeyboardEvent('keydown', opts));
    document.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  function fireFullClick(el) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const ptOpts = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    const msOpts = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 };
    if (typeof PointerEvent === 'function') {
      el.dispatchEvent(new PointerEvent('pointerdown', ptOpts));
      el.dispatchEvent(new PointerEvent('pointerup', ptOpts));
    }
    el.dispatchEvent(new MouseEvent('mousedown', msOpts));
    el.dispatchEvent(new MouseEvent('mouseup', msOpts));
    el.dispatchEvent(new MouseEvent('click', msOpts));
    const innerBtn = el.querySelector('button,[role="button"]');
    if (innerBtn) innerBtn.click();
  }

  // 像真人一樣按住方向鍵：有反應時間、不頻繁換向、威脅消失後稍等才放開
  const MOVE_KEYS = { w: ['w', 'KeyW', 87], a: ['a', 'KeyA', 65], s: ['s', 'KeyS', 83], d: ['d', 'KeyD', 68] };
  const mover = { held: new Set(), timers: new Map(), dir: null, startAt: 0, holdUntil: 0, releaseAt: 0 };
  const rand = (a, b) => a + Math.random() * (b - a);
  const emitKey = (type, id) => {
    const [key, code, keyCode] = MOVE_KEYS[id];
    const opts = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true };
    document.dispatchEvent(new KeyboardEvent(type, opts)); // 會冒泡到 window
  };
  const keyLater = (id, down, delay) => {
    clearTimeout(mover.timers.get(id));
    mover.timers.set(
      id,
      setTimeout(() => {
        if (down === mover.held.has(id)) return;
        down ? mover.held.add(id) : mover.held.delete(id);
        emitKey(down ? 'keydown' : 'keyup', id);
      }, delay)
    );
  };
  function stopMoving() {
    for (const t of mover.timers.values()) clearTimeout(t);
    mover.timers.clear();
    for (const id of mover.held) emitKey('keyup', id);
    mover.held.clear();
    mover.dir = null;
    mover.startAt = 0;
    mover.releaseAt = 0;
  }
  function relaxMoving() {
    const now = Date.now();
    mover.startAt = 0;
    if (!mover.dir) return;
    if (!mover.releaseAt) mover.releaseAt = now + rand(120, 260);
    else if (now >= mover.releaseAt) stopMoving();
  }
  function steerKeys(dx, dy) {
    if (isEditableTarget(document.activeElement)) return stopMoving();
    const now = Date.now();
    mover.releaseAt = 0;
    // 取 8 方向
    const step = Math.PI / 4;
    const ang = Math.round(Math.atan2(dy, dx) / step) * step;
    const next = { x: Math.round(Math.cos(ang)), y: Math.round(Math.sin(ang)) };
    if (!mover.dir) {
      // 反應時間
      if (!mover.startAt) mover.startAt = now + rand(60, 140);
      if (now < mover.startAt) return;
    } else {
      if (next.x === mover.dir.x && next.y === mover.dir.y) return;
      // 按住一小段時間才換向；要掉頭時立刻反應
      const reverse = next.x * mover.dir.x + next.y * mover.dir.y < 0;
      if (now < mover.holdUntil && !reverse) return;
    }
    mover.dir = next;
    mover.holdUntil = now + rand(220, 380);
    const want = [];
    if (next.x) want.push(next.x > 0 ? 'd' : 'a');
    if (next.y) want.push(next.y > 0 ? 's' : 'w');
    for (const id of Object.keys(MOVE_KEYS)) {
      if (want.includes(id)) keyLater(id, true, want.indexOf(id) * rand(20, 55)); // 兩鍵不會同時按下
      else keyLater(id, false, rand(0, 40));
    }
  }
  cleanupFns.push(stopMoving);
  trackListener(window, 'blur', stopMoving);

  function getOwnedSkillMap(w) {
    const byName = new Map();
    if (w?.data?.skills && w?.owned) {
      for (const [id, lv] of Object.entries(w.owned)) {
        const name = String(w.data.skills[id]?.name || '').trim();
        if (name) byName.set(normName(name), Math.max(byName.get(normName(name)) || 0, Number(lv) || 0));
      }
    }
    return byName;
  }

  const isGibberishName = (name = '') => {
    const s = String(name || '').trim();
    return !s || (/^[a-z0-9_-]{8,}$/i.test(s) && !/[\u4e00-\u9fff]/.test(s));
  };

  // 分支代號（例如 tmwjorma7r8t）→ 中文名稱
  function getTalentNameMap(w) {
    const out = new Map();
    const tree = w?.talentTree;
    if (!tree) return out;
    const visit = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 3) return;
      if (typeof o.id === 'string' && typeof o.name === 'string') out.set(o.id, o.name);
      for (const v of Object.values(o)) visit(v, depth + 1);
    };
    visit(tree, 0);
    for (const [id, name] of Object.entries(tree.names || {})) {
      if (typeof name === 'string' && !out.has(id)) out.set(id, name);
    }
    return out;
  }

  function getBranchLevelMap(w) {
    const byNorm = new Map();
    const setLv = (name, lv) => {
      const key = normName(name);
      const num = Number(lv) || 0;
      // 「X」升級／啟用 是卡片或提示文字，不是分支名稱
      if (!key || num <= 0 || isGibberishName(name) || /[「」（(]|升級|啟用/.test(String(name))) return;
      byNorm.set(key, Math.max(byNorm.get(key) || 0, num));
    };

    const talentNames = getTalentNameMap(w);
    if (w?.runTalents && typeof w.runTalents === 'object' && talentNames.size) {
      pickRuntime.pickedBranches.clear();
      pickRuntime.branchLevels.clear();
      for (const [id, lv] of Object.entries(w.runTalents)) {
        const name = talentNames.get(id);
        if (name && Number(lv) > 0) {
          setLv(name, lv);
          pickRuntime.branchLevels.set(name, Number(lv));
        }
      }
      return byNorm;
    }

    // 讀不到遊戲資料時，才用下面的推測值
    for (const name of pickRuntime.pickedBranches) setLv(name, 1);
    for (const [name, lv] of pickRuntime.branchLevels.entries()) setLv(name, lv);

    const maps = [w?.runTalents, w?.talentLv, w?.branchLv, w?.talents, w?.skillTalents, w?.branchLevels];
    for (const tbl of maps) {
      if (!tbl || typeof tbl !== 'object') continue;
      for (const [idOrName, lv] of Object.entries(tbl)) {
        const num = Number(lv) || 0;
        if (num <= 0) continue;
        const nodeName = w?.talentTree?.nodes?.[idOrName]?.name || w?.talentTree?.names?.[idOrName] || idOrName;
        setLv(nodeName, num);
      }
    }

    // 從技能提示框的「天賦 X Lv.Y、Z Lv.N」同步等級，並記住（提示框移開後仍保留）
    const tipText = document.body?.innerText || '';
    for (const m of tipText.matchAll(/天賦\s*[:：]?\s*/g)) {
      // 逐項往後讀，只接受同一行、以頓號或逗號相連的項目
      const item = /([^\n、,，；:：\[\]]+?)[ \t\u00a0]*Lv\.?[ \t]*(\d+)[ \t\u00a0]*([、,，][ \t\u00a0]*)?/y;
      item.lastIndex = m.index + m[0].length;
      let hit;
      while ((hit = item.exec(tipText))) {
        const name = hit[1].trim();
        const lv = Number(hit[2]);
        setLv(name, lv);
        if (!isGibberishName(name) && lv > (pickRuntime.branchLevels.get(name) || 0)) {
          pickRuntime.branchLevels.set(name, lv);
        }
        if (!hit[3]) break;
      }
    }

    return byNorm;
  }

  function getOwnedSnap(w) {
    const o = w?.owned;
    if (!o || typeof o !== 'object') return { sum: 0, keys: '' };
    const entries = Object.entries(o).filter(([, v]) => (Number(v) || 0) > 0);
    return {
      sum: entries.reduce((a, [, v]) => a + (Number(v) || 0), 0),
      keys: entries.map(([k, v]) => `${k}:${v}`).sort().join(','),
    };
  }

  function extractCardTitle(cardText = '') {
    const lines = cardText.split('\n').map((s) => s.trim()).filter(Boolean);
    const ignore = /^(分支|流派|形態|加成|天賦|新技能|強化\s*[·・‧•]\s*新技能|啟用|Lv\.?\s*\d+|藍色強化|綠色強化|紫色強化|金色強化|紅色強化|已啟用\s*[·・‧•]\s*升級|[123])$/i;
    const title = lines.find((l) => !ignore.test(l) && l.length <= 16 && !/^\d+\./.test(l)) || lines[0] || '';
    return title.match(/「(.+?)」/)?.[1] || title;
  }

  function extractCardLv(text = '') {
    const arrowMatch = text.match(/Lv\.?\s*\d+\s*(?:→|->)\s*(\d+)/i);
    if (arrowMatch) return Number(arrowMatch[1]) || 0;
    const mLv = text.match(/Lv\.?\s*(\d+)/i);
    return mLv ? Number(mLv[1]) : 0;
  }

  // 品質只看卡片上的文字：綠1 < 藍2 < 紫3 < 金4 < 紅5；沒有標示為 0
  function detectRarity(text = '') {
    const m = String(text).match(/(綠|藍|紫|金|紅)色\s*(?:強化|品質|稀有)/);
    return m ? '綠藍紫金紅'.indexOf(m[1]) + 1 : 0;
  }

  function getSkillCatalog(searchText = '', kindFilter = 'all', jobScope = 'current') {
    const w = getWorld();
    const ownedByName = getOwnedSkillMap(w);
    const q = String(searchText || '').trim().toLowerCase();
    const map = new Map();
    const add = (id, name, kind, ownedLv = 0, isCurrentJob = true, parentSkill = '') => {
      const cleanName = String(name || '').trim();
      if (!cleanName || cleanName.length > 24 || isGibberishName(cleanName)) return;
      if (q && !cleanName.toLowerCase().includes(q) && !String(id).includes(q) && !parentSkill.toLowerCase().includes(q)) return;
      const key = `${kind}:${cleanName}`;
      if (!map.has(key)) map.set(key, { id, name: cleanName, kind, ownedLv, isCurrentJob, parentSkill });
    };
    if (w?.data?.skills) {
      for (const [id, v] of Object.entries(w.data.skills)) {
        const name = String(v?.name || v?.title || '').trim();
        const lv = Math.max(Number(w?.owned?.[id] || 0), ownedByName.get(normName(name)) || 0);
        add(id, name, 'main', lv, Boolean(w?.owned?.[id] || w?.CARDS?.[id] || w?.pool?.[id] || lv > 0), '');
      }
    }
    if (w?.talentTree?.nodes) {
      for (const [id, node] of Object.entries(w.talentTree.nodes)) {
        if (!node || typeof node !== 'object') continue;
        const parent = typeof node.src === 'string' && node.src.includes('>') ? node.src.split('>')[0].trim() : '';
        if (node.name) add(id, node.name, 'branch', 0, true, parent);
      }
    }
    if (w?.talentTree?.names) {
      for (const [id, name] of Object.entries(w.talentTree.names)) {
        add(id, name, 'talent', Number(w?.runTalents?.[id] || 0), true, '');
      }
    }
    let list = [...map.values()];
    if (kindFilter !== 'all') list = list.filter((x) => x.kind === kindFilter);
    if (jobScope === 'current') {
      const f = list.filter((x) => x.isCurrentJob);
      if (f.length) list = f;
    }
    const order = { main: 0, branch: 1, talent: 2 };
    return list.sort((a, b) => b.ownedLv - a.ownedLv || (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || a.name.localeCompare(b.name, 'zh-Hant'));
  }

  const pickRuntime = {
    seq: 0,
    lastSig: '',
    lastActionAt: 0,
    lastDodgeAt: 0,
    lastPullAt: 0,
    lastKeyAt: 0,
    dodgeStatus: '關閉',
    rerollsUsedInRun: 0,
    rerollsUsedInSig: 0,
    banLeftInRun: Number(pickStore.maxBanPerRun) || 2,
    banUsedInSig: 0,
    executingAction: false,
    statusText: '待機',
    lastCatalogSig: '',
    lastPreviewText: '',
    pickedBranches: new Set(),
    branchLevels: new Map(),
    lastRunFp: '',
    lastJobKey: '',
    prevOwnedSum: 0,
    prevOwnedKeys: '',
    lastResetAt: 0,
    resettingUntil: 0,
    pending: null,
    lastDiag: null,
  };

  const getRerollLeftInRun = (winText = '', w = getWorld()) => {
    if (typeof w?.rerolls === 'number' && Number.isFinite(w.rerolls)) return Math.max(0, w.rerolls);
    const m = winText.match(/重抽\s*[（(]\s*剩\s*(\d+)\s*[）)]/);
    if (m) return Number(m[1]);
    return Math.max(0, (Number(pickStore.maxRerollPerRound) || 2) - pickRuntime.rerollsUsedInRun);
  };

  const syncCountsFromWin = (win, w = getWorld()) => {
    if (typeof w?.bans === 'number' && Number.isFinite(w.bans)) {
      pickRuntime.banLeftInRun = Math.max(0, w.bans);
      return;
    }
    const mB = (win?.innerText || '').match(/移除一張\s*[（(]\s*剩\s*(\d+)\s*[）)]/);
    if (mB) pickRuntime.banLeftInRun = Number(mB[1]);
  };

  const isBanArmed = (win) => /取消移除/.test(win?.innerText || '');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function getRowCards(win) {
    const row = win?.querySelector('.ic-row') || win;
    if (!row) return [];
    return [...row.children]
      .filter((el) => {
        if (el.classList?.contains('ms-card-badge')) return false;
        const r = el.getBoundingClientRect();
        return r.width > 60 && r.height > 80;
      })
      .slice(0, 3);
  }

  function clearPreviewHighlight() {
    document.querySelectorAll('.ms-card-preview-hl').forEach((el) => el.classList.remove('ms-card-preview-hl'));
    document.querySelectorAll('.ms-card-badge').forEach((el) => el.remove());
  }

  function applyCardHighlight(el, slot, label, isBan = false) {
    clearPreviewHighlight();
    if (!el) return;
    el.classList.add('ms-card-preview-hl');
    const badge = document.createElement('div');
    badge.className = 'ms-card-badge';
    badge.style.background = isBan ? '#ff7b54' : '#ffd54f';
    badge.textContent = `${isBan ? '預計移除' : '預計選'} #${slot} ${label}`;
    el.style.position = el.style.position || 'relative';
    el.appendChild(badge);
  }

  function clearPending(hideBar = true) {
    pickRuntime.pending = null;
    pickRuntime.lastPreviewText = '';
    clearPreviewHighlight();
    if (hideBar && previewBar) previewBar.style.display = 'none';
  }

  function clearRunCache(w) {
    pickRuntime.seq++;
    pickRuntime.pickedBranches.clear();
    pickRuntime.branchLevels.clear();
    pickRuntime.lastSig = '';
    pickRuntime.rerollsUsedInRun = 0;
    pickRuntime.rerollsUsedInSig = 0;
    pickRuntime.lastCatalogSig = '';
    pickRuntime.banLeftInRun = typeof w?.bans === 'number' ? Math.max(0, w.bans) : Number(pickStore.maxBanPerRun) || 2;
    pickRuntime.banUsedInSig = 0;
    pickRuntime.executingAction = false;
    pickRuntime.resettingUntil = Date.now() + 900;
    clearPending(true);
  }

  const KEY_MAP = { 1: ['1', 'Digit1', 49], 2: ['2', 'Digit2', 50], 3: ['3', 'Digit3', 51] };

  const waitFor = async (test, timeoutMs) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (test()) return true;
      await wait(80);
    }
    return Boolean(test());
  };

  // 移除卡片：一定要先確認遊戲進入移除模式，才點卡片
  async function runBan(action, startSeq) {
    const getWin = () => document.querySelector('.ic-win');
    const stale = () => startSeq !== pickRuntime.seq || pickRuntime.lastSig !== action.sig || !getWin();
    const giveUp = (msg) => {
      pickRuntime.holdSig = action.sig; // 這個畫面不再自動操作，避免誤選
      pickRuntime.statusText = msg;
    };

    await wait(500); // 卡片剛出現時先等一下
    if (stale()) return;
    if (!isBanArmed(getWin())) {
      const btn =
        action.btn && document.contains(action.btn)
          ? action.btn
          : [...getWin().querySelectorAll('button')].find((el) => /移除一張/.test(el.innerText || ''));
      if (btn && !btn.disabled) btn.click();
      else sendKey('x', 'KeyX', 88);
    }
    if (!(await waitFor(() => !stale() && isBanArmed(getWin()), 2500))) {
      if (!stale()) giveUp('沒有進入移除模式，請手動處理');
      return;
    }
    await wait(600);
    if (stale() || !isBanArmed(getWin())) return;

    const { slot, title } = action.chosen;
    const card = getRowCards(getWin())[slot - 1];
    if (!card || !normName(card.innerText).includes(normName(title))) return giveUp('卡片位置改變，請手動移除');
    fireFullClick(card);

    const done = () => !getWin() || !isBanArmed(getWin());
    if (!(await waitFor(done, 1500))) {
      // 點擊沒反應，且仍在移除模式，才改用數字鍵
      if (stale()) return;
      const [k, c, kc] = KEY_MAP[slot] || KEY_MAP[1];
      sendKey(k, c, kc);
      if (!(await waitFor(done, 1500))) return giveUp('移除未生效，請手動點卡或退出移除');
    }
    await wait(300);
    syncCountsFromWin(getWin(), getWorld());
    pickRuntime.statusText = `移除卡 [${title || `鍵${slot}`}] (剩${pickRuntime.banLeftInRun})`;
  }

  async function executeDecision(action) {
    const startSeq = pickRuntime.seq;
    const now = Date.now();
    clearPending(true);

    if (action.type === 'ban') {
      pickRuntime.executingAction = true;
      pickRuntime.banUsedInSig++;
      pickRuntime.lastActionAt = now;
      try {
        await runBan(action, startSeq);
      } finally {
        pickRuntime.executingAction = false;
        pickRuntime.lastActionAt = Date.now();
        pickRuntime.settleUntil = Date.now() + 900; // 等畫面換好卡再做下一步
        renderPickStatus();
      }
      return;
    }

    if (action.type === 'reroll') {
      pickRuntime.rerollsUsedInRun++;
      pickRuntime.rerollsUsedInSig++;
      pickRuntime.lastActionAt = now;
      pickRuntime.statusText = `R重抽 (${pickRuntime.rerollsUsedInSig})`;
      if (action.btn && !action.btn.disabled) action.btn.click();
      else sendKey('r', 'KeyR', 82);
      renderPickStatus();
      return;
    }

    const { chosen, reason } = action;
    if (chosen.isBranch && chosen.title) {
      const nextLv = Math.max(pickRuntime.branchLevels.get(chosen.title) || 0, chosen.lv || 1);
      pickRuntime.branchLevels.set(chosen.title, nextLv);
      pickRuntime.pickedBranches.add(chosen.title);
    }
    pickRuntime.lastActionAt = now;
    pickRuntime.statusText = `${reason} -> 鍵${chosen.slot}`;
    const [k, c, kc] = KEY_MAP[chosen.slot] || KEY_MAP[1];
    sendKey(k, c, kc);
    renderPickStatus();
  }

  function updatePreviewBar() {
    const p = pickRuntime.pending;
    if (!p || !previewBar) return;
    const textEl = previewBar.querySelector('#ms-preview-text');
    const pauseBtn = previewBar.querySelector('#ms-preview-pause');
    const sec = Math.max(0, p.remainingMs / 1000).toFixed(1);
    const target =
      p.type === 'reroll'
        ? 'R 重抽'
        : p.type === 'ban'
          ? `移除 #${p.chosen.slot} ${p.chosen.title || ''}`
          : `選 #${p.chosen.slot} ${p.chosen.title || ''}`;
    const nextText = `即將${target}｜${p.reason}｜${p.paused ? '⏸ 已暫停' : `倒數 ${sec}s`}`;
    if (nextText !== pickRuntime.lastPreviewText) {
      pickRuntime.lastPreviewText = nextText;
      textEl.textContent = nextText;
    }
    pauseBtn.textContent = p.paused ? '繼續' : '暫停';
  }

  function buildDecision(win, cards, winText, isBuffBox, sig) {
    const w = getWorld();
    const jobKey = getJobKey();
    const ownedByName = getOwnedSkillMap(w);
    const branchLvByName = getBranchLevelMap(w);
    const custom = getMainSlots().map((s) => ({ ...s, maxLv: getSavedMaxLv(jobKey, s.name) ?? s.maxLv }));
    const openingName = getOpeningSkill();

    const getBranchLv = (name) => {
      const key = normName(name);
      return Math.max(pickRuntime.branchLevels.get(name) || 0, branchLvByName.get(key) || 0);
    };

    const ranked = (list) => list.sort((a, b) => b.rarity - a.rarity || a.slot - b.slot);
    const cardsFor = (s) => cards.filter((c) => normName(c.title) === normName(s.name));
    const curLv = (s) =>
      s.kind === 'branch' ? getBranchLv(s.name) : ownedByName.get(normName(s.name)) || 0;
    const isLearned = (s) =>
      curLv(s) > 0 || (s.kind === 'branch' && pickRuntime.pickedBranches.has(s.name));
    // 卡片上的「Lv. 2 → 3」也當作目前等級的依據
    const fromLv = (c) => Number(c.text.match(/Lv\.?\s*(\d+)\s*(?:→|->)/i)?.[1] || 0);
    const isNewCard = (s, c) => {
      if (fromLv(c) > 0) return false;
      if (/(?<!已)啟用\s*Lv/i.test(c.text)) return true;
      return !isLearned(s);
    };
    const isMaxed = (s, c) => !isNewCard(s, c) && Math.max(curLv(s), fromLv(c)) >= s.maxLv;
    // 依清單順序找第一個有可選卡片的技能
    const firstHit = (slotFilter, cardFilter = () => true) => {
      for (const s of custom) {
        if (!slotFilter(s)) continue;
        const hit = ranked(cardsFor(s).filter((c) => !isMaxed(s, c) && cardFilter(s, c)))[0];
        if (hit) return { s, hit };
      }
      return null;
    };

    let chosen = null;
    let reason = '';
    const take = (found, label) => {
      if (chosen || !found) return;
      chosen = found.hit;
      reason = `${label} ${found.s.name}`;
    };

    if (isBuffBox) {
      // 寶箱（固定）：掉寶/爆率 → 冷卻時間 → #1，不重抽
      const drop = ranked(cards.filter((c) => /掉寶|尋寶|掉落|暴率|爆率/.test(c.text)))[0];
      const cool = ranked(cards.filter((c) => /冷卻/.test(c.text)))[0];
      chosen = drop || cool || cards[0];
      reason = drop ? 'BUFF掉寶/爆率' : cool ? 'BUFF冷卻時間' : 'BUFF預設選1';
    } else {
      // 1) 開局首選（尚未學到時）
      take(firstHit((s) => s.name === openingName, isNewCard), '開局首選');
      // 2) 品質優先：有勾選的主技，品質達門檻且未達上限
      take(firstHit((s) => s.kind === 'main' && s.qp, (s, c) => c.rarity >= s.qMin), '品質優先');
      // 3) 尚未學習
      take(firstHit(() => true, isNewCard), '新學');
      // 4) 升級
      take(firstHit(() => true, (s, c) => !isNewCard(s, c)), '升級');
    }

    let action = null;
    const rerollLeft = getRerollLeftInRun(winText, w);
    const banBtn = [...win.querySelectorAll('button')].find((el) => /移除一張/.test(el.innerText || ''));
    const rerollBtn = [...win.querySelectorAll('button')].find((el) => /重抽/.test(el.innerText || ''));

    const noButtons = winText.includes('技能升級寶箱') && !banBtn && !rerollBtn;
    if (!chosen && !noButtons && pickStore.allowBanReroll && pickRuntime.banLeftInRun > 0 && pickRuntime.banUsedInSig < 1 && (banBtn || isBanArmed(win))) {
      const listed = new Set(custom.map((s) => normName(s.name)));
      // 清單內的技能不移除
      const banCandidate = cards
        .filter((c) => !listed.has(normName(c.title)))
        .sort((a, b) => a.rarity - b.rarity || a.slot - b.slot)[0];
      if (banCandidate) {
        action = {
          sig,
          type: 'ban',
          chosen: banCandidate,
          beforeSig: cards.map((c) => `${c.slot}:${c.title}`).join('|'),
          reason: `清單未出現→移除最低品質(剩${pickRuntime.banLeftInRun})`,
          btn: banBtn || null,
        };
      }
    }

    if (!chosen && !action && !noButtons && pickStore.allowBanReroll && rerollLeft > 0 && pickRuntime.rerollsUsedInSig < (Number(pickStore.maxRerollPerRound) || 2)) {
      action = { sig, type: 'reroll', reason: `清單未出現→R重抽(剩${rerollLeft})`, btn: rerollBtn || null };
    }

    if (!action && !chosen) {
      // 備援：其他強化/分支 → 清單內已達目標(依清單順序) → 清單外的新主技(最後)
      const slotIndex = (c) => custom.findIndex((x) => normName(x.name) === normName(c.title));
      const penalty = (c) => {
        const i = slotIndex(c);
        if (i >= 0) return isMaxed(custom[i], c) ? 1 : 0;
        return !c.isBranch && !c.isUpgrade && c.text.includes('新技能') ? 2 : 0;
      };
      const order = (c) => (slotIndex(c) < 0 ? MAX_SLOTS : slotIndex(c));
      chosen = [...cards].sort(
        (a, b) => penalty(a) - penalty(b) || order(a) - order(b) || b.rarity - a.rarity || a.slot - b.slot
      )[0];
      reason = custom.length ? '清單未出現→備援' : '未設清單→最高品質';
    }

    action = action || { sig, type: 'pick', chosen, reason };
    pickRuntime.lastDiag = {
      version: VERSION,
      jobKey,
      custom,
      openingName,
      sig,
      cards: cards.map((c) => ({ slot: c.slot, title: c.title, rarity: c.rarity, isBranch: c.isBranch, isUpgrade: c.isUpgrade, lv: c.lv })),
      decision: { type: action.type, slot: action.chosen?.slot, title: action.chosen?.title, reason: action.reason },
      pendingPaused: Boolean(pickRuntime.pending?.paused),
    };
    return action;
  }

  function decideAndPick(forceRecompute = false) {
    if (!pickStore.enabled) {
      clearPending(true);
      return;
    }
    if (pickRuntime.executingAction || Date.now() < (pickRuntime.settleUntil || 0)) return;
    const win = document.querySelector('.ic-win');
    if (!win) {
      clearPending(true);
      return;
    }
    const w = getWorld();
    syncCountsFromWin(win, w);
    const rect = win.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;

    const now = Date.now();
    const items = getRowCards(win);
    if (!items.length) return;

    const winText = (win.innerText || '').trim();
    // 「技能升級寶箱」是選技能升級，走清單順序；其他寶箱才是 BUFF 寶箱
    const isBuffBox = winText.includes('寶箱') && !/技能升級|選一招升級/.test(winText);
    const cards = items.map((el, i) => {
      const text = (el.innerText || '').trim();
      const isUpgrade = text.includes('→') || text.includes('->') || text.includes('升級');
      const hasBranchTag = /(?:分支|流派|形態|天賦)/.test(text) || /啟用\s*Lv\.?\s*\d+/i.test(text) || String(el.className || '').includes('talent');
      const isUnlearnedBranch = hasBranchTag && !isUpgrade && (/啟用\s*Lv\.?\s*\d+/i.test(text) || !text.includes('已啟用'));
      const isBranch = !isBuffBox && hasBranchTag && !isUpgrade;
      return {
        el,
        slot: i + 1,
        title: extractCardTitle(text),
        text,
        rarity: detectRarity(text),
        isBuffBox,
        isBranch,
        isUnlearnedBranch,
        isUpgrade,
        lv: extractCardLv(text),
      };
    });

    const sig = `${isBuffBox ? 'BUFF' : 'LV'}:${cards.map((c) => `${c.slot}:${c.title}:${c.rarity}:${c.lv}`).join('|')}`;
    if (sig !== pickRuntime.lastSig) {
      pickRuntime.lastSig = sig;
      pickRuntime.rerollsUsedInSig = 0;
      pickRuntime.banUsedInSig = 0;
      clearPending(true);
    }

    if (pickRuntime.pending && pickRuntime.pending.sig === sig && !forceRecompute) {
      const p = pickRuntime.pending;
      if (p.cancelled) return;
      if (!p.paused) {
        p.remainingMs = Math.max(0, p.executeAt - now);
        if (p.remainingMs <= 0) {
          executeDecision(p);
          return;
        }
      }
      updatePreviewBar();
      return;
    }

    if (!forceRecompute && now - pickRuntime.lastActionAt < 350) return;

    if (pickRuntime.holdSig === sig && !forceRecompute) return;
    pickRuntime.holdSig = '';
    const action = buildDecision(win, cards, winText, isBuffBox, sig);
    const delayMs = Math.max(1000, Math.min(15000, (Number(pickStore.previewSec) || 5) * 1000));

    if (pickStore.previewPick) {
      if ((action.type === 'pick' || action.type === 'ban') && action.chosen?.el) {
        applyCardHighlight(action.chosen.el, action.chosen.slot, action.chosen.title || '', action.type === 'ban');
      } else {
        clearPreviewHighlight();
      }
      const keepPaused = Boolean(pickRuntime.pending?.paused);
      pickRuntime.pending = {
        ...action,
        executeAt: now + delayMs,
        remainingMs: delayMs,
        paused: keepPaused,
        cancelled: false,
      };
      previewBar.style.display = 'flex';
      requestAnimationFrame(applyPreviewPos);
      updatePreviewBar();
      pickRuntime.statusText = `預覽中: ${action.reason}`;
      renderPickStatus();
    } else {
      executeDecision(action);
    }
  }

  const distToSegment = (px, py, x1, y1, x2, y2) => {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const len2 = vx * vx + vy * vy;
    if (len2 < 1e-6) return { dist: Math.hypot(px - x1, py - y1), cx: x1, cy: y1 };
    const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
    return { dist: Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy)), cx: x1 + t * vx, cy: y1 + t * vy };
  };

  function clampToArena(x, y, arenaHalf, pad = 24) {
    if (typeof arenaHalf !== 'number' || !Number.isFinite(arenaHalf) || arenaHalf <= pad) return { x, y };
    const limit = arenaHalf - pad;
    return { x: Math.max(-limit, Math.min(limit, x)), y: Math.max(-limit, Math.min(limit, y)) };
  }

  function dodgeHazards(w = getWorld()) {
    if (!pickStore.dodgeEnabled) {
      stopMoving();
      pickRuntime.dodgeStatus = '關閉';
      return;
    }
    if (pickStore.dodgeMode !== 'key') stopMoving();
    if (!isInStage(w) || document.querySelector('.ic-win')) {
      stopMoving();
      pickRuntime.dodgeStatus = '暫停';
      return;
    }
    const p = w.player;
    const margin = Math.max(0, Number(pickStore.dodgeMargin) || 48);
    const baseStep = Math.max(36, Number(pickStore.dodgeStep) || 64);
    const maxStep = Math.max(baseStep, Number(pickStore.dodgeMaxStep) || 130);
    const nowSec = performance.now() / 1000;
    const threatsList = [];
    let maxPen = 0;

    if (Array.isArray(w.warns)) {
      for (const h of w.warns) {
        if (!h || h.done || h.expired || h.dead) continue;
        const rx = (Number(h.rx ?? h.r ?? h.radius ?? 95) || 95) + margin;
        const ry = (Number(h.ry ?? h.r ?? rx) || rx) + margin;
        if (typeof h.x2 === 'number' && typeof h.y2 === 'number' && typeof h.x === 'number' && typeof h.y === 'number') {
          const seg = distToSegment(p.x, p.y, h.x, h.y, h.x2, h.y2);
          if (seg.dist < rx * 1.15) {
            maxPen = Math.max(maxPen, rx * 1.15 - seg.dist);
            threatsList.push({ x: seg.cx, y: seg.cy, weight: 3.2 });
          }
        } else if (typeof h.x === 'number' && typeof h.y === 'number') {
          const norm = Math.hypot((p.x - h.x) / Math.max(1, rx), (p.y - h.y) / Math.max(1, ry));
          if (norm < 1.2) {
            maxPen = Math.max(maxPen, (1.2 - norm) * Math.max(rx, ry));
            threatsList.push({ x: h.x, y: h.y, weight: 3.5 });
          }
        }
      }
    }

    // 敵方飛彈：until 是遊戲時間(w.t)；hit 是命中紀錄物件，不代表飛彈已消失
    const gameT = typeof w.t === 'number' ? w.t : null;
    for (const s of Array.isArray(w.mobShots) ? w.mobShots : []) {
      if (!s || s.dead || s.done || s.hit === true) continue;
      if (typeof s.x !== 'number' || typeof s.y !== 'number') continue;
      if (gameT !== null && typeof s.until === 'number' && s.until < gameT) continue;
      const vx = Number(s.vx) || 0;
      const vy = Number(s.vy) || 0;
      // 往後看 1.2 秒（不超過飛彈剩餘時間）的飛行路線
      const horizon = gameT !== null && typeof s.until === 'number' ? Math.min(1.2, s.until - gameT) : 1.2;
      const x2 = s.x + vx * horizon;
      const y2 = s.y + vy * horizon;
      const safeR = Math.max(85, Number(s.r ?? s.radius ?? 0) || 0) + margin;
      const seg = distToSegment(p.x, p.y, s.x, s.y, x2, y2);
      if (seg.dist < safeR) {
        maxPen = Math.max(maxPen, safeR - seg.dist);
        threatsList.push({ x: s.x, y: s.y, x2, y2, weight: 4 });
      }
    }

    for (const pool of [w.enemyShots, w.bullets, w.projectiles, w.hazards, w.zones, w.impacts].filter(Array.isArray)) {
      for (const s of pool) {
        if (!s || s.dead || s.done || s.hit || s.fromPlayer || s.isPlayer || s.friendly) continue;
        if (typeof s.x !== 'number' || typeof s.y !== 'number') continue;
        if (typeof s.until === 'number' && s.until < 1e6 && s.until < nowSec) continue;
        const vx = Number(s.vx) || 0;
        const vy = Number(s.vy) || 0;
        const safeR = Math.max(85, Number(s.r ?? s.radius ?? 0) || 0) + margin;
        const dist = Math.hypot(s.x - p.x, s.y - p.y);
        let hitThreat = dist < safeR;
        let focusX = s.x;
        let focusY = s.y;
        let minFutureDist = dist;
        for (const dt of [0.25, 0.55, 0.85]) {
          const fx = s.x + vx * dt;
          const fy = s.y + vy * dt;
          const fd = Math.hypot(fx - p.x, fy - p.y);
          if (fd < safeR * 1.08 || (fd < dist && dist < 520)) {
            hitThreat = true;
            if (fd < minFutureDist) {
              minFutureDist = fd;
              focusX = fx;
              focusY = fy;
            }
          }
        }
        if (hitThreat) {
          maxPen = Math.max(maxPen, Math.max(32, safeR - minFutureDist) * 0.8);
          threatsList.push({ x: focusX, y: focusY, weight: 2.8 });
        }
      }
    }

    if (!threatsList.length) {
      relaxMoving();
      pickRuntime.dodgeStatus = '安全';
      return;
    }
    const now = Date.now();
    if (now - pickRuntime.lastDodgeAt < 80) return;
    pickRuntime.lastDodgeAt = now;
    const step = Math.min(maxStep, Math.max(baseStep, baseStep + maxPen * 0.7));
    const arenaHalf = typeof w.arenaHalf === 'number' ? w.arenaHalf : null;
    let bestDir = { x: 0, y: 0, score: -Infinity };
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const c = clampToArena(p.x + dx * step, p.y + dy * step, arenaHalf, 28);
      let score = 0;
      for (const th of threatsList) {
        // 飛彈以整條路線計分，會往路線兩側躲
        const d = th.x2 === undefined ? Math.hypot(c.x - th.x, c.y - th.y) : distToSegment(c.x, c.y, th.x, th.y, th.x2, th.y2).dist;
        score += Math.min(d, 420) * th.weight;
      }
      if (arenaHalf) {
        const edgeDist = arenaHalf - Math.max(Math.abs(c.x), Math.abs(c.y));
        if (edgeDist < 48) score -= (48 - edgeDist) * 18;
      }
      // 鍵盤模式偏好沿用目前方向，避免左右抖動
      if (pickStore.dodgeMode === 'key' && mover.dir) {
        score += ((dx * mover.dir.x + dy * mover.dir.y) / Math.hypot(mover.dir.x, mover.dir.y)) * step * 0.8;
      }
      if (score > bestDir.score) bestDir = { x: dx, y: dy, score };
    }
    if (pickStore.dodgeMode === 'key') {
      steerKeys(bestDir.x, bestDir.y);
      pickRuntime.dodgeStatus = `閃避(${threatsList.length}) 鍵位`;
    } else {
      const nextPos = clampToArena(p.x + bestDir.x * step, p.y + bestDir.y * step, arenaHalf, 24);
      p.x = nextPos.x;
      p.y = nextPos.y;
      pickRuntime.dodgeStatus = `閃避(${threatsList.length}) 位移 ${Math.round(step)}`;
    }
  }

  const style = document.createElement('style');
  style.id = 'ms-tun-style';
  style.dataset.msAux = '1';
  style.textContent = `
    #ms-tun-wrap { position: fixed; top: 12px; right: 132px; z-index: 2147483646; display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px 3px 4px; background: linear-gradient(180deg, rgba(44, 28, 16, 0.94), rgba(24, 15, 9, 0.94)); border: 1px solid #f0b84b; border-radius: 999px; font: bold 11px "Microsoft JhengHei UI", sans-serif; color: #fff3d1; touch-action: none; user-select: none; }
    #ms-pull-btn { width: 26px; height: 26px; padding: 0; border-radius: 50%; border: 1px solid #ffe08a; background: radial-gradient(circle at 35% 30%, #ff7b54, #c93b2b 65%, #6e1912); cursor: grab; }
    #ms-pull-btn.is-active { box-shadow: 0 0 12px rgba(105, 240, 174, 0.85); border-color: #b9f6ca; }
    #ms-hp-badge { white-space: nowrap; color: #9be7a0; font-size: 11px; }
    #ms-learned-toggle { padding: 2px 7px; border-radius: 999px; border: 1px solid rgba(255, 214, 128, 0.6); background: rgba(255, 200, 90, 0.14); color: #ffe8ad; font: bold 11px "Microsoft JhengHei UI", sans-serif; cursor: pointer; }
    #ms-pick-panel, #ms-learned-panel { position: fixed; top: 48px; right: 132px; z-index: 2147483646; width: 360px; max-width: calc(100vw - 8px); box-sizing: border-box; max-height: calc(100vh - 70px); overflow: auto; padding: 10px; display: none; flex-direction: column; gap: 7px; background: rgba(24, 16, 10, 0.96); border: 1px solid #e6b24c; border-radius: 8px; font: 12px/1.4 "Microsoft JhengHei UI", sans-serif; color: #f3e6c8; }
    #ms-learned-panel { max-height: 220px; overflow: auto; }
    .ms-panel-title { display: flex; justify-content: space-between; align-items: center; padding-bottom: 4px; border-bottom: 1px solid rgba(230, 178, 76, 0.35); font-weight: bold; color: #ffd778; }
    #ms-pick-panel input, #ms-pick-panel select, #ms-pick-panel button { font: 12px "Microsoft JhengHei UI", sans-serif; border-radius: 4px; border: 1px solid #8f743e; background: #2b1e13; color: #f3e6c8; padding: 3px 6px; }
    #ms-pick-panel .prio-item > * { flex-shrink: 0; }
    #ms-pick-panel .prio-item > .prio-name { flex-shrink: 1; }
    #ms-pick-panel .ms-drag, #ms-pick-panel .prio-name { cursor: grab; }
    #ms-pick-panel .ms-drag { color: #bfa97a; touch-action: none; user-select: none; padding: 4px 8px 4px 2px; font-size: 15px; }
    #ms-pick-panel .prio-name { user-select: none; }
    #ms-pick-panel .prio-item label input { margin: 0 2px 0 0; vertical-align: middle; }
    #ms-pick-panel .prio-item .ms-qmin { padding: 2px; }
    #ms-pick-panel .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    #ms-pick-panel .prio-list { max-height: 300px; overflow: auto; display: flex; flex-direction: column; gap: 4px; padding: 4px; background: rgba(0, 0, 0, 0.35); border-radius: 4px; }
    #ms-pick-panel .prio-item { display: flex; justify-content: space-between; align-items: center; gap: 4px; padding: 3px 6px; background: #382717; border-radius: 3px; }
    #ms-pick-panel .prio-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ms-tag-main { color: #9be7a0; font-size: 10px; margin-right: 3px; }
    .ms-tag-branch { color: #80d8ff; font-size: 10px; margin-right: 3px; }
    .ms-learned-row { display: flex; justify-content: space-between; align-items: center; padding: 3px 6px; border-radius: 4px; background: rgba(255, 255, 255, 0.05); font-size: 11px; }
    .ms-learned-tag { color: #ffd27d; margin-right: 4px; }
    .ms-learned-tag-branch { color: #80d8ff; margin-right: 4px; }
    .ms-card-preview-hl { outline: 4px solid #ffd54f !important; outline-offset: 2px !important; box-shadow: 0 0 24px rgba(255, 213, 79, 0.98) !important; }
    .ms-card-badge { position: absolute; top: 6px; left: 6px; z-index: 2147483647; padding: 2px 7px; border-radius: 6px; background: #ffd54f; color: #1c1208; font: bold 11px "Microsoft JhengHei UI", sans-serif; pointer-events: none; }
    #ms-preview-bar { position: fixed; top: 46%; left: 50%; transform: translate(-50%, -50%); z-index: 2147483647; display: none; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px; max-width: 92vw; padding: 10px 16px; background: rgba(20, 13, 8, 0.97); border: 2px solid #ffd54f; border-radius: 12px; color: #fff3d1; font: bold 13px "Microsoft JhengHei UI", sans-serif; box-shadow: 0 8px 28px rgba(0,0,0,0.75); cursor: grab; touch-action: none; user-select: none; }
    #ms-preview-bar.is-dragging { cursor: grabbing; }
    #ms-preview-bar button { font: bold 12px "Microsoft JhengHei UI", sans-serif; border-radius: 6px; border: 1px solid #ffd54f; background: #3b2816; color: #ffe8ad; padding: 4px 10px; cursor: pointer; }
  `;
  document.head.appendChild(style);

  let stagePullActive = false;
  let learnedOpen = localStorage.getItem(LEARNED_OPEN_KEY) === '1';
  const wrap = document.createElement('div');
  wrap.id = 'ms-tun-wrap';
  wrap.dataset.msAux = '1';
  const btn = document.createElement('button');
  btn.id = 'ms-pull-btn';
  btn.type = 'button';
  const hpBadge = document.createElement('span');
  hpBadge.id = 'ms-hp-badge';
  hpBadge.textContent = 'HP --%';
  const learnedToggle = document.createElement('button');
  learnedToggle.id = 'ms-learned-toggle';
  learnedToggle.type = 'button';
  wrap.append(btn, hpBadge, learnedToggle);

  const previewBar = document.createElement('div');
  previewBar.id = 'ms-preview-bar';
  previewBar.dataset.msAux = '1';
  previewBar.innerHTML = `<span id="ms-preview-handle" title="拖曳移動">⋮⋮</span><span id="ms-preview-text">預覽中</span><button type="button" id="ms-preview-pause">暫停</button><button type="button" id="ms-preview-recalc">重算</button><button type="button" id="ms-preview-now">立即執行</button><button type="button" id="ms-preview-cancel">取消這次</button><button type="button" id="ms-preview-report">回報問題</button>`;

  let previewDrag = null;
  const clampPreviewRect = (left, top) => {
    const rect = previewBar.getBoundingClientRect();
    const w = rect.width || 320;
    const h = rect.height || 44;
    return {
      left: Math.max(8, Math.min(window.innerWidth - w - 8, left)),
      top: Math.max(8, Math.min(window.innerHeight - h - 8, top)),
    };
  };
  const applyPreviewPos = () => {
    try {
      const pos = JSON.parse(localStorage.getItem(PREVIEW_POS_KEY) || 'null');
      if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
        previewBar.style.transform = 'none';
        const c = clampPreviewRect(pos.left, pos.top);
        previewBar.style.left = `${c.left}px`;
        previewBar.style.top = `${c.top}px`;
      }
    } catch (_) {}
  };
  trackListener(previewBar, 'pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = previewBar.getBoundingClientRect();
    previewBar.style.transform = 'none';
    previewBar.style.left = `${r.left}px`;
    previewBar.style.top = `${r.top}px`;
    previewDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: r.left, t: r.top };
    previewBar.classList.add('is-dragging');
    try {
      previewBar.setPointerCapture(e.pointerId);
    } catch (_) {}
  });
  trackListener(previewBar, 'pointermove', (e) => {
    if (!previewDrag || e.pointerId !== previewDrag.id) return;
    const c = clampPreviewRect(previewDrag.l + (e.clientX - previewDrag.x), previewDrag.t + (e.clientY - previewDrag.y));
    previewBar.style.left = `${c.left}px`;
    previewBar.style.top = `${c.top}px`;
  });
  const endPreviewDrag = (e) => {
    if (!previewDrag || e.pointerId !== previewDrag.id) return;
    const r = previewBar.getBoundingClientRect();
    try {
      localStorage.setItem(PREVIEW_POS_KEY, JSON.stringify({ left: r.left, top: r.top }));
    } catch (_) {}
    previewBar.classList.remove('is-dragging');
    try {
      previewBar.releasePointerCapture(e.pointerId);
    } catch (_) {}
    previewDrag = null;
  };
  trackListener(previewBar, 'pointerup', endPreviewDrag);
  trackListener(previewBar, 'pointercancel', endPreviewDrag);

  previewBar.querySelector('#ms-preview-pause').addEventListener('click', () => {
    const p = pickRuntime.pending;
    if (!p) return;
    if (p.paused) {
      p.paused = false;
      p.executeAt = Date.now() + p.remainingMs;
    } else {
      p.remainingMs = Math.max(0, p.executeAt - Date.now());
      p.paused = true;
    }
    updatePreviewBar();
  });
  previewBar.querySelector('#ms-preview-recalc').addEventListener('click', () => decideAndPick(true));
  previewBar.querySelector('#ms-preview-now').addEventListener('click', () => {
    const p = pickRuntime.pending;
    if (p) executeDecision(p);
  });
  previewBar.querySelector('#ms-preview-cancel').addEventListener('click', () => {
    const p = pickRuntime.pending;
    if (!p) return;
    p.cancelled = true;
    clearPreviewHighlight();
    previewBar.style.display = 'none';
    pickRuntime.statusText = '已取消本次自動選卡';
    renderPickStatus();
  });
  previewBar.querySelector('#ms-preview-report').addEventListener('click', async () => {
    const report = JSON.stringify(pickRuntime.lastDiag || { status: pickRuntime.statusText }, null, 2);
    try {
      await navigator.clipboard?.writeText(report);
      pickRuntime.statusText = '已複製選卡診斷到剪貼簿';
    } catch (_) {
      console.log('[MS_AUX_REPORT]', report);
      pickRuntime.statusText = '已輸出診斷到 Console';
    }
    renderPickStatus();
  });

  const learnedPanel = document.createElement('div');
  learnedPanel.id = 'ms-learned-panel';
  learnedPanel.dataset.msAux = '1';
  learnedPanel.style.display = learnedOpen ? 'flex' : 'none';
  learnedPanel.innerHTML = `<div class="ms-panel-title"><span>已學習技能</span><span id="ms-learned-count">0</span></div><div id="ms-learned-list" style="display:flex;flex-direction:column;gap:4px;"></div>`;

  const panel = document.createElement('div');
  panel.id = 'ms-pick-panel';
  panel.dataset.msAux = '1';
  panel.innerHTML = `
    <div class="ms-panel-title"><span>${escapeHtml(APP_NAME)} ${escapeHtml(VERSION)}</span><span id="ms-pick-job" style="color:#d4b46a;font-size:11px;">未偵測</span></div>
    <div class="row" style="justify-content:space-between;"><label><input type="checkbox" id="ms-pick-enable"> 啟用自動選技</label><label><input type="checkbox" id="ms-preview-enable"> 預覽選擇(5秒)</label></div>
    <div class="row"><label><input type="checkbox" id="ms-dodge-enable"> 自動閃避紅圈/飛彈</label></div>
    <div class="row" style="justify-content:space-between;"><select id="ms-dodge-mode"><option value="pos">內部向量位移</option><option value="key">WASD走位(擬真)</option></select><label>緩衝 <input type="number" id="ms-dodge-margin" min="0" max="200" style="width:52px;"></label></div>
    <div class="row"><label style="flex:1;">血量 ≤ <input type="number" id="ms-hp-threshold" min="1" max="100" style="width:52px;"> % 自動吸藥水</label></div>
    <div class="row"><label style="flex:1;">開局首選 <select id="ms-opening-skill" style="width:170px;"><option value="">依排序第 1 個</option></select></label><span id="ms-skill-count">0 筆</span></div>
    <div class="row"><input type="text" id="ms-skill-search" placeholder="搜尋中文技能/分支..." style="flex:1;min-width:110px;"><select id="ms-job-scope"><option value="current">本局/本職</option><option value="all">全職業</option></select><select id="ms-kind-filter"><option value="all">全部</option><option value="main">主技</option><option value="branch">分支</option><option value="talent">天賦</option></select></div>
    <div class="row"><select id="ms-skill-select" style="flex:1;min-width:0;"></select><button type="button" id="ms-skill-add">加入清單</button></div>
    <div style="color:#bfa97a;font-size:11px;">按住 ☰ 拖曳排序｜右欄數字為目標等級｜「優先」＝達指定品質就先選</div>
    <div class="prio-list" id="ms-prio-list"></div>
    <div class="row" style="justify-content:space-between;"><label><input type="checkbox" id="ms-allow-ban-reroll"> 移除一張+R重抽</label><span style="color:#ffd778;font-size:11px;">移除剩 <strong id="ms-ban-left">2</strong>｜重抽剩 <strong id="ms-reroll-left">2</strong></span></div>
    <div class="row" style="justify-content:space-between;color:#bfa97a;"><span id="ms-pick-status">狀態: 待機</span><span id="ms-dodge-status">閃避: 關閉</span></div>
  `;

  const KIND_TEXT = { main: '主技', branch: '分支', talent: '天賦' };
  const renderPickStatus = () => {
    const win = document.querySelector('.ic-win');
    const rerollLeft = getRerollLeftInRun(win?.innerText || '', getWorld());
    panel.querySelector('#ms-pick-status').textContent = `狀態: ${pickRuntime.statusText}`;
    panel.querySelector('#ms-dodge-status').textContent = `閃避: ${pickRuntime.dodgeStatus}`;
    panel.querySelector('#ms-ban-left').textContent = String(pickRuntime.banLeftInRun);
    panel.querySelector('#ms-reroll-left').textContent = String(rerollLeft);
  };
  const syncOpeningSelect = () => {
    const sel = panel.querySelector('#ms-opening-skill');
    const slots = getMainSlots();
    const cur = getOpeningSkill();
    sel.innerHTML =
      '<option value="">依排序第 1 個</option>' +
      slots
        .map((s) => `<option value="${escapeHtml(s.name)}" ${s.name === cur ? 'selected' : ''}>[${s.kind === 'branch' ? '分支' : '主技'}] ${escapeHtml(s.name)}</option>`)
        .join('');
  };
  const renderLearnedList = () => {
    const w = getWorld();
    const out = [];
    const seen = new Set();

    if (w?.data?.skills && w?.owned) {
      for (const [id, lv] of Object.entries(w.owned)) {
        const numLv = Number(lv) || 0;
        const name = String(w.data.skills[id]?.name || '').trim();
        if (numLv > 0 && name && !isGibberishName(name)) {
          const key = `main:${normName(name)}`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ name, kind: '主技', lv: numLv, isBranch: false });
          }
        }
      }
    }

    const branchMap = new Map();
    const branchLvByNorm = getBranchLevelMap(w);
    const nameByNorm = new Map();
    for (const name of pickRuntime.pickedBranches) {
      if (name) nameByNorm.set(normName(name), name);
    }
    for (const name of pickRuntime.branchLevels.keys()) {
      if (name) nameByNorm.set(normName(name), name);
    }
    if (w?.talentTree?.nodes) {
      for (const [id, node] of Object.entries(w.talentTree.nodes)) {
        const name = String(node?.name || w?.talentTree?.names?.[id] || '').trim();
        if (name && !isGibberishName(name)) nameByNorm.set(normName(name), name);
      }
    }
    for (const [k, lv] of branchLvByNorm.entries()) {
      const displayName = nameByNorm.get(k) || k;
      branchMap.set(k, { name: displayName, lv: Math.max(branchMap.get(k)?.lv || 0, lv) });
    }
    for (const [k, entry] of branchMap.entries()) {
      const key = `branch:${k}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ name: entry.name, kind: '分支', lv: entry.lv, isBranch: true });
      }
    }

    out.sort((a, b) => (a.isBranch === b.isBranch ? b.lv - a.lv || a.name.localeCompare(b.name, 'zh-Hant') : a.isBranch ? 1 : -1));
    learnedPanel.querySelector('#ms-learned-count').textContent = `${out.length}`;
    learnedPanel.querySelector('#ms-learned-list').innerHTML = out.length
      ? out
          .map(
            (it) =>
              `<div class="ms-learned-row"><span><span class="${it.isBranch ? 'ms-learned-tag-branch' : 'ms-learned-tag'}">[${escapeHtml(it.kind)}]</span>${escapeHtml(it.name)}</span><strong style="color:${it.isBranch ? '#80d8ff' : '#9be7a0'};">Lv.${it.lv}</strong></div>`
          )
          .join('')
      : '<div style="color:#9a8966;font-size:11px;">尚未偵測到已學習技能</div>';
  };
  const populateSkillSelect = (force = false) => {
    const w = getWorld();
    const sel = panel.querySelector('#ms-skill-select');
    const search = panel.querySelector('#ms-skill-search')?.value || '';
    const sig = `${Object.keys(w?.data?.skills || {}).length}|${getJobKey()}|${pickStore.jobScope}|${pickStore.kindFilter}|${search}`;
    if (!force && sig === pickRuntime.lastCatalogSig) return;
    pickRuntime.lastCatalogSig = sig;
    panel.querySelector('#ms-pick-job').textContent = w?.jobBranch
      ? formatJobLabel(w.jobBranch)
      : getJobKey() === 'default'
        ? '讀取中…'
        : `讀取中…（沿用 ${getJobKey()}）`;
    const catalog = getSkillCatalog(search, pickStore.kindFilter, pickStore.jobScope);
    panel.querySelector('#ms-skill-count').textContent = `${catalog.length} 筆`;
    sel.innerHTML = catalog.length
      ? catalog
          .map((item) => `<option value="${escapeHtml(item.name)}" data-kind="${item.kind === 'branch' ? 'branch' : 'main'}">${escapeHtml(item.name)} [${escapeHtml(item.ownedLv > 0 ? `Lv.${item.ownedLv}` : KIND_TEXT[item.kind] || item.kind)}]</option>`)
          .join('')
      : '<option value="">等待進局載入技能表...</option>';
  };
  const renderPrioList = () => {
    const box = panel.querySelector('#ms-prio-list');
    const jobKey = getJobKey();
    const list = getMainSlots(true);
    const opening = getOpeningSkill();
    box.innerHTML = '';
    if (!list.length) {
      box.innerHTML = `<div style="color:#9a8966;">尚未設定清單（主技／分支最多 ${MAX_SLOTS} 個）</div>`;
      syncOpeningSelect();
      return;
    }
    list.forEach((slot, idx) => {
      const row = document.createElement('div');
      row.className = 'prio-item';
      const title = document.createElement('span');
      title.className = 'prio-name';
      title.innerHTML = `${idx + 1}. <span class="${slot.kind === 'branch' ? 'ms-tag-branch' : 'ms-tag-main'}">[${slot.kind === 'branch' ? '分支' : '主技'}]</span>${escapeHtml(slot.name)}${opening === slot.name ? ' ★' : ''}`;
      const lvInput = document.createElement('input');
      lvInput.type = 'number';
      lvInput.min = '1';
      lvInput.max = '99';
      lvInput.value = String(slot.maxLv);
      lvInput.style.width = '44px';
      const commitLv = () => {
        slot.maxLv = setSavedMaxLv(jobKey, slot.name, lvInput.value);
        lvInput.value = String(slot.maxLv);
      };
      lvInput.addEventListener('change', commitLv);
      lvInput.addEventListener('blur', commitLv);
      const moveTo = (from, t) => {
        const cur = getMainSlots();
        if (t < 0 || t >= cur.length || from < 0 || from >= cur.length || t === from) return;
        const [item] = cur.splice(from, 1);
        cur.splice(t, 0, item);
        pickStore.byJob[jobKey] = cur;
        saveAllCfg();
        renderPrioList();
        decideAndPick(true);
      };
      const handle = document.createElement('span');
      handle.textContent = '☰';
      handle.className = 'ms-drag';
      // 拖曳排序（滑鼠與觸控通用）：手機按住 ☰ 拖；電腦 ☰ 或名稱都可以
      const startDrag = (e) => {
        if (e.button > 0 || (e.currentTarget === title && e.pointerType !== 'mouse')) return;
        e.preventDefault();
        const grip = e.currentTarget;
        const rows = [...box.querySelectorAll('.prio-item')];
        let target = idx;
        const paint = () => {
          rows.forEach((r, i) => {
            r.style.boxShadow = i === target && target !== idx ? `inset 0 ${target < idx ? 3 : -3}px 0 #ffd54f` : '';
          });
        };
        const onMove = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          // 拖到清單上下緣時自動捲動
          const b = box.getBoundingClientRect();
          if (ev.clientY < b.top + 24) box.scrollTop -= 12;
          else if (ev.clientY > b.bottom - 24) box.scrollTop += 12;
          const y = Math.max(b.top + 1, Math.min(b.bottom - 1, ev.clientY));
          const i = rows.findIndex((r) => {
            const rr = r.getBoundingClientRect();
            return y >= rr.top && y <= rr.bottom;
          });
          if (i >= 0) target = i;
          paint();
        };
        const onEnd = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          grip.removeEventListener('pointermove', onMove);
          grip.removeEventListener('pointerup', onEnd);
          grip.removeEventListener('pointercancel', onEnd);
          row.style.opacity = '';
          const to = ev.type === 'pointerup' ? target : idx;
          target = idx;
          paint();
          moveTo(idx, to);
        };
        try {
          grip.setPointerCapture(e.pointerId);
        } catch (_) {}
        row.style.opacity = '0.6';
        grip.addEventListener('pointermove', onMove);
        grip.addEventListener('pointerup', onEnd);
        grip.addEventListener('pointercancel', onEnd);
      };
      handle.addEventListener('pointerdown', startDrag);
      title.addEventListener('pointerdown', startDrag);
      const extra = [];
      if (slot.kind === 'main') {
        const label = document.createElement('label');
        label.style.whiteSpace = 'nowrap';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.className = 'ms-qp';
        chk.checked = slot.qp;
        const sel = document.createElement('select');
        sel.className = 'ms-qmin';
        sel.innerHTML = ['綠', '藍', '紫', '金', '紅']
          .map((t, i) => `<option value="${i + 1}" ${slot.qMin === i + 1 ? 'selected' : ''}>${t}+</option>`)
          .join('');
        const commitQ = () => {
          const cur = getMainSlots();
          if (!cur[idx]) return;
          cur[idx].qp = chk.checked;
          cur[idx].qMin = Number(sel.value);
          pickStore.byJob[jobKey] = cur;
          saveAllCfg();
          decideAndPick(true);
        };
        chk.addEventListener('change', commitQ);
        sel.addEventListener('change', commitQ);
        label.append(chk, '優先');
        extra.push(label, sel);
      }
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '✕';
      del.title = '移除';
      del.onclick = () => {
        const cur = getMainSlots();
        const [rm] = cur.splice(idx, 1);
        delete maxLvMap[makeLvKey(jobKey, rm?.name || '')];
        if (rm && getOpeningSkill() === rm.name) setOpeningSkill('');
        pickStore.byJob[jobKey] = cur;
        saveAllCfg();
        renderPrioList();
        decideAndPick(true);
      };
      title.title = slot.name;
      row.append(handle, title, ...extra, lvInput, del);
      box.appendChild(row);
    });
    syncOpeningSelect();
  };

  let drag = null;
  let suppressClick = false;
  const syncSubPanelsPos = () => {
    const rect = wrap.getBoundingClientRect();
    const open = panel.style.display === 'flex';
    const left = `${Math.max(0, Math.min(window.innerWidth - panel.offsetWidth, rect.left))}px`;
    const top = `${rect.bottom + 6}px`;
    panel.style.left = left;
    panel.style.top = top;
    panel.style.right = 'auto';
    if (learnedOpen) {
      const pRect = panel.getBoundingClientRect();
      learnedPanel.style.left = left;
      learnedPanel.style.top = open ? `${Math.min(pRect.bottom + 6, Math.max(rect.bottom + 6, window.innerHeight - learnedPanel.offsetHeight - 8))}px` : top;
      learnedPanel.style.right = 'auto';
    }
  };
  const applyPos = () => {
    try {
      const pos = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
      if (pos && typeof pos.left === 'number') {
        wrap.style.left = `${pos.left}px`;
        wrap.style.top = `${pos.top}px`;
        wrap.style.right = 'auto';
      }
    } catch (_) {}
    syncSubPanelsPos();
    applyPreviewPos();
  };

  const onResize = () => {
    syncSubPanelsPos();
    if (previewBar.style.display !== 'none') applyPreviewPos();
  };
  trackListener(window, 'resize', onResize);

  learnedToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    learnedOpen = !learnedOpen;
    try {
      localStorage.setItem(LEARNED_OPEN_KEY, learnedOpen ? '1' : '0');
    } catch (_) {}
    learnedPanel.style.display = learnedOpen ? 'flex' : 'none';
    if (learnedOpen) renderLearnedList();
    syncSubPanelsPos();
  });
  panel.querySelector('#ms-opening-skill').addEventListener('change', (e) => {
    setOpeningSkill(e.target.value);
    renderPrioList();
    decideAndPick(true);
  });
  panel.querySelector('#ms-pick-enable').checked = pickStore.enabled;
  panel.querySelector('#ms-pick-enable').addEventListener('change', (e) => {
    pickStore.enabled = e.target.checked;
    if (!e.target.checked) clearPending(true);
    saveAllCfg();
  });
  panel.querySelector('#ms-preview-enable').checked = Boolean(pickStore.previewPick);
  panel.querySelector('#ms-preview-enable').addEventListener('change', (e) => {
    pickStore.previewPick = e.target.checked;
    if (!e.target.checked && pickRuntime.pending && !pickRuntime.pending.paused) clearPending(true);
    saveAllCfg();
  });
  panel.querySelector('#ms-dodge-enable').checked = Boolean(pickStore.dodgeEnabled);
  panel.querySelector('#ms-dodge-enable').addEventListener('change', (e) => {
    pickStore.dodgeEnabled = e.target.checked;
    saveAllCfg();
  });
  panel.querySelector('#ms-dodge-mode').value = pickStore.dodgeMode || 'pos';
  panel.querySelector('#ms-dodge-mode').addEventListener('change', (e) => {
    pickStore.dodgeMode = e.target.value;
    saveAllCfg();
  });
  const marginEl = panel.querySelector('#ms-dodge-margin');
  marginEl.value = String(pickStore.dodgeMargin ?? 48);
  marginEl.addEventListener('change', (e) => {
    pickStore.dodgeMargin = Math.max(0, Math.min(200, Number(e.target.value) || 48));
    saveAllCfg();
  });
  const hpEl = panel.querySelector('#ms-hp-threshold');
  hpEl.value = String(pickStore.hpThresholdPct ?? 60);
  hpEl.addEventListener('change', (e) => {
    pickStore.hpThresholdPct = Math.max(1, Math.min(100, Number(e.target.value) || 60));
    saveAllCfg();
  });
  panel.querySelector('#ms-skill-search').addEventListener('input', () => populateSkillSelect(true));
  panel.querySelector('#ms-job-scope').value = pickStore.jobScope || 'current';
  panel.querySelector('#ms-job-scope').addEventListener('change', (e) => {
    pickStore.jobScope = e.target.value;
    saveAllCfg();
    populateSkillSelect(true);
  });
  panel.querySelector('#ms-kind-filter').value = pickStore.kindFilter || 'all';
  panel.querySelector('#ms-kind-filter').addEventListener('change', (e) => {
    pickStore.kindFilter = e.target.value;
    saveAllCfg();
    populateSkillSelect(true);
  });
  panel.querySelector('#ms-skill-add').addEventListener('click', () => {
    const sel = panel.querySelector('#ms-skill-select');
    const opt = sel.options[sel.selectedIndex];
    const name = sel.value;
    const kind = opt?.dataset?.kind === 'branch' ? 'branch' : 'main';
    const list = getMainSlots();
    if (!name || list.some((x) => x.name === name) || list.length >= MAX_SLOTS) return;
    const defaultLv = name === '毒霧' ? 6 : 99;
    const lv = getSavedMaxLv(getJobKey(), name) ?? defaultLv;
    list.push({ name, kind, maxLv: setSavedMaxLv(getJobKey(), name, lv), qp: false, qMin: 2 });
    pickStore.byJob[getJobKey()] = list;
    saveAllCfg();
    renderPrioList();
    decideAndPick(true);
  });
  panel.querySelector('#ms-allow-ban-reroll').checked = Boolean(pickStore.allowBanReroll);
  panel.querySelector('#ms-allow-ban-reroll').addEventListener('change', (e) => {
    pickStore.allowBanReroll = e.target.checked;
    saveAllCfg();
  });

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const r = wrap.getBoundingClientRect();
    wrap.style.left = `${r.left}px`;
    wrap.style.top = `${r.top}px`;
    wrap.style.right = 'auto';
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: r.left, t: r.top, moved: false };
    try {
      btn.setPointerCapture(e.pointerId);
    } catch (_) {}
  }, true);
  btn.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved) {
      wrap.style.left = `${drag.l + dx}px`;
      wrap.style.top = `${drag.t + dy}px`;
      syncSubPanelsPos();
    }
  }, true);
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) {
      suppressClick = true;
      const r = wrap.getBoundingClientRect();
      try {
        localStorage.setItem(POS_KEY, JSON.stringify({ left: r.left, top: r.top }));
      } catch (_) {}
      setTimeout(() => {
        suppressClick = false;
      }, 60);
    }
    try {
      btn.releasePointerCapture(e.pointerId);
    } catch (_) {}
    drag = null;
  };
  btn.addEventListener('pointerup', endDrag, true);
  btn.addEventListener('pointercancel', endDrag, true);
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!suppressClick) {
      const open = panel.style.display !== 'flex';
      panel.style.display = open ? 'flex' : 'none';
      if (open) {
        populateSkillSelect(true);
        renderPrioList();
      }
      syncSubPanelsPos();
    }
  }, true);

  const api = {
    name: APP_NAME,
    version: VERSION,
    store: pickStore,
    getMainSlots,
    getOpeningSkill,
    setOpeningSkill,
    decideAndPick,
    dodgeHazards,
    getSkillCatalog,
    saveAllCfg,
    cleanup: () => window.__MS_CLEANUP?.(),
    getLastDiag: () => pickRuntime.lastDiag,
    resetRun: () => {
      clearRunCache(getWorld());
      renderLearnedList();
    },
  };
  window.__MS_AUX = api;
  window.__MS_AUTO_PICK = api;

  let lastScanAt = 0;
  const tick = () => {
    const now = Date.now();
    // 還沒抓到、或舊資料已不在關卡中，就主動找
    if (now - lastScanAt > 500 && !isInStage(window.__w)) {
      lastScanAt = now;
      scanForWorld();
    }
    const w = getWorld();
    const inStage = isInStage(w);
    const curJob = getJobKey();
    const { sum, keys } = getOwnedSnap(w);
    const kills = Number(w?.kills ?? w?.killCount ?? 0);
    const runTime = Number(w?.runTime ?? w?.elapsed ?? w?.stageTime ?? w?.timer ?? 0);
    const fp = inStage ? `${w.runId || ''}|${curJob}|${w.stage ?? ''}|${w.wave ?? ''}|k${kills <= 1 ? 0 : 1}|t${runTime < 3 ? 0 : 1}` : '';

    if (
      (pickRuntime.lastJobKey && curJob !== pickRuntime.lastJobKey) ||
      (inStage &&
        ((pickRuntime.prevOwnedSum > 0 && sum === 0) ||
          (pickRuntime.lastRunFp && fp !== pickRuntime.lastRunFp && (sum === 0 || kills <= 1)) ||
          (pickRuntime.prevOwnedKeys && keys === '' && sum === 0)) &&
        now - pickRuntime.lastResetAt > 900)
    ) {
      pickRuntime.lastResetAt = now;
      clearRunCache(w);
    }
    pickRuntime.lastJobKey = curJob;
    pickRuntime.lastRunFp = fp;
    pickRuntime.prevOwnedSum = sum;
    pickRuntime.prevOwnedKeys = keys;

    if (inStage) {
      stagePullActive = true;
      const dropCount = Array.isArray(w.drops) ? w.drops.length : 0;
      const pullInterval = dropCount > 300 ? 220 : 120;
      if (now - pickRuntime.lastPullAt >= pullInterval) {
        pickRuntime.lastPullAt = now;
        const { allowPotions } = pullPools(w, dropCount > 350 ? 240 : 400);
        const hp = getHpInfo(w);
        hpBadge.textContent = `HP ${hp.pct}%`;
        hpBadge.style.color = allowPotions ? '#ff8a80' : '#9be7a0';
      }
      api.dodgeHazards(w);
    } else {
      stagePullActive = false;
      stopMoving();
      hpBadge.textContent = 'HP --%';
      pickRuntime.dodgeStatus = pickStore.dodgeEnabled ? '待機' : '關閉';
    }
    btn.classList.toggle('is-active', stagePullActive);
    learnedToggle.textContent = learnedOpen ? '技能▾' : '技能▸';
    renderPickStatus();
    if (learnedOpen) renderLearnedList();
    else if (inStage) getBranchLevelMap(w);
    if (panel.style.display === 'flex' || (w?.data?.skills && !pickRuntime.lastCatalogSig)) populateSkillSelect(false);
    decideAndPick(false);
  };

  window.__MS_TUN_TIMER = setInterval(tick, 120);
  window.__MS_IC_OBS = new MutationObserver((mutations) => {
    const hasGameWinMutation = mutations.some((m) =>
      [...m.addedNodes].some((n) => !isAuxNode(n) && (n.classList?.contains?.('ic-win') || n.querySelector?.('.ic-win')))
    );
    if (hasGameWinMutation && document.querySelector('.ic-win')) decideAndPick(false);
  });
  window.__MS_IC_OBS.observe(document.body, { childList: true, subtree: true });
  document.body.append(wrap, learnedPanel, panel, previewBar);
  tick();
  requestAnimationFrame(applyPos);
})();
