(() => {
  try {
    const W = window, D = document;
    const PANEL_ID = 'd2-bo-swap-wrap';
    const CFG_KEY = 'd2_bo_swap_cfg_v1';

    const old = D.getElementById(PANEL_ID);
    if (old) {
      old.style.display = old.style.display === 'none' ? 'block' : 'none';
      return;
    }

    const skip = new Set([
      'window', 'document', 'self', 'top', 'parent', 'frames', 'location', 'navigator',
      'localStorage', 'sessionStorage', 'indexedDB', 'caches', 'crypto', 'performance',
      'history', 'screen', 'console', 'styleMedia', 'visualViewport', 'speechSynthesis', 'cookieStore'
    ]);

    const findGame = (o, d = 0, seen = new Set()) => {
      if (!o || typeof o !== 'object' || d > 5 || seen.has(o)) return null;
      try {
        if ((o.window === o && d > 0) || typeof o.nodeType === 'number' || o instanceof ArrayBuffer || ArrayBuffer.isView(o)) return null;
      } catch (e) { return null; }
      seen.add(o);
      try {
        if (typeof o.redPortals === 'function' && 'world' in o && 'state' in o) return o;
      } catch (e) { return null; }
      let ks;
      try { ks = Object.keys(o); } catch (e) { return null; }
      if (Array.isArray(o) && ks.length > 120) return null;
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i];
        if (skip.has(k)) continue;
        try {
          const v = o[k];
          if (v && typeof v === 'object') {
            const r = findGame(v, d + 1, seen);
            if (r) return r;
          }
        } catch (e) {}
      }
      return null;
    };

    let lastChState = Boolean(W.__D2_CHALLENGE?.active);
    const G = () => {
      try {
        if (W.d2Game && typeof W.d2Game.redPortals === 'function' && W.d2Game.world) {
          W.__g = W.d2Game;
          return W.d2Game;
        }
        const curCh = Boolean(W.__D2_CHALLENGE?.active);
        if (curCh === lastChState && W.__g && typeof W.__g.redPortals === 'function' && W.__g.world) {
          return W.__g;
        }
        lastChState = curCh;
        const f = findGame(W);
        if (f) W.__g = f;
        return f;
      } catch (e) { return null; }
    };

    if (!W.__d2BoWmHooked) {
      W.__d2BoWmHooked = true;
      const origWmGet = WeakMap.prototype.get;
      WeakMap.prototype.get = function (key) {
        const res = origWmGet.call(this, key);
        try {
          if (key && typeof key === 'object' && Array.isArray(key.pickups) && key.player && typeof key.player.x === 'number') {
            W.__d2BoLiveWorld = key;
            W.__d2BoLiveWorldAt = Date.now();
          }
        } catch (e) {}
        return res;
      };
    }

    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (e) {}

    const cfg = {
      enabled: Boolean(saved?.enabled),
      left: typeof saved?.left === 'number' ? saved.left : 16,
      top: typeof saved?.top === 'number' ? saved.top : 16
    };

    const saveCfg = () => {
      try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
    };

    const boState = {
      phase: 'idle', // idle | wait_buff | hold_main
      baselineMaxHp: 0,
      castBuffSecAtStart: 0,
      waitStartedAt: 0,
      nextCheckAt: 0,
      retries: 0
    };

    const readPlayerHp = cur => {
      const p = cur?.world?.player || W.__d2BoLiveWorld?.player || null;
      const hpCur = Number(p?.hp ?? p?.life ?? p?.curHp ?? 0) || 0;
      const hpMax = Number(p?.maxHp ?? p?.maxLife ?? p?.lifeMax ?? 0) || 0;
      return { hpCur, hpMax };
    };

    const scanBoBuffSec = cur => {
      let domSec = 0;
      try {
        const els = D.querySelectorAll('div,span,p,li');
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          if (el.closest('#' + PANEL_ID) || el.closest('#ac-wrap') || el.closest('#d2-w-test-wrap')) continue;
          const txt = (el.textContent || '').trim();
          if (!txt || txt.length > 60) continue;
          if (/戰鬥命令|battle\s*orders|bo\b/i.test(txt)) {
            const m = txt.match(/(\d+)\s*秒/);
            if (m) domSec = Math.max(domSec, Number(m[1]) || 0);
          }
        }
      } catch (e) {}

      let objSec = 0;
      const roots = [cur?.world?.player, cur?.world, cur?.save, cur];
      const walk = (node, path, depth, seen) => {
        if (!node || typeof node !== 'object' || depth > 4 || seen.has(node)) return;
        seen.add(node);
        let entries;
        try { entries = Object.entries(node); } catch (e) { return; }
        for (let i = 0; i < Math.min(entries.length, 80); i++) {
          const [k, v] = entries[i];
          const p = path + '.' + k;
          if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 100000) {
            if (/bo|battleorders|battle_orders|command|shout|buff|war.?cry/i.test(p) && /(time|sec|rem|dur|left|ttl|exp)/i.test(p)) {
              if (v > objSec) objSec = v;
            }
          } else if (v && typeof v === 'object') {
            walk(v, p, depth + 1, seen);
          }
        }
      };
      roots.forEach((r, idx) => { if (r) walk(r, 'r' + idx, 0, new Set()); });
      return Math.max(domSec, objSec);
    };

    const sendWeaponSwap = cur => {
      const targets = [
        cur?.swapWeapons,
        cur?.switchWeapons,
        cur?.toggleWeaponSwap,
        cur?.world?.swapWeapons,
        cur?.frontend?.actions?.swapWeapons
      ];
      for (let i = 0; i < targets.length; i++) {
        const fn = targets[i];
        if (typeof fn === 'function') {
          try { fn.call(cur); return true; } catch (e) {}
        }
      }
      const canvas = D.querySelector('canvas') || D.body;
      try { canvas?.focus?.(); } catch (e) {}
      const evInit = { key: 'w', code: 'KeyW', keyCode: 87, which: 87, bubbles: true, cancelable: true };
      [D, W, canvas].forEach(t => {
        if (!t || !t.dispatchEvent) return;
        try { t.dispatchEvent(new KeyboardEvent('keydown', evInit)); } catch (e) {}
        try { t.dispatchEvent(new KeyboardEvent('keyup', evInit)); } catch (e) {}
      });
      return true;
    };

    // ==================== 建立獨立 UI ====================
    const wrap = D.createElement('div');
    wrap.id = PANEL_ID;
    wrap.style.cssText =
      'position:fixed;left:' + cfg.left + 'px;top:' + cfg.top + 'px;z-index:2147483647;' +
      'background:rgba(16,16,20,0.94);color:#f2e9d8;border:1px solid #8c6d3f;border-radius:8px;' +
      'padding:8px 10px;width:210px;box-sizing:border-box;font:12.5px/1.4 system-ui,-apple-system,sans-serif;' +
      'box-shadow:0 4px 16px rgba(0,0,0,0.75);user-select:none;-webkit-user-select:none;';

    ['mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'pointerdown', 'pointerup', 'wheel'].forEach(ev => {
      wrap.addEventListener(ev, e => e.stopPropagation(), false);
    });

    wrap.innerHTML =
      '<div id="d2-bo-drag" style="display:flex;justify-content:space-between;align-items:center;cursor:move;font-weight:bold;color:#fde68a;border-bottom:1px solid #3a3020;padding-bottom:4px;margin-bottom:6px;">' +
      '<span>:: 戰爭召喚助手</span>' +
      '<span id="d2-bo-close" data-nodrag="1" style="cursor:pointer;color:#ccc;padding:0 5px;border:1px solid #555;border-radius:4px;font-size:11px;">×</span></div>' +
      '<div id="d2-bo-status" style="font-size:11.5px;color:#7fd8be;margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">待命中</div>' +
      '<div style="display:flex;gap:5px;">' +
      '<button id="d2-bo-toggle" style="flex:1.2;padding:6px 4px;border-radius:5px;border:1px solid #c94a30;background:#8c2d19;color:#fff;font-weight:bold;cursor:pointer;font-size:12px;">開啟自動</button>' +
      '<button id="d2-bo-test" style="flex:1;padding:6px 4px;border-radius:5px;border:1px solid #6e5a35;background:#26221b;color:#ffd700;cursor:pointer;font-size:12px;">切武測試</button></div>' +
      '<div id="d2-bo-meta" style="font-size:11px;color:#aaa;margin-top:5px;font-family:monospace;">HP上限:- | Buff:-</div>';

    const mount = D.fullscreenElement || D.body || D.documentElement;
    mount.appendChild(wrap);

    const statusEl = D.getElementById('d2-bo-status');
    const toggleBtn = D.getElementById('d2-bo-toggle');
    const testBtn = D.getElementById('d2-bo-test');
    const metaEl = D.getElementById('d2-bo-meta');

    const setStatus = t => {
      if (!statusEl) return;
      statusEl.textContent = t;
      statusEl.title = t;
    };

    const syncBtn = () => {
      toggleBtn.textContent = cfg.enabled ? '運行中 (點關閉)' : '開啟自動';
      toggleBtn.style.background = cfg.enabled ? '#2e6b3e' : '#8c2d19';
      toggleBtn.style.borderColor = cfg.enabled ? '#47a360' : '#c94a30';
    };
    syncBtn();

    toggleBtn.onclick = () => {
      cfg.enabled = !cfg.enabled;
      if (!cfg.enabled) {
        boState.phase = 'idle';
        boState.retries = 0;
        setStatus('已關閉自動切換');
      } else {
        setStatus('已開啟，等待戰鬥狀態...');
      }
      saveCfg();
      syncBtn();
    };

    testBtn.onclick = () => {
      const cur = G();
      sendWeaponSwap(cur);
      setStatus('已送出切武 (W)');
    };

    D.getElementById('d2-bo-close').onclick = () => {
      wrap.style.display = 'none';
    };

    // 拖曳視窗
    const dragBar = D.getElementById('d2-bo-drag');
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    dragBar.addEventListener('pointerdown', e => {
      if (e.target.closest('[data-nodrag]')) return;
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      const r = wrap.getBoundingClientRect();
      ox = r.left; oy = r.top;
      try { dragBar.setPointerCapture?.(e.pointerId); } catch (_) {}
    });
    dragBar.addEventListener('pointermove', e => {
      if (!dragging) return;
      const vw = D.documentElement.clientWidth || W.innerWidth;
      const vh = D.documentElement.clientHeight || W.innerHeight;
      const nl = Math.max(4, Math.min(vw - wrap.offsetWidth - 4, ox + e.clientX - sx));
      const nt = Math.max(4, Math.min(vh - wrap.offsetHeight - 4, oy + e.clientY - sy));
      wrap.style.left = nl + 'px';
      wrap.style.top = nt + 'px';
      cfg.left = nl;
      cfg.top = nt;
    });
    dragBar.addEventListener('pointerup', e => {
      if (!dragging) return;
      dragging = false;
      try { dragBar.releasePointerCapture?.(e.pointerId); } catch (_) {}
      saveCfg();
    });

    const tickAutoBoSwap = cur => {
      const blocked = Boolean(W.__D2_PVP?.active);
      if (blocked) {
        if (boState.phase !== 'idle') {
          boState.phase = 'idle';
          boState.retries = 0;
        }
        setStatus('1v1 競技場中，已暫停');
        return false;
      }

      const isPlaying = Boolean(cur && cur.state === 'playing' && !cur.runOver && !cur.paused && !cur.world?.paused && cur.world?.player);
      const { hpMax } = readPlayerHp(cur);
      const buffSec = scanBoBuffSec(cur);
      if (metaEl) metaEl.textContent = 'HP上限:' + (hpMax || '-') + ' | Buff:' + (buffSec ? buffSec + 's' : '-');

      if (!cfg.enabled || !isPlaying) {
        if (boState.phase !== 'idle') {
          boState.phase = 'idle';
          boState.retries = 0;
        }
        if (cfg.enabled && !isPlaying) setStatus('等待進入戰鬥...');
        return false;
      }

      const now = Date.now();
      if (!boState.baselineMaxHp && hpMax > 0) boState.baselineMaxHp = hpMax;
      const hpElevated = boState.baselineMaxHp > 0 && hpMax > boState.baselineMaxHp * 1.15;

      const startCast = () => {
        boState.castBuffSecAtStart = buffSec;
        boState.waitStartedAt = now;
        boState.retries = 0;
        boState.phase = 'wait_buff';
        sendWeaponSwap(cur);
        setStatus('切換戰爭召喚中...');
      };

      if (boState.phase === 'idle') {
        if (!hpElevated || (buffSec > 0 && buffSec <= 15)) {
          startCast();
          return true;
        }
        setStatus('Buff 維持中');
        return false;
      }

      if (boState.phase === 'wait_buff') {
        const buffRefreshed = (buffSec > 0 && buffSec > boState.castBuffSecAtStart + 5) || (!boState.castBuffSecAtStart && buffSec > 0 && hpElevated);
        if (buffRefreshed || (hpElevated && now - boState.waitStartedAt >= 1800)) {
          sendWeaponSwap(cur);
          boState.phase = 'hold_main';
          boState.nextCheckAt = now + Math.max(2, (buffSec || 25) - 12) * 1000;
          setStatus('已上戰爭召喚，切回主武');
          return true;
        }
        if (now - boState.waitStartedAt > 8000) {
          if (boState.retries < 2) {
            boState.retries++;
            boState.waitStartedAt = now;
            sendWeaponSwap(cur);
            setStatus('重試切換 (' + boState.retries + '/2)');
          } else {
            sendWeaponSwap(cur);
            boState.phase = 'hold_main';
            boState.nextCheckAt = now + 15000;
            setStatus('切武逾時，先回主武');
          }
        }
        return true;
      }

      if (boState.phase === 'hold_main') {
        const lostBase = boState.baselineMaxHp > 0 && hpMax > 0 && hpMax <= boState.baselineMaxHp * 1.05;
        if (lostBase || (buffSec > 0 && buffSec <= 12) || (now >= boState.nextCheckAt && buffSec === 0)) {
          startCast();
          return true;
        }
      }
      return false;
    };

    if (W.__d2BoSwapTimer) clearInterval(W.__d2BoSwapTimer);
    W.__d2BoSwapTimer = setInterval(() => {
      try {
        tickAutoBoSwap(G());
      } catch (e) {
        console.error('[戰爭召喚助手]', e);
      }
    }, 650);

    // 暴露手動控制介面
    W.__D2_BO_SWAP = {
      toggle: () => toggleBtn.onclick(),
      setEnabled: v => {
        cfg.enabled = Boolean(v);
        if (!cfg.enabled) { boState.phase = 'idle'; boState.retries = 0; }
        saveCfg();
        syncBtn();
      },
      testSwap: () => testBtn.onclick(),
      state: boState,
      cfg
    };
  } catch (err) {
    alert('戰爭召喚助手錯誤: ' + (err && err.message ? err.message : err));
  }
})();
