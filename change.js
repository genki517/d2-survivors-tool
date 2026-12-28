(() => {
  try {
    const W = window, D = document;
    const PANEL_ID = 'd2-bo-swap-wrap';
    const CFG_KEY = 'd2_bo_dual_cfg_v1';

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

    const G = () => {
      try {
        if (W.d2Game && typeof W.d2Game.redPortals === 'function' && W.d2Game.world) {
          W.__g = W.d2Game;
          return W.d2Game;
        }
        if (W.__g && typeof W.__g.redPortals === 'function' && W.__g.world) return W.__g;
        const f = findGame(W);
        if (f) W.__g = f;
        return f;
      } catch (e) { return null; }
    };

    const normMs = (v, fallback) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(50, Math.min(60000, Math.round(n)));
    };

    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (e) {}

    const cfg = {
      enabled: Boolean(saved?.enabled),
      mainToBuffMs: normMs(saved?.mainToBuffMs ?? 800, 800),
      buffToMainMs: normMs(saved?.buffToMainMs ?? 200, 200),
      left: typeof saved?.left === 'number' ? saved.left : 16,
      top: typeof saved?.top === 'number' ? saved.top : 16
    };

    const saveCfg = () => {
      try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
    };

    // 僅走內部切武方法，不發送 W 鍵、不搶焦點
    const swapWeaponInternal = cur => {
      if (!cur) return false;
      const candidates = [
        [cur, cur.swapWeapons],
        [cur, cur.switchWeapons],
        [cur, cur.toggleWeaponSwap],
        [cur, cur.swapWeaponSet],
        [cur.world, cur.world?.swapWeapons],
        [cur.world, cur.world?.switchWeapons],
        [cur.world?.player, cur.world?.player?.swapWeapons],
        [cur.hud, cur.hud?.swapWeapons],
        [cur.hud?.d2, cur.hud?.d2?.swapWeapons],
        [cur.frontend?.actions, cur.frontend?.actions?.swapWeapons],
        [cur.actions, cur.actions?.swapWeapons]
      ];
      for (let i = 0; i < candidates.length; i++) {
        const [ctx, fn] = candidates[i];
        if (typeof fn === 'function') {
          try {
            fn.call(ctx);
            return true;
          } catch (e) {}
        }
      }

      // 備援：在遊戲實例淺層尋找名稱含 swap / weaponSet 的可呼叫函式
      const roots = [cur, cur.world, cur.hud, cur.hud?.d2, cur.frontend?.actions];
      for (let r = 0; r < roots.length; r++) {
        const obj = roots[r];
        if (!obj || typeof obj !== 'object') continue;
        let keys;
        try { keys = Object.keys(obj); } catch (e) { continue; }
        for (let k = 0; k < keys.length; k++) {
          const name = keys[k];
          if (/^(swap|switch|toggle).*(weapon|set)|weapon.*(swap|set)/i.test(name)) {
            const fn = obj[name];
            if (typeof fn === 'function') {
              try {
                fn.call(obj);
                return true;
              } catch (e) {}
            }
          }
        }
      }
      return false;
    };

    const detectWeaponSlot = cur => {
      const hudSet = cur?.hud?.d2?.hudSet;
      if (hudSet === 1 || hudSet === '1') return 'I';
      if (hudSet === 2 || hudSet === '2') return 'II';

      const saveSet = cur?.save?.weaponSet;
      if (saveSet === 1 || saveSet === '1') return 'I';
      if (saveSet === 2 || saveSet === '2') return 'II';

      const show = cur?.weaponSetShow;
      if (typeof show === 'string') {
        if (/:1:true\b/.test(show)) return 'I';
        if (/:2:true\b/.test(show)) return 'II';
      }

      return null;
    };

    const isUiBlocked = cur => {
      if (!cur) return true;
      if (cur.state !== 'playing' || cur.runOver || cur.paused || cur.world?.paused) return true;
      const ui = cur.ui || cur.hud || cur.frontend || {};
      const flagKeys = ['inventoryOpen', 'bagOpen', 'stashOpen', 'cubeOpen', 'menuOpen', 'modalOpen', 'shopOpen', 'isPaused'];
      for (const k of flagKeys) {
        if (cur[k] === true || ui[k] === true) return true;
      }
      try {
        const els = D.querySelectorAll('[class*="inventory"],[class*="stash"],[class*="modal"],[class*="dialog"],[class*="drawer"]');
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          if (el.closest('#' + PANEL_ID)) continue;
          const st = getComputedStyle(el);
          if (st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0) {
            const r = el.getBoundingClientRect();
            if (r.width > 180 && r.height > 180) return true;
          }
        }
      } catch (e) {}
      return false;
    };

    const wrap = D.createElement('div');
    wrap.id = PANEL_ID;
    wrap.style.cssText =
      'position:fixed;left:' + cfg.left + 'px;top:' + cfg.top + 'px;z-index:2147483647;' +
      'background:rgba(16,16,20,0.94);color:#f2e9d8;border:1px solid #8c6d3f;border-radius:8px;' +
      'padding:8px 10px;width:232px;box-sizing:border-box;font:12.5px/1.4 system-ui,-apple-system,sans-serif;' +
      'box-shadow:0 4px 16px rgba(0,0,0,0.75);user-select:none;-webkit-user-select:none;';

    ['mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'pointerdown', 'pointerup', 'wheel'].forEach(ev => {
      wrap.addEventListener(ev, e => e.stopPropagation(), false);
    });

    wrap.innerHTML =
      '<div id="d2-bo-drag" style="display:flex;justify-content:space-between;align-items:center;cursor:move;font-weight:bold;color:#fde68a;border-bottom:1px solid #3a3020;padding-bottom:4px;margin-bottom:6px;">' +
      '<span>:: 雙延遲切武 (內部)</span>' +
      '<span id="d2-bo-close" data-nodrag="1" style="cursor:pointer;color:#ccc;padding:0 5px;border:1px solid #555;border-radius:4px;font-size:11px;">×</span></div>' +
      '<div id="d2-bo-status" style="font-size:12px;color:#7fd8be;margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">武器:未知</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:6px;">' +
      '<label style="font-size:11px;color:#ddd;">主→BUFF(ms)<input id="d2-bo-d1" type="number" min="50" max="60000" step="50" value="' + cfg.mainToBuffMs + '" style="width:100%;box-sizing:border-box;background:#222;color:#fff;border:1px solid #666;border-radius:4px;padding:3px 5px;font-size:12px;"></label>' +
      '<label style="font-size:11px;color:#ddd;">BUFF→主(ms)<input id="d2-bo-d2" type="number" min="50" max="60000" step="50" value="' + cfg.buffToMainMs + '" style="width:100%;box-sizing:border-box;background:#222;color:#fff;border:1px solid #666;border-radius:4px;padding:3px 5px;font-size:12px;"></label></div>' +
      '<div style="display:flex;gap:5px;">' +
      '<button id="d2-bo-toggle" style="flex:1.3;padding:6px 4px;border-radius:5px;border:1px solid #c94a30;background:#8c2d19;color:#fff;font-weight:bold;cursor:pointer;font-size:12px;">開啟循環</button>' +
      '<button id="d2-bo-test" style="flex:1;padding:6px 4px;border-radius:5px;border:1px solid #6e5a35;background:#26221b;color:#ffd700;cursor:pointer;font-size:12px;">切一次</button></div>';

    const mount = D.fullscreenElement || D.body || D.documentElement;
    mount.appendChild(wrap);

    const statusEl = D.getElementById('d2-bo-status');
    const d1Inp = D.getElementById('d2-bo-d1');
    const d2Inp = D.getElementById('d2-bo-d2');
    const toggleBtn = D.getElementById('d2-bo-toggle');
    const testBtn = D.getElementById('d2-bo-test');

    let nextSwapAt = 0;
    let lastKnownSlot = null;
    let noApiWarned = false;

    const setStatus = t => {
      if (!statusEl) return;
      statusEl.textContent = t;
      statusEl.title = t;
    };

    const syncBtn = () => {
      toggleBtn.textContent = cfg.enabled ? '運行中 (點關)' : '開啟循環';
      toggleBtn.style.background = cfg.enabled ? '#2e6b3e' : '#8c2d19';
      toggleBtn.style.borderColor = cfg.enabled ? '#47a360' : '#c94a30';
    };
    syncBtn();

    const applyDelays = () => {
      cfg.mainToBuffMs = normMs(d1Inp.value, 800);
      cfg.buffToMainMs = normMs(d2Inp.value, 200);
      d1Inp.value = String(cfg.mainToBuffMs);
      d2Inp.value = String(cfg.buffToMainMs);
      nextSwapAt = 0;
      saveCfg();
    };

    d1Inp.onchange = d1Inp.onblur = applyDelays;
    d2Inp.onchange = d2Inp.onblur = applyDelays;

    toggleBtn.onclick = () => {
      cfg.enabled = !cfg.enabled;
      nextSwapAt = 0;
      noApiWarned = false;
      saveCfg();
      syncBtn();
      if (!cfg.enabled) setStatus('已關閉');
    };

    testBtn.onclick = () => {
      const ok = swapWeaponInternal(G());
      if (!ok) setStatus('無內部切武API');
    };

    D.getElementById('d2-bo-close').onclick = () => {
      wrap.style.display = 'none';
    };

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

    if (W.__d2BoSwapTimer) clearInterval(W.__d2BoSwapTimer);
    W.__d2BoSwapTimer = setInterval(() => {
      try {
        const cur = G();
        const slot = detectWeaponSlot(cur);

        if (W.__D2_PVP?.active || isUiBlocked(cur)) {
          nextSwapAt = 0;
          lastKnownSlot = null;
          setStatus(slot ? ('已暫停 | 武器 ' + slot) : '已暫停');
          return;
        }

        if (!slot) {
          nextSwapAt = 0;
          lastKnownSlot = null;
          setStatus('武器:未知');
          return;
        }

        if (!cfg.enabled) {
          nextSwapAt = 0;
          lastKnownSlot = slot;
          setStatus('武器 ' + slot);
          return;
        }

        if (noApiWarned) {
          setStatus('無內部切武API');
          return;
        }

        setStatus('武器 ' + slot);

        const now = Date.now();
        if (slot !== lastKnownSlot || nextSwapAt === 0) {
          lastKnownSlot = slot;
          nextSwapAt = now + (slot === 'I' ? cfg.mainToBuffMs : cfg.buffToMainMs);
          return;
        }

        if (now >= nextSwapAt) {
          const ok = swapWeaponInternal(cur);
          nextSwapAt = 0;
          if (!ok) {
            noApiWarned = true;
            cfg.enabled = false;
            saveCfg();
            syncBtn();
            setStatus('無內部切武API');
          }
        }
      } catch (e) {
        console.error('[雙延遲切武]', e);
      }
    }, 50);
  } catch (err) {
    alert('雙延遲切武錯誤: ' + (err && err.message ? err.message : err));
  }
})();
