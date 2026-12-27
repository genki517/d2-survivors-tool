(() => {
  try {
    const W = window, D = document;
    const PANEL_ID = 'd2-bo-swap-wrap';
    const CFG_KEY = 'd2_bo_swap_simple_v1';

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

    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (e) {}

    const normDelay = v => Math.max(100, Math.min(60000, Math.round(Number(v) || 1000)));

    const cfg = {
      enabled: Boolean(saved?.enabled),
      delayMs: normDelay(saved?.delayMs ?? 1000),
      left: typeof saved?.left === 'number' ? saved.left : 16,
      top: typeof saved?.top === 'number' ? saved.top : 16
    };

    const saveCfg = () => {
      try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
    };

    const sendKeyW = () => {
      const canvas = D.querySelector('canvas') || D.body;
      try { canvas?.focus?.(); } catch (e) {}
      const ev = { key: 'w', code: 'KeyW', keyCode: 87, which: 87, bubbles: true, cancelable: true };
      [D, W, canvas].forEach(t => {
        if (!t || !t.dispatchEvent) return;
        try { t.dispatchEvent(new KeyboardEvent('keydown', ev)); } catch (e) {}
        try { t.dispatchEvent(new KeyboardEvent('keyup', ev)); } catch (e) {}
      });
    };

    const wrap = D.createElement('div');
    wrap.id = PANEL_ID;
    wrap.style.cssText =
      'position:fixed;left:' + cfg.left + 'px;top:' + cfg.top + 'px;z-index:2147483647;' +
      'background:rgba(16,16,20,0.94);color:#f2e9d8;border:1px solid #8c6d3f;border-radius:8px;' +
      'padding:8px 10px;width:215px;box-sizing:border-box;font:12.5px/1.4 system-ui,-apple-system,sans-serif;' +
      'box-shadow:0 4px 16px rgba(0,0,0,0.75);user-select:none;-webkit-user-select:none;';

    ['mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'pointerdown', 'pointerup', 'wheel'].forEach(ev => {
      wrap.addEventListener(ev, e => e.stopPropagation(), false);
    });

    wrap.innerHTML =
      '<div id="d2-bo-drag" style="display:flex;justify-content:space-between;align-items:center;cursor:move;font-weight:bold;color:#fde68a;border-bottom:1px solid #3a3020;padding-bottom:4px;margin-bottom:6px;">' +
      '<span>:: 定時切武 (W)</span>' +
      '<span id="d2-bo-close" data-nodrag="1" style="cursor:pointer;color:#ccc;padding:0 5px;border:1px solid #555;border-radius:4px;font-size:11px;">×</span></div>' +
      '<div id="d2-bo-status" style="font-size:11.5px;color:#7fd8be;margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">待命中</div>' +
      '<div style="display:flex;align-items:center;gap:5px;margin-bottom:6px;">' +
      '<span style="font-size:11.5px;color:#ddd;white-space:nowrap;">延遲(ms)</span>' +
      '<input id="d2-bo-delay" type="number" min="100" max="60000" step="100" value="' + cfg.delayMs + '" style="flex:1;min-width:0;background:#222;color:#fff;border:1px solid #666;border-radius:4px;padding:3px 6px;font-size:12px;"></div>' +
      '<div style="display:flex;gap:5px;">' +
      '<button id="d2-bo-toggle" style="flex:1.2;padding:6px 4px;border-radius:5px;border:1px solid #c94a30;background:#8c2d19;color:#fff;font-weight:bold;cursor:pointer;font-size:12px;">開啟切換</button>' +
      '<button id="d2-bo-test" style="flex:1;padding:6px 4px;border-radius:5px;border:1px solid #6e5a35;background:#26221b;color:#ffd700;cursor:pointer;font-size:12px;">按一次W</button></div>';

    const mount = D.fullscreenElement || D.body || D.documentElement;
    mount.appendChild(wrap);

    const statusEl = D.getElementById('d2-bo-status');
    const delayInp = D.getElementById('d2-bo-delay');
    const toggleBtn = D.getElementById('d2-bo-toggle');
    const testBtn = D.getElementById('d2-bo-test');

    const setStatus = t => {
      if (!statusEl) return;
      statusEl.textContent = t;
      statusEl.title = t;
    };

    const syncBtn = () => {
      toggleBtn.textContent = cfg.enabled ? '運行中 (點關)' : '開啟切換';
      toggleBtn.style.background = cfg.enabled ? '#2e6b3e' : '#8c2d19';
      toggleBtn.style.borderColor = cfg.enabled ? '#47a360' : '#c94a30';
    };
    syncBtn();

    let timer = null;
    let count = 0;

    const restartTimer = () => {
      if (timer) { clearInterval(timer); timer = null; }
      if (W.__d2BoSwapTimer) { clearInterval(W.__d2BoSwapTimer); W.__d2BoSwapTimer = null; }
      timer = setInterval(() => {
        try {
          if (!cfg.enabled) return;
          if (W.__D2_PVP?.active) { setStatus('1v1 競技場中，已暫停'); return; }
          const cur = G();
          const isPlaying = Boolean(cur && cur.state === 'playing' && !cur.runOver && !cur.paused && !cur.world?.paused);
          if (!isPlaying) {
            setStatus('非 playing，待機中');
            return;
          }
          sendKeyW();
          count++;
          setStatus('切換中 #' + count + ' (' + cfg.delayMs + 'ms)');
        } catch (e) {
          console.error('[定時切武]', e);
        }
      }, cfg.delayMs);
      W.__d2BoSwapTimer = timer;
    };

    const applyDelay = () => {
      cfg.delayMs = normDelay(delayInp.value);
      delayInp.value = String(cfg.delayMs);
      saveCfg();
      restartTimer();
    };

    delayInp.onchange = applyDelay;
    delayInp.onblur = applyDelay;

    toggleBtn.onclick = () => {
      cfg.enabled = !cfg.enabled;
      saveCfg();
      syncBtn();
      setStatus(cfg.enabled ? '已開啟，等待 playing...' : '已關閉');
    };

    testBtn.onclick = () => {
      sendKeyW();
      setStatus('已送出 W');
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

    restartTimer();
  } catch (err) {
    alert('定時切武錯誤: ' + (err && err.message ? err.message : err));
  }
})();
