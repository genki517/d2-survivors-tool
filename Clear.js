(() => {
  const g = window.__g || window;
  const sv = g?.save;
  if (!sv) return console.log('找不到 save');

  console.log('=== save.pandemonium ===', sv.pandemonium);
  console.log('=== save 最外層 keys ===', Object.keys(sv));

  const hits = [];
  const walk = (obj, path = 'save', depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 4) return;
    for (const [k, v] of Object.entries(obj)) {
      const p = `${path}.${k}`;
      const kl = String(k).toLowerCase();
      if (/organ|horn|eye|brain|diablo|baal|mephisto|uber|torch|key|pk|mat|item|misc|器官|角|眼|腦/.test(kl)) {
        hits.push({ path: p, type: Array.isArray(v) ? `Array(${v.length})` : typeof v, sample: v });
      }
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        walk(v, p, depth + 1);
      } else if (Array.isArray(v) && v.length > 0 && v.length <= 30) {
        v.forEach((item, idx) => {
          if (item && typeof item === 'object') {
            const s = JSON.stringify(item).slice(0, 120);
            if (/organ|horn|eye|brain|器官|角|眼|腦/i.test(s)) {
              hits.push({ path: `${p}[${idx}]`, type: 'item', sample: item });
            }
          }
        });
      }
    }
  };

  walk(sv);
  console.log('=== 可疑欄位比對 ===', hits);
})();
