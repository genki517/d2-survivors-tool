(() => {
  const W = window, D = document;
  D.getElementById('kc-test-wrap')?.remove();

  const skip = new Set([
    'window','document','self','top','parent','frames','location','navigator',
    'localStorage','sessionStorage','indexedDB','caches','crypto','performance',
    'history','screen','console','styleMedia','visualViewport','speechSynthesis','cookieStore'
  ]);

  const findGame = (o, d = 0, seen = new Set()) => {
    if (!o || typeof o !== 'object' || d > 5 || seen.has(o)) return null;
    try {
      if ((o.window === o && d > 0) || typeof o.nodeType === 'number') return null;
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

  const getG = () => {
    if (W.__g && typeof W.__g.redPortals === 'function' && W.__g.world) return W.__g;
    const f = findGame(W);
    if (f) W.__g = f;
    return f;
  };

  const KEY_FIELDS = ['pk1', 'pk2', 'pk3'];
  const ORGAN_FIELDS = ['mbr', 'dhn', 'bey'];

  const countFields = (pd, fields) => {
    if (!pd || typeof pd !== 'object') return { total: 0, detail: {} };
    const detail = {};
    let total = 0;
    fields.forEach(k => {
      const v = pd[k];
      const n = Array.isArray(v) ? v.length : (typeof v === 'number' ? v : 0);
      detail[k] = n;
      total += n;
    });
    return { total, detail };
  };

  const clearFields = (pd, fields) => {
    if (!pd || typeof pd !== 'object') return 0;
    let cleared = 0;
    fields.forEach(k => {
      const v = pd[k];
      if (Array.isArray(v)) {
        cleared += v.length;
        v.length = 0;
      } else if (typeof v === 'number') {
        cleared += v;
        pd[k] = 0;
      }
    });
    return cleared;
  };

  const tryPersistSave = (cur) => {
    try {
      if (typeof cur?.saveGame === 'function') cur.saveGame();
      else if (typeof cur?.persist === 'function') cur.persist();
    } catch (e) {}
  };

  const wrap = D.createElement('div');
  wrap.id = 'kc-test-wrap';
  wrap.style.cssText = 'position:fixed;top:80px;right:16px;z-index:2147483647;background:#16161c;color:#f2e9d8;border:1px solid #8c6d3f;border-radius:8px;padding:10px 12px;width:300px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.75);';
  wrap.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;font-weight:bold;color:#ffd700;margin-bottom:6px;">
      <span>鑰匙 / 器官清除測試</span>
      <span id="kc-close" style="cursor:pointer;color:#aaa;padding:0 4px;">✕</span>
    </div>
    <div id="kc-info" style="font-family:monospace;font-size:12px;background:#101014;border:1px solid #2e281d;border-radius:5px;padding:7px;margin-bottom:8px;white-space:pre-line;">讀取中...</div>
    <div style="display:flex;gap:6px;margin-bottom:6px;">
      <button id="kc-clr-keys" style="flex:1;padding:7px;background:#7a291a;color:#fff;border:1px solid #c94a30;border-radius:5px;cursor:pointer;font-weight:bold;">一鍵清鑰匙</button>
      <button id="kc-clr-organs" style="flex:1;padding:7px;background:#5e2354;color:#fff;border:1px solid #b84aa4;border-radius:5px;cursor:pointer;font-weight:bold;">一鍵清器官</button>
    </div>
    <button id="kc-refresh" style="width:100%;padding:5px;background:#26231d;color:#e5b869;border:1px solid #6e5a35;border-radius:5px;cursor:pointer;font-size:12px;">重新掃描狀態</button>
    <div id="kc-msg" style="margin-top:6px;font-size:12px;color:#7fd8be;min-height:16px;"></div>
  `;
  D.body.appendChild(wrap);

  const infoEl = D.getElementById('kc-info');
  const msgEl = D.getElementById('kc-msg');

  const refreshUI = () => {
    const cur = getG();
    const pd = cur?.save?.pandemonium;
    if (!pd) {
      infoEl.textContent = '找不到 save.pandemonium';
      return;
    }
    const kStat = countFields(pd, KEY_FIELDS);
    const oStat = countFields(pd, ORGAN_FIELDS);
    infoEl.textContent =
      `鑰匙總計: ${kStat.total} (pk1:${kStat.detail.pk1} / pk2:${kStat.detail.pk2} / pk3:${kStat.detail.pk3})\n` +
      `器官總計: ${oStat.total} (mbr:${oStat.detail.mbr} / dhn:${oStat.detail.dhn} / bey:${oStat.detail.bey})`;
  };

  D.getElementById('kc-clr-keys').onclick = () => {
    const cur = getG();
    const pd = cur?.save?.pandemonium;
    if (!pd) return;
    const n = clearFields(pd, KEY_FIELDS);
    tryPersistSave(cur);
    refreshUI();
    msgEl.style.color = '#7fd8be';
    msgEl.textContent = `已清除鑰匙 (${n} 筆)`;
  };

  D.getElementById('kc-clr-organs').onclick = () => {
    const cur = getG();
    const pd = cur?.save?.pandemonium;
    if (!pd) return;
    const n = clearFields(pd, ORGAN_FIELDS);
    tryPersistSave(cur);
    refreshUI();
    msgEl.style.color = '#7fd8be';
    msgEl.textContent = `已清除器官 (${n} 筆)`;
  };

  D.getElementById('kc-refresh').onclick = () => {
    refreshUI();
    msgEl.style.color = '#9fd3ff';
    msgEl.textContent = '已重新掃描';
  };

  D.getElementById('kc-close').onclick = () => wrap.remove();
  refreshUI();
})();
