(() => {
  const APP_NAME = '楓之谷輔助';
  const VERSION = 'V1.28';
  const POS_KEY = 'ms:楓之谷輔助Pos';
  const PICK_CFG_KEY = 'ms:autoPickCfg:v1_final';
  const MAX_LV_KEY = 'ms:autoPickMaxLv:v1';
  const LEARNED_OPEN_KEY = 'ms:learnedOpen:v1';

  // 清理舊版 DOM、監聽器與計時器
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
  if (window.__MS_IC_OBS) {
    window.__MS_IC_OBS.disconnect();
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

  const escapeHtml = (s = '') =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const isEditableTarget = (el) => {
    if (!el || !(el instanceof Element)) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  };

  // 收斂 WeakMap 鉤子：僅在尚未抓到或世界失效時加強檢查，並支援復原
  const nonWorldCache = new WeakSet();
  const installWorldHook = () => {
    if (window.__MS_WM_HOOKED) return;
    window.__MS_WM_HOOKED = true;
    const rawGet = WeakMap.prototype.get;
    window.__MS_RAW_WM_GET = rawGet;

    WeakMap.prototype.get = function (k) {
      const v = rawGet.call(this, k);
      if (k && typeof k === 'object' && !nonWorldCache.has(k)) {
        const cur = window.__w;
        const needRefresh = !cur || !cur.player || (cur.ended || cur.inLobby || cur.lobby);
        if (needRefresh || k === cur) {
          if (
            k.player &&
            ('drops' in k ||
              'loot' in k ||
              'lootGear' in k ||
              k.data?.skills ||
              Array.isArray(k.warns) ||
              Array.isArray(k.mobShots))
          ) {
            window.__w = k;
          } else if (!needRefresh) {
            nonWorldCache.add(k);
          }
        }
      }
      return v;
    };
  };

  const restoreWorldHook = () => {
    if (window.__MS_WM_HOOKED && typeof window.__MS_RAW_WM_GET === 'function') {
      WeakMap.prototype.get = window.__MS_RAW_WM_GET;
      window.__MS_WM_HOOKED = false;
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

  function pullPools(w, batchLimit = 220) {
    const p = w?.player;
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') {
      return { total: 0, hpPct: 100, allowPotions: false };
    }
    const hp = getHpInfo(w);
    const allowPotions = hp.pct <= Number(pickStore.hpThresholdPct || 60);
    let total = 0;

    // 優先處理裝備/戰利品池，再分批處理一般掉落池（避免 drops 破 400 時單次卡頓）
    const pools = [w.lootGear, w.loot, w.shCoins, w.drops];
    for (const pool of pools) {
      if (!Array.isArray(pool) || !pool.length) continue;
      const isGearOrCoin = pool !== w.drops;
      const limit = isGearOrCoin ? pool.length : Math.min(pool.length, batchLimit);
      for (let i = 0; i < limit; i++) {
        const item = pool[i];
        if (!item || typeof item !== 'object' || item.dead || item.picked || item.collected || item.opened) continue;
        if (typeof item.x !== 'number' || typeof item.y !== 'number') continue;
        if (pool === w.drops && !allowPotions && isPotion(item)) continue;
        if ('pull' in item) item.pull = true;
        if (item.kind === 'coinchest' || item.kind === 'magnet') {
          item.pull = true;
          item.x = p.x;
          item.y = p.y;
        } else {
          const dist = Math.hypot(item.x - p.x, item.y - p.y);
          if (dist > 14 || isGearOrCoin) {
            item.x = p.x + (Math.random() - 0.5) * 8;
            item.y = p.y + (Math.random() - 0.5) * 8;
          }
        }
        total++;
      }
    }
    if (typeof w.magnetT === 'number' && w.magnetT < 2) w.magnetT = 2;
    return { total, hpPct: hp.pct, allowPotions };
  }

  function playTone(freq = 760, duration = 0.08) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const actx = new AudioCtx();
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, actx.currentTime);
      gain.gain.setValueAtTime(0.04, actx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + duration);
      osc.connect(gain);
      gain.connect(actx.destination);
      osc.start();
      osc.stop(actx.currentTime + duration);
      setTimeout(() => actx.close().catch(() => {}), (duration + 0.05) * 1000);
    } catch (_) {}
  }

  const isGibberishName = (name = '') => {
    const s = String(name || '').trim();
    return !s || (/^[a-z0-9_-]{8,}$/i.test(s) && !/[\u4e00-\u9fff]/.test(s));
  };

  const defaultStore = {
    enabled: false,
    previewPick: true,
    dodgeEnabled: false,
    dodgeMode: 'pos',
    dodgeMargin: 48,
    dodgeStep: 64,
    dodgeMaxStep: 130,
    hpThresholdPct: 60,
    branchOnce: true,
    buffPreferDropRate: true,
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
      const migratedAllow = Boolean(saved.allowBanReroll ?? (saved.allowBanCard || saved.allowReroll));
      pickStore = {
        ...defaultStore,
        ...saved,
        allowBanReroll: migratedAllow,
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

  const getJobKey = () => String(getWorld()?.jobBranch || 'default').toLowerCase();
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

  function getMainSlots(persistIfChanged = false) {
    const k = getJobKey();
    const raw = Array.isArray(pickStore.byJob[k]) ? pickStore.byJob[k] : [];
    let changed = false;
    const normalized = raw
      .slice(0, 4)
      .map((entry) => {
        const name = typeof entry === 'string' ? entry : String(entry?.name || '');
        if (!name) {
          changed = true;
          return null;
        }
        const kind = entry?.kind === 'branch' ? 'branch' : 'main';
        const savedLv = getSavedMaxLv(k, name);
        const entryLv = typeof entry === 'object' ? Number(entry?.maxLv) : NaN;
        const fallbackLv = kind === 'branch' ? 1 : name === '毒霧' ? 6 : 99;
        const maxLv = savedLv ?? (Number.isFinite(entryLv) && entryLv >= 1 && entryLv <= 99 ? entryLv : fallbackLv);
        if (maxLvMap[makeLvKey(k, name)] !== maxLv) {
          maxLvMap[makeLvKey(k, name)] = maxLv;
          changed = true;
        }
        if (typeof entry === 'string' || entry?.kind !== kind || entry?.maxLv !== maxLv) changed = true;
        return { name, kind, maxLv };
      })
      .filter(Boolean);
    if (persistIfChanged && changed) {
      pickStore.byJob[k] = normalized.map((x) => ({ name: x.name, kind: x.kind, maxLv: x.maxLv }));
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

  const detectRarity = (text = '') => {
    for (const [rank, keys] of [
      [5, ['紅色', '紅']],
      [4, ['金色', '金']],
      [3, ['紫色', '紫']],
      [2, ['藍色', '藍']],
      [1, ['綠色', '綠']],
    ]) {
      if (keys.some((k) => text.includes(`${k}強化`) || text.includes(`${k}品質`))) return rank;
    }
    return 0;
  };

  function sendKey(key, code, keyCode) {
    const opts = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true };
    window.dispatchEvent(new KeyboardEvent('keydown', opts));
    window.dispatchEvent(new KeyboardEvent('keyup', opts));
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

  function pulseMoveKeys(dx, dy, holdMs = 190) {
    if (isEditableTarget(document.activeElement)) return;
    const presses = [];
    if (Math.abs(dx) > 0.2) presses.push(dx > 0 ? ['d', 'KeyD', 68] : ['a', 'KeyA', 65]);
    if (Math.abs(dy) > 0.2) presses.push(dy > 0 ? ['s', 'KeyS', 83] : ['w', 'KeyW', 87]);
    for (const [key, code, keyCode] of presses) {
      const opts = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true };
      window.dispatchEvent(new KeyboardEvent('keydown', opts));
      document.dispatchEvent(new KeyboardEvent('keydown', opts));
      setTimeout(() => {
        window.dispatchEvent(new KeyboardEvent('keyup', opts));
        document.dispatchEvent(new KeyboardEvent('keyup', opts));
      }, holdMs);
    }
  }

  function getOwnedSkillMap(w) {
    const byName = new Map();
    if (w?.data?.skills && w?.owned) {
      for (const [id, lv] of Object.entries(w.owned)) {
        const name = String(w.data.skills[id]?.name || '').trim();
        if (name) byName.set(name, Math.max(byName.get(name) || 0, Number(lv) || 0));
      }
    }
    return byName;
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
    const ignore = /^(分支|流派|形態|加成|天賦|新技能|強化·新技能|啟用|Lv\.?\s*\d+|藍色強化|綠色強化|紫色強化|金色強化|紅色強化)/i;
    return lines.find((l) => !ignore.test(l) && l.length <= 16 && !/^\d+\./.test(l)) || lines[0] || '';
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
        const lv = Math.max(Number(w?.owned?.[id] || 0), ownedByName.get(name) || 0);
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
    return list.sort(
      (a, b) => b.ownedLv - a.ownedLv || (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || a.name.localeCompare(b.name, 'zh-Hant')
    );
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
    pickedBranches: new Set(),
    branchLevels: new Map(),
    lastRunFp: '',
    lastJobKey: '',
    prevOwnedSum: 0,
    prevOwnedKeys: '',
    lastResetAt: 0,
    resettingUntil: 0,
    pending: null,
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
    if (!win) return;
    const text = win.innerText || '';
    const mB = text.match(/移除一張\s*[（(]\s*剩\s*(\d+)\s*[）)]/);
    if (mB) pickRuntime.banLeftInRun = Number(mB[1]);
  };

  const isBanArmed = (win) => /取消移除/.test(win?.innerText || '');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function getRowCards(win) {
    const row = win?.querySelector('.ic-row') || win;
    if (!row) return [];
    return [...row.children]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 60 && r.height > 80;
      })
      .slice(0, 3);
  }

  function clearPreviewHighlight() {
    document.querySelectorAll('.ms-card-preview-hl').forEach((el) => el.classList.remove('ms-card-preview-hl'));
  }

  function clearPending(hideBar = true) {
    pickRuntime.pending = null;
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
    const nodes = w?.talentTree?.nodes;
    if (nodes && typeof nodes === 'object') {
      for (const node of Object.values(nodes)) {
        if (!node || typeof node !== 'object') continue;
        node.lv = 0;
        node.level = 0;
        node.rank = 0;
        node.active = false;
        node.unlocked = false;
        node.owned = false;
        node.picked = false;
      }
    }
  }

  function syncBranchesFromWorld(w) {
    if (!w || Date.now() < pickRuntime.resettingUntil) return;
    const nodes = w?.talentTree?.nodes;
    if (nodes && typeof nodes === 'object') {
      for (const node of Object.values(nodes)) {
        if (!node || typeof node !== 'object') continue;
        const name = String(node.name || '').trim();
        const lv = Number(node.lv ?? node.level ?? node.rank ?? node.curLv ?? 0);
        if (name && !isGibberishName(name) && (node.active || node.unlocked || node.owned || node.picked || lv > 0)) {
          pickRuntime.pickedBranches.add(name);
          pickRuntime.branchLevels.set(name, Math.max(pickRuntime.branchLevels.get(name) || 0, lv || 1));
        }
      }
    }
  }

  function getLearnedSkillsList() {
    const w = getWorld();
    const { sum } = getOwnedSnap(w);
    const kills = Number(w?.kills ?? w?.killCount ?? 0);
    if (sum === 0 && kills <= 1 && Date.now() < pickRuntime.resettingUntil) return [];
    syncBranchesFromWorld(w);
    const out = [];
    const jobKey = getJobKey();
    const slots = getMainSlots();
    const maxMap = new Map(slots.map((s) => [s.name, getSavedMaxLv(jobKey, s.name) ?? s.maxLv]));
    if (w?.data?.skills && w?.owned) {
      for (const [id, lv] of Object.entries(w.owned)) {
        const numLv = Number(lv) || 0;
        const name = String(w.data.skills[id]?.name || '').trim();
        if (numLv > 0 && name && !isGibberishName(name)) {
          out.push({ name, kind: '主技', lv: numLv, maxLv: maxMap.get(name) ?? null });
        }
      }
    }
    if (w?.talentTree?.names && w?.runTalents) {
      for (const [id, lv] of Object.entries(w.runTalents)) {
        const numLv = Number(lv) || 0;
        const name = String(w.talentTree.names[id] || '').trim();
        if (numLv > 0 && name && !isGibberishName(name)) {
          out.push({ name, kind: '天賦', lv: numLv, maxLv: null });
        }
      }
    }
    const seen = new Set(out.map((x) => `${x.kind}:${x.name}`));
    for (const [name, lv] of pickRuntime.branchLevels.entries()) {
      if (!seen.has(`分支:${name}`)) {
        seen.add(`分支:${name}`);
        out.push({ name, kind: '分支', lv: Number(lv) || 1, maxLv: maxMap.get(name) ?? null });
      }
    }
    for (const name of pickRuntime.pickedBranches) {
      if (!seen.has(`分支:${name}`)) {
        seen.add(`分支:${name}`);
        out.push({ name, kind: '分支', lv: 1, maxLv: maxMap.get(name) ?? null });
      }
    }
    const order = { 主技: 0, 分支: 1, 天賦: 2 };
    return out.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || b.lv - a.lv);
  }

  function isBranchCardText(text = '') {
    return /(?:分支|流派|形態|天賦)/.test(text) || /啟用\s*Lv\.?\s*\d+/i.test(text);
  }

  function isUnlearnedBranchText(text = '') {
    if (!isBranchCardText(text)) return false;
    return /啟用\s*Lv\.?\s*\d+/i.test(text) || (!text.includes('→') && !text.includes('已啟用') && !text.includes('升級'));
  }

  const KEY_MAP = { 1: ['1', 'Digit1', 49], 2: ['2', 'Digit2', 50], 3: ['3', 'Digit3', 51] };

  async function executeDecision(action) {
    const startSeq = pickRuntime.seq;
    const now = Date.now();
    clearPending(true);

    if (action.type === 'ban') {
      pickRuntime.executingAction = true;
      pickRuntime.banUsedInSig++;
      pickRuntime.lastActionAt = now;
      const win = document.querySelector('.ic-win');
      const beforeSig = action.beforeSig || '';

      if (win && !isBanArmed(win)) {
        const gameBan = action.btn || [...win.querySelectorAll('button')].find((el) => /移除一張/.test(el.innerText || ''));
        if (gameBan && !gameBan.disabled) gameBan.click();
        else sendKey('x', 'KeyX', 88);
        await wait(240);
      }
      if (startSeq !== pickRuntime.seq || pickRuntime.lastSig !== action.sig) {
        pickRuntime.executingAction = false;
        return;
      }

      const targetEl = action.chosen?.el;
      if (targetEl && document.contains(targetEl)) fireFullClick(targetEl);
      await wait(280);
      if (startSeq !== pickRuntime.seq || pickRuntime.lastSig !== action.sig) {
        pickRuntime.executingAction = false;
        return;
      }

      const winAfterClick = document.querySelector('.ic-win');
      if (winAfterClick && isBanArmed(winAfterClick)) {
        const [k, c, kc] = KEY_MAP[action.chosen?.slot] || KEY_MAP[1];
        sendKey(k, c, kc);
        await wait(280);
      }

      const winEnd = document.querySelector('.ic-win');
      const w = getWorld();
      syncCountsFromWin(winEnd, w);
      const afterCards = getRowCards(winEnd);
      const afterSig = afterCards.map((el, i) => `${i + 1}:${extractCardTitle((el.innerText || '').trim())}`).join('|');
      const changed = !winEnd || !isBanArmed(winEnd) || (afterSig && afterSig !== beforeSig);

      if (changed) {
        if (typeof w?.bans !== 'number' && (!winEnd || !/移除一張\s*[（(]\s*剩\s*\d+\s*[）)]/.test(winEnd.innerText || ''))) {
          pickRuntime.banLeftInRun = Math.max(0, pickRuntime.banLeftInRun - 1);
        }
        pickRuntime.statusText = `移除卡 [${action.chosen?.title || `鍵${action.chosen?.slot}`}] (剩${pickRuntime.banLeftInRun})`;
      } else {
        pickRuntime.statusText = '移除未生效，請手動點卡或退出移除';
      }
      pickRuntime.executingAction = false;
      renderPickStatus();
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
      pickRuntime.branchLevels.set(chosen.title, Math.max(pickRuntime.branchLevels.get(chosen.title) || 0, chosen.lv || 1));
      if (pickStore.branchOnce || !chosen.isUnlearnedBranch) pickRuntime.pickedBranches.add(chosen.title);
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
    const label =
      p.type === 'reroll'
        ? '將執行 R 重抽'
        : p.type === 'ban'
          ? `將移除 [鍵${p.chosen.slot}] ${p.chosen.title || ''}`
          : `將選 [鍵${p.chosen.slot}] ${p.chosen.title || ''}`;
    textEl.textContent = `${label}（${p.reason}） ${p.paused ? '⏸ 已暫停' : `倒數 ${sec}s`}`;
    pauseBtn.textContent = p.paused ? '繼續' : '暫停';
  }

  function decideAndPick() {
    if (!pickStore.enabled) {
      clearPending(true);
      return;
    }
    if (pickRuntime.executingAction) return;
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
    const isBuffBox = winText.includes('BUFF 寶箱') || winText.includes('寶箱');
    const cards = items.map((el, i) => {
      const text = (el.innerText || '').trim();
      const isBranch = !isBuffBox && (isBranchCardText(text) || String(el.className || '').includes('talent'));
      const isUnlearnedBranch = isBranch && isUnlearnedBranchText(text);
      const isUpgrade = text.includes('→') || text.includes('->') || text.includes('升級');
      const mLv = text.match(/Lv\.?\s*(\d+)/i);
      const lv = mLv ? Number(mLv[1]) : 0;
      return { el, slot: i + 1, title: extractCardTitle(text), text, rarity: detectRarity(text), isBuffBox, isBranch, isUnlearnedBranch, isUpgrade, lv };
    });

    const sig = `${isBuffBox ? 'BUFF' : 'LV'}:${cards.map((c) => `${c.slot}:${c.title}:${c.rarity}`).join('|')}`;
    if (sig !== pickRuntime.lastSig) {
      pickRuntime.lastSig = sig;
      pickRuntime.rerollsUsedInSig = 0;
      pickRuntime.banUsedInSig = 0;
      clearPending(true);
    }

    if (pickRuntime.pending && pickRuntime.pending.sig === sig) {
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

    if (now - pickRuntime.lastActionAt < 350) return;

    const jobKey = getJobKey();
    const ownedByName = getOwnedSkillMap(w);
    const custom4 = getMainSlots().map((s) => ({ ...s, maxLv: getSavedMaxLv(jobKey, s.name) ?? s.maxLv }));
    const openingName = getOpeningSkill();
    const effective = [...custom4];
    if (openingName) {
      const idx = effective.findIndex((x) => x.name === openingName);
      if (idx > 0) {
        const target = effective[idx];
        const learned =
          target.kind === 'branch'
            ? pickRuntime.pickedBranches.has(target.name) || (pickRuntime.branchLevels.get(target.name) || 0) > 0
            : (ownedByName.get(target.name) || 0) > 0;
        if (!learned) {
          const [p] = effective.splice(idx, 1);
          effective.unshift(p);
        }
      }
    }

    let chosen = null;
    let reason = '';
    if (isBuffBox && pickStore.buffPreferDropRate) {
      const drop = cards.filter((c) => /掉寶率|尋寶|掉落/.test(c.text));
      if (drop.length) {
        chosen = drop.sort((a, b) => b.rarity - a.rarity)[0];
        reason = 'BUFF掉寶率';
      }
    }

    if (!chosen && effective[0] && effective[0].kind !== 'branch') {
      const first = effective[0];
      const ownedLv = ownedByName.get(first.name) || 0;
      const hit = cards.find(
        (c) =>
          !c.isBranch &&
          c.rarity >= 3 &&
          (c.title === first.name || c.text.includes(first.name)) &&
          Math.max(ownedLv, c.isUpgrade ? c.lv : 0) < first.maxLv
      );
      if (hit) {
        chosen = hit;
        reason = `1.紫+首技 ${first.name}`;
      }
    }

    if (!chosen) {
      for (const s of effective) {
        if (s.kind === 'branch') {
          const curBrLv = Number(pickRuntime.branchLevels.get(s.name) || (pickRuntime.pickedBranches.has(s.name) ? 1 : 0));
          if (curBrLv > 0) continue;
          const hit = cards.find((c) => c.isBranch && (c.title === s.name || c.text.includes(s.name)));
          if (hit) {
            chosen = hit;
            reason = `2.未學核心分支 ${s.name}`;
            break;
          }
        } else {
          if ((ownedByName.get(s.name) || 0) > 0) continue;
          const hit = cards.find((c) => !c.isBranch && !c.isUpgrade && (c.title === s.name || c.text.includes(s.name)));
          if (hit) {
            chosen = hit;
            reason = `2.未學核心主技 ${s.name}`;
            break;
          }
        }
      }
    }

    if (!chosen) {
      const unBranch = cards
        .filter((c) => c.isUnlearnedBranch && !pickRuntime.pickedBranches.has(c.title))
        .sort((a, b) => b.rarity - a.rarity)[0];
      if (unBranch) {
        chosen = unBranch;
        reason = `3.未學分支 ${unBranch.title}`;
      }
    }

    if (!chosen) {
      for (const s of effective) {
        if (s.kind === 'branch') {
          const curBrLv = Number(pickRuntime.branchLevels.get(s.name) || (pickRuntime.pickedBranches.has(s.name) ? 1 : 0));
          const hit = cards.find((c) => c.isBranch && (c.title === s.name || c.text.includes(s.name)));
          if (!hit) continue;
          const effLv = Math.max(curBrLv, hit.isUpgrade ? hit.lv : 0);
          if (effLv < s.maxLv) {
            chosen = hit;
            reason = `4.核心分支升級 ${s.name}`;
            break;
          }
        } else {
          const ownedLv = ownedByName.get(s.name) || 0;
          if (ownedLv >= s.maxLv) continue;
          const hit = cards.find((c) => !c.isBranch && (c.title === s.name || c.text.includes(s.name)));
          if (hit) {
            chosen = hit;
            reason = `4.核心主技升級 ${s.name}`;
            break;
          }
        }
      }
    }

    let action = null;
    const rerollLeft = getRerollLeftInRun(winText, w);
    const banBtn = [...win.querySelectorAll('button')].find((el) => /移除一張/.test(el.innerText || ''));
    const rerollBtn = [...win.querySelectorAll('button')].find((el) => /重抽/.test(el.innerText || ''));

    if (!chosen && pickStore.allowBanReroll && pickRuntime.banLeftInRun > 0 && pickRuntime.banUsedInSig < 1 && (banBtn || isBanArmed(win))) {
      const coreNames = new Set(effective.map((s) => s.name));
      const banCandidate = [...cards].sort((a, b) => {
        const aCore = coreNames.has(a.title) ? 1 : 0;
        const bCore = coreNames.has(b.title) ? 1 : 0;
        return aCore - bCore || a.rarity - b.rarity || a.slot - b.slot;
      })[0];
      if (banCandidate) {
        const beforeSig = cards.map((c) => `${c.slot}:${c.title}`).join('|');
        action = { sig, type: 'ban', chosen: banCandidate, beforeSig, reason: `移除最低品階(剩${pickRuntime.banLeftInRun})`, btn: banBtn || null };
      }
    }

    if (!chosen && !action && pickStore.allowBanReroll && rerollLeft > 0 && pickRuntime.rerollsUsedInSig < (Number(pickStore.maxRerollPerRound) || 2)) {
      action = { sig, type: 'reroll', reason: `R重抽(剩${rerollLeft})`, btn: rerollBtn || null };
    }

    if (!action && !chosen) {
      const b = cards.filter((c) => c.isBranch).sort((a, b) => b.rarity - a.rarity)[0];
      if (b) {
        chosen = b;
        reason = `6.已學分支 ${b.title}`;
      }
    }

    if (!action && !chosen) {
      chosen = [...cards].sort((a, b) => b.rarity - a.rarity || a.slot - b.slot)[0];
      reason = '最高品階';
    }
    if (!action) action = { sig, type: 'pick', chosen, reason };

    if (pickStore.previewPick) {
      clearPreviewHighlight();
      if ((action.type === 'pick' || action.type === 'ban') && action.chosen?.el) {
        action.chosen.el.classList.add('ms-card-preview-hl');
      }
      pickRuntime.pending = {
        ...action,
        executeAt: now + 3000,
        remainingMs: 3000,
        paused: false,
        cancelled: false,
      };
      previewBar.style.display = 'flex';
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
    return {
      x: Math.max(-limit, Math.min(limit, x)),
      y: Math.max(-limit, Math.min(limit, y)),
    };
  }

  function dodgeHazards(w = getWorld()) {
    if (!pickStore.dodgeEnabled) {
      pickRuntime.dodgeStatus = '關閉';
      return;
    }
    if (!isInStage(w) || document.querySelector('.ic-win')) {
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
            const pen = rx * 1.15 - seg.dist;
            maxPen = Math.max(maxPen, pen);
            threatsList.push({ x: seg.cx, y: seg.cy, weight: 3.2 * (1 + pen / Math.max(1, rx)) });
          }
        } else if (typeof h.x === 'number' && typeof h.y === 'number') {
          const dx = p.x - h.x;
          const dy = p.y - h.y;
          const norm = Math.hypot(dx / Math.max(1, rx), dy / Math.max(1, ry));
          if (norm < 1.2) {
            const pen = (1.2 - norm) * Math.max(rx, ry);
            maxPen = Math.max(maxPen, pen);
            threatsList.push({ x: h.x, y: h.y, weight: 3.5 * (1.25 - norm) });
          }
        }
      }
    }

    const pools = [w.mobShots, w.enemyShots, w.bullets, w.projectiles, w.hazards, w.zones, w.impacts].filter(Array.isArray);
    for (const pool of pools) {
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

        // 多步預測（0.25s / 0.55s / 0.85s）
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
          const pen = Math.max(32, safeR - minFutureDist) * 0.8;
          maxPen = Math.max(maxPen, pen);
          threatsList.push({ x: focusX, y: focusY, weight: 2.8 + Math.min(2.5, safeR / Math.max(40, minFutureDist)) });
        }
      }
    }

    if (!threatsList.length) {
      pickRuntime.dodgeStatus = '安全';
      return;
    }
    const now = Date.now();
    if (now - pickRuntime.lastDodgeAt < 80) return;
    pickRuntime.lastDodgeAt = now;

    const step = Math.min(maxStep, Math.max(baseStep, baseStep + maxPen * 0.7));
    const arenaHalf = typeof w.arenaHalf === 'number' ? w.arenaHalf : null;

    // 16 方向候選點評分：最大化遠離威脅加權距離，同時懲罰邊界貼牆
    let bestDir = { x: 0, y: 0, score: -Infinity };
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const clamped = clampToArena(p.x + dx * step, p.y + dy * step, arenaHalf, 28);
      let score = 0;
      for (const th of threatsList) {
        const d = Math.hypot(clamped.x - th.x, clamped.y - th.y);
        score += Math.min(d, 420) * th.weight;
      }
      if (arenaHalf) {
        const edgeDist = arenaHalf - Math.max(Math.abs(clamped.x), Math.abs(clamped.y));
        if (edgeDist < 48) score -= (48 - edgeDist) * 18;
      }
      if (score > bestDir.score) bestDir = { x: dx, y: dy, score };
    }

    const nx = bestDir.x;
    const ny = bestDir.y;
    if (pickStore.dodgeMode === 'key') {
      if (now - pickRuntime.lastKeyAt < 130) return;
      pickRuntime.lastKeyAt = now;
      pulseMoveKeys(nx, ny, step > 85 ? 250 : 170);
      pickRuntime.dodgeStatus = `閃避(${threatsList.length}) 鍵位 ${Math.round(step)}`;
    } else {
      const nextPos = clampToArena(p.x + nx * step, p.y + ny * step, arenaHalf, 24);
      p.x = nextPos.x;
      p.y = nextPos.y;
      pickRuntime.dodgeStatus = `閃避(${threatsList.length}) 位移 ${Math.round(step)}`;
    }
  }

  const style = document.createElement('style');
  style.id = 'ms-tun-style';
  style.textContent = `
    #ms-tun-wrap { position: fixed; top: 12px; right: 132px; z-index: 2147483646; display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px 3px 4px; background: linear-gradient(180deg, rgba(44, 28, 16, 0.94), rgba(24, 15, 9, 0.94)); border: 1px solid #f0b84b; border-radius: 999px; font: bold 11px "Microsoft JhengHei UI", sans-serif; color: #fff3d1; touch-action: none; user-select: none; }
    #ms-pull-btn { width: 26px; height: 26px; padding: 0; border-radius: 50%; border: 1px solid #ffe08a; background: radial-gradient(circle at 35% 30%, #ff7b54, #c93b2b 65%, #6e1912); cursor: grab; }
    #ms-pull-btn.is-active { box-shadow: 0 0 12px rgba(105, 240, 174, 0.85); border-color: #b9f6ca; }
    #ms-hp-badge { white-space: nowrap; color: #9be7a0; font-size: 11px; }
    #ms-learned-toggle { padding: 2px 7px; border-radius: 999px; border: 1px solid rgba(255, 214, 128, 0.6); background: rgba(255, 200, 90, 0.14); color: #ffe8ad; font: bold 11px "Microsoft JhengHei UI", sans-serif; cursor: pointer; }
    #ms-pick-panel, #ms-learned-panel { position: fixed; top: 48px; right: 132px; z-index: 2147483646; width: 350px; padding: 10px; display: none; flex-direction: column; gap: 7px; background: rgba(24, 16, 10, 0.96); border: 1px solid #e6b24c; border-radius: 8px; font: 12px/1.4 "Microsoft JhengHei UI", sans-serif; color: #f3e6c8; }
    #ms-learned-panel { max-height: 200px; overflow: auto; }
    .ms-panel-title { display: flex; justify-content: space-between; align-items: center; padding-bottom: 4px; border-bottom: 1px solid rgba(230, 178, 76, 0.35); font-weight: bold; color: #ffd778; }
    #ms-pick-panel input, #ms-pick-panel select, #ms-pick-panel button { font: 12px "Microsoft JhengHei UI", sans-serif; border-radius: 4px; border: 1px solid #8f743e; background: #2b1e13; color: #f3e6c8; padding: 3px 6px; }
    #ms-pick-panel .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    #ms-pick-panel .prio-list { max-height: 165px; overflow: auto; display: flex; flex-direction: column; gap: 4px; padding: 4px; background: rgba(0, 0, 0, 0.35); border-radius: 4px; }
    #ms-pick-panel .prio-item { display: flex; justify-content: space-between; align-items: center; gap: 4px; padding: 3px 6px; background: #382717; border-radius: 3px; }
    #ms-pick-panel .prio-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ms-tag-main { color: #9be7a0; font-size: 10px; margin-right: 3px; }
    .ms-tag-branch { color: #80d8ff; font-size: 10px; margin-right: 3px; }
    .ms-learned-row { display: flex; justify-content: space-between; align-items: center; padding: 3px 6px; border-radius: 4px; background: rgba(255, 255, 255, 0.05); font-size: 11px; }
    .ms-learned-tag { color: #ffd27d; margin-right: 4px; }
    .ms-card-preview-hl { outline: 4px solid #ffd54f !important; outline-offset: 2px !important; box-shadow: 0 0 22px rgba(255, 213, 79, 0.95) !important; }
    #ms-preview-bar { position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); z-index: 2147483647; display: none; align-items: center; gap: 8px; padding: 8px 14px; background: rgba(24, 16, 10, 0.96); border: 2px solid #ffd54f; border-radius: 10px; color: #fff3d1; font: bold 13px "Microsoft JhengHei UI", sans-serif; box-shadow: 0 4px 20px rgba(0,0,0,0.65); }
    #ms-preview-bar button { font: bold 12px "Microsoft JhengHei UI", sans-serif; border-radius: 5px; border: 1px solid #ffd54f; background: #3b2816; color: #ffe8ad; padding: 3px 10px; cursor: pointer; }
  `;
  document.head.appendChild(style);

  let stagePullActive = false;
  let learnedOpen = localStorage.getItem(LEARNED_OPEN_KEY) === '1';
  const wrap = document.createElement('div');
  wrap.id = 'ms-tun-wrap';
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
  previewBar.innerHTML = `<span id="ms-preview-text">預覽中</span><button type="button" id="ms-preview-pause">暫停</button><button type="button" id="ms-preview-now">立即執行</button><button type="button" id="ms-preview-cancel">取消這次</button>`;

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
  previewBar.querySelector('#ms-preview-now').addEventListener('click', () => {
    const p = pickRuntime.pending;
    if (p) executeDecision(p);
  });
  previewBar.querySelector('#ms-preview-cancel').addEventListener('click', () => {
    const p = pickRuntime.pending;
    if (p) {
      p.cancelled = true;
      clearPreviewHighlight();
      previewBar.style.display = 'none';
      pickRuntime.statusText = '已取消本次自動選卡';
      renderPickStatus();
    }
  });

  const learnedPanel = document.createElement('div');
  learnedPanel.id = 'ms-learned-panel';
  learnedPanel.style.display = learnedOpen ? 'flex' : 'none';
  learnedPanel.innerHTML = `<div class="ms-panel-title"><span>已學習技能</span><span id="ms-learned-count">0</span></div><div id="ms-learned-list" style="display:flex;flex-direction:column;gap:4px;"></div>`;

  const panel = document.createElement('div');
  panel.id = 'ms-pick-panel';
  panel.innerHTML = `
    <div class="ms-panel-title"><span>${escapeHtml(APP_NAME)} ${escapeHtml(VERSION)}</span><span id="ms-pick-job" style="color:#d4b46a;font-size:11px;">未偵測</span></div>
    <div class="row" style="justify-content:space-between;"><label><input type="checkbox" id="ms-pick-enable"> 啟用自動選技</label><label><input type="checkbox" id="ms-preview-enable"> 預覽選擇(3秒)</label></div>
    <div class="row" style="justify-content:space-between;"><label><input type="checkbox" id="ms-branch-once"> 分支只選1次(降權)</label><label><input type="checkbox" id="ms-buff-drop"> BUFF寶箱優先掉寶率</label></div>
    <div class="row" style="justify-content:space-between;"><label><input type="checkbox" id="ms-dodge-enable"> 自動閃避紅圈/飛彈</label><select id="ms-dodge-mode"><option value="pos">內部向量位移</option><option value="key">短按WASD</option></select></div>
    <div class="row"><label style="flex:1;">血量 ≤ <input type="number" id="ms-hp-threshold" min="1" max="100" style="width:52px;"> % 自動吸藥水</label><label>緩衝 <input type="number" id="ms-dodge-margin" min="0" max="200" style="width:52px;"></label></div>
    <div class="row"><label style="flex:1;">開局首選 <select id="ms-opening-skill" style="width:170px;"><option value="">依排序第 1 個</option></select></label><span id="ms-skill-count">0 筆</span></div>
    <div class="row"><input type="text" id="ms-skill-search" placeholder="搜尋中文技能/分支..." style="flex:1;min-width:110px;"><select id="ms-job-scope"><option value="current">本局/本職</option><option value="all">全職業</option></select><select id="ms-kind-filter"><option value="all">全部</option><option value="main">主技</option><option value="branch">分支</option><option value="talent">天賦</option></select></div>
    <div class="row"><select id="ms-skill-select" style="flex:1;min-width:0;"></select><button type="button" id="ms-skill-add">加入核心(4)</button></div>
    <div class="prio-list" id="ms-prio-list"></div>
    <div class="row" style="justify-content:space-between;"><label><input type="checkbox" id="ms-allow-ban-reroll"> 移除一張+R重抽</label><span style="color:#ffd778;font-size:11px;">移除剩 <strong id="ms-ban-left">2</strong>｜重抽剩 <strong id="ms-reroll-left">2</strong></span></div>
    <div class="row" style="justify-content:space-between;color:#bfa97a;"><span id="ms-pick-status">狀態: 待機</span><span id="ms-dodge-status">閃避: 關閉</span></div>
  `;

  const KIND_TEXT = { main: '主技', branch: '分支', talent: '天賦' };
  const renderPickStatus = () => {
    const win = document.querySelector('.ic-win');
    const rerollLeft = getRerollLeftInRun(win?.innerText || '', getWorld());
    const st = panel.querySelector('#ms-pick-status');
    if (st) st.textContent = `狀態: ${pickRuntime.statusText}`;
    const ds = panel.querySelector('#ms-dodge-status');
    if (ds) ds.textContent = `閃避: ${pickRuntime.dodgeStatus}`;
    const bl = panel.querySelector('#ms-ban-left');
    if (bl) bl.textContent = String(pickRuntime.banLeftInRun);
    const rl = panel.querySelector('#ms-reroll-left');
    if (rl) rl.textContent = String(rerollLeft);
  };

  const syncOpeningSelect = () => {
    const sel = panel.querySelector('#ms-opening-skill');
    const slots = getMainSlots();
    const cur = getOpeningSkill();
    sel.innerHTML =
      '<option value="">依排序第 1 個</option>' +
      slots
        .map(
          (s) =>
            `<option value="${escapeHtml(s.name)}" ${s.name === cur ? 'selected' : ''}>[${s.kind === 'branch' ? '分支' : '主技'}] ${escapeHtml(s.name)}</option>`
        )
        .join('');
  };

  const renderLearnedList = () => {
    const items = getLearnedSkillsList();
    learnedPanel.querySelector('#ms-learned-count').textContent = `${items.length}`;
    learnedPanel.querySelector('#ms-learned-list').innerHTML = items.length
      ? items
          .map(
            (it) =>
              `<div class="ms-learned-row"><span><span class="ms-learned-tag">[${escapeHtml(it.kind)}]</span>${escapeHtml(it.name)}</span><strong style="color:#9be7a0;">Lv.${it.lv}${it.maxLv ? `/${it.maxLv}` : ''}</strong></div>`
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
    panel.querySelector('#ms-pick-job').textContent = formatJobLabel(w?.jobBranch);
    const catalog = getSkillCatalog(search, pickStore.kindFilter, pickStore.jobScope);
    panel.querySelector('#ms-skill-count').textContent = `${catalog.length} 筆`;
    sel.innerHTML = catalog.length
      ? catalog
          .map((item) => {
            const meta = item.ownedLv > 0 ? `Lv.${item.ownedLv}` : KIND_TEXT[item.kind] || item.kind;
            const parent = item.parentSkill ? `·${item.parentSkill}` : '';
            return `<option value="${escapeHtml(item.name)}" data-kind="${item.kind === 'branch' ? 'branch' : 'main'}">${escapeHtml(item.name)} [${escapeHtml(meta)}${escapeHtml(parent)}]</option>`;
          })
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
      box.innerHTML = '<div style="color:#9a8966;">尚未設定核心槽位（主技／分支共 4 個）</div>';
      syncOpeningSelect();
      return;
    }
    list.forEach((slot, idx) => {
      const row = document.createElement('div');
      row.className = 'prio-item';
      const title = document.createElement('span');
      title.className = 'prio-name';
      const tagClass = slot.kind === 'branch' ? 'ms-tag-branch' : 'ms-tag-main';
      const tagLabel = slot.kind === 'branch' ? '[分支]' : '[主技]';
      title.innerHTML = `${idx + 1}. <span class="${tagClass}">${tagLabel}</span>${escapeHtml(slot.name)}${opening === slot.name ? ' [開局]' : ''}`;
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
      const move = (d) => {
        const cur = getMainSlots();
        const t = idx + d;
        if (t < 0 || t >= cur.length) return;
        [cur[idx], cur[t]] = [cur[t], cur[idx]];
        pickStore.byJob[jobKey] = cur;
        saveAllCfg();
        renderPrioList();
      };
      const up = document.createElement('button');
      up.type = 'button';
      up.textContent = '↑';
      up.onclick = () => move(-1);
      const dn = document.createElement('button');
      dn.type = 'button';
      dn.textContent = '↓';
      dn.onclick = () => move(1);
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '移除';
      del.onclick = () => {
        const cur = getMainSlots();
        const [rm] = cur.splice(idx, 1);
        delete maxLvMap[makeLvKey(jobKey, rm?.name || '')];
        if (rm && getOpeningSkill() === rm.name) setOpeningSkill('');
        pickStore.byJob[jobKey] = cur;
        saveAllCfg();
        renderPrioList();
      };
      row.append(title, lvInput, up, dn, del);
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
      learnedPanel.style.left = open
        ? left
        : `${Math.max(0, Math.min(window.innerWidth - learnedPanel.offsetWidth, rect.right - learnedPanel.offsetWidth))}px`;
      learnedPanel.style.top = open
        ? `${Math.min(pRect.bottom + 6, Math.max(rect.bottom + 6, window.innerHeight - learnedPanel.offsetHeight - 8))}px`
        : top;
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
  };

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
  panel.querySelector('#ms-branch-once').checked = Boolean(pickStore.branchOnce);
  panel.querySelector('#ms-branch-once').addEventListener('change', (e) => {
    pickStore.branchOnce = e.target.checked;
    saveAllCfg();
  });
  panel.querySelector('#ms-buff-drop').checked = Boolean(pickStore.buffPreferDropRate);
  panel.querySelector('#ms-buff-drop').addEventListener('change', (e) => {
    pickStore.buffPreferDropRate = e.target.checked;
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
    if (!name || list.some((x) => x.name === name) || list.length >= 4) return;
    const defaultLv = kind === 'branch' ? 1 : name === '毒霧' ? 6 : 99;
    const lv = getSavedMaxLv(getJobKey(), name) ?? defaultLv;
    list.push({ name, kind, maxLv: setSavedMaxLv(getJobKey(), name, lv) });
    pickStore.byJob[getJobKey()] = list;
    saveAllCfg();
    renderPrioList();
  });
  panel.querySelector('#ms-allow-ban-reroll').checked = Boolean(pickStore.allowBanReroll);
  panel.querySelector('#ms-allow-ban-reroll').addEventListener('change', (e) => {
    pickStore.allowBanReroll = e.target.checked;
    saveAllCfg();
  });

  btn.addEventListener(
    'pointerdown',
    (e) => {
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
    },
    true
  );
  btn.addEventListener(
    'pointermove',
    (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) {
        wrap.style.left = `${drag.l + dx}px`;
        wrap.style.top = `${drag.t + dy}px`;
        syncSubPanelsPos();
      }
    },
    true
  );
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
  btn.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!suppressClick) {
        const open = panel.style.display !== 'flex';
        panel.style.display = open ? 'flex' : 'none';
        playTone(open ? 780 : 480, 0.06);
        if (open) {
          populateSkillSelect(true);
          renderPrioList();
        }
        syncSubPanelsPos();
      }
    },
    true
  );
  wrap.addEventListener(
    'contextmenu',
    (e) => {
      e.preventDefault();
      clearRunCache(getWorld());
      renderLearnedList();
    },
    true
  );

  const api = {
    name: APP_NAME,
    version: VERSION,
    store: pickStore,
    getMainSlots,
    getOpeningSkill,
    setOpeningSkill,
    getLearnedSkillsList,
    decideAndPick,
    dodgeHazards,
    getSkillCatalog,
    saveAllCfg,
    restoreWorldHook,
    resetRun: () => {
      clearRunCache(getWorld());
      renderLearnedList();
    },
  };
  window.__MS_AUX = api;
  window.__MS_AUTO_PICK = api;

  const tick = () => {
    const now = Date.now();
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
      const pullInterval = dropCount > 250 ? 420 : 240;
      if (now - pickRuntime.lastPullAt >= pullInterval) {
        pickRuntime.lastPullAt = now;
        const { allowPotions } = pullPools(w, dropCount > 350 ? 180 : 260);
        const hp = getHpInfo(w);
        hpBadge.textContent = `HP ${hp.pct}%`;
        hpBadge.style.color = allowPotions ? '#ff8a80' : '#9be7a0';
      }
      api.dodgeHazards(w);
    } else {
      stagePullActive = false;
      hpBadge.textContent = 'HP --%';
      pickRuntime.dodgeStatus = pickStore.dodgeEnabled ? '待機' : '關閉';
    }
    btn.classList.toggle('is-active', stagePullActive);
    learnedToggle.textContent = learnedOpen ? '技能▾' : '技能▸';
    renderPickStatus();
    syncSubPanelsPos();
    if (learnedOpen) renderLearnedList();
    if (panel.style.display === 'flex' || (w?.data?.skills && !pickRuntime.lastCatalogSig)) populateSkillSelect(false);
    decideAndPick();
  };

  window.__MS_TUN_TIMER = setInterval(tick, 180);
  window.__MS_IC_OBS = new MutationObserver(() => {
    if (document.querySelector('.ic-win')) decideAndPick();
  });
  window.__MS_IC_OBS.observe(document.body, { childList: true, subtree: true });
  document.body.append(wrap, learnedPanel, panel, previewBar);
  tick();
  requestAnimationFrame(applyPos);
})();
