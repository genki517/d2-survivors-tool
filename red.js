window.TowerHelperV0 = (function () {
    const config = {
        intervalMs: 1500,
        moveWaitMs: 2500,
        cooldownMs: 3000,
        showMarker: true
    };

    let timer = null;
    let busy = false;
    let lastPortalUid = null;
    let uiRefs = null;

    function setStatus(text) {
        if (uiRefs && uiRefs.statusEl) {
            uiRefs.statusEl.textContent = text;
        }
        console.log("[V0爬塔助手]", text);
    }

    function refreshRunningState() {
        if (!uiRefs) return;
        const running = Boolean(timer);
        uiRefs.toggleBtn.textContent = running ? "停止巡檢" : "啟動巡檢";
        uiRefs.toggleBtn.style.background = running ? "#b91c1c" : "#15803d";
        uiRefs.stateBadge.textContent = running ? "運行中" : "已停止";
        uiRefs.stateBadge.style.color = running ? "#4ade80" : "#fca5a5";
    }

    function getMainCanvas() {
        const canvases = [...document.querySelectorAll('canvas')].filter(c => {
            const r = c.getBoundingClientRect();
            return r.width > 100 && r.height > 100;
        });
        return canvases[canvases.length - 1] || document.querySelector('canvas');
    }

    function findRedPortal() {
        const g = window.d2Game;
        const list = (g && g.world && g.world.missiles) || [];
        return list.find(m => m && m.dead === false && m.duration === Infinity && m.cue === true)
            || list.find(m => m && m.dead === false && m.duration === Infinity)
            || null;
    }

    function findPlayer() {
        const g = window.d2Game;
        if (!g) return null;
        const w = g.world || g;
        return w.player || g.player || w.hero ||
            (Array.isArray(w.entities) ? w.entities.find(e => e && (e.isPlayer || e.type === 'player')) : null) ||
            null;
    }

    function teleportToPortal(portal) {
        const player = findPlayer();
        if (!player || !portal) return false;

        let moved = false;
        if (typeof portal.x === 'number' && typeof player.x === 'number') {
            player.x = portal.x;
            moved = true;
        }
        if (typeof portal.y === 'number' && typeof player.y === 'number') {
            player.y = portal.y;
            moved = true;
        }
        if (player.sprite && portal.sprite && typeof player.sprite.x === 'number' && typeof portal.sprite.x === 'number') {
            player.sprite.x = portal.sprite.x;
            player.sprite.y = portal.sprite.y;
            moved = true;
        }
        return moved;
    }

    function sendKeyR(canvas) {
        canvas?.focus?.();
        const rProps = {
            bubbles: true,
            cancelable: true,
            key: 'r',
            code: 'KeyR',
            keyCode: 82,
            which: 82
        };
        [canvas, document.activeElement, document, window].filter(Boolean).forEach(el => {
            try {
                el.dispatchEvent(new KeyboardEvent('keydown', rProps));
                el.dispatchEvent(new KeyboardEvent('keypress', { ...rProps, charCode: 82 }));
                el.dispatchEvent(new KeyboardEvent('keyup', rProps));
            } catch (_) {}
        });
    }

    function showMarker(sx, sy) {
        if (!config.showMarker) return;
        document.getElementById('tower-v0-marker')?.remove();
        const box = document.createElement('div');
        box.id = 'tower-v0-marker';
        box.style.cssText = `
            position: fixed; left: ${sx - 20}px; top: ${sy - 20}px;
            width: 40px; height: 40px; border: 4px solid #00ff00;
            background: rgba(0, 255, 0, 0.18); border-radius: 50%;
            pointer-events: none; z-index: 2147483647;
        `;
        document.documentElement.appendChild(box);
        setTimeout(() => box.remove(), 2200);
    }

    function runCycle() {
        if (busy) return;

        const portal = findRedPortal();
        if (!portal) {
            lastPortalUid = null;
            return;
        }

        const uid = portal.sprite?.uid || `${Math.round(portal.x)}_${Math.round(portal.y)}`;
        if (uid === lastPortalUid) return;

        busy = true;
        lastPortalUid = uid;

        const mainCanvas = getMainCanvas();
        const rect = mainCanvas
            ? mainCanvas.getBoundingClientRect()
            : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };

        let sx = 314, sy = 364;
        if (portal.sprite && portal.sprite.getGlobalPosition) {
            const gp = portal.sprite.getGlobalPosition();
            sx = Math.round(rect.left + gp.x);
            sy = Math.round(rect.top + gp.y);
        }

        showMarker(sx, sy);
        const moved = teleportToPortal(portal);
        setStatus(
            moved
                ? `已瞬移至紅門 (${Math.round(portal.x)}, ${Math.round(portal.y)})，${config.moveWaitMs}ms 後按 R`
                : `未找到角色座標，${config.moveWaitMs}ms 後直接按 R`
        );

        setTimeout(() => {
            sendKeyR(mainCanvas);
            setStatus("已送出 R 鍵，冷卻中");
            setTimeout(() => {
                busy = false;
                if (timer) setStatus("等待紅門出現...");
            }, config.cooldownMs);
        }, config.moveWaitMs);
    }

    function createWindow() {
        document.getElementById('tower-v0-panel')?.remove();

        const panel = document.createElement('div');
        panel.id = 'tower-v0-panel';
        panel.style.cssText = `
            position: fixed; top: 80px; right: 20px; width: 228px;
            background: rgba(17, 24, 39, 0.94); color: #f3f4f6;
            border: 1px solid #4b5563; border-radius: 8px;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
            font-family: "Microsoft JhengHei", sans-serif; font-size: 12px;
            z-index: 2147483646; user-select: none;
        `;

        panel.innerHTML = `
            <div id="tower-v0-header" style="
                display: flex; align-items: center; justify-content: space-between;
                padding: 8px 10px; background: #1f2937; border-bottom: 1px solid #374151;
                border-radius: 8px 8px 0 0; cursor: move; font-weight: bold;
            ">
                <span>V0 爬塔助手</span>
                <span id="tower-v0-badge" style="color: #4ade80;">運行中</span>
            </div>
            <div style="padding: 10px; display: flex; flex-direction: column; gap: 8px;">
                <div style="display: flex; gap: 6px;">
                    <button id="tower-v0-toggle" style="
                        flex: 1; padding: 6px 8px; border: none; border-radius: 5px;
                        color: #fff; font-weight: bold; cursor: pointer; background: #15803d;
                    ">停止巡檢</button>
                    <button id="tower-v0-once" style="
                        padding: 6px 8px; border: 1px solid #4b5563; border-radius: 5px;
                        background: #374151; color: #f9fafb; cursor: pointer;
                    ">單次</button>
                </div>
                <label style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                    <span>等待按 R (ms)</span>
                    <input id="tower-v0-wait" type="number" step="100" min="200" value="${config.moveWaitMs}" style="
                        width: 78px; padding: 3px 6px; border-radius: 4px; border: 1px solid #4b5563;
                        background: #111827; color: #fff; text-align: right;
                    ">
                </label>
                <label style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
                    <input id="tower-v0-marker-chk" type="checkbox" ${config.showMarker ? "checked" : ""}>
                    <span>顯示紅門綠色標記圈</span>
                </label>
                <div id="tower-v0-status" style="
                    padding: 6px 8px; border-radius: 5px; background: #0f172a;
                    color: #93c5fd; word-break: break-all; line-height: 1.4;
                ">等待紅門出現...</div>
            </div>
        `;

        document.documentElement.appendChild(panel);

        const header = panel.querySelector('#tower-v0-header');
        const toggleBtn = panel.querySelector('#tower-v0-toggle');
        const onceBtn = panel.querySelector('#tower-v0-once');
        const waitInput = panel.querySelector('#tower-v0-wait');
        const markerChk = panel.querySelector('#tower-v0-marker-chk');
        const stateBadge = panel.querySelector('#tower-v0-badge');
        const statusEl = panel.querySelector('#tower-v0-status');

        uiRefs = { toggleBtn, stateBadge, statusEl };

        let dragging = false, offsetX = 0, offsetY = 0;
        header.addEventListener('mousedown', (e) => {
            dragging = true;
            const r = panel.getBoundingClientRect();
            offsetX = e.clientX - r.left;
            offsetY = e.clientY - r.top;
        });
        window.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            panel.style.left = `${Math.max(0, e.clientX - offsetX)}px`;
            panel.style.top = `${Math.max(0, e.clientY - offsetY)}px`;
            panel.style.right = 'auto';
        });
        window.addEventListener('mouseup', () => { dragging = false; });

        toggleBtn.addEventListener('click', () => {
            if (timer) {
                window.TowerHelperV0.stop();
            } else {
                window.TowerHelperV0.start();
            }
        });

        onceBtn.addEventListener('click', () => {
            window.TowerHelperV0.stepOnce();
        });

        waitInput.addEventListener('change', () => {
            const val = parseInt(waitInput.value, 10);
            if (!Number.isNaN(val) && val >= 200) {
                config.moveWaitMs = val;
                setStatus(`等待按 R 已改為 ${val}ms`);
            }
        });

        markerChk.addEventListener('change', () => {
            config.showMarker = markerChk.checked;
            if (!config.showMarker) {
                document.getElementById('tower-v0-marker')?.remove();
            }
        });
    }

    const api = {
        config,
        start(intervalMs) {
            if (typeof intervalMs === 'number') config.intervalMs = intervalMs;
            if (timer) clearInterval(timer);
            busy = false;
            timer = setInterval(runCycle, config.intervalMs);
            refreshRunningState();
            setStatus("已啟動，等待紅門出現...");
        },
        stop() {
            if (timer) clearInterval(timer);
            timer = null;
            busy = false;
            refreshRunningState();
            setStatus("已停止巡檢");
        },
        stepOnce() {
            busy = false;
            lastPortalUid = null;
            setStatus("執行單次瞬移紅門並重玩...");
            runCycle();
        }
    };

    createWindow();
    api.start();
    return api;
})();
