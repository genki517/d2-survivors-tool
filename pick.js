void (function D2MOD_ENDPULL_V5() {
  if (window.__D2MOD_ENDPULL_V5_LOADED) return;
  window.__D2MOD_ENDPULL_V5_LOADED = true;

  const AUTO_KEY = 'd2ed:endPull';
  const POS_KEY = 'd2ed:吞天Pos';

  const host = window.__D2ED || null;
  const hasHostMod = !!(host && host.mod);

  const makeEl = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };

  const hEl = (typeof host?.el === 'function') ? host.el : makeEl;
  const hRender = (typeof host?.render === 'function') ? host.render : null;
  const hToast = (typeof host?.toast === 'function') ? host.toast : null;
  const hInRun = (typeof host?.inRun === 'function') ? host.inRun : null;

  const state = {
    world: null,
    auto: true
  };

  try {
    state.auto = localStorage.getItem(AUTO_KEY) !== '0';
  } catch (_) {}

  if (!hasHostMod) {
    const rawGet = WeakMap.prototype.get;
    WeakMap.prototype.get = function (key) {
      const v = rawGet.call(this, key);
      if (key && typeof key === 'object' && Array.isArray(key.pickups) && key.player) {
        state.world = key;
      }
      return v;
    };
  }

  function getWorld() {
    return state.world || host?.world || window.__foundWorld || null;
  }

  function inRun() {
    if (hInRun) return hInRun();
    const w = getWorld();
    if (w?.player) return !document.body.classList.contains('no-run');
    return !document.body.classList.contains('no-run');
  }

  function pullItemsAndChests() {
    const w = getWorld();
    if (!w?.pickups || !w?.player) return { items: 0, chests: 0, total: 0 };

    let items = 0;
    let chests = 0;
    for (const p of w.pickups) {
      if (!p || p.dead) continue;
      if (p.kind === 'item') {
        p.x = w.player.x + (Math.random() - 0.5) * 16;
        p.y = w.player.y + (Math.random() - 0.5) * 16;
        items++;
      } else if (p.kind === 'chest') {
        p.x = w.player.x + (Math.random() - 0.5) * 20;
        p.y = w.player.y + (Math.random() - 0.5) * 20;
        chests++;
      }
    }
    return { items, chests, total: items + chests };
  }

  function notify(msg) {
    if (hToast) hToast(msg);
    else console.log('[吞天 V5]', msg);
  }

  let renderStandalone = null;
  let setTempText = null;

  function refreshUI() {
    if (hasHostMod && hRender) hRender();
    if (!hasHostMod && typeof renderStandalone === 'function') renderStandalone();
  }

  function setAuto(nextVal, { alertOnFail = false } = {}) {
    state.auto = !!nextVal;
    try {
      localStorage.setItem(AUTO_KEY, state.auto ? '1' : '0');
    } catch (e) {
      if (alertOnFail) {
        alert('無法儲存設定：' + e);
        return false;
      }
    }
    refreshUI();
    return true;
  }

  setInterval(() => {
    if (!inRun() || !state.auto) return;
    pullItemsAndChests();
  }, 1000);

  function renderHostSection() {
    const on = state.auto;
    const toggle = () => {
      const next = !on;
      if (!setAuto(next, { alertOnFail: true })) return;
      notify(state.auto ? '自動吞天已開啟' : '自動吞天已關閉');
    };
    const triggerPull = () => {
      const res = pullItemsAndChests();
      notify(res.total ? `已吞天 ${res.items} 物 / ${res.chests} 箱` : '目前沒有可吞天的道具或寶箱');
    };

    return hEl('section', { class: 'd2ed-sec' },
      hEl('h3', {}, '吞天（自動吸物與寶箱）'),
      hEl('p', { class: 'd2ed-note' }, '開啟後每秒自動把地上裝備與未開啟寶箱拉到腳邊，也可隨時手動立即吞天。'),
      hEl('div', { class: 'd2ed-row', style: 'align-items: center; flex-wrap: wrap' },
        hEl('button', { type: 'button', class: on ? '' : 'd2ed-main', onclick: toggle }, on ? '關閉自動吞天' : '開啟自動吞天'),
        hEl('button', { type: 'button', onclick: triggerPull }, '立即吞天'),
        hEl('span', { class: 'd2ed-note', style: 'align-self: center' }, `自動：${on ? '開' : '關'}`)
      )
    );
  }

  if (hasHostMod) {
    host.mod.registerSection(renderHostSection);
  } else {
    const btn = document.createElement('button');
    btn.id = 'd2-pull-test-btn';
    btn.type = 'button';
    btn.style.cssText = [
      'position:fixed', 'top:12px', 'right:132px', 'left:auto', 'z-index:2147483646',
      'height:24px', 'padding:0 8px',
      'background:linear-gradient(180deg,#3a2e1c,#1a140c)',
      'border:1px solid #8f743e', 'border-radius:4px',
      'color:#e8dcc0', 'text-shadow:1px 1px 0 #000,-1px 0 #000,0 -1px #000',
      'box-shadow:0 3px 8px rgba(0,0,0,.55)',
      'cursor:grab', 'font:bold 10px "Microsoft JhengHei UI",sans-serif',
      'letter-spacing:0.5px', 'white-space:nowrap',
      'touch-action:none', 'user-select:none', '-webkit-user-select:none'
    ].join(';');

    let tempMsg = '';
    let tempTimer = null;

    function applySavedPos() {
      try {
        const raw = localStorage.getItem(POS_KEY);
        if (!raw) return;
        const pos = JSON.parse(raw);
        if (typeof pos?.left === 'number' && typeof pos?.top === 'number') {
          const maxLeft = Math.max(0, window.innerWidth - btn.offsetWidth);
          const maxTop = Math.max(0, window.innerHeight - btn.offsetHeight);
          btn.style.left = `${Math.min(maxLeft, Math.max(0, pos.left))}px`;
          btn.style.top = `${Math.min(maxTop, Math.max(0, pos.top))}px`;
          btn.style.right = 'auto';
        }
      } catch (_) {}
    }

    function savePos() {
      const rect = btn.getBoundingClientRect();
      try {
        localStorage.setItem(POS_KEY, JSON.stringify({ left: rect.left, top: rect.top }));
      } catch (_) {}
    }

    renderStandalone = () => {
      btn.textContent = tempMsg || `吞天 (自動:${state.auto ? '開' : '關'})`;
      applySavedPos();
    };

    setTempText = (msg, ms = 1000) => {
      tempMsg = msg;
      clearTimeout(tempTimer);
      renderStandalone();
      tempTimer = setTimeout(() => {
        tempMsg = '';
        renderStandalone();
      }, ms);
    };

    renderStandalone();
    requestAnimationFrame(applySavedPos);
    window.addEventListener('resize', applySavedPos);

    let dragState = null;
    let suppressClick = false;

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = btn.getBoundingClientRect();
      btn.style.left = `${rect.left}px`;
      btn.style.top = `${rect.top}px`;
      btn.style.right = 'auto';
      btn.style.cursor = 'grabbing';
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originLeft: rect.left,
        originTop: rect.top,
        moved: false
      };
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    }, true);

    btn.addEventListener('pointermove', (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) > 4) {
        dragState.moved = true;
      }
      if (dragState.moved) {
        const maxLeft = Math.max(0, window.innerWidth - btn.offsetWidth);
        const maxTop = Math.max(0, window.innerHeight - btn.offsetHeight);
        const nextLeft = Math.min(maxLeft, Math.max(0, dragState.originLeft + dx));
        const nextTop = Math.min(maxTop, Math.max(0, dragState.originTop + dy));
        btn.style.left = `${nextLeft}px`;
        btn.style.top = `${nextTop}px`;
      }
    }, true);

    const finishDrag = (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      btn.style.cursor = 'grab';
      if (dragState.moved) {
        suppressClick = true;
        savePos();
        setTimeout(() => { suppressClick = false; }, 60);
      }
      try { btn.releasePointerCapture(e.pointerId); } catch (_) {}
      dragState = null;
    };

    btn.addEventListener('pointerup', finishDrag, true);
    btn.addEventListener('pointercancel', finishDrag, true);

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (suppressClick) return;
      const { items, chests, total } = pullItemsAndChests();
      setTempText(total ? `吞天 ${items}物/${chests}箱` : '吞天 (無)', 1000);
    });

    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (suppressClick) return;
      setAuto(!state.auto);
    });

    for (const type of ['mousedown', 'mouseup', 'touchstart', 'touchend']) {
      window.addEventListener(type, (e) => {
        if (e.target === btn) e.stopImmediatePropagation();
      }, true);
    }

    document.body.appendChild(btn);
  }

  window.__D2MOD_ENDPULL_V5 = { pull: pullItemsAndChests, setAuto, state };
})();
