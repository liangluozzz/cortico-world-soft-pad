// Built from src/{patches,world,index}.ts (cortico-world-soft-pad)

import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';

import { dirname, join } from 'node:path';

import { fileURLToPath } from 'node:url';

/**
 * 桌宠软垫（soft-pad）注释标记块补丁定义与引擎（v1.2.0）。
 *
 * 彻底重构为「独立透明软垫窗口 padWin + 独立悬浮侧栏窗口 barWin + 纯 Canvas 像素着色」：
 * - 零 CSS mask-image / mix-blend-mode，根除 Electron 透明窗口渲染成直角蓝方块的问题；
 * - 软垫窗口完全独立于大肥鱼单屏窗口，由主进程 cursorTimer 16ms 驱动，可从横屏直接丝滑拖到竖屏任意位置（支持负数坐标与 GetAsyncKeyState 防粘连）；
 * - 横屏与竖屏尺寸完全一致（固定 DIP 像素 widthPx / heightPx，跨 DPI 自动 1×1 重置）；
 * - Z-order 永远保持：barWin（悬浮侧栏，最前） > win（大肥鱼，站在软垫上方） > padWin（软垫，垫在脚下） > 其他桌面窗口；
 * - 大肥鱼窗口仅负责物理软着陆判定与阴影，触发 padhit 时通知 padWin 同步压扁回弹；
 * - 浏览器预览 tab（!host）也使用同一套 Canvas 渲染，支持拖动与悬浮侧栏。
 */

                                               
                                                      

                             
             
                    
                  
                  
                     
               
 

                                
               
                           
                       
 

const SOFT_PAD_ASSET_FILES = [
  'web/softpad.png',
  'web/pad-starry.png',
  'web/pad-strawberry.png',
  'web/pad-gingham.png',
  'web/pad-knit.png',
  'web/pad-cloud.png',
  'web/softpad-win.html',
  'web/softpad-win.js',
  'web/softpad-bar.html',
  'web/softpad-bar.js',
  'host/pad-preload.cjs',
]         ;

const PAD_SURFACE_FRAC = 0.34;

const FILE_PATCH_SPECS                           = [
  {
    path: 'web/pet.html',
    needsCooRestart: false,
    blocks: [
      {
        id: 'stage-div',
        style: 'html',
        mode: 'before',
        anchor: '<div class="figure-layer" id="figureLayer"></div>',
        body: [
          '<div class="soft-pad" id="softPad" aria-hidden="true" hidden><canvas id="softPadCv"></canvas></div>',
          '<div class="sp-bar" id="softPadBar" role="toolbar" aria-label="软垫快捷栏" hidden></div>',
          '  ',
        ].join('\n'),
      },
    ],
  },
  {
    path: 'web/pet.css',
    needsCooRestart: false,
    blocks: [
      {
        id: 'styles',
        style: 'css',
        mode: 'append',
        body: [
          '.figure-layer{z-index:1}',
          '.soft-pad{position:absolute;left:0;top:0;width:380px;height:114px;z-index:0;pointer-events:auto;',
          '  cursor:grab;touch-action:none;transform-origin:50% 82%;will-change:transform,opacity;',
          '  filter:drop-shadow(0 5px 8px rgba(0,0,0,.20))}',
          '.soft-pad canvas{display:block;width:100%;height:100%;pointer-events:none;transition:opacity .12s ease}',
          '.soft-pad.locked{cursor:default}',
          '.soft-pad.dragging{cursor:grabbing;filter:drop-shadow(0 9px 14px rgba(0,0,0,.28))}',
          '.soft-pad[hidden],.soft-pad.off{display:none}',
          '.soft-pad.press{animation:soft-pad-press .42s cubic-bezier(.22,.82,.26,1) both}',
          '@keyframes soft-pad-press{',
          '  0%{transform:translateY(0) scale(1,1)}',
          '  22%{transform:translateY(4px) scale(var(--pad-press-sx,1.08),var(--pad-press-sy,.68))}',
          '  56%{transform:translateY(-2px) scale(.97,1.06)}',
          '  78%{transform:translateY(1px) scale(1.01,.985)}',
          '  100%{transform:translateY(0) scale(1,1)}}',
          '.sp-bar{position:fixed;z-index:4;display:flex;flex-direction:column;gap:8px;width:196px;padding:10px 11px;',
          '  border-radius:14px;border:1.5px solid rgba(143,211,255,.36);',
          '  background:rgba(18,24,34,.92);color:#eaf0f8;',
          '  box-shadow:0 10px 24px rgba(0,0,0,.34);',
          '  font-size:11.5px;line-height:1.25;pointer-events:auto;touch-action:none;user-select:none}',
          '.sp-bar[hidden]{display:none}',
          '.sp-bar-top{display:flex;align-items:center;justify-content:space-between;gap:4px}',
          '.sp-bar-title{font-weight:700;font-size:12px;color:#f0f6ff}',
          '.sp-bar-icons{display:flex;align-items:center;gap:3px}',
          '.sp-ibtn{display:grid;place-items:center;width:25px;height:24px;padding:0;border-radius:8px;',
          '  border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#d6e1ee;cursor:pointer;font-size:12px;line-height:1}',
          '.sp-ibtn:hover{border-color:#7cc4ff;color:#7cc4ff}',
          '.sp-ibtn.on{border-color:#7cc4ff;color:#7cc4ff;background:rgba(124,196,255,.22)}',
          '.sp-ibtn.danger:hover{border-color:#ff6b72;color:#ff6b72}',
          '.sp-bar-row{display:flex;flex-direction:column;gap:4px}',
          '.sp-bar-lbl{display:flex;justify-content:space-between;font-size:10.5px;color:#9db0c6;font-variant-numeric:tabular-nums}',
          '.sp-bar-size{display:flex;align-items:center;gap:5px}',
          '.sp-bar-size input[type="range"],.sp-bar-row input[type="range"]{flex:1;min-width:0;height:4px;accent-color:#7cc4ff;cursor:pointer}',
          '.sp-step{width:22px;height:22px;padding:0;border-radius:7px;border:1px solid rgba(255,255,255,.14);',
          '  background:rgba(255,255,255,.06);color:#e9f1fb;cursor:pointer;font-size:13px;line-height:1}',
          '.sp-step:hover{border-color:#7cc4ff;color:#7cc4ff}',
          '.sp-bar-dots{display:flex;align-items:center;justify-content:space-between;gap:5px;padding-top:1px}',
          '.sp-dot{width:19px;height:19px;padding:0;border-radius:50%;border:2px solid rgba(255,255,255,.28);cursor:pointer}',
          '.sp-dot.on{border-color:#fff;box-shadow:0 0 0 2px #7cc4ff}',
          '.sp-bar-chips{display:flex;gap:4px}',
          '.sp-chip{flex:1;padding:3px 0;border-radius:6px;border:1px solid rgba(255,255,255,.12);',
          '  background:rgba(255,255,255,.04);color:#b7c8db;font-size:10px;cursor:pointer}',
          '.sp-chip.on,.sp-chip:hover{border-color:#7cc4ff;color:#fff;background:rgba(124,196,255,.20)}',
          '@media (prefers-reduced-motion:reduce){.soft-pad.press{animation:none}}',
        ].join('\n'),
      },
    ],
  },
  {
    path: 'web/pet-app.js',
    needsCooRestart: false,
    blocks: [
      {
        id: 'resize-hook',
        style: 'js',
        mode: 'before',
        anchors: [
          "  body?.set({ bounds: bounds() });\n  // another display's stage:",
          '  body?.set({ bounds: bounds() });\n  // a bubble is capped',
        ],
        body: '  softPad?.onStageResize();',
      },
      {
        id: 'swap-sync',
        style: 'js',
        mode: 'after',
        anchors: [
          '  next.set({ roam: prefs.roam, moveMode: prefs.moveMode, jumpHeight: prefs.jumpHeight, moveStyle: prefs.moveStyle, ...bodyState });',
          '  next.set({ roam: prefs.roam, theme: prefs.theme, ...bodyState });',
        ],
        body: '  if (softPad) next.set({ pad: softPad.localPad() });',
      },
      {
        id: 'prefs-sync',
        style: 'js',
        mode: 'after',
        anchor: "  if ('status' in p) setStatus(p.status);",
        body: "  if ('theme' in p) softPad?.syncTheme?.();",
      },
      {
        id: 'event-hook',
        style: 'js',
        mode: 'after',
        anchor: "  } else if (kind === 'done') {\n    // a word that ends on its own (a walk across the screen) lets the next one start at once\n    if (d.word === actWord) actUntil = T;\n  }",
        body: "  else if (kind === 'padhit') { softPad?.press(d?.impact); }",
      },
      {
        id: 'follow-hook',
        style: 'js',
        mode: 'after',
        anchor: 'body?.shift(to.dx, to.dy);',
        body: 'softPad?.shiftWindow(to.dx, to.dy);',
      },
      {
        id: 'controller',
        style: 'js',
        mode: 'append',
        body: [
          'const __SP_SURFACE_FRAC = 0.34;',
          'const __SP_COLORS = ["#8fd3ff", "#ffb3c6", "#8ce6c8", "#fff4e0", "#c8b6ff", "#ffd58a"];',
          'function __spIsNum(v) { return v !== null && v !== undefined && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v)); }',
          'function __spNum(v, d) { return __spIsNum(v) ? Number(v) : d; }',
          'function __spCalcSize(p, W, H, capToW) {',
          '  const baseW = __spIsNum(p.widthPx) && Number(p.widthPx) > 0 ? Number(p.widthPx) : Math.round(clamp(__spNum(p.w, 0.16), 0.04, 0.95) * W);',
          '  const pw = capToW ? Math.min(clamp(baseW, 80, 1200), Math.max(80, W - 16)) : clamp(baseW, 80, 1200);',
          '  const ph = __spIsNum(p.heightPx) && Number(p.heightPx) > 0',
          '    ? clamp(Number(p.heightPx), 24, 600)',
          '    : (__spIsNum(p.h) && Number(p.h) > 0 ? clamp(Number(p.h), 0.02, 0.6) * H : clamp(pw * 0.37, 28, 444));',
          '  return { w: pw, h: ph };',
          '}',
          'function __spParseHex(hex) {',
          '  let h = String(hex || "#8fd3ff").trim().replace("#", "");',
          '  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];',
          '  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [143, 211, 255];',
          '  const n = parseInt(h, 16);',
          '  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];',
          '}',
          'var softPad = {',
          '  state: null, el: null, cv: null, barEl: null, barRefs: null,',
          '  texSrc: "", texLoadedSrc: "", texData: null, texW: 0, texH: 0, tintedCv: null, tintKey: "",',
          '  pressTimer: 0, saveTimer: 0, savingUntil: 0, barUntil: 0,',
          '  winBounds: { x: Number(globalThis.screenX) || 0, y: Number(globalThis.screenY) || 0, w: innerWidth, h: innerHeight },',
          '  boundsSynced: false, drag: null, visibleHere: false, lastRect: null, lastPlaceSeq: -1,',
          '  initHost() {',
          '    if (!host) return;',
          '    if (host.onPadLocal) host.onPadLocal((st) => { this.state = st ? { ...st } : null; this.syncPhysics(); });',
          '    if (host.onPadPlaceRequest) host.onPadPlaceRequest(() => { void this.syncWinBounds().then(() => this.placeUnderCurrentPet()); });',
          '    void this.syncWinBounds().then(() => host.getPad?.()).then((st) => { if (st) { this.state = { ...st }; this.syncPhysics(); } }).catch(() => {});',
          '    setTimeout(() => this.syncTheme(), 400);',
          '  },',
          '  ensure() {',
          '    if (!this.el) this.el = document.getElementById("softPad");',
          '    if (!this.cv) this.cv = document.getElementById("softPadCv");',
          '    if (!this.barEl) { this.barEl = document.getElementById("softPadBar"); if (this.barEl && !this.barRefs && !host) this.buildBar(); }',
          '    return this.el;',
          '  },',
          '  loadTex(name) {',
          '    const safe = /^[a-zA-Z0-9._-]+\\.(png|webp|svg|jpg|jpeg)$/i.test(name) ? name : "softpad.png";',
          '    const url = `/web/${safe}`;',
          '    if (this.texSrc === url) return;',
          '    this.texSrc = url; this.texLoadedSrc = ""; this.texData = null; this.tintedCv = null; this.tintKey = "";',
          '    const im = new Image();',
          '    im.onload = () => {',
          '      if (this.texSrc !== url) return;',
          '      this.texW = im.naturalWidth || 768; this.texH = im.naturalHeight || 287;',
          '      try {',
          '        const off = document.createElement("canvas"); off.width = this.texW; off.height = this.texH;',
          '        const oc = off.getContext("2d"); oc.drawImage(im, 0, 0, this.texW, this.texH);',
          '        this.texData = oc.getImageData(0, 0, this.texW, this.texH).data;',
          '        this.texLoadedSrc = url;',
          '      } catch { this.texData = null; }',
          '      this.drawPreview();',
          '    };',
          '    im.src = url;',
          '  },',
          '  drawPreview() {',
          '    if (host || !this.cv || !this.visibleHere || !this.lastRect || !this.state) return;',
          '    const p = this.state, r = this.lastRect;',
          '    const dpr = window.devicePixelRatio || 1;',
          '    const pw = Math.max(20, Math.round(r.w * dpr)), ph = Math.max(10, Math.round(r.h * dpr));',
          '    if (this.cv.width !== pw || this.cv.height !== ph) { this.cv.width = pw; this.cv.height = ph; }',
          '    const ctx = this.cv.getContext("2d");',
          '    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pw, ph);',
          '    const [cr, cg, cb] = __spParseHex(p.color);',
          '    this.cv.style.opacity = String(__spIsNum(p.opacity) ? clamp(Number(p.opacity), 0.1, 1) : 0.92);',
          '    if (p.image === "none") {',
          '      const padX = pw * 0.03, padY = ph * 0.08, rw = pw - padX * 2, rh = ph - padY * 2, rad = Math.min(rw * 0.24, rh * 0.46);',
          '      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(padX, padY, rw, rh, rad); else ctx.rect(padX, padY, rw, rh);',
          '      const g = ctx.createLinearGradient(0, padY, 0, padY + rh);',
          '      g.addColorStop(0, `rgb(${Math.min(255, Math.round(cr + (255 - cr) * 0.34))},${Math.min(255, Math.round(cg + (255 - cg) * 0.34))},${Math.min(255, Math.round(cb + (255 - cb) * 0.34))})`);',
          '      g.addColorStop(0.58, `rgb(${cr},${cg},${cb})`);',
          '      g.addColorStop(1, `rgb(${Math.round(cr * 0.72)},${Math.round(cg * 0.72)},${Math.round(cb * 0.72)})`);',
          '      ctx.fillStyle = g; ctx.fill(); return;',
          '    }',
          '    this.loadTex(p.image || "softpad.png");',
          '    if (!this.texData || this.texLoadedSrc !== this.texSrc) return;',
          '    const isSkin = /(^|\\/)pad-[a-z0-9_-]+\\.(png|webp)$/i.test(this.texSrc);',
          '    const key = isSkin ? `${this.texSrc}|SKIN` : `${this.texSrc}|${cr},${cg},${cb}`;',
          '    if (!this.tintedCv || this.tintKey !== key) {',
          '      this.tintKey = key;',
          '      const off = document.createElement("canvas"); off.width = this.texW; off.height = this.texH;',
          '      const oc = off.getContext("2d"); const img = oc.createImageData(this.texW, this.texH); const dst = img.data;',
          '      const invW = 1 / this.texW, invH = 1 / this.texH;',
          '      if (isSkin) {',
          '        for (let y = 0; y < this.texH; y++) {',
          '          const vf = y * invH, sd1y = (vf - 0.913) / 0.068, sd1y2 = sd1y * sd1y, sd2y = (vf - 0.922) / 0.038, sd2y2 = sd2y * sd2y, row = y * this.texW * 4;',
          '          for (let x = 0; x < this.texW; x++) {',
          '            const i = row + x * 4, xf = x * invW, a = this.texData[i + 3];',
          '            let sa = 0; const sx1 = (xf - 0.5) / 0.44, d1 = sx1 * sx1 + sd1y2; if (d1 < 1) sa = (1 - d1) * (1 - d1) * 0.24;',
          '            const sx2 = (xf - 0.5) / 0.36, d2 = sx2 * sx2 + sd2y2; if (d2 < 1) sa = Math.min(0.42, sa + (1 - d2) * (1 - d2) * 0.26);',
          '            if (!a) { if (sa > 0.002) { dst[i] = 14; dst[i + 1] = 18; dst[i + 2] = 30; dst[i + 3] = Math.round(sa * 255); } continue; }',
          '            if (a === 255 || sa <= 0.002) { dst[i] = this.texData[i]; dst[i + 1] = this.texData[i + 1]; dst[i + 2] = this.texData[i + 2]; dst[i + 3] = a; }',
          '            else { const fa = a / 255, oa = fa + sa * (1 - fa); dst[i] = Math.round((this.texData[i] * fa + 14 * sa * (1 - fa)) / oa); dst[i + 1] = Math.round((this.texData[i + 1] * fa + 18 * sa * (1 - fa)) / oa); dst[i + 2] = Math.round((this.texData[i + 2] * fa + 30 * sa * (1 - fa)) / oa); dst[i + 3] = Math.round(oa * 255); }',
          '          }',
          '        }',
          '        oc.putImageData(img, 0, 0); this.tintedCv = off;',
          '      } else {',
          '      const sm = (e0, e1, v) => { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };',
          '      const iR = 36 + cr * 0.17, iG = 34 + cg * 0.16, iB = 46 + cb * 0.18;',
          '      const sR = Math.pow(cr / 255, 1.42) * 0.56 * 255, sG = Math.pow(cg / 255, 1.42) * 0.56 * 255, sB = Math.pow(cb / 255, 1.36) * 0.60 * 255;',
          '      const hR = cr + (255 - cr) * 0.34, hG = cg + (255 - cg) * 0.32, hB = cb + (255 - cb) * 0.28;',
          '      for (let y = 0; y < this.texH; y++) {',
          '        const vf = y * invH, ny = (vf - 0.28) / 0.34, ny2 = ny * ny, row = y * this.texW * 4;',
          '        const sd1y = (vf - 0.913) / 0.068, sd1y2 = sd1y * sd1y, sd2y = (vf - 0.922) / 0.038, sd2y2 = sd2y * sd2y;',
          '        const rim = vf > 0.72 ? sm(0.72, 0.93, vf) * 0.08 : 0;',
          '        for (let x = 0; x < this.texW; x++) {',
          '          const i = row + x * 4, xf = x * invW, a = this.texData[i + 3];',
          '          let sa = 0; const sx1 = (xf - 0.5) / 0.44, d1 = sx1 * sx1 + sd1y2; if (d1 < 1) sa = (1 - d1) * (1 - d1) * 0.24;',
          '          const sx2 = (xf - 0.5) / 0.36, d2 = sx2 * sx2 + sd2y2; if (d2 < 1) sa = Math.min(0.42, sa + (1 - d2) * (1 - d2) * 0.26);',
          '          if (!a) { if (sa > 0.002) { dst[i] = 14; dst[i + 1] = 18; dst[i + 2] = 30; dst[i + 3] = Math.round(sa * 255); } continue; }',
          '          const gray = this.texData[i] / 255, bT = sm(0.48, 0.91, gray), hT = sm(0.84, 1, gray), imx = sm(0.30, 0.62, gray);',
          '          const nx = (xf - 0.5) / 0.42, sh = Math.max(0, 1 - (nx * nx + ny2)) * 0.14 * bT;',
          '          let bR = sR + (cr - sR) * bT, bG = sG + (cg - sG) * bT, bB = sB + (cb - sB) * bT;',
          '          bR += (hR - bR) * hT * 0.72; bG += (hG - bG) * hT * 0.72; bB += (hB - bB) * hT * 0.72;',
          '          bR += (255 - bR) * sh; bG += (255 - bG) * sh; bB += (255 - bB) * sh;',
          '          let rr = iR + (bR - iR) * imx, gg = iG + (bG - iG) * imx, bb = iB + (bB - iB) * imx;',
          '          if (rim > 0) { const rm = rim * imx; rr *= 1 - rm; gg *= 1 - rm; bb *= 1 - rm * 0.7; }',
          '          if (a === 255 || sa <= 0.002) { dst[i] = Math.min(255, Math.max(0, Math.round(rr))); dst[i + 1] = Math.min(255, Math.max(0, Math.round(gg))); dst[i + 2] = Math.min(255, Math.max(0, Math.round(bb))); dst[i + 3] = a; }',
          '          else { const fa = a / 255, oa = fa + sa * (1 - fa); dst[i] = Math.round((rr * fa + 14 * sa * (1 - fa)) / oa); dst[i + 1] = Math.round((gg * fa + 18 * sa * (1 - fa)) / oa); dst[i + 2] = Math.round((bb * fa + 30 * sa * (1 - fa)) / oa); dst[i + 3] = Math.round(oa * 255); }',
          '        }',
          '      }',
          '      oc.putImageData(img, 0, 0); this.tintedCv = off;',
          '      }',
          '    }',
          '    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";',
          '    ctx.drawImage(this.tintedCv, 0, 0, pw, ph);',
          '  },',
          '  buildBar() {',
          '    const bar = this.barEl; if (!bar) return;',
          '    bar.innerHTML = "";',
          '    const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };',
          '    const top = mk("div", "sp-bar-top"); top.appendChild(mk("span", "sp-bar-title", "软垫"));',
          '    const icons = mk("div", "sp-bar-icons");',
          '    const bLock = mk("button", "sp-ibtn"); bLock.type = "button";',
          '    const bFloor = mk("button", "sp-ibtn", "⤓"); bFloor.type = "button";',
          '    const bPin = mk("button", "sp-ibtn", "📌"); bPin.type = "button";',
          '    const bHide = mk("button", "sp-ibtn danger", "✕"); bHide.type = "button";',
          '    icons.append(bLock, bFloor, bPin, bHide); top.appendChild(icons); bar.appendChild(top);',
          '    const sizeRow = mk("div", "sp-bar-row");',
          '    const sizeLbl = mk("div", "sp-bar-lbl"); sizeLbl.append(mk("span", "", "大小"), mk("span", "", "380px"));',
          '    const sizeCtl = mk("div", "sp-bar-size");',
          '    const bMinus = mk("button", "sp-step", "−"); bMinus.type = "button";',
          '    const rSize = document.createElement("input"); rSize.type = "range"; rSize.min = "120"; rSize.max = "800"; rSize.step = "10";',
          '    const bPlus = mk("button", "sp-step", "+"); bPlus.type = "button";',
          '    sizeCtl.append(bMinus, rSize, bPlus); sizeRow.append(sizeLbl, sizeCtl); bar.appendChild(sizeRow);',
          '    const opRow = mk("div", "sp-bar-row");',
          '    const opLbl = mk("div", "sp-bar-lbl"); opLbl.append(mk("span", "", "透明度"), mk("span", "", "92%"));',
          '    const rOp = document.createElement("input"); rOp.type = "range"; rOp.min = "0.1"; rOp.max = "1"; rOp.step = "0.02";',
          '    const chips = mk("div", "sp-bar-chips");',
          '    const chipBtns = [0.35, 0.7, 1].map((v) => { const c = mk("button", "sp-chip", Math.round(v * 100) + "%"); c.type = "button"; c.addEventListener("click", () => { if (!this.state) return; this.state.opacity = v; this.render(); this.saveSoon({ opacity: v }, 0); }); chips.appendChild(c); return { btn: c, val: v }; });',
          '    opRow.append(opLbl, rOp, chips); bar.appendChild(opRow);',
          '    const dots = mk("div", "sp-bar-dots");',
          '    const dotBtns = __SP_COLORS.map((hex) => { const d = mk("button", "sp-dot"); d.type = "button"; d.style.background = hex; d.addEventListener("click", () => { if (!this.state) return; this.state.color = hex; this.render(); this.saveSoon({ color: hex }, 0); }); dots.appendChild(d); return { btn: d, hex }; });',
          '    bar.appendChild(dots);',
          '    const setW = (px, imm) => { if (!this.state) return; const v = Math.round(clamp(px, 120, 800)); this.state.widthPx = v; this.state.heightPx = null; this.render(); this.saveSoon({ widthPx: v, heightPx: null }, imm ? 0 : 120); };',
          '    bMinus.addEventListener("click", () => setW((this.state?.widthPx ?? 380) - 20, true));',
          '    bPlus.addEventListener("click", () => setW((this.state?.widthPx ?? 380) + 20, true));',
          '    rSize.addEventListener("input", () => setW(Number(rSize.value), false));',
          '    rOp.addEventListener("input", () => { if (!this.state) return; const v = Math.round(clamp(Number(rOp.value), 0.1, 1) * 100) / 100; this.state.opacity = v; this.render(); this.saveSoon({ opacity: v }, 120); });',
          '    bLock.addEventListener("click", () => { if (!this.state) return; this.state.locked = !this.state.locked; this.render(); this.saveSoon({ locked: this.state.locked }, 0); });',
          '    bPin.addEventListener("click", () => { if (!this.state) return; this.state.pinBar = !this.state.pinBar; this.updateBar(); this.saveSoon({ pinBar: this.state.pinBar }, 0); });',
          '    bFloor.addEventListener("click", () => { if (!this.state) return; const b = bounds(); const sz = __spCalcSize(this.state, b.W, b.H, true); const ly = clamp(b.floorY - sz.h * 0.56, sz.h * __SP_SURFACE_FRAC, Math.max(0, b.floorY)); this.state.y = Math.round((ly / Math.max(1, b.H)) * 1000) / 1000; this.render(); this.saveSoon({ y: this.state.y }, 0); });',
          '    bHide.addEventListener("click", () => { if (!this.state) return; this.state.on = false; this.render(); this.saveSoon({ on: false }, 0); });',
          '    bar.addEventListener("pointerenter", () => { this.barUntil = performance.now() + 260; });',
          '    bar.addEventListener("pointerdown", (e) => { e.stopPropagation(); this.barUntil = performance.now() + 400; });',
          '    this.barRefs = { bLock, bPin, sizeVal: sizeLbl.lastChild, rSize, opVal: opLbl.lastChild, rOp, dotBtns, chipBtns };',
          '  },',
          '  syncWinBounds() {',
          '    if (!host?.getWindowBounds) { this.winBounds = { x: Number(globalThis.screenX) || 0, y: Number(globalThis.screenY) || 0, w: innerWidth, h: innerHeight }; this.boundsSynced = true; return Promise.resolve(this.winBounds); }',
          '    return host.getWindowBounds().then((b) => {',
          '      if (b && Number.isFinite(b.x) && Number.isFinite(b.y)) { this.winBounds = { x: b.x, y: b.y, w: b.width || innerWidth, h: b.height || innerHeight }; this.boundsSynced = true; this.syncPhysics(); }',
          '      return this.winBounds;',
          '    }).catch(() => this.winBounds);',
          '  },',
          '  shiftWindow(dx, dy) {',
          '    if (Number.isFinite(dx) && Number.isFinite(dy)) { this.winBounds = { x: this.winBounds.x - dx, y: this.winBounds.y - dy, w: innerWidth, h: innerHeight }; this.syncPhysics(); }',
          '    void this.syncWinBounds();',
          '  },',
          '  onStageResize() { void this.syncWinBounds(); if (host) this.syncPhysics(); else this.relayout(); },',
          '  saveSoon(patch, delayMs = 120) {',
          '    this.savingUntil = performance.now() + Math.max(700, delayMs + 500);',
          '    clearTimeout(this.saveTimer);',
          '    const send = () => { fetch("/api/soft-pad", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }).catch(() => {}); };',
          '    if (delayMs <= 0) send(); else this.saveTimer = setTimeout(send, delayMs);',
          '  },',
          '  set(p) {',
          '    if (this.drag || (!host && performance.now() < this.savingUntil)) return;',
          '    const incoming = p && typeof p === "object" ? { ...p } : null;',
          '    if (!incoming) { this.state = null; if (host) host.syncPad?.(null); this.render(); return; }',
          '    const seq = Number(incoming.placeAtPetSeq) || 0;',
          '    if (this.lastPlaceSeq < 0) { this.lastPlaceSeq = seq; }',
          '    else if (seq > this.lastPlaceSeq) {',
          '      this.lastPlaceSeq = seq; this.state = incoming;',
          '      void this.syncWinBounds().then(() => this.placeUnderCurrentPet()); return;',
          '    }',
          '    this.state = incoming;',
          '    if (typeof prefs !== "undefined" && (prefs.theme === "dark" || prefs.theme === "light")) this.state.theme = prefs.theme;',
          '    if (host) {',
          '      if (!this.boundsSynced) void this.syncWinBounds();',
          '      host.syncPad?.(this.state);',
          '      this.syncPhysics();',
          '      return;',
          '    }',
          '    this.render();',
          '  },',
          '  syncTheme() {',
          '    if (!host || typeof prefs === "undefined") return;',
          '    if (prefs.theme === "dark" || prefs.theme === "light") {',
          '      if (this.state) this.state.theme = prefs.theme;',
          '      host.syncPadTheme?.(prefs.theme);',
          '    }',
          '  },',
          '  placeUnderCurrentPet() {',
          '    if (!this.state) return;',
          '    const b = bounds(), l = at(), sz = __spCalcSize(this.state, b.W, b.H, !host);',
          '    const localX = clamp(l ? l.x : b.W * 0.5, sz.w / 2, Math.max(sz.w / 2, b.W - sz.w / 2));',
          '    const footY = l && typeof l.y === "number" ? l.y : (l?.box ? l.box.y + l.box.h : b.floorY);',
          '    const localY = clamp(footY - 6, sz.h * __SP_SURFACE_FRAC, Math.max(0, b.floorY));',
          '    const sx = Math.round(this.winBounds.x + localX), sy = Math.round(this.winBounds.y + localY);',
          '    this.state.on = true; this.state.screenX = sx; this.state.screenY = sy;',
          '    if (host) { host.placePadAt?.(sx, sy); this.syncPhysics(); return; }',
          '    this.state.x = Math.round((localX / Math.max(1, b.W)) * 1000) / 1000;',
          '    this.state.y = Math.round((localY / Math.max(1, b.H)) * 1000) / 1000;',
          '    this.render(); this.saveSoon({ on: true, screenX: sx, screenY: sy, x: this.state.x, y: this.state.y }, 0);',
          '  },',
          '  syncPhysics() {',
          '    // Desktop mode: hide in-page DOM (standalone padWin draws it!) and only feed physics when pad intersects this display',
          '    const el = this.ensure(); if (el) { el.hidden = true; el.classList.add("off"); } if (this.barEl) this.barEl.hidden = true;',
          '    const p = this.state; if (!p || !p.on) { this.visibleHere = false; this.lastRect = null; body?.set({ pad: null }); return; }',
          '    const b = bounds(), wb = this.winBounds, sz = __spCalcSize(p, b.W, b.H, false);',
          '    const gx = __spIsNum(p.screenX) ? Number(p.screenX) : wb.x + __spNum(p.x, 0.5) * b.W;',
          '    const gy = __spIsNum(p.screenY) ? Number(p.screenY) : wb.y + __spNum(p.y, 0.91) * b.H;',
          '    const lx = gx - wb.x, ly = gy - wb.y;',
          '    const hitsScreen = lx + sz.w / 2 > 0 && lx - sz.w / 2 < b.W && ly + sz.h * 0.6 > 0 && ly - sz.h * 0.4 < b.H;',
          '    if (!hitsScreen) { this.visibleHere = false; this.lastRect = null; body?.set({ pad: null }); return; }',
          '    this.visibleHere = true;',
          '    this.lastRect = { x0: lx - sz.w / 2, x1: lx + sz.w / 2, cx: lx, top: ly, y0: ly - sz.h * __SP_SURFACE_FRAC, y1: ly - sz.h * __SP_SURFACE_FRAC + sz.h, w: sz.w, h: sz.h };',
          '    body?.set({ pad: this.localPad() });',
          '  },',
          '  localPad() {',
          '    if (!this.state || !this.state.on || !this.visibleHere || !this.lastRect) return null;',
          '    return { ...this.state, localX: this.lastRect.cx, localY: this.lastRect.top, widthPx: this.lastRect.w, heightPx: this.lastRect.h };',
          '  },',
          '  render() { if (host) { this.syncPhysics(); return; } this.relayout(); this.drawPreview(); this.updateBar(); },',
          '  relayout() {',
          '    if (host) { this.syncPhysics(); return; }',
          '    const el = this.ensure(), p = this.state;',
          '    if (!el || !p || !p.on) { this.visibleHere = false; this.lastRect = null; if (el) { el.hidden = true; el.classList.add("off"); } if (this.barEl) this.barEl.hidden = true; body?.set({ pad: null }); return; }',
          '    const b = bounds(), sz = __spCalcSize(p, b.W, b.H, true);',
          '    const cx = clamp(__spNum(p.x, 0.5) * b.W, sz.w / 2, Math.max(sz.w / 2, b.W - sz.w / 2));',
          '    const top = clamp(__spNum(p.y, 0.91) * b.H, 0, Math.max(0, b.floorY));',
          '    const px0 = cx - sz.w / 2, topPx = top - sz.h * __SP_SURFACE_FRAC;',
          '    this.visibleHere = true;',
          '    this.lastRect = { x0: px0, x1: px0 + sz.w, cx, top, y0: topPx, y1: topPx + sz.h, w: sz.w, h: sz.h };',
          '    el.hidden = false; el.classList.remove("off"); el.classList.toggle("locked", !!p.locked);',
          '    el.style.left = Math.round(px0) + "px"; el.style.top = Math.round(topPx) + "px";',
          '    el.style.width = Math.round(sz.w) + "px"; el.style.height = Math.round(sz.h) + "px";',
          '    this.drawPreview(); body?.set({ pad: this.localPad() }); this.placeBar();',
          '  },',
          '  hit(pt) { if (!pt || !this.visibleHere || !this.lastRect) return false; const r = this.lastRect; return pt.x >= r.x0 && pt.x <= r.x1 && pt.y >= r.y0 && pt.y <= r.y1; },',
          '  overBar(pt) { if (!pt || !this.barEl || this.barEl.hidden) return false; const r = this.barEl.getBoundingClientRect(); return pt.x >= r.left - 6 && pt.x <= r.right + 6 && pt.y >= r.top - 6 && pt.y <= r.bottom + 6; },',
          '  wantsMouse() { if (host || !this.visibleHere || !this.state?.on) return false; if (this.drag) return true; const pt = cursor.at; if (pt && (this.hit(pt) || this.overBar(pt))) { this.barUntil = performance.now() + 260; this.updateBar(); return true; } return false; },',
          '  updateBar() {',
          '    if (host || !this.barEl) return;',
          '    const p = this.state; if (!p || !p.on || !this.visibleHere) { this.barEl.hidden = true; return; }',
          '    const show = Boolean(p.pinBar || this.drag || performance.now() < this.barUntil);',
          '    this.barEl.hidden = !show; if (!show || !this.barRefs) return;',
          '    const rf = this.barRefs, curW = Math.round(p.widthPx ?? this.lastRect?.w ?? 380);',
          '    rf.bLock.textContent = p.locked ? "🔒" : "🔓"; rf.bLock.classList.toggle("on", !!p.locked); rf.bPin.classList.toggle("on", !!p.pinBar);',
          '    rf.sizeVal.textContent = curW + "px"; if (document.activeElement !== rf.rSize) rf.rSize.value = String(clamp(curW, 120, 800));',
          '    const op = __spIsNum(p.opacity) ? clamp(Number(p.opacity), 0.1, 1) : 0.92;',
          '    rf.opVal.textContent = Math.round(op * 100) + "%"; if (document.activeElement !== rf.rOp) rf.rOp.value = String(op);',
          '    rf.chipBtns.forEach(({ btn, val }) => btn.classList.toggle("on", Math.abs(val - op) < 0.04));',
          '    const c = (p.color || "#8fd3ff").toLowerCase(); rf.dotBtns.forEach(({ btn, hex }) => btn.classList.toggle("on", hex.toLowerCase() === c));',
          '    this.placeBar();',
          '  },',
          '  placeBar() {',
          '    if (host || !this.barEl || this.barEl.hidden || !this.lastRect) return;',
          '    const r = this.lastRect, bw = this.barEl.offsetWidth || 196, bh = this.barEl.offsetHeight || 198;',
          '    let left = r.x1 + 12, top = r.y0 + r.h / 2 - bh / 2;',
          '    if (left + bw > innerWidth - 8) {',
          '      if (r.x0 - bw - 12 >= 8) left = r.x0 - bw - 12;',
          '      else { left = clamp(r.cx - bw / 2, 8, Math.max(8, innerWidth - bw - 8)); top = r.y0 - bh - 10; }',
          '    }',
          '    this.barEl.style.left = Math.round(clamp(left, 8, Math.max(8, innerWidth - bw - 8))) + "px";',
          '    this.barEl.style.top = Math.round(clamp(top, 8, Math.max(8, innerHeight - bh - 8))) + "px";',
          '  },',
          '  startDrag(e) { if (host || !this.state || this.state.locked || !this.lastRect) return; this.drag = { ox: e.clientX - this.lastRect.cx, oy: e.clientY - this.lastRect.top }; this.el?.classList.add("dragging"); this.barUntil = performance.now() + 320; this.updateBar(); },',
          '  moveDrag(e) { if (host || !this.drag || !this.state) return; const b = bounds(), sz = __spCalcSize(this.state, b.W, b.H, true); const cx = clamp(e.clientX - this.drag.ox, sz.w / 2, Math.max(sz.w / 2, b.W - sz.w / 2)); const top = clamp(e.clientY - this.drag.oy, 0, Math.max(0, b.floorY)); this.state.x = Math.round((cx / Math.max(1, b.W)) * 1000) / 1000; this.state.y = Math.round((top / Math.max(1, b.H)) * 1000) / 1000; this.barUntil = performance.now() + 320; this.relayout(); },',
          '  endDrag() { if (host || !this.drag) return; this.drag = null; this.el?.classList.remove("dragging"); if (this.state) this.saveSoon({ x: this.state.x, y: this.state.y }, 0); },',
          '  press(impact) {',
          '    if (host) { host.pressPad?.(impact); return; }',
          '    const el = this.ensure(); if (!el || el.hidden) return;',
          '    const k = clamp((Number(impact) || 600) / 1200, 0.25, 1);',
          '    el.style.setProperty("--pad-press-sy", (0.78 - 0.16 * k).toFixed(3));',
          '    el.style.setProperty("--pad-press-sx", (1.04 + 0.06 * k).toFixed(3));',
          '    el.classList.remove("press"); void el.offsetWidth; el.classList.add("press");',
          '    clearTimeout(this.pressTimer); this.pressTimer = setTimeout(() => el.classList.remove("press"), 450);',
          '  },',
          '};',
          'softPad.initHost();',
          'if (!host) {',
          '  window.addEventListener("pointerdown", (e) => {',
          '    if (e.button !== 0 || !softPad.visibleHere || e.target?.closest?.("#softPadBar")) return;',
          '    const pt = { x: e.clientX, y: e.clientY }; if (!softPad.hit(pt) || body?.hit?.(pt)) return;',
          '    softPad.barUntil = performance.now() + 320; softPad.updateBar();',
          '    if (!softPad.state?.locked) { e.stopPropagation(); e.preventDefault(); softPad.startDrag(e); }',
          '  }, { capture: true });',
          '  window.addEventListener("pointermove", (e) => {',
          '    if (softPad.drag) { softPad.moveDrag(e); return; }',
          '    const pt = { x: e.clientX, y: e.clientY }; if (softPad.visibleHere && (softPad.hit(pt) || softPad.overBar(pt))) { softPad.barUntil = performance.now() + 260; softPad.updateBar(); }',
          '  }, { capture: true });',
          '  window.addEventListener("pointerup", () => softPad.endDrag(), { capture: true });',
          '  window.addEventListener("pointercancel", () => softPad.endDrag(), { capture: true });',
          '  setInterval(() => softPad.updateBar(), 200);',
          '} else {',
          '  setInterval(() => { if (softPad.state?.on) void softPad.syncWinBounds(); }, 800);',
          '}',
          'if (typeof globalThis !== "undefined") globalThis.__softPad = softPad;',
        ].join('\n'),
      },
    ],
  },
  {
    path: 'web/kit/body.js',
    needsCooRestart: false,
    blocks: [
      {
        id: 'pet-fields',
        style: 'js',
        mode: 'after',
        anchors: [
          "    cursor: '', status: null, jumpScale: 1, edgeMode: false, edge: 0, flipDeg: 0, flipGroundFull: 0, flipGroundDeg: 0, flipT0: 0, flipSpan: 0, flipFull: 0, flipVy0: 0, ghostAlpha: 1, bounceLeft: 0, bounceDamp: .55,",
          "    cursor: '', status: null,",
        ],
        body: ' pad: null, padGround: false, padDipT: 0, padDipAmp: 0, padDipDur: .46, padPlayAt: 8, padWantHop: false, padHitAt: -10, padKickAt: -10, padAutoNotifyAt: -10, padPrevTop: null, padLastVx: 0, padLastVy: 0, padFreqPrev: null,',
      },
      {
        id: 'physics-fns',
        style: 'js',
        mode: 'before',
        anchor: '  function resize() {',
        body: [
          '  function padPx() {',
          '    const p = pet.pad;',
          '    if (!p || !p.on) return null;',
          '    const isNum = (v) => v !== null && v !== undefined && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v));',
          '    const num = (v, d) => (isNum(v) ? Number(v) : d);',
          '    const pw = isNum(p.widthPx) && Number(p.widthPx) > 0',
          '      ? clamp(Number(p.widthPx), 80, 1200)',
          '      : clamp(num(p.w, 0.16), 0.04, 0.95) * W;',
          '    const ph = isNum(p.heightPx) && Number(p.heightPx) > 0',
          '      ? clamp(Number(p.heightPx), 24, 600)',
          '      : (isNum(p.h) && Number(p.h) > 0 ? clamp(Number(p.h), 0.02, 0.6) * H : clamp(pw * 0.37, 28, 444));',
          '    const ptop = isNum(p.localY) ? Math.min(Number(p.localY), floorY) : clamp(num(p.y, 0.91) * H, 0, Math.max(0, floorY));',
          '    const px0 = isNum(p.localX) ? Number(p.localX) - pw / 2 : clamp(num(p.x, 0.5) * W - pw / 2, 0, Math.max(0, W - pw));',
          '    return { x0: px0, x1: px0 + pw, top: ptop, w: pw, h: ph };',
          '  }',
          '  function softPadPaddleKick(r, hitX, baseImpact, padVx, padVy) {',
          '    if (!r || T - (pet.padKickAt ?? -10) < 0.16) return false;',
          '    pet.padKickAt = T; pet.padHitAt = T;',
          '    const upKick = padVy < -100 ? Math.min(1200, -padVy * 1.12) : 0;',
          '    const nextVy = -clamp(Math.max(baseImpact * 0.92, 620) + upKick * 0.65, 620, 1480);',
          '    const off = clamp((hitX - (r.x0 + r.w * 0.5)) / Math.max(1, r.w * 0.5), -1, 1);',
          '    const nextVx = clamp(off * 480 + padVx * 0.42, -760, 760);',
          '    pet.x = clamp(hitX, minX(), maxX());',
          '    pet.fy = r.top - 2; pet.gy = floorY; pet.targetY = floorY;',
          '    pet.vx = nextVx; pet.vy = nextVy; pet.gvy = 0;',
          '    pet.padLastVx = nextVx; pet.padLastVy = nextVy;',
          "    pet.airKind = 'padbounce'; pet.padGround = false;",
          '    pet.flipDeg = 0; pet.flipSpan = 0; pet.flipFull = 0; pet.flipVy0 = 0; pet.flipGroundDeg = 0; pet.bounceLeft = 0;',
          '    pet.sqv -= clamp(Math.abs(nextVy) * 0.0028, 2.2, 4.6);',
          '    pet.padDipT = T; pet.padDipDur = .46; pet.padDipAmp = clamp(Math.abs(nextVy) * .015, 7, 22);',
          "    onEvent('padhit', { x: Math.round(pet.x), impact: Math.round(Math.min(1400, Math.abs(nextVy))) });",
          "    play('jump', 'move', false); dustAt(128, 5, 82); holdFace('excited', 1.8); pulse('flap', 1.0);",
          '    const hn = Math.abs(nextVy) > 950 ? 3 : 2;',
          "    for (let hi = 0; hi < hn; hi++) emit('heart', toStage(A.hearts[0] + (A.hearts[1] - A.hearts[0]) * (hi / Math.max(1, hn - 1)), A.hearts[2] + pet.low), { vx: (hi - (hn - 1) * 0.5) * 44 + rnd(-10, 10), vy: rnd(-108, -66), life: 1.4 });",
          "    setMode('air');",
          '    return true;',
          '  }',
          '  function softPadLand(impact) {',
          '    const v = Math.abs(impact);',
          "    const wasBounce = pet.airKind === 'padbounce';",
          "    const wasDropOrThrow = pet.airKind !== 'jump' && !wasBounce;",
          '    const r = padPx();',
          '    if (pet.pad?.paddleMode && r) {',
          '      const pvX = Number(pet.pad.dvx) || 0, pvY = Number(pet.pad.dvy) || 0;',
          '      if (softPadPaddleKick(r, pet.x, v, pvX, pvY)) {',
          "        if (wasDropOrThrow && pet.pad?.notifyCoo) onEvent('touch', { kind: 'pad', x: Math.round(pet.x) });",
          '        return;',
          '      }',
          '    }',
          '    pet.flipDeg = 0; pet.flipSpan = 0; pet.flipFull = 0; pet.flipVy0 = 0; pet.flipGroundDeg = 0; pet.bounceLeft = 0;',
          '    const showFx = v >= 140 && (T - (pet.padHitAt ?? -10) >= 0.14);',
          '    if (showFx) {',
          '      pet.padHitAt = T;',
          '      pet.padDipT = T; pet.padDipDur = .46; pet.padDipAmp = clamp(v * .018, 5, 22);',
          "      onEvent('padhit', { x: Math.round(pet.x), impact: Math.round(v) });",
          '    }',
          "    const canBounce = pet.pad?.bounce !== false && v > 220 && r;",
          '    if (canBounce) {',
          '      const e = clamp(Number(pet.pad.bounceStrength ?? 0.62), 0.35, 0.85);',
          '      const nextVy = -Math.min(1280, v * e);',
          '      pet.fy = r.top - 1; pet.gy = r.top; pet.targetY = r.top;',
          '      pet.vy = nextVy; pet.vx *= 0.38; pet.gvy = 0;',
          "      pet.airKind = 'padbounce'; pet.padGround = false;",
          '      pet.sqv -= clamp(v * .0028, 1.6, 4.2);',
          "      play(v > 480 ? 'jump' : 'land', 'move', false);",
          '      if (showFx) {',
          '        dustAt(128, v > 700 ? 6 : 3, 72);',
          "        holdFace(v > 560 ? 'excited' : 'happy', 1.6);",
          "        if (v > 650) pulse('flap', 0.9);",
          '        const hn = v > 900 ? 3 : (v > 460 ? 2 : 1);',
          "        for (let hi = 0; hi < hn; hi++) emit('heart', toStage(A.hearts[0] + (A.hearts[1] - A.hearts[0]) * (hn === 1 ? 0.5 : hi / (hn - 1)), A.hearts[2] + pet.low), { vx: (hi - (hn - 1) * 0.5) * 38 + rnd(-10, 10), vy: rnd(-96, -58), life: 1.5 });",
          '      }',
          "      setMode('air');",
          "      if (wasDropOrThrow && pet.pad?.notifyCoo) onEvent('touch', { kind: 'pad', x: Math.round(pet.x) });",
          '      return;',
          '    }',
          '    pet.fy = pet.gy; pet.targetY = pet.gy; pet.vy = 0; pet.vx = 0; pet.gvy = 0;',
          '    pet.sqv += clamp(v * .0030, 1.3, 4.2);',
          '    pet.padGround = true;',
          "    play('land', 'move', false);",
          '    if (showFx) {',
          '      dustAt(128, v > 700 ? 6 : 3, 70);',
          "      holdFace(!wasBounce && v > 720 ? 'love' : 'happy', 2.0);",
          '      if (wasDropOrThrow || wasBounce) {',
          "        pulse('wave', 0.75);",
          '        const hn = v > 760 ? 3 : 2;',
          "        for (let hi = 0; hi < hn; hi++) emit('heart', toStage(A.hearts[0] + (A.hearts[1] - A.hearts[0]) * (hi / Math.max(1, hn - 1)), A.hearts[2] + pet.low), { vx: (hi - (hn - 1) * 0.5) * 34 + rnd(-8, 8), vy: rnd(-88, -52), life: 1.6 });",
          '      }',
          '    }',
          "    setMode('land');",
          "    if (wasDropOrThrow && v >= 140 && pet.pad?.notifyCoo) onEvent('touch', { kind: 'pad', x: Math.round(pet.x) });",
          '  }',
          '  function softPadFreqCfg() {',
          "    const f = pet.pad?.autoPlayFreq || 'mid';",
          "    if (f === 'low') return { min: 40, max: 70, prob: 0.22 };",
          "    if (f === 'high') return { min: 7, max: 14, prob: 0.65 };",
          '    return { min: 16, max: 30, prob: 0.38 };',
          '  }',
          '  function softPadHopOnto(r) {',
          '    const fc = softPadFreqCfg();',
          '    const tx = r.x0 + r.w * rnd(0.28, 0.72);',
          '    const dyUp = Math.max(0, pet.fy - r.top);',
          '    const rise = Math.max(55, dyUp + 78);',
          '    const vUp = Math.sqrt(2 * 2300 * rise);',
          '    const tFlight = (vUp + Math.sqrt(Math.max(0, vUp * vUp - 2 * 2300 * dyUp))) / 2300;',
          '    const vx = clamp((tx - pet.x) / Math.max(0.24, tFlight), -320, 320);',
          '    pet.padWantHop = false; pet.padPlayAt = T + rnd(fc.min, fc.max);',
          '    pet.facing = vx >= 0 ? 1 : -1;',
          "    holdFace('happy', 2.2); pulse('wave', 0.65);",
          "    emit('heart', toStage(A.hearts[0] + (A.hearts[1] - A.hearts[0]) * 0.5, A.hearts[2] + pet.low), { vx: rnd(-18, 18), vy: rnd(-92, -62), life: 1.5 });",
          "    if (pet.pad?.notifyCoo && T - (pet.padAutoNotifyAt ?? -10) >= 10) { pet.padAutoNotifyAt = T; onEvent('touch', { kind: 'pad', x: Math.round(pet.x) }); }",
          "    setMode('crouch', { jumpV: vUp, jumpVx: vx });",
          '  }',
          '  function softPadMaybePlay() {',
          "    if (pet.edgeMode || freeGround || !pet.pad?.on || pet.pad.autoPlay === false) { pet.padWantHop = false; return false; }",
          '    const r = padPx();',
          '    if (!r || r.x1 < 30 || r.x0 > W - 30 || floorY - r.top > 340) { pet.padWantHop = false; return false; }',
          '    const fc = softPadFreqCfg();',
          '    if (pet.padWantHop && !pet.padGround) {',
          '      const cx = r.x0 + r.w * 0.5;',
          '      if (Math.abs(cx - pet.x) <= r.w * 0.5 + 145) { softPadHopOnto(r); return true; }',
          '      pet.padWantHop = false;',
          '    }',
          '    if (pet.padGround || T < (pet.padPlayAt || 0)) return false;',
          '    if (Math.random() > fc.prob) { pet.padPlayAt = T + rnd(fc.min * 0.4, fc.max * 0.4); return false; }',
          '    const cx = r.x0 + r.w * 0.5;',
          '    if (Math.abs(cx - pet.x) <= r.w * 0.5 + 135) { softPadHopOnto(r); return true; }',
          '    const tx = clamp(cx + rnd(-r.w * 0.25, r.w * 0.25), minX(), maxX());',
          '    pet.padWantHop = true; pet.padPlayAt = T + rnd(2.5, 4.5);',
          "    setMode('walk', { target: tx, targetY: pet.gy });",
          '    return true;',
          '  }',
          '  function softPadProbe(dt) {',
          "    if (pet.edgeMode || pet.mode !== 'air' || pet.vy <= 0 || pet.airKind === 'stepoff') return;",
          '    const r = padPx(); if (!r) return;',
          '    const dy = pet.vy * dt; const prev = pet.fy - dy;',
          '    const isEdgeOff = pet.airKind === "drop" && pet.vy < 180;',
          '    const catchBot = r.top + (isEdgeOff ? 4 : Math.max(30, r.h * 0.58));',
          '    if (!(prev <= catchBot && pet.fy >= r.top - 2)) return;',
          '    const frac = dy > 0 ? clamp((r.top - prev) / dy, 0, 1) : 1;',
          '    let hitX = pet.x - pet.vx * dt * (1 - frac);',
          '    const margin = r.w > 24 ? 2 : 0;',
          '    const inCore = hitX >= r.x0 + margin && hitX <= r.x1 - margin;',
          '    const inLip = pet.vy >= 180 && hitX >= r.x0 - 10 && hitX <= r.x1 + 10;',
          '    if (!inCore && !inLip) return;',
          '    // Nudge grazing rim hits inward onto the safe cushion top so she never perches on the drop-off cliff',
          '    if (!inCore) hitX = clamp(hitX, r.x0 + Math.min(14, r.w * 0.15), r.x1 - Math.min(14, r.w * 0.15));',
          '    pet.x = hitX; pet.fy = pet.gy = pet.targetY = r.top; softPadLand(pet.vy);',
          '  }',
          '  function softPadGround() {',
          "    if (pet.edgeMode || pet.mode === 'drag') {",
          '      const _dr = padPx(); pet.padPrevTop = _dr ? _dr.top : null;',
          '      if (pet.padGround) { pet.padGround = false; if (!freeGround) { pet.gy = floorY; pet.targetY = floorY; } }',
          '      return;',
          '    }',
          '    const r = padPx();',
          '    const prevTop = pet.padPrevTop;',
          '    pet.padPrevTop = r ? r.top : null;',
          '    if (r && pet.pad?.paddleMode) {',
          '      const pvX = Number(pet.pad.dvx) || 0, pvY = Number(pet.pad.dvy) || 0;',
          '      const movedUp = prevTop !== null && prevTop - r.top > 5;',
          '      if (pet.padGround && (pvY < -160 || movedUp)) {',
          '        softPadPaddleKick(r, pet.x, 380, pvX, Math.min(pvY, movedUp ? -360 : 0));',
          '        return;',
          '      }',
          '      if (!pet.padGround && pvY < -200 && pet.x >= r.x0 - 16 && pet.x <= r.x1 + 16) {',
          '        const swept = (prevTop !== null && prevTop >= pet.fy - 22 && r.top <= pet.fy + 30) || Math.abs(r.top - pet.fy) <= 26;',
          '        if (swept && softPadPaddleKick(r, pet.x, 300, pvX, pvY)) return;',
          '      }',
          '    }',
          '    const margin = r && r.w > 24 ? 2 : 0;',
          '    const withinX = !!r && pet.x >= r.x0 + margin && pet.x <= r.x1 - margin;',
          '    const closeY = !!r && (pet.padGround || Math.abs(pet.fy - r.top) <= 28);',
          '    const on = withinX && closeY;',
          "    if (on && pet.mode !== 'air' && pet.mode !== 'crouch') {",
          '      if (pet.padGround && r.top - pet.fy > 14) {',
          "        pet.gy = r.top; pet.targetY = r.top; pet.airKind = 'drop'; pet.vy = 0; pet.vx = 0; setMode('air');",
          '        return;',
          '      }',
          '      pet.padGround = true; pet.gy = r.top; pet.targetY = r.top; pet.fy = r.top;',
          "    } else if (pet.padGround && pet.mode !== 'air' && pet.mode !== 'crouch') {",
          '      pet.padGround = false;',
          '      if (!freeGround) { pet.gy = floorY; pet.targetY = floorY; }',
          '      if (pet.fy < floorY - 2) { pet.airKind = \'stepoff\'; pet.vy = 0; pet.vx = 0; setMode(\'air\'); }',
          "    } else if (!pet.padGround && !freeGround && pet.mode !== 'air' && pet.mode !== 'crouch') {",
          '      pet.gy = floorY; pet.targetY = floorY;',
          '    }',
          '  }',
        ].join('\n'),
      },
      {
        id: 'decide-play',
        style: 'js',
        mode: 'after',
        anchor: '  function decide() {\n    const calm = roam === \'calm\';',
        body: '    if (softPadMaybePlay()) return;',
      },
      {
        id: 'step-ground',
        style: 'js',
        mode: 'before',
        anchor: '    switch (m) {',
        body: '    softPadGround();',
      },
      {
        id: 'step-probe',
        style: 'js',
        mode: 'before',
        anchor: '        if (pet.fy >= pet.gy && pet.vy > 0) land();',
        body: [
          "        if (pet.pad?.paddleMode && pet.airKind === 'padbounce') {",
          '          if (pet.padLastVx < -40 && pet.vx > 0 && pet.x <= minX() + 4) pet.vx = Math.max(200, Math.min(760, -pet.padLastVx * 0.88));',
          '          if (pet.padLastVx > 40 && pet.vx < 0 && pet.x >= maxX() - 4) pet.vx = -Math.max(200, Math.min(760, pet.padLastVx * 0.88));',
          '          if (pet.padLastVy < -80 && pet.vy > 0 && pet.fy <= above() + 4) { pet.vy = Math.max(320, Math.min(980, -pet.padLastVy * 0.82)); pet.sqv += 0.9; }',
          '        }',
          '        pet.padLastVx = pet.vx; pet.padLastVy = pet.vy;',
          '        if (pet.padGround && !freeGround) {',
          '          const _pr = padPx();',
          '          const _pm = _pr && _pr.w > 24 ? 2 : 0;',
          '          if (!_pr || pet.x < _pr.x0 + _pm || pet.x > _pr.x1 - _pm) { pet.padGround = false; pet.gy = floorY; pet.targetY = floorY; }',
          '        }',
          '        softPadProbe(dt);',
        ].join('\n'),
      },
      {
        id: 'render-dip',
        style: 'js',
        mode: 'after',
        anchor: '    let AX = drag ? pet.dx : pet.x, AY = drag ? pet.dy : pet.fy;',
        body: [
          '    if (!drag && !pet.edgeMode && pet.padDipAmp > 0) {',
          '      const _dp = (T - pet.padDipT) / pet.padDipDur;',
          '      if (_dp >= 0 && _dp < 1) AY += pet.padDipAmp * Math.sin(_dp * Math.PI * 2.2) * (1 - _dp) * (1 - _dp);',
          '      else if (_dp >= 1) pet.padDipAmp = 0;',
          '    }',
        ].join('\n'),
      },
      {
        id: 'render-shadow',
        style: 'js',
        mode: 'after',
        anchor: '      drawn.shadow = shadow.join();\n    }',
        body: [
          '    const _padSh = !pet.edgeMode && pet.pad?.on ? padPx() : null;',
          '    const _padSY = pet.padGround ? pet.gy : (_padSh && AX >= _padSh.x0 + 2 && AX <= _padSh.x1 - 2 && footY <= _padSh.top + 8 ? _padSh.top : shadowY);',
          '    if (_padSY !== shadowY) {',
          '      const _pk = clamp(1 - (_padSY - footY) / 420, .3, 1);',
          '      const _ps = [f(AX), f(_padSY - 2), f(72 * S * _pk * (1 + pet.sq * .5)), f(10 * S * _pk + 1), f(_pk)];',
          '      if (_ps.join() !== drawn.shadow) {',
          "        ['cx', 'cy', 'rx', 'ry', 'opacity'].forEach((name, i) => shadowEl.setAttribute(name, _ps[i]));",
          '        drawn.shadow = _ps.join();',
          '      }',
          '    }',
        ].join('\n'),
      },
      {
        id: 'api-setpad',
        style: 'js',
        mode: 'after',
        anchor: '    emitHeart,',
        body: "    setPad(p) { const _f = p && (p.autoPlayFreq === 'low' || p.autoPlayFreq === 'high') ? p.autoPlayFreq : 'mid'; pet.pad = p && typeof p === 'object' && p.on ? { on: true, x: p.x, y: p.y, w: p.w, h: p.h, widthPx: p.widthPx, heightPx: p.heightPx, localX: p.localX, localY: p.localY, notifyCoo: p.notifyCoo !== false, bounce: p.bounce !== false, bounceStrength: Number.isFinite(Number(p.bounceStrength)) ? Number(p.bounceStrength) : 0.62, autoPlay: p.autoPlay !== false, autoPlayFreq: _f, paddleMode: !!p.paddleMode, dvx: Number(p.dvx) || 0, dvy: Number(p.dvy) || 0 } : null; if (pet.pad && pet.padFreqPrev !== _f) { pet.padFreqPrev = _f; pet.padPlayAt = Math.min(pet.padPlayAt || (T + 2), T + (_f === 'high' ? 2 : (_f === 'mid' ? 6 : 15))); } if (!pet.pad && pet.padGround) { pet.padGround = false; if (!freeGround) { pet.gy = floorY; pet.targetY = floorY; } if (pet.fy < floorY - 2 && !pet.edgeMode && pet.mode !== 'drag' && pet.mode !== 'air') { pet.airKind = 'drop'; pet.vy = 0; pet.vx = 0; setMode('air'); } } },",
      },
      {
        id: 'body-set',
        style: 'js',
        mode: 'after',
        anchor: '      if (s.theme) doc.documentElement.dataset.theme = s.theme;',
        body: "      if ('pad' in s) ctl.setPad(s.pad);",
      },
    ],
  },
  {
    path: 'web/body-host.js',
    needsCooRestart: false,
    blocks: [
      {
        id: 'signal-guard',
        style: 'js',
        mode: 'after',
        anchor: 'export function loadBody({ layer, pack, start, theme, bounds, onEvent, onSound, onError, signal }) {',
        body: '  if (!signal) signal = { addEventListener() {} };',
      },
      {
        id: 'touch-kind',
        style: 'js',
        mode: 'after',
        anchor: "const TOUCHES = new Set(['poke', 'pet', 'grab', 'drop', 'throw', 'crash']);",
        body: "TOUCHES.add('pad');",
      },
      {
        id: 'touch-var',
        style: 'js',
        mode: 'after',
        anchor: '  let inputAt = -Infinity, thrown = false;',
        body: '  let __spAir = false;',
      },
      {
        id: 'touch-gate',
        style: 'js',
        mode: 'after',
        anchor: '      if (!TOUCHES.has(kind)) return false;',
        body: [
          "      if (kind === 'pad') { const _ok = __spAir || thrown; __spAir = false; thrown = false; return _ok; }",
          "      if (kind === 'grab') __spAir = false;",
          "      if ((kind === 'throw' || kind === 'drop') && now - inputAt <= TOUCH_MS) __spAir = true;",
        ].join('\n'),
      },
    ],
  },
  {
    path: 'host/preload.cjs',
    needsCooRestart: true,
    blocks: [
      {
        id: 'preload',
        style: 'js',
        mode: 'after',
        anchor: "  portrait: (rect) => ipcRenderer.invoke('pet:portrait', rect),",
        body: [
          "  getWindowBounds: () => ipcRenderer.invoke('pet:getWindowBounds'),",
          "  getPad: () => ipcRenderer.invoke('pet:getPad'),",
          "  syncPad: (st) => ipcRenderer.send('pet:padSync', st),",
          "  syncPadTheme: (theme) => ipcRenderer.send('pet:padTheme', theme),",
          "  pressPad: (impact) => ipcRenderer.send('pet:padPress', impact),",
          "  placePadAt: (x, y) => ipcRenderer.send('pet:padPlaceAt', { x, y }),",
          "  onPadLocal: (cb) => ipcRenderer.on('pet:padLocal', (_e, st) => cb(st)),",
          "  onPadPlaceRequest: (cb) => ipcRenderer.on('pet:padPlaceRequest', () => cb()),",
        ].join('\n'),
      },
    ],
  },
  {
    path: 'host/electron-main.cjs',
    needsCooRestart: true,
    blocks: [
      {
        id: 'ghost-ipc',
        style: 'js',
        mode: 'after',
        anchor: "  handlePet('pet:cursorElsewhere', () => !!win && !!otherDisplay());",
        body: [
          "  handlePet('pet:getWindowBounds', () => (win ? win.getBounds() : null));",
          "  handlePet('pet:getPad', () => __spState);",
          '  const __spFs = require("node:fs");',
          '  const __spPath = require("node:path");',
          '  const __spPadFile = join(__spPath.dirname(process.execPath), "data", "home", "companion", "data", "soft-pad", "pad.json");',
          '  let __spTheme = "dark", __spLastJson = "", __spLastPlaceSeq = -1, __spPollTimer = null, __spTrayLastOn = null;',
          '  const __spDefaults = () => ({ on: true, x: 0.5, y: 0.91, w: 0.16, h: null, widthPx: 380, heightPx: null, screenX: null, screenY: null, locked: false, pinBar: false, color: "#8fd3ff", opacity: 1, image: "softpad.png", notifyCoo: true, bounce: true, bounceStrength: 0.62, autoPlay: true, autoPlayFreq: "mid", paddleMode: false, placeAtPetSeq: 0 });',
          '  const __spReadPadFile = () => {',
          '    try {',
          '      if (!__spFs.existsSync(__spPadFile)) return null;',
          '      const text = __spFs.readFileSync(__spPadFile, "utf8");',
          '      const parsed = JSON.parse(text);',
          '      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { raw: text, data: { ...__spDefaults(), ...parsed } } : null;',
          '    } catch { return null; }',
          '  };',
          '  const __spWritePadPatch = (patch) => {',
          '    try {',
          '      const base = __spReadPadFile()?.data ?? __spDefaults();',
          '      const cur = { ...base };',
          '      const cl = (v, lo, hi) => Math.min(hi, Math.max(lo, v));',
          '      const isN = (v) => v !== null && v !== undefined && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v));',
          '      if (typeof patch.on === "boolean") cur.on = patch.on;',
          '      if (typeof patch.locked === "boolean") cur.locked = patch.locked;',
          '      if (typeof patch.pinBar === "boolean") cur.pinBar = patch.pinBar;',
          '      if (typeof patch.notifyCoo === "boolean") cur.notifyCoo = patch.notifyCoo;',
          '      if (typeof patch.bounce === "boolean") cur.bounce = patch.bounce;',
          '      if (isN(patch.bounceStrength)) cur.bounceStrength = Math.round(cl(Number(patch.bounceStrength), 0.35, 0.85) * 100) / 100;',
          '      if (typeof patch.autoPlay === "boolean") cur.autoPlay = patch.autoPlay;',
          '      if (patch.autoPlayFreq === "low" || patch.autoPlayFreq === "mid" || patch.autoPlayFreq === "high") cur.autoPlayFreq = patch.autoPlayFreq;',
          '      if (typeof patch.paddleMode === "boolean") cur.paddleMode = patch.paddleMode;',
          '      if (isN(patch.x)) cur.x = Math.round(cl(Number(patch.x), 0, 1) * 1000) / 1000;',
          '      if (isN(patch.y)) cur.y = Math.round(cl(Number(patch.y), 0.05, 0.99) * 1000) / 1000;',
          '      if (isN(patch.w)) cur.w = Math.round(cl(Number(patch.w), 0.04, 0.95) * 1000) / 1000;',
          '      if (patch.h === null || patch.h === 0) cur.h = null;',
          '      else if (isN(patch.h)) cur.h = Math.round(cl(Number(patch.h), 0.02, 0.6) * 1000) / 1000;',
          '      if (isN(patch.widthPx)) cur.widthPx = Math.round(cl(Number(patch.widthPx), 80, 1200));',
          '      if (patch.heightPx === null || patch.heightPx === 0) cur.heightPx = null;',
          '      else if (isN(patch.heightPx)) cur.heightPx = Math.round(cl(Number(patch.heightPx), 24, 600));',
          '      if (patch.screenX === null) cur.screenX = null;',
          '      else if (isN(patch.screenX)) cur.screenX = Math.round(Number(patch.screenX));',
          '      if (patch.screenY === null) cur.screenY = null;',
          '      else if (isN(patch.screenY)) cur.screenY = Math.round(Number(patch.screenY));',
          '      if (typeof patch.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(patch.color.trim())) cur.color = patch.color.trim().toLowerCase();',
          '      if (isN(patch.opacity)) cur.opacity = Math.round(cl(Number(patch.opacity), 0.1, 1) * 100) / 100;',
          '      if (typeof patch.image === "string") { const im = patch.image.trim(); if (im === "none" || /^[a-zA-Z0-9._-]+\\.(png|webp|svg|jpg|jpeg)$/i.test(im)) cur.image = im; }',
          '      const text = JSON.stringify(cur, null, 2) + "\\n";',
          '      __spFs.mkdirSync(__spPath.dirname(__spPadFile), { recursive: true });',
          '      const tmp = __spPadFile + ".tmp";',
          '      __spFs.writeFileSync(tmp, text, "utf8");',
          '      __spFs.renameSync(tmp, __spPadFile);',
          '      __spLastJson = text;',
          '    } catch (err) { warn(`[soft-pad] write pad.json failed: ${err?.message || err}`); }',
          '  };',
          '  const __spClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));',
          '  const __spIsNum = (v) => v !== null && v !== undefined && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v));',
          '  const __spSurfFrac = 0.34;',
          '  const __spRailW = 104, __spDrawerW = 324, __spBarH = 148, __spBarGap = 8;',
          '  const __spLingerMs = 260, __spPopOutMs = 140;',
          '  const __spLevelPad = process.platform === "darwin" ? "floating" : "pop-up-menu";',
          '  const __spLevelTop = process.platform === "darwin" ? "floating" : "screen-saver";',
          '  const __spWin32 = (() => {',
          '    if (process.platform !== "win32") return null;',
          '    try {',
          '      const koffi = require("koffi");',
          '      const u32 = koffi.load("user32.dll");',
          '      return {',
          '        key: u32.func("short __stdcall GetAsyncKeyState(int vKey)"),',
          '        swp: u32.func("int __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)"),',
          '      };',
          '    } catch { return null; }',
          '  })();',
          '  const __spKeyState = __spWin32?.key ?? null;',
          '  const __spLmbDown = () => (__spKeyState ? (__spKeyState(0x01) & 0x8000) !== 0 : true);',
          '  const __spHwnd = (bwObj) => {',
          '    try { const b = bwObj.getNativeWindowHandle(); return b.length === 8 ? b.readBigInt64LE(0) : BigInt(b.readInt32LE(0)); }',
          '    catch { return 0n; }',
          '  };',
          '  let __spWin = null, __spBar = null, __spWinReady = false, __spBarReady = false;',
          '  let __spState = null, __spDrag = null, __spLocalEditUntil = 0, __spPendingSync = null;',
          '  let __spBarUntil = 0, __spBarHoldUntil = 0;',
          '  let __spBarSide = "right", __spBarExpanded = false, __spBarLeaving = false, __spBarHideTimer = null;',
          '  let __spPadIgnore = true, __spSaveTimer = null, __spTimer = null, __spDragTimer = null, __spLastDragPush = 0;',
          '  const __spLastRects = new WeakMap();',
          '  const __spPadSize = (st) => {',
          '    const bw = Math.round(__spIsNum(st.widthPx) && Number(st.widthPx) > 0 ? __spClamp(Number(st.widthPx), 80, 1200) : 380);',
          '    const bh = Math.round(__spIsNum(st.heightPx) && Number(st.heightPx) > 0 ? __spClamp(Number(st.heightPx), 24, 600) : __spClamp(bw * 0.37, 28, 444));',
          '    return { bw, bh };',
          '  };',
          '  const __spSetBounds = (bwObj, rect, forceBounds = false) => {',
          '    if (!bwObj || bwObj.isDestroyed()) return;',
          '    const nx = Math.round(rect.x), ny = Math.round(rect.y);',
          '    const nw = Math.max(1, Math.round(rect.width)), nh = Math.max(1, Math.round(rect.height));',
          '    const prev = __spLastRects.get(bwObj);',
          '    if (!forceBounds && prev && prev.x === nx && prev.y === ny && prev.w === nw && prev.h === nh) return;',
          '    const toD = screen.getDisplayNearestPoint({ x: Math.round(nx + nw / 2), y: Math.round(ny + nh / 2) });',
          '    const fromD = prev ? { id: prev.dispId, scaleFactor: prev.scale } : screen.getDisplayMatching(bwObj.getBounds());',
          '    // Direct Win32 SetWindowPos pins exact physical pixels and completely eliminates Electron 150% DPI drag-inflation!',
          '    if (process.platform === "win32" && __spWin32?.swp && fromD.scaleFactor === toD.scaleFactor) {',
          '      const hw = __spHwnd(bwObj);',
          '      if (hw !== 0n) {',
          '        const pp = screen.dipToScreenPoint({ x: nx, y: ny });',
          '        const pw = Math.max(1, Math.round(nw * toD.scaleFactor));',
          '        const ph = Math.max(1, Math.round(nh * toD.scaleFactor));',
          '        __spWin32.swp(hw, 0n, pp.x, pp.y, pw, ph, 0x0014);',
          '        __spLastRects.set(bwObj, { x: nx, y: ny, w: nw, h: nh, dispId: toD.id, scale: toD.scaleFactor });',
          '        return;',
          '      }',
          '    }',
          '    if (process.platform === "win32" && fromD.id !== toD.id && fromD.scaleFactor !== toD.scaleFactor) {',
          '      bwObj.setBounds({ x: nx, y: ny, width: 1, height: 1 }, false);',
          '    }',
          '    bwObj.setBounds({ x: nx, y: ny, width: nw, height: nh }, false);',
          '    __spLastRects.set(bwObj, { x: nx, y: ny, w: nw, h: nh, dispId: toD.id, scale: toD.scaleFactor });',
          '  };',
          '  const __spPushToWin = () => {',
          '    if (win && !win.isDestroyed() && !win.webContents.isCrashed()) win.webContents.send("pet:padLocal", __spState);',
          '  };',
          '  const __spPushToChild = () => {',
          '    if (!__spState) return;',
          '    const payload = { ...__spState, theme: __spTheme };',
          '    if (__spWin && !__spWin.isDestroyed() && __spWinReady) __spWin.webContents.send("pad:state", payload);',
          '    if (__spBar && !__spBar.isDestroyed() && __spBarReady) __spBar.webContents.send("pad:state", payload);',
          '  };',
          '  const __spPersist = (patch, immediate = false) => {',
          '    __spLocalEditUntil = Date.now() + 900;',
          '    clearTimeout(__spSaveTimer);',
          '    const go = () => { __spWritePadPatch(patch); };',
          '    if (immediate) go(); else __spSaveTimer = setTimeout(go, 120);',
          '  };',
          '  const __spRestack = () => {',
          '    if (GNOME) return;',
          '    if (__spWin && !__spWin.isDestroyed() && __spWin.isVisible()) __spWin.setAlwaysOnTop(true, __spLevelPad);',
          '    if (win && !win.isDestroyed() && win.isVisible()) win.setAlwaysOnTop(true, __spLevelTop);',
          '    if (__spBar && !__spBar.isDestroyed() && __spBar.isVisible()) __spBar.setAlwaysOnTop(true, __spLevelTop);',
          '  };',
          '  const __spPlacePadOnly = () => {',
          '    if (!__spState || !__spState.on || !__spWin || __spWin.isDestroyed()) return null;',
          '    const { bw, bh } = __spPadSize(__spState);',
          '    const px = Math.round(__spState.screenX - bw / 2);',
          '    const py = Math.round(__spState.screenY - bh * __spSurfFrac);',
          '    __spSetBounds(__spWin, { x: px, y: py, width: bw, height: bh });',
          '    return { px, py, bw, bh };',
          '  };',
          '  const __spComputeBarRect = (px, py, bw, bh, expanded) => {',
          '    const disp = screen.getDisplayNearestPoint({ x: Math.round(__spState.screenX), y: Math.round(__spState.screenY) });',
          '    const wa = disp.workArea;',
          '    const curW = expanded ? __spDrawerW : __spRailW;',
          '    const canRightDrawer = px + bw + __spBarGap + __spDrawerW <= wa.x + wa.width - 6;',
          '    const canLeftDrawer = px - __spBarGap - __spDrawerW >= wa.x + 6;',
          '    const canRight = px + bw + __spBarGap + __spRailW <= wa.x + wa.width - 6;',
          '    const canLeft = px - __spBarGap - __spRailW >= wa.x + 6;',
          '    let side = "right";',
          '    let railX = px + bw + __spBarGap;',
          '    let by = Math.round(py + bh / 2 - __spBarH / 2);',
          '    if (canRightDrawer) {',
          '      side = "right"; railX = px + bw + __spBarGap;',
          '    } else if (canLeftDrawer) {',
          '      side = "left"; railX = px - __spBarGap - __spRailW;',
          '    } else if (canRight) {',
          '      side = "right"; railX = px + bw + __spBarGap;',
          '    } else if (canLeft) {',
          '      side = "left"; railX = px - __spBarGap - __spRailW;',
          '    } else {',
          '      side = "top";',
          '      railX = Math.round(__spClamp(__spState.screenX - __spRailW / 2, wa.x + 6, Math.max(wa.x + 6, wa.x + wa.width - __spRailW - 6)));',
          '      by = py - __spBarH - __spBarGap;',
          '    }',
          '    let bx = railX;',
          '    if (side === "left" && expanded) bx = railX - (__spDrawerW - __spRailW);',
          '    else if (side === "right" && expanded && bx + curW > wa.x + wa.width - 6) {',
          '      bx = Math.max(wa.x + 6, wa.x + wa.width - curW - 6);',
          '    } else if (side === "top") {',
          '      bx = Math.round(__spClamp(__spState.screenX - curW / 2, wa.x + 6, Math.max(wa.x + 6, wa.x + wa.width - curW - 6)));',
          '    }',
          '    bx = Math.round(__spClamp(bx, wa.x + 6, Math.max(wa.x + 6, wa.x + wa.width - curW - 6)));',
          '    by = Math.round(__spClamp(by, wa.y + 6, Math.max(wa.y + 6, wa.y + wa.height - __spBarH - 6)));',
          '    return { side, x: bx, y: by, width: curW, height: __spBarH };',
          '  };',
          '  const __spPlaceBarOnly = () => {',
          '    if (!__spState || !__spState.on || !__spBar || __spBar.isDestroyed()) return;',
          '    const { bw, bh } = __spPadSize(__spState);',
          '    const px = Math.round(__spState.screenX - bw / 2);',
          '    const py = Math.round(__spState.screenY - bh * __spSurfFrac);',
          '    const br = __spComputeBarRect(px, py, bw, bh, __spBarExpanded);',
          '    __spBarSide = br.side;',
          '    __spSetBounds(__spBar, br);',
          '  };',
          '  const __spPlacePadAndBar = () => {',
          '    const pr = __spPlacePadOnly();',
          '    if (!pr || !__spBar || __spBar.isDestroyed()) return;',
          '    const br = __spComputeBarRect(pr.px, pr.py, pr.bw, pr.bh, __spBarExpanded);',
          '    __spBarSide = br.side;',
          '    __spSetBounds(__spBar, br);',
          '  };',
          '  const __spLocate = () => {',
          '    if (__spWin && !__spWin.isDestroyed() && __spWinReady) __spWin.webContents.send("pad:locate");',
          '  };',
          '  const __spTrayToggle = () => {',
          '    if (!__spState) __spState = { on: false, x: 0.5, y: 0.91, widthPx: 380, heightPx: null, color: "#8fd3ff", opacity: 1, image: "softpad.png", locked: false, pinBar: false };',
          '    const nextOn = !__spState.on;',
          '    __spState.on = nextOn;',
          '    if (nextOn) {',
          '      if (!__spIsNum(__spState.screenX) || !__spIsNum(__spState.screenY)) {',
          '        const d = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();',
          '        const { bh } = __spPadSize(__spState);',
          '        __spState.screenX = Math.round(d.workArea.x + d.workArea.width / 2);',
          '        __spState.screenY = Math.round(d.workArea.y + d.workArea.height - bh * 0.61);',
          '      }',
          '      __spEnsureWindows();',
          '      if (!__spTimer) __spTimer = setInterval(__spTick, 24);',
          '      if (__spWinReady) { __spPlacePadAndBar(); __spPushToChild(); __spWin.showInactive(); __spRestack(); __spLocate(); }',
          '      __spPersist({ on: true, screenX: __spState.screenX, screenY: __spState.screenY }, true);',
          '    } else {',
          '      __spBarUntil = 0; __spBarHoldUntil = 0; __spBarExpanded = false;',
          '      clearTimeout(__spBarHideTimer); __spBarLeaving = false;',
          '      if (__spWin && !__spWin.isDestroyed()) __spWin.hide();',
          '      if (__spBar && !__spBar.isDestroyed()) __spBar.hide();',
          '      __spPersist({ on: false }, true);',
          '    }',
          '    __spPushToWin();',
          '    void buildTrayMenu();',
          '  };',
          '  const __spTraySummon = () => {',
          '    if (!__spState) __spState = { on: true, x: 0.5, y: 0.91, widthPx: 380, heightPx: null, color: "#8fd3ff", opacity: 1, image: "softpad.png", locked: false, pinBar: false };',
          '    const d = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();',
          '    const { bh } = __spPadSize(__spState);',
          '    __spState.on = true;',
          '    __spState.screenX = Math.round(d.workArea.x + d.workArea.width / 2);',
          '    __spState.screenY = Math.round(d.workArea.y + d.workArea.height - bh * 0.61);',
          '    __spEnsureWindows();',
          '    if (!__spTimer) __spTimer = setInterval(__spTick, 24);',
          '    if (__spWinReady) { __spPlacePadAndBar(); __spPushToChild(); __spWin.showInactive(); __spRestack(); __spLocate(); }',
          '    __spPushToWin();',
          '    __spPersist({ on: true, screenX: __spState.screenX, screenY: __spState.screenY }, true);',
          '    void buildTrayMenu();',
          '  };',
          '  const __spClampToDisplays = (cx, cy, bw, bh) => {',
          '    const displays = screen.getAllDisplays();',
          '    if (!displays.length) return { x: Math.round(cx), y: Math.round(cy) };',
          '    const px = cx - bw / 2, py = cy - bh * __spSurfFrac;',
          '    const minVisX = Math.min(48, bw), minVisY = Math.min(28, bh);',
          '    for (const d of displays) {',
          '      const b = d.bounds;',
          '      if (px + bw >= b.x + minVisX && px <= b.x + b.width - minVisX && py + bh >= b.y + minVisY && py <= b.y + b.height - minVisY) {',
          '        return { x: Math.round(cx), y: Math.round(cy) };',
          '      }',
          '    }',
          '    const d = screen.getDisplayNearestPoint({ x: Math.round(cx), y: Math.round(cy) });',
          '    const b = d.bounds;',
          '    const clampedX = __spClamp(cx, b.x - bw / 2 + minVisX, b.x + b.width + bw / 2 - minVisX);',
          '    const clampedY = __spClamp(cy, b.y + bh * __spSurfFrac - bh + minVisY, b.y + b.height + bh * __spSurfFrac - minVisY);',
          '    return { x: Math.round(clampedX), y: Math.round(clampedY) };',
          '  };',
          '  let __spPadRecoverAt = 0, __spBarRecoverAt = 0;',
          '  const __spRecreate = (label, reason) => {',
          '    const now = Date.now();',
          '    if (label === "pad") {',
          '      if (now - __spPadRecoverAt < 1500) return;',
          '      __spPadRecoverAt = now;',
          '      if (__spDrag) { if (__spDragTimer) { clearInterval(__spDragTimer); __spDragTimer = null; } __spDrag = null; }',
          '      warn(`[soft-pad:pad] recreating window (${reason})`);',
          '      try { if (__spWin && !__spWin.isDestroyed()) __spWin.destroy(); } catch {}',
          '      __spWin = null; __spWinReady = false; __spPadIgnore = true;',
          '    } else {',
          '      if (now - __spBarRecoverAt < 1500) return;',
          '      __spBarRecoverAt = now;',
          '      warn(`[soft-pad:bar] recreating window (${reason})`);',
          '      try { if (__spBar && !__spBar.isDestroyed()) __spBar.destroy(); } catch {}',
          '      __spBar = null; __spBarReady = false; __spBarLeaving = false; __spBarExpanded = false;',
          '    }',
          '    if (__spState?.on) setTimeout(() => { if (__spState?.on) __spEnsureWindows(); }, 180);',
          '  };',
          '  const __spAttachLogs = (bwObj, label) => {',
          '    const wc = bwObj.webContents;',
          '    wc.on("console-message", (e, level, message) => {',
          '      const lv = e && typeof e === "object" && "level" in e ? e.level : level;',
          '      const msg = e && typeof e === "object" && "message" in e ? e.message : message;',
          '      if (lv === "warning" || lv === "error" || lv >= 2) warn(`[soft-pad:${label}:${lv}] ${msg}`);',
          '    });',
          '    wc.on("did-fail-load", (_e, code, desc, url) => warn(`[soft-pad:${label}] load failed ${code} ${desc} ${url}`));',
          '    wc.on("preload-error", (_e, preloadPath, err) => warn(`[soft-pad:${label}] preload error ${preloadPath}: ${err?.message || err}`));',
          '    wc.on("render-process-gone", (_e, details) => { const r = details?.reason || "unknown"; warn(`[soft-pad:${label}] renderer gone: ${r}`); if (r !== "clean-exit") __spRecreate(label, r); });',
          '  };',
          '  const __spEnsureWindows = () => {',
          '    const preload = join(__dirname, "pad-preload.cjs");',
          '    if (!__spWin || __spWin.isDestroyed()) {',
          '      __spWinReady = false; __spPadIgnore = true;',
          '      __spWin = new BrowserWindow({',
          '        x: 0, y: 0, width: 380, height: 141,',
          '        transparent: true, frame: false, resizable: true, thickFrame: false, movable: false, minWidth: 1, minHeight: 1, useContentSize: true,',
          '        minimizable: false, maximizable: false, fullscreenable: false,',
          '        skipTaskbar: true, hasShadow: false, focusable: false, show: false, backgroundColor: "#00000000", title: "SoftPad",',
          '        ...(GNOME ? { type: "dock" } : { alwaysOnTop: true }),',
          '        ...(process.platform === "win32" ? { type: "toolbar" } : {}),',
          '        webPreferences: { preload, contextIsolation: true, sandbox: true, backgroundThrottling: false },',
          '      });',
          '      __spWin.setIgnoreMouseEvents(true);',
          '      if (!GNOME) __spWin.setAlwaysOnTop(true, __spLevelPad);',
          '      __spAttachLogs(__spWin, "pad");',
          '      __spWin.webContents.on("did-finish-load", () => {',
          '        __spWin.webContents.setZoomLevel(0);',
          '        if (!__spWinReady) { __spWinReady = true; if (__spState?.on) { __spPlacePadAndBar(); __spPushToChild(); __spWin.showInactive(); __spRestack(); } }',
          '      });',
          '      __spWin.on("closed", () => { __spWin = null; __spWinReady = false; });',
          '      __spWin.loadURL(`${origin}/web/softpad-win.html`);',
          '    }',
          '    if (!__spBar || __spBar.isDestroyed()) {',
          '      __spBarReady = false;',
          '      __spBar = new BrowserWindow({',
          '        x: 0, y: 0, width: __spRailW, height: __spBarH,',
          '        transparent: true, frame: false, resizable: true, thickFrame: false, movable: false, minWidth: 1, minHeight: 1, useContentSize: true,',
          '        minimizable: false, maximizable: false, fullscreenable: false,',
          '        skipTaskbar: true, hasShadow: false, focusable: true, show: false, backgroundColor: "#00000000", title: "SoftPadBar",',
          '        ...(GNOME ? { type: "dock" } : { alwaysOnTop: true }),',
          '        ...(process.platform === "win32" ? { type: "toolbar" } : {}),',
          '        webPreferences: { preload, contextIsolation: true, sandbox: true, backgroundThrottling: false },',
          '      });',
          '      __spBar.setIgnoreMouseEvents(false);',
          '      if (!GNOME) __spBar.setAlwaysOnTop(true, __spLevelTop);',
          '      __spAttachLogs(__spBar, "bar");',
          '      __spBar.webContents.on("did-finish-load", () => {',
          '        __spBar.webContents.setZoomLevel(0);',
          '        if (!__spBarReady) { __spBarReady = true; __spPushToChild(); if (__spState?.on && __spState.pinBar) { __spPlacePadAndBar(); __spBar.showInactive(); __spBar.webContents.send("pad:barPhase", { phase: "enter", side: __spBarSide }); __spRestack(); } }',
          '      });',
          '      __spBar.on("closed", () => { clearTimeout(__spBarHideTimer); __spBar = null; __spBarReady = false; __spBarLeaving = false; __spBarExpanded = false; });',
          '      __spBar.loadURL(`${origin}/web/softpad-bar.html`);',
          '    }',
          '  };',
          '  const __spFinishDrag = () => {',
          '    if (!__spDrag) return;',
          '    if (__spDragTimer) { clearInterval(__spDragTimer); __spDragTimer = null; }',
          '    const d = __spDrag;',
          '    __spDrag = null;',
          '    if (__spWin && !__spWin.isDestroyed() && __spWinReady) __spWin.webContents.send("pad:dragState", false);',
          '    if (__spState) {',
          '      __spState.dvx = 0; __spState.dvy = 0;',
          '      const { bw, bh } = __spPadSize(__spState);',
          '      const clamped = __spClampToDisplays(__spState.screenX, __spState.screenY, bw, bh);',
          '      __spState.screenX = clamped.x; __spState.screenY = clamped.y;',
          '      __spPlacePadAndBar();',
          '      if (__spState.screenX !== d.sx0 || __spState.screenY !== d.sy0) {',
          '        __spPersist({ screenX: __spState.screenX, screenY: __spState.screenY, widthPx: __spState.widthPx }, true);',
          '      }',
          '      __spPushToWin();',
          '    }',
          '    __spBarUntil = Date.now() + __spLingerMs;',
          '    if (__spState?.on && __spState.pinBar && __spBar && !__spBar.isDestroyed() && __spBarReady) {',
          '      __spBar.showInactive(); __spBar.webContents.send("pad:barPhase", { phase: "enter", side: __spBarSide });',
          '    }',
          '    __spRestack();',
          '  };',
          '  const __spDragStep = () => {',
          '    if (!__spDrag || !__spState || !cursor) return;',
          '    if (__spKeyState && !__spLmbDown()) { __spFinishDrag(); return; }',
          '    const pt = cursor.read();',
          '    const now = Date.now();',
          '    const dtS = Math.max(0.008, (now - (__spDrag.lt || now)) / 1000);',
          '    if (pt.x === __spDrag.lx && pt.y === __spDrag.ly) {',
          '      if (__spState.paddleMode && (Math.abs(__spState.dvx || 0) > 10 || Math.abs(__spState.dvy || 0) > 10) && now - (__spDrag.lt || now) > 45) {',
          '        __spState.dvx = 0; __spState.dvy = 0; __spPushToWin();',
          '      }',
          '      return;',
          '    }',
          '    const rvx = (pt.x - __spDrag.lx) / dtS, rvy = (pt.y - __spDrag.ly) / dtS;',
          '    __spState.dvx = Math.round(__spClamp((__spState.dvx || 0) * 0.4 + rvx * 0.6, -2200, 2200));',
          '    __spState.dvy = Math.round(__spClamp((__spState.dvy || 0) * 0.4 + rvy * 0.6, -2200, 2200));',
          '    __spDrag.lx = pt.x; __spDrag.ly = pt.y; __spDrag.lt = now;',
          '    const { bw, bh } = __spPadSize(__spState);',
          '    __spState.screenX = Math.round(pt.x - __spDrag.ox + bw / 2);',
          '    __spState.screenY = Math.round(pt.y - __spDrag.oy + bh * __spSurfFrac);',
          '    __spLocalEditUntil = now + 900;',
          '    __spPlacePadOnly();',
          '    if (now - __spLastDragPush >= (__spState.paddleMode ? 16 : 32)) { __spLastDragPush = now; __spPushToWin(); }',
          '  };',
          '  const __spApplySync = (incoming) => {',
          '    if (!incoming || !incoming.on) {',
          '      __spState = incoming ? { ...incoming } : null;',
          '      if (__spWin && !__spWin.isDestroyed()) __spWin.hide();',
          '      if (__spBar && !__spBar.isDestroyed()) __spBar.hide();',
          '      return;',
          '    }',
          '    const next = { ...incoming };',
          '    let needSave = false;',
          '    if (!__spIsNum(next.screenX) || !__spIsNum(next.screenY)) {',
          '      const wb = win ? win.getBounds() : { x: 0, y: 0, width: 1707, height: 960 };',
          '      next.screenX = Math.round(wb.x + (__spIsNum(next.x) ? Number(next.x) : 0.5) * wb.width);',
          '      next.screenY = Math.round(wb.y + (__spIsNum(next.y) ? Number(next.y) : 0.91) * wb.height);',
          '      needSave = true;',
          '    }',
          '    if (!__spIsNum(next.widthPx) || Number(next.widthPx) <= 0) { next.widthPx = 380; needSave = true; }',
          '    const __spSz = __spPadSize(next);',
          '    const __spCl = __spClampToDisplays(next.screenX, next.screenY, __spSz.bw, __spSz.bh);',
          '    if (__spCl.x !== next.screenX || __spCl.y !== next.screenY) { next.screenX = __spCl.x; next.screenY = __spCl.y; needSave = true; }',
          '    __spState = next;',
          '    __spEnsureWindows();',
          '    if (!__spTimer) __spTimer = setInterval(__spTick, 24);',
          '    if (__spWinReady) {',
          '      __spPlacePadAndBar(); __spPushToChild();',
          '      if (!__spWin.isVisible()) { __spWin.showInactive(); __spRestack(); }',
          '    }',
          '    __spPushToWin();',
          '    if (needSave) __spPersist({ screenX: next.screenX, screenY: next.screenY, widthPx: next.widthPx }, true);',
          '  };',
          '  const __spTick = () => {',
          '    if (!__spDrag && __spPendingSync && Date.now() >= __spLocalEditUntil) {',
          '      const _ps = __spPendingSync; __spPendingSync = null; __spApplySync(_ps);',
          '    }',
          '    if (!__spState || !__spState.on) {',
          '      if (__spDrag) __spDrag = null;',
          '      if (__spWin && !__spWin.isDestroyed() && __spWin.isVisible()) __spWin.hide();',
          '      if (__spBar && !__spBar.isDestroyed() && __spBar.isVisible()) __spBar.hide();',
          '      return;',
          '    }',
          '    if (__spWin && !__spWin.isDestroyed() && __spWin.webContents.isCrashed()) { __spRecreate("pad", "isCrashed"); return; }',
          '    if (__spBar && !__spBar.isDestroyed() && __spBar.webContents.isCrashed()) { __spRecreate("bar", "isCrashed"); }',
          '    if (!__spWin || __spWin.isDestroyed() || !__spWinReady) return;',
          '    if (!cursor) return;',
          '    const pt = cursor.read();',
          '    if (__spDrag) { __spDragStep(); return; }',
          '    const pb = __spWin.getBounds();',
          '    const inPad = __spWin.isVisible() && pt.x >= pb.x + 2 && pt.x < pb.x + pb.width - 2 && pt.y >= pb.y + 2 && pt.y < pb.y + pb.height - 2;',
          '    const barVis = !!(__spBar && !__spBar.isDestroyed() && __spBar.isVisible());',
          '    const bb = barVis ? __spBar.getBounds() : null;',
          '    const inBar = !!bb && pt.x >= bb.x - 6 && pt.x < bb.x + bb.width + 6 && pt.y >= bb.y - 6 && pt.y < bb.y + bb.height + 6;',
          '    const lmbDown = __spKeyState ? __spLmbDown() : false;',
          '    const lmbEdge = lmbDown && !__spLastLmb;',
          '    __spLastLmb = lmbDown;',
          '    if (lmbEdge && inPad && !inBar && !__spState.locked) { __spStartDrag(pt); return; }',
          '    let inBridge = false;',
          '    if (bb) {',
          '      const bx0 = Math.min(pb.x, bb.x) - 4, bx1 = Math.max(pb.x + pb.width, bb.x + bb.width) + 4;',
          '      const by0 = Math.min(pb.y, bb.y) - 4, by1 = Math.max(pb.y + pb.height, bb.y + bb.height) + 4;',
          '      if (__spBarSide === "right") inBridge = pt.x >= pb.x + pb.width - 6 && pt.x <= bb.x + 8 && pt.y >= by0 && pt.y <= by1;',
          '      else if (__spBarSide === "left") inBridge = pt.x >= bb.x + bb.width - 8 && pt.x <= pb.x + 6 && pt.y >= by0 && pt.y <= by1;',
          '      else inBridge = pt.x >= bx0 && pt.x <= bx1 && pt.y >= bb.y + bb.height - 8 && pt.y <= pb.y + 6;',
          '    }',
          '    const wantPadIgnore = !inPad;',
          '    if (wantPadIgnore !== __spPadIgnore) { __spPadIgnore = wantPadIgnore; __spWin.setIgnoreMouseEvents(wantPadIgnore); }',
          '    if (inPad || inBar || inBridge || Date.now() < __spBarHoldUntil) __spBarUntil = Date.now() + __spLingerMs;',
          '    const showBar = !!(__spState.pinBar || Date.now() < __spBarUntil);',
          '    if (__spBar && !__spBar.isDestroyed() && __spBarReady) {',
          '      if (showBar) {',
          '        if (__spBarLeaving) {',
          '          clearTimeout(__spBarHideTimer); __spBarLeaving = false;',
          '          __spBar.webContents.send("pad:barPhase", { phase: "stay", side: __spBarSide });',
          '        }',
          '        if (!barVis) {',
          '          __spBarExpanded = false;',
          '          __spPlacePadAndBar();',
          '          __spBar.setIgnoreMouseEvents(false);',
          '          __spBar.showInactive();',
          '          __spBar.webContents.send("pad:barPhase", { phase: "enter", side: __spBarSide });',
          '          __spRestack();',
          '        }',
          '      } else if (barVis && !__spBarLeaving) {',
          '        __spBarLeaving = true;',
          '        __spBar.webContents.send("pad:barPhase", { phase: "leave", side: __spBarSide });',
          '        clearTimeout(__spBarHideTimer);',
          '        __spBarHideTimer = setTimeout(() => {',
          '          __spBarLeaving = false; __spBarExpanded = false;',
          '          if (__spBar && !__spBar.isDestroyed()) {',
          '            __spBar.hide();',
          '            __spBar.webContents.send("pad:barPhase", { phase: "reset", side: __spBarSide });',
          '          }',
          '        }, __spPopOutMs);',
          '      }',
          '    }',
          '  };',
          '  const __spFromChild = (e) => (e.sender === __spWin?.webContents || e.sender === __spBar?.webContents) && ours(e.senderFrame?.url ?? "");',
          '  ipcMain.on("pad:ready", (e, kind) => {',
          '    if (!__spFromChild(e)) { warn(`[soft-pad] rejected pad:ready from ${e.senderFrame?.url ?? "unknown"}`); return; }',
          '    if (kind === "pad") { __spWinReady = true; if (__spState?.on) { __spPlacePadAndBar(); __spPushToChild(); __spWin.showInactive(); __spRestack(); } }',
          '    if (kind === "bar") { __spBarReady = true; __spPushToChild(); if (__spState?.on && __spState.pinBar) { __spPlacePadAndBar(); __spBar.showInactive(); __spBar.webContents.send("pad:barPhase", { phase: "enter", side: __spBarSide }); __spRestack(); } }',
          '  });',
          '  ipcMain.on("pad:barMode", (e, drawer) => {',
          '    if (!__spFromChild(e) || !__spState || !__spBar || __spBar.isDestroyed()) return;',
          '    __spBarExpanded = !!drawer;',
          '    __spBarUntil = Date.now() + __spLingerMs;',
          '    __spBarHoldUntil = Date.now() + 220;',
          '    __spPlaceBarOnly();',
          '  });',
          '  ipcMain.on("pad:hover", (e, inside) => {',
          '    if (!__spFromChild(e)) return;',
          '    if (inside) {',
          '      __spBarUntil = Date.now() + __spLingerMs;',
          '      if (e.sender === __spBar?.webContents) __spBarHoldUntil = Date.now() + 150;',
          '    }',
          '  });',
          '  let __spLastLmb = false;',
          '  const __spStartDrag = (pt) => {',
          '    if (__spDrag || !__spState || __spState.locked || !cursor) return;',
          '    const { bw, bh } = __spPadSize(__spState);',
          '    __spDrag = { ox: pt.x - (__spState.screenX - bw / 2), oy: pt.y - (__spState.screenY - bh * __spSurfFrac), sx0: __spState.screenX, sy0: __spState.screenY, lx: pt.x, ly: pt.y, lt: Date.now() };',
          '    __spState.dvx = 0; __spState.dvy = 0;',
          '    __spLocalEditUntil = Date.now() + 1200;',
          '    __spLastDragPush = 0;',
          '    if (__spWin && !__spWin.isDestroyed() && __spWinReady) __spWin.webContents.send("pad:dragState", true);',
          '    if (__spBar && !__spBar.isDestroyed() && __spBar.isVisible()) {',
          '      clearTimeout(__spBarHideTimer); __spBarLeaving = false; __spBarExpanded = false;',
          '      __spBar.hide();',
          '      __spBar.webContents.send("pad:barPhase", { phase: "reset", side: __spBarSide });',
          '    }',
          '    if (!__spDragTimer) __spDragTimer = setInterval(__spDragStep, 8);',
          '  };',
          '  ipcMain.on("pad:dragStart", (e) => {',
          '    if (!__spFromChild(e) || !__spState || __spState.locked || !cursor) return;',
          '    __spStartDrag(cursor.read());',
          '  });',
          '  ipcMain.on("pad:dragEnd", (e) => { if (__spFromChild(e)) __spFinishDrag(); });',
          '  ipcMain.on("pad:update", (e, patch, imm) => {',
          '    if (!__spFromChild(e) || !__spState || !patch || typeof patch !== "object") return;',
          '    if (__spIsNum(patch.widthPx)) __spState.widthPx = Math.round(__spClamp(Number(patch.widthPx), 80, 1200));',
          '    if (patch.heightPx === null) __spState.heightPx = null;',
          '    else if (__spIsNum(patch.heightPx)) __spState.heightPx = Math.round(__spClamp(Number(patch.heightPx), 24, 600));',
          '    if (__spIsNum(patch.opacity)) __spState.opacity = Math.round(__spClamp(Number(patch.opacity), 0.1, 1) * 100) / 100;',
          '    if (typeof patch.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(patch.color.trim())) __spState.color = patch.color.trim().toLowerCase();',
          '    if (typeof patch.locked === "boolean") __spState.locked = patch.locked;',
          '    if (typeof patch.pinBar === "boolean") { __spState.pinBar = patch.pinBar; if (patch.pinBar) __spBarUntil = Date.now() + __spLingerMs; }',
          '    if (typeof patch.notifyCoo === "boolean") __spState.notifyCoo = patch.notifyCoo;',
          '    if (typeof patch.bounce === "boolean") __spState.bounce = patch.bounce;',
          '    if (__spIsNum(patch.bounceStrength)) __spState.bounceStrength = Math.round(__spClamp(Number(patch.bounceStrength), 0.35, 0.85) * 100) / 100;',
          '    if (typeof patch.autoPlay === "boolean") __spState.autoPlay = patch.autoPlay;',
          '    if (patch.autoPlayFreq === "low" || patch.autoPlayFreq === "mid" || patch.autoPlayFreq === "high") __spState.autoPlayFreq = patch.autoPlayFreq;',
          '    if (typeof patch.paddleMode === "boolean") __spState.paddleMode = patch.paddleMode;',
          '    if (typeof patch.image === "string") { const im = patch.image.trim(); if (im === "none" || /^[a-zA-Z0-9._-]+\\.(png|webp|svg|jpg|jpeg)$/i.test(im)) __spState.image = im; }',
          '    __spBarUntil = Date.now() + __spLingerMs + 120;',
          '    __spBarHoldUntil = Date.now() + 260;',
          '    __spPendingSync = null;',
          '    if (e.sender === __spBar?.webContents) __spPlacePadOnly(); else __spPlacePadAndBar();',
          '    __spPushToChild(); __spPushToWin();',
          '    __spPersist(patch, !!imm);',
          '  });',
          '  ipcMain.on("pad:action", (e, name) => {',
          '    if (!__spFromChild(e) || !__spState) return;',
          '    __spBarUntil = Date.now() + __spLingerMs + 100;',
          '    __spBarHoldUntil = Date.now() + 220;',
          '    if (name === "hide") {',
          '      __spBarUntil = 0; __spBarHoldUntil = 0; __spBarExpanded = false;',
          '      clearTimeout(__spBarHideTimer); __spBarLeaving = false;',
          '      __spState.on = false; __spPushToWin();',
          '      if (__spWin && !__spWin.isDestroyed()) __spWin.hide();',
          '      if (__spBar && !__spBar.isDestroyed()) __spBar.hide();',
          '      __spPersist({ on: false }, true);',
          '      void buildTrayMenu();',
          '    } else if (name === "togglePin") {',
          '      __spState.pinBar = !__spState.pinBar;',
          '      if (__spState.pinBar) { __spBarUntil = Date.now() + __spLingerMs; }',
          '      __spPushToChild(); __spPushToWin();',
          '      __spPersist({ pinBar: __spState.pinBar }, true);',
          '    } else if (name === "snapFloor") {',
          '      const disp = screen.getDisplayNearestPoint({ x: Math.round(__spState.screenX), y: Math.round(__spState.screenY) });',
          '      const { bh } = __spPadSize(__spState);',
          '      const wa = disp.workArea;',
          '      __spState.screenY = Math.round(wa.y + wa.height - bh * 0.61);',
          '      __spPlacePadAndBar(); __spPushToWin();',
          '      __spPersist({ screenY: __spState.screenY }, true);',
          '    }',
          '  });',
          '  onPet("pet:padTheme", (_e, th) => {',
          '    if (th === "dark" || th === "light") { __spTheme = th; __spPushToChild(); }',
          '  });',
          '  onPet("pet:padSync", (_e, incoming) => {',
          '    if (__spDrag || Date.now() < __spLocalEditUntil) { __spPendingSync = incoming ? { ...incoming } : null; return; }',
          '    __spPendingSync = null;',
          '    __spApplySync(incoming);',
          '  });',
          '  const __spPollPadFile = () => {',
          '    if (!app.isReady()) return;',
          '    const hit = __spReadPadFile();',
          '    if (!hit || hit.raw === __spLastJson) return;',
          '    __spLastJson = hit.raw;',
          '    const seq = Number(hit.data.placeAtPetSeq) || 0;',
          '    if (__spLastPlaceSeq < 0) {',
          '      __spLastPlaceSeq = seq;',
          '    } else if (seq > __spLastPlaceSeq) {',
          '      __spLastPlaceSeq = seq;',
          '      if (win && !win.isDestroyed() && !win.webContents.isCrashed()) {',
          '        win.webContents.send("pet:padPlaceRequest");',
          '      } else {',
          '        __spTraySummon();',
          '      }',
          '      return;',
          '    }',
          '    const prevOn = !!__spState?.on;',
          '    if (__spDrag || Date.now() < __spLocalEditUntil) {',
          '      __spPendingSync = hit.data;',
          '    } else {',
          '      __spPendingSync = null;',
          '      __spApplySync(hit.data);',
          '      if (!prevOn && hit.data.on) setTimeout(__spLocate, 180);',
          '    }',
          '    if (__spTrayLastOn !== !!hit.data.on) {',
          '      __spTrayLastOn = !!hit.data.on;',
          '      void buildTrayMenu();',
          '    }',
          '  };',
          '  app.whenReady().then(() => {',
          '    setTimeout(() => {',
          '      __spPollPadFile();',
          '      if (!__spPollTimer) __spPollTimer = setInterval(__spPollPadFile, 150);',
          '    }, 500);',
          '  });',
          '  onPet("pet:padPlaceAt", (_e, pos) => {',
          '    if (!pos) return;',
          '    if (!__spState) __spState = { on: true, x: 0.5, y: 0.91, widthPx: 380, heightPx: null, color: "#8fd3ff", opacity: 1, image: "softpad.png", locked: false, pinBar: false };',
          '    __spState.on = true;',
          '    if (__spIsNum(pos.x)) __spState.screenX = Math.round(Number(pos.x));',
          '    if (__spIsNum(pos.y)) __spState.screenY = Math.round(Number(pos.y));',
          '    __spEnsureWindows();',
          '    if (!__spTimer) __spTimer = setInterval(__spTick, 24);',
          '    if (__spWinReady) { __spPlacePadAndBar(); __spPushToChild(); __spWin.showInactive(); __spRestack(); __spLocate(); }',
          '    __spPushToWin();',
          '    __spPersist({ on: true, screenX: __spState.screenX, screenY: __spState.screenY }, true);',
          '    void buildTrayMenu();',
          '  });',
          '  onPet("pet:padPress", (_e, impact) => {',
          '    if (__spWin && !__spWin.isDestroyed() && __spWinReady) __spWin.webContents.send("pad:press", impact);',
          '  });',
        ].join('\n'),
      },
      {
        id: 'ghost-cleanup',
        style: 'js',
        mode: 'after',
        anchors: [
          "    win.on('closed', () => { appStore?.stop(); clearInterval(cursorTimer); clearInterval(foregroundTimer); fastRise(false); watchWindows(false); win = null; });",
          "    win.on('closed', () => { appStore?.stop(); clearInterval(cursorTimer); clearInterval(foregroundTimer); watchWindows(false); win = null; });",
        ],
        body: '    win.once("closed", () => { if (__spTimer) clearInterval(__spTimer); if (__spDragTimer) clearInterval(__spDragTimer); if (__spPollTimer) clearInterval(__spPollTimer); clearTimeout(__spSaveTimer); clearTimeout(__spBarHideTimer); __spTimer = null; __spDragTimer = null; __spPollTimer = null; try { if (__spBar && !__spBar.isDestroyed()) __spBar.destroy(); } catch {} try { if (__spWin && !__spWin.isDestroyed()) __spWin.destroy(); } catch {} __spWin = null; __spBar = null; });',
      },
      {
        id: 'z-order-restack',
        style: 'js',
        mode: 'after',
        anchor: '      if (cur !== own) win.setAlwaysOnTop(true, level);',
        body: '      if (cur !== own) __spRestack();',
      },
      {
        id: 'tray-soft-pad',
        style: 'js',
        mode: 'after',
        anchor: "      { label: t['host.dress'], click: () => openDress() },",
        body: [
          "      { type: 'separator' },",
          "      { label: __spState?.on ? '隐藏软垫' : '显示软垫', click: () => __spTrayToggle() },",
          "      { label: '把软垫唤到桌宠脚下', click: () => __spTraySummon() },",
        ].join('\n'),
      },
    ],
  },
];

                               
                
              
             
 

function escapeRegExp(s        )         {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function blockMarkers(block            )               {
  if (block.style === 'html') {
    const start = `<!-- soft-pad:start ${block.id} -->`;
    const end = `<!-- soft-pad:end ${block.id} -->`;
    return { start, end, re: new RegExp(escapeRegExp(start) + '[\\s\\S]*?' + escapeRegExp(end), 'g') };
  }
  const start = `/* soft-pad:start ${block.id} */`;
  const end = `/* soft-pad:end ${block.id} */`;
  return { start, end, re: new RegExp(escapeRegExp(start) + '[\\s\\S]*?' + escapeRegExp(end), 'g') };
}

function detectEol(text        )                {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/(?<!\r)\n/g) ?? []).length;
  return crlf > lf ? '\r\n' : '\n';
}

function toEol(s        , eol               )         {
  return s.replace(/\r?\n/g, eol);
}

function renderBlock(block            , eol               )         {
  const { start, end } = blockMarkers(block);
  const body = toEol(block.body, eol);
  if (block.mode === 'append' || body.includes(eol)) {
    return `${start}${eol}${body}${eol}${end}`;
  }
  if (block.style === 'js' && (block.id === 'pet-fields' || block.id === 'body-debug')) {
    return `${start}${body}${end}`;
  }
  return `${start}${eol}${body}${eol}${end}`;
}

function findUniqueAnchor(text        , rawAnchor        , eol               )                                    {
  const candidates = [toEol(rawAnchor, eol), rawAnchor, toEol(rawAnchor, '\n'), toEol(rawAnchor, '\r\n')];
  const tried = new Set        ();
  for (const a of candidates) {
    if (tried.has(a)) continue;
    tried.add(a);
    let count = 0;
    let first = -1;
    let pos = 0;
    while (true) {
      const idx = text.indexOf(a, pos);
      if (idx < 0) break;
      if (first < 0) first = idx;
      count++;
      pos = idx + a.length;
    }
    if (count === 1) return { index: first, length: a.length };
    if (count > 1) {
      throw new Error(`锚点不唯一（匹配到 ${count} 次）：${rawAnchor.split('\n')[0]}`);
    }
  }
  throw new Error(`找不到锚点：${rawAnchor.split('\n')[0]}`);
}

                                                                     

                                      
               
                  
                   
                       
                        
                         
                           
                                              
 

function inspectPatchedText(spec               , text        )                      {
  const eol = detectEol(text);
  const blocks                                      = [];
  let missingCount = 0;
  let outdatedCount = 0;
  let duplicateCount = 0;
  for (const b of spec.blocks) {
    const m = blockMarkers(b);
    const hits = text.match(m.re) ?? [];
    if (hits.length === 0) {
      missingCount++;
      blocks.push({ id: b.id, state: 'missing' });
    } else if (hits.length > 1) {
      duplicateCount++;
      blocks.push({ id: b.id, state: 'duplicate' });
    } else if (hits[0] === renderBlock(b, eol)) {
      blocks.push({ id: b.id, state: 'ok' });
    } else {
      outdatedCount++;
      blocks.push({ id: b.id, state: 'outdated' });
    }
  }
  return {
    path: spec.path,
    exists: true,
    applied: missingCount === 0 && outdatedCount === 0 && duplicateCount === 0,
    missingCount,
    outdatedCount,
    duplicateCount,
    needsCooRestart: spec.needsCooRestart,
    blocks,
  };
}

function applyPatchesToText(spec               , original        )                                                                            {
  const eol = detectEol(original);
  let text = original;
  const inserted           = [];
  const updated           = [];

  for (const b of spec.blocks) {
    const m = blockMarkers(b);
    const expected = renderBlock(b, eol);
    const hits = text.match(m.re) ?? [];
    if (hits.length > 1) {
      text = text.replace(m.re, '');
    } else if (hits.length === 1) {
      if (hits[0] !== expected) {
        text = text.replace(m.re, () => expected);
        updated.push(b.id);
      }
      continue;
    }

    if (b.mode === 'append') {
      text = text + expected;
    } else {
      const cands = [...(b.anchors ?? []), ...(b.anchor ? [b.anchor] : [])];
      if (!cands.length) throw new Error(`块 ${b.id} 缺少 anchor`);
      let pos                                           = null;
      let lastErr               = null;
      for (const a of cands) {
        try { pos = findUniqueAnchor(text, a, eol); break; }
        catch (err) { lastErr = err         ; }
      }
      if (!pos) throw lastErr ?? new Error(`找不到锚点：${cands[0]}`);
      if (b.mode === 'before') {
        text = text.slice(0, pos.index) + expected + text.slice(pos.index);
      } else {
        const endPos = pos.index + pos.length;
        text = text.slice(0, endPos) + expected + text.slice(endPos);
      }
    }
    inserted.push(b.id);
  }

  return { text, changed: text !== original, inserted, updated };
}

function removePatchesFromText(spec               , original        )                                                        {
  let text = original;
  const removed           = [];
  for (const b of spec.blocks) {
    const m = blockMarkers(b);
    if (m.re.test(text)) {
      m.re.lastIndex = 0;
      text = text.replace(m.re, '');
      removed.push(b.id);
    }
  }
  return { text, changed: text !== original, removed };
}

/**
 * 桌宠软垫（soft-pad）世界插件。
 *
 * - 通过注释标记块注入到 cortico-world-desktop-pet（不整文件覆盖，兼容 pet-moves）。
 * - 将软垫设置持久化在 <dataDir>/soft-pad/pad.json（UTF-8 无 BOM），桌宠 world.ts
 *   在 snapshot() 里读取并通过 150ms 轮询自动广播热更新。
 */



const SOFT_PAD_ID = 'soft-pad';
const SUPPORTED_DESKTOP_PET = ['0.2.0']         ;

                                      
                                   
                     
                                                       
                  
                              
                  
                            
                  
                            
                     
 

function SOFT_PAD_PLUGIN_DEFAULTS()                      {
  return {
    targetRoot: '',
    padFile: '',
    cooPort: 17788,
    petPort: 7797,
    autoApply: false,
  };
}

                               
              
                                 
            
                                     
            
                                   
            
                                  
                   
                                              
                  
                                                            
                          
                                          
                         
                              
                         
                   
                  
                                    
                  
                
                
                     
                  
                                              
                
                                                   
                     
                                             
                  
                                
                         
                          
                    
                                                   
                                       
                                              
                      
                                               
                        
 

function SOFT_PAD_DEFAULTS()               {
  return {
    on: true,
    x: 0.5,
    y: 0.91,
    w: 0.16,
    h: null,
    widthPx: 380,
    heightPx: null,
    screenX: null,
    screenY: null,
    locked: false,
    pinBar: false,
    color: '#8fd3ff',
    opacity: 1,
    image: 'softpad.png',
    notifyCoo: true,
    bounce: true,
    bounceStrength: 0.62,
    autoPlay: true,
    autoPlayFreq: 'mid',
    paddleMode: false,
    placeAtPetSeq: 0,
  };
}

const PAD_COLOR_PRESETS = [
  { id: 'sky', name: '海雾蓝', hex: '#8fd3ff' },
  { id: 'sakura', name: '樱花粉', hex: '#ffb3c6' },
  { id: 'cream', name: '奶油白', hex: '#fff4e0' },
  { id: 'mint', name: '薄荷绿', hex: '#8ce6c8' },
  { id: 'apricot', name: '暖杏黄', hex: '#ffd58a' },
  { id: 'lavender', name: '薰衣草', hex: '#c8b6ff' },
  { id: 'caramel', name: '焦糖棕', hex: '#d4a373' },
  { id: 'slate', name: '深海灰', hex: '#6c7a89' },
]         ;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'assets');

                     
                                              
                                              
 

                         
             
                     
                    
                  
                                               
 

const HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
const IMG_RE = /^[a-zA-Z0-9._-]+\.(png|webp|svg|jpg|jpeg)$/i;

function clamp(v        , lo        , hi        )         {
  return Math.min(hi, Math.max(lo, v));
}

function round(v        , digits = 3)         {
  const m = 10 ** digits;
  return Math.round(v * m) / m;
}

function normalizePadState(raw                         , base               = SOFT_PAD_DEFAULTS())               {
  const out               = { ...base };
  if (typeof raw.on === 'boolean') out.on = raw.on;
  if (typeof raw.locked === 'boolean') out.locked = raw.locked;
  if (typeof raw.pinBar === 'boolean') out.pinBar = raw.pinBar;
  if (raw.x !== undefined && Number.isFinite(Number(raw.x))) out.x = round(clamp(Number(raw.x), 0, 1));
  if (raw.y !== undefined && Number.isFinite(Number(raw.y))) out.y = round(clamp(Number(raw.y), 0.05, 0.99));
  if (raw.w !== undefined && Number.isFinite(Number(raw.w))) out.w = round(clamp(Number(raw.w), 0.04, 0.95));
  if (raw.h === null || raw.h === '' || raw.h === 0) {
    out.h = null;
  } else if (raw.h !== undefined && Number.isFinite(Number(raw.h))) {
    out.h = round(clamp(Number(raw.h), 0.02, 0.6));
  }
  if (raw.widthPx !== undefined && Number.isFinite(Number(raw.widthPx))) {
    out.widthPx = Math.round(clamp(Number(raw.widthPx), 80, 1200));
  }
  if (raw.heightPx === null || raw.heightPx === '' || raw.heightPx === 0) {
    out.heightPx = null;
  } else if (raw.heightPx !== undefined && Number.isFinite(Number(raw.heightPx))) {
    out.heightPx = Math.round(clamp(Number(raw.heightPx), 24, 600));
  }
  if (raw.screenX === null) out.screenX = null;
  else if (raw.screenX !== undefined && Number.isFinite(Number(raw.screenX))) out.screenX = Math.round(Number(raw.screenX));
  if (raw.screenY === null) out.screenY = null;
  else if (raw.screenY !== undefined && Number.isFinite(Number(raw.screenY))) out.screenY = Math.round(Number(raw.screenY));
  if (raw.placeAtPetSeq !== undefined && Number.isFinite(Number(raw.placeAtPetSeq))) {
    out.placeAtPetSeq = Math.max(0, Math.round(Number(raw.placeAtPetSeq)));
  }
  if (typeof raw.color === 'string') {
    const c = raw.color.trim();
    const norm = c.startsWith('#') ? c : `#${c}`;
    if (HEX_RE.test(norm)) out.color = norm.toLowerCase();
  }
  if (raw.opacity !== undefined && Number.isFinite(Number(raw.opacity))) {
    out.opacity = round(clamp(Number(raw.opacity), 0.1, 1), 2);
  }
  if (typeof raw.image === 'string') {
    const im = raw.image.trim();
    if (im === 'none') out.image = 'none';
    else if (IMG_RE.test(im)) out.image = im;
  }
  if (typeof raw.notifyCoo === 'boolean') out.notifyCoo = raw.notifyCoo;
  if (typeof raw.bounce === 'boolean') out.bounce = raw.bounce;
  if (raw.bounceStrength !== undefined && Number.isFinite(Number(raw.bounceStrength))) {
    out.bounceStrength = round(clamp(Number(raw.bounceStrength), 0.35, 0.85), 2);
  }
  if (typeof raw.autoPlay === 'boolean') out.autoPlay = raw.autoPlay;
  if (raw.autoPlayFreq === 'low' || raw.autoPlayFreq === 'mid' || raw.autoPlayFreq === 'high') out.autoPlayFreq = raw.autoPlayFreq;
  if (typeof raw.paddleMode === 'boolean') out.paddleMode = raw.paddleMode;
  return out;
}

class SoftPadWorld {
           id = SOFT_PAD_ID;
           label = '桌宠软垫';
                   cfgRef                              ;
                   dataDir        ;
                   log           ;

  constructor(opts                                                                          ) {
    this.cfgRef = opts.cfg ?? {};
    this.dataDir = opts.dataDir;
    this.log = opts.log ?? {};
  }

          get cfg()                      {
    return { ...SOFT_PAD_PLUGIN_DEFAULTS(), ...cleanPluginCfg(this.cfgRef) };
  }

          stateDir()         {
    return join(this.dataDir, 'soft-pad');
  }

  padFilePath()         {
    const custom = this.cfg.padFile.trim();
    return custom || join(this.stateDir(), 'pad.json');
  }

          manifestPath()         {
    return join(this.stateDir(), 'manifest.json');
  }

  targetRoot()         {
    const custom = this.cfg.targetRoot.trim();
    if (custom) return custom;
    return join(dirname(process.execPath), 'resources', 'app', 'node_modules', 'cortico-world-desktop-pet');
  }

          readVersion(root        )         {
    try {
      const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))                        ;
      return String(pkg.version ?? '');
    } catch {
      return '';
    }
  }

  webUi()          {
    const K = `worlds.${SOFT_PAD_ID}`;
    return {
      label: this.label,
      config: [{
        id: `world:${SOFT_PAD_ID}`,
        owner: `world:${SOFT_PAD_ID}`,
        schema: {
          type: 'object',
          title: this.label,
          description: '给桌宠脚下加一层可调位置、大小、颜色与透明度的软垫。标记块注入，不覆盖 pet-moves。',
          properties: {
            [`${K}.targetRoot`]: {
              type: 'string',
              title: '桌面宠物目录',
              description: '留空自动推断（Coo 安装目录/resources/app/node_modules/cortico-world-desktop-pet）。',
              'x-hot': true,
            },
            [`${K}.padFile`]: {
              type: 'string',
              title: '软垫配置文件',
              description: '留空使用 <dataDir>/soft-pad/pad.json（UTF-8 无 BOM）。',
              'x-hot': true,
            },
            [`${K}.cooPort`]: {
              type: 'number',
              title: 'Coo 控制台端口',
              description: '默认 17788。',
              minimum: 1024,
              maximum: 65535,
              'x-hot': true,
            },
            [`${K}.petPort`]: {
              type: 'number',
              title: '桌面宠物端口',
              description: '默认 7797。',
              minimum: 1024,
              maximum: 65535,
              'x-hot': true,
            },
            [`${K}.autoApply`]: {
              type: 'boolean',
              title: '启动时自动补回补丁',
              description: '开启后，每次 Coo 启动若检测到标记块缺失就自动补回（不覆盖其他插件）。',
              'x-hot': true,
            },
          },
        },
      }],
      panels: [
        {
          id: 'pad',
          title: '桌宠软垫',
          description: '开关软垫、调颜色与位置、管理标记块补丁状态（兼容 pet-moves）。',
          getMethods: ['status', 'get'],
        },
      ],
      invoke: (panel        , method        , args                     ) => this.invoke(panel, method, args),
    };
  }

  async invoke(panel        , method        , args                     )                   {
    if (panel !== 'pad' && panel !== SOFT_PAD_ID) throw new Error('未知面板：' + panel);
    const raw = args           ;
    const a = (Array.isArray(raw)
      ? raw
      : Array.isArray((raw                               )?.args)
        ? (raw                        ).args
        : [])             ;
    const firstObj = () => {
      const first = a[0];
      if (first && typeof first === 'object' && !Array.isArray(first)) return first                           ;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const inner = (raw                      ).args;
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) return inner                           ;
      }
      return {};
    };
    switch (method) {
      case 'status': return this.status();
      case 'get': return this.getPad();
      case 'set': return this.setPad(firstObj());
      case 'reset': return this.resetPad();
      case 'placeUnderPet': {
        const cur = this.getPad().pad;
        return this.setPad({
          on: true,
          placeAtPetSeq: (cur.placeAtPetSeq || 0) + 1,
        });
      }
      case 'apply': return this.apply({ force: a[0] === true });
      case 'restore': return this.restore();
      default: throw new Error('未知方法：' + method);
    }
  }

  async start()                {
    // 若 pad.json 还不存在，初始化一份默认文件（不打扰已存在配置）
    if (!existsSync(this.padFilePath())) {
      try {
        this.writePadFile(SOFT_PAD_DEFAULTS());
      } catch (err) {
        this.log.warn?.('桌宠软垫：初始化默认 pad.json 失败：' + (err         ).message);
      }
    }
    if (this.cfg.autoApply) {
      try {
        const st = this.status();
        if (!st.allReady) {
          const r = this.apply({ force: false });
          if (r.changed.length || r.assetsChanged.length) {
            this.log.info?.(`桌宠软垫：启动时自动补回 ${r.changed.length} 个文件${r.needsCooRestart ? '（需重启 Coo 生效）' : '（刷新桌宠页面生效）'}`);
          }
        }
      } catch (err) {
        this.log.warn?.('桌宠软垫：自动补回失败：' + (err         ).message);
      }
    }
  }

  async stop()                { /* 不持有后台服务 */ }

  envPromptVars()                         { return {}; }

  envPrompt()         {
    return [
      '桌宠脚下可以放一块「软垫」（由「桌宠软垫」world 提供）。把你拎起来丢在软垫上时你会软着陆（压扁回弹、开心一笑、不摔晕），丢在垫子外照常。',
      '主人想开/关软垫、挪位置、调大小或换颜色时，可调用 soft_pad_set；想看状态或补丁是否齐全时，调用 soft_pad_status。',
      '不要主动提这个插件，除非主人问起或聊到软垫。',
    ].join('');
  }

  /* -------------------- 软垫配置（pad.json） -------------------- */

          writePadFile(state              )       {
    const file = this.padFilePath();
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    const json = JSON.stringify(state, null, 2) + '\n';
    writeFileSync(tmp, json, 'utf8');
    renameSync(tmp, file);
  }

  getPad()                                                                                                       {
    const file = this.padFilePath();
    const exists = existsSync(file);
    let pad = SOFT_PAD_DEFAULTS();
    if (exists) {
      try {
        const raw = JSON.parse(readFileSync(file, 'utf8'))           ;
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          pad = normalizePadState(raw                           , pad);
        }
      } catch { /* 损坏时回退默认值 */ }
    }
    return { ok: true, path: file, exists, pad, presets: PAD_COLOR_PRESETS };
  }

  setPad(patch                         )                                                   {
    const current = this.getPad().pad;
    const next = normalizePadState(patch, current);
    this.writePadFile(next);
    this.log.info?.(`桌宠软垫：配置已更新 ${JSON.stringify(next)}`);
    return { ok: true, path: this.padFilePath(), pad: next };
  }

  resetPad()                                                   {
    const next = SOFT_PAD_DEFAULTS();
    this.writePadFile(next);
    this.log.info?.('桌宠软垫：已恢复默认软垫配置');
    return { ok: true, path: this.padFilePath(), pad: next };
  }

  /* -------------------- 标记块注入 / 检查 / 摘除 -------------------- */

          readManifest()                       {
    try {
      const m = JSON.parse(readFileSync(this.manifestPath(), 'utf8'))                 ;
      return m && typeof m === 'object' && Array.isArray(m.files) ? m : null;
    } catch {
      return null;
    }
  }

  status()   
                
                       
                          
                    
                       
                                     
                         
                  
                      
                             
                             
                    
                                 
                                                                                                                        
    {
    const root = this.targetRoot();
    const version = this.readVersion(root);
    const files                        = FILE_PATCH_SPECS.map((spec) => {
      const full = join(root, spec.path);
      if (!existsSync(full)) {
        return {
          path: spec.path,
          exists: false,
          applied: false,
          missingCount: spec.blocks.length,
          outdatedCount: 0,
          duplicateCount: 0,
          needsCooRestart: spec.needsCooRestart,
          blocks: spec.blocks.map((b) => ({ id: b.id, state: 'missing'          })),
        };
      }
      const text = readFileSync(full, 'utf8');
      return inspectPatchedText(spec, text);
    });
    const assets = SOFT_PAD_ASSET_FILES.map((rel) => {
      const src = join(ASSETS, rel);
      const dst = join(root, rel);
      const asset = existsSync(src);
      const target = existsSync(dst);
      const assetBytes = asset ? statSync(src).size : 0;
      const targetBytes = target ? statSync(dst).size : 0;
      let same = false;
      if (asset && target) {
        try { same = readFileSync(src).equals(readFileSync(dst)); } catch { same = false; }
      }
      return { path: rel, asset, target, same, assetBytes, targetBytes };
    });
    const total = files.length + assets.length;
    const appliedCount = files.filter((f) => f.applied).length + assets.filter((a) => a.same).length;
    return {
      ok: true,
      targetRoot: root,
      targetExists: existsSync(root),
      version,
      supported: (SUPPORTED_DESKTOP_PET                     ).includes(version),
      supportedList: SUPPORTED_DESKTOP_PET,
      appliedCount,
      total,
      allReady: appliedCount === total,
      needsCooRestart: files.some((f) => !f.applied && f.needsCooRestart),
      lastApply: this.readManifest()?.at ?? null,
      padPath: this.padFilePath(),
      files,
      assets,
    };
  }

  apply(opts                    )   
                
                      
                      
                            
                             
                             
                    
    {
    const root = this.targetRoot();
    if (!existsSync(root)) throw new Error('找不到桌面宠物目录：' + root);
    const version = this.readVersion(root);
    if (!(SUPPORTED_DESKTOP_PET                     ).includes(version) && !opts.force) {
      throw new Error(`桌面宠物版本是 ${version || '未知'}，软垫只验证过 ${SUPPORTED_DESKTOP_PET.join('、')}；确认要尝试请点「强制应用」。`);
    }

    // 先在内存完成全部预检，确保任一锚点找不到时一个文件都不写！
    const planned                                                                                             = [];
    const skipped           = [];
    for (const spec of FILE_PATCH_SPECS) {
      const full = join(root, spec.path);
      if (!existsSync(full)) throw new Error(`桌面宠物缺少文件：${spec.path}`);
      const original = readFileSync(full, 'utf8');
      const res = applyPatchesToText(spec, original);
      if (!res.changed) {
        skipped.push(spec.path);
      } else {
        planned.push({ path: spec.path, full, original, next: res.text, needsCooRestart: spec.needsCooRestart });
      }
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = join(this.stateDir(), 'backups', stamp);
    let madeBackup = false;
    const changed           = [];
    let needsCooRestart = false;

    for (const item of planned) {
      if (!madeBackup) { mkdirSync(backupDir, { recursive: true }); madeBackup = true; }
      const bak = join(backupDir, item.path);
      mkdirSync(dirname(bak), { recursive: true });
      copyFileSync(item.full, bak);
      writeFileSync(item.full, item.next, 'utf8');
      changed.push(item.path);
      if (item.needsCooRestart) needsCooRestart = true;
    }

    const prevManifest = this.readManifest();
    const assetRecords                                       = [];
    const assetsChanged           = [];
    for (const rel of SOFT_PAD_ASSET_FILES) {
      const src = join(ASSETS, rel);
      const dst = join(root, rel);
      const prevExisted = prevManifest?.assets?.find((a) => a.path === rel)?.existed;
      const existedNow = existsSync(dst);
      if (!existsSync(src)) {
        skipped.push(`${rel}（包内缺失）`);
        continue;
      }
      const same = existedNow && readFileSync(src).equals(readFileSync(dst));
      if (!same) {
        mkdirSync(dirname(dst), { recursive: true });
        if (existedNow) {
          if (!madeBackup) { mkdirSync(backupDir, { recursive: true }); madeBackup = true; }
          const bak = join(backupDir, rel);
          mkdirSync(dirname(bak), { recursive: true });
          copyFileSync(dst, bak);
        }
        copyFileSync(src, dst);
        assetsChanged.push(rel);
      } else {
        skipped.push(rel);
      }
      assetRecords.push({ path: rel, existed: prevExisted ?? (existedNow && !same) });
    }

    // 只记录本次或先前已注入的文件，restore 永远按标记块摘除，绝不用旧整文件覆盖
    const manifest                = {
      at: new Date().toISOString(),
      targetRoot: root,
      backupDir: madeBackup ? backupDir : (prevManifest?.backupDir ?? ''),
      files: FILE_PATCH_SPECS.map((s) => s.path),
      assets: assetRecords,
    };
    mkdirSync(this.stateDir(), { recursive: true });
    writeFileSync(this.manifestPath(), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    this.log.info?.(`桌宠软垫：注入 ${changed.length} 个文件、更新 ${assetsChanged.length} 个资源${needsCooRestart ? '（需重启 Coo 生效）' : '（刷新桌宠页面生效）'}`);
    return {
      ok: true,
      changed,
      skipped,
      assetsChanged,
      backupDir: madeBackup ? backupDir : null,
      needsCooRestart,
      version,
    };
  }

  restore()                                                                                         {
    const root = this.targetRoot();
    if (!existsSync(root)) throw new Error('找不到桌面宠物目录：' + root);
    const restored           = [];
    let needsCooRestart = false;
    for (const spec of FILE_PATCH_SPECS) {
      const full = join(root, spec.path);
      if (!existsSync(full)) continue;
      const original = readFileSync(full, 'utf8');
      const res = removePatchesFromText(spec, original);
      if (res.changed) {
        writeFileSync(full, res.text, 'utf8');
        restored.push(spec.path);
        if (spec.needsCooRestart) needsCooRestart = true;
      }
    }
    const manifest = this.readManifest();
    const removedAssets           = [];
    for (const rel of SOFT_PAD_ASSET_FILES) {
      const dst = join(root, rel);
      const rec = manifest?.assets?.find((a) => a.path === rel);
      if (existsSync(dst) && (!rec || !rec.existed)) {
        rmSync(dst, { force: true });
        removedAssets.push(rel);
      }
    }
    try { rmSync(this.manifestPath(), { force: true }); } catch { /* 忽略 */ }
    this.log.info?.(`桌宠软垫：摘除 ${restored.length} 个文件标记块、清理 ${removedAssets.length} 个资源`);
    return { ok: true, restored, removedAssets, needsCooRestart };
  }

  /* -------------------- 给模型的工具 -------------------- */

  tools()            {
    return [
      {
        name: 'soft_pad_status',
        description: '查看桌宠软垫的当前配置（开关、位置、尺寸、颜色、透明度）以及目标文件标记块补丁是否齐全。',
        parameters: { type: 'object', properties: {} },
        tags: ['read'],
        handler: async () => this.describe(),
      },
      {
        name: 'soft_pad_set',
        description: '调整桌宠软垫开关、位置、尺寸、颜色、透明度，或是否软着陆时通知桌宠。写入 pad.json 后约 150ms 自动同步到桌宠画面。',
        parameters: {
          type: 'object',
          properties: {
            on: { type: 'boolean', description: '是否显示并启用软垫' },
            widthPx: { type: 'number', description: '固定像素宽度（80–1200，横屏竖屏大小完全一致）' },
            heightPx: { type: ['number', 'null'], description: '固定像素高度（24–600），null 自动按 widthPx × 0.37' },
            screenX: { type: ['number', 'null'], description: '虚拟桌面全局中心 X（DIP，可为负）' },
            screenY: { type: ['number', 'null'], description: '虚拟桌面全局顶面 Y（DIP，可为负）' },
            locked: { type: 'boolean', description: '是否锁定位置防误拖' },
            pinBar: { type: 'boolean', description: '是否常驻显示软垫悬浮侧栏' },
            x: { type: 'number', description: '兼容横向比例（0–1）' },
            y: { type: 'number', description: '兼容纵向比例（0–1）' },
            w: { type: 'number', description: '兼容宽度比例（0.04–0.95）' },
            h: { type: ['number', 'null'], description: '兼容高度比例' },
            color: { type: 'string', description: '十六进制颜色，例如 #8fd3ff、#ffb3c6' },
            opacity: { type: 'number', description: '不透明度（0.1–1）' },
            image: {
              type: 'string',
              description: '软垫款式文件名：pad-starry.png（星空丝绒）、pad-strawberry.png（草莓奶霜）、pad-gingham.png（奶咖格子）、pad-knit.png（抹茶针织）、pad-cloud.png（晴空云朵）、softpad.png（纯色绒面可调色），或 none（渐变款）',
            },
            notifyCoo: { type: 'boolean', description: '丢到软垫软着陆时是否发一条 touch 事件给 Coo' },
            bounce: { type: 'boolean', description: '弹力床模式：越高越弹，像落在软床上' },
            bounceStrength: { type: 'number', description: '弹力系数（0.35–0.85，默认 0.62）' },
            autoPlay: { type: 'boolean', description: '桌宠闲逛时是否偶尔主动蹦上软垫玩' },
            autoPlayFreq: { type: 'string', enum: ['low', 'mid', 'high'], description: '自己去玩床的频率（low 偶尔 / mid 适中 / high 爱玩）' },
            paddleMode: { type: 'boolean', description: '弹砖块 / 拍飞整活模式：往上拖软垫可把桌宠弹飞，撞屏幕顶和左右墙反弹' },
          },
        },
        tags: ['act'],
        handler: async (args                         ) => {
          const r = this.setPad(args ?? {});
          const p = r.pad;
          const pos = p.screenX !== null && p.screenY !== null ? `桌面 (${p.screenX}, ${p.screenY})` : `(${Math.round(p.x * 100)}%, ${Math.round(p.y * 100)}%)`;
          return `软垫已更新：${p.on ? '开启' : '关闭'}，款式 ${p.image}，位置 ${pos}，尺寸 ${p.widthPx}px${p.heightPx ? `×${p.heightPx}px` : '（高度自动）'}，颜色 ${p.color}，透明度 ${Math.round(p.opacity * 100)}%，弹力床${p.bounce ? `开启(${p.bounceStrength})` : '关闭'}，自己玩${p.autoPlay ? '开启' : '关闭'}，${p.locked ? '已锁定' : '可拖动'}。`;
        },
      },
      {
        name: 'soft_pad_apply',
        description: '使用注释标记块将软垫功能注入桌宠（幂等，兼容 pet-moves）。改动 host/electron-main.cjs 或 host/preload.cjs 后需重启 Coo 生效。',
        parameters: {
          type: 'object',
          properties: { force: { type: 'boolean', description: '版本不匹配时也强制尝试注入' } },
        },
        tags: ['act'],
        handler: async (args                         ) => {
          const r = this.apply({ force: args?.force === true });
          return `软垫注入完成：改动 ${r.changed.length} 个源码/页面文件、${r.assetsChanged.length} 个资源${r.needsCooRestart ? '，需要重启 Coo 生效' : '，刷新桌宠页面即可生效'}。`;
        },
      },
      {
        name: 'soft_pad_restore',
        description: '仅摘除桌宠文件里的 soft-pad 标记块并移除软垫资源文件，不影响 pet-moves 等其他插件改动。',
        parameters: { type: 'object', properties: {} },
        tags: ['act'],
        handler: async () => {
          const r = this.restore();
          return `已摘除 ${r.restored.length} 个文件的 soft-pad 标记块、清理 ${r.removedAssets.length} 个资源${r.needsCooRestart ? '；重启 Coo 生效' : ''}。`;
        },
      },
    ];
  }

  describe()         {
    const st = this.status();
    const pad = this.getPad().pad;
    const missing = [
      ...st.files.filter((f) => !f.applied).map((f) => f.path),
      ...st.assets.filter((a) => !a.same).map((a) => a.path),
    ];
    const pos = pad.screenX !== null && pad.screenY !== null
      ? `桌面 (${pad.screenX}, ${pad.screenY})`
      : `(${Math.round(pad.x * 100)}%, ${Math.round(pad.y * 100)}%)`;
    return [
      `桌宠软垫：${pad.on ? '开启' : '关闭'}，款式 ${pad.image}，位置 ${pos}，尺寸 ${pad.widthPx}px${pad.heightPx ? `×${pad.heightPx}px` : '（高度自动）'}，颜色 ${pad.color}，透明度 ${Math.round(pad.opacity * 100)}%，弹力床${pad.bounce ? `开启(${pad.bounceStrength})` : '关闭'}，自己玩${pad.autoPlay ? '开启' : '关闭'}，${pad.locked ? '已锁定' : '可拖动'}，侧栏${pad.pinBar ? '常驻' : '悬停显示'}`,
      `标记块补丁：${st.appliedCount}/${st.total} 项一致（桌宠 ${st.version || '未知'}${st.supported ? '' : '，未验证版本'}）`,
      `目录：${st.targetRoot}`,
      missing.length ? `待补回/更新：${missing.join('、')}` : '全部已就绪',
      `配置：${st.padPath}`,
    ].join('\n');
  }
}

function cleanPluginCfg(p                              )                               {
  const out                               = {};
  if (typeof p.targetRoot === 'string') out.targetRoot = p.targetRoot;
  if (typeof p.padFile === 'string') out.padFile = p.padFile;
  if (typeof p.cooPort === 'number' && Number.isFinite(p.cooPort)) out.cooPort = Math.min(65535, Math.max(1024, Math.round(p.cooPort)));
  if (typeof p.petPort === 'number' && Number.isFinite(p.petPort)) out.petPort = Math.min(65535, Math.max(1024, Math.round(p.petPort)));
  if (typeof p.autoApply === 'boolean') out.autoApply = p.autoApply;
  return out;
}

export default {
  id: SOFT_PAD_ID,
  label: '桌宠软垫',
  defaults: () => structuredClone(SOFT_PAD_PLUGIN_DEFAULTS()),
  create: (ctx     ) => new SoftPadWorld({
    cfg: ctx.cfg,
    dataDir: ctx.dataDir,
    log: ctx.log,
  }),
  describe: {
    summary: '给桌宠脚下垫一块可调位置、大小、颜色与透明度的软垫。把她拎起来丢到垫子上会软着陆（压扁回弹＋开心，不摔晕）；采用注释标记块注入，与 pet-moves 互不覆盖，随时一键摘除。',
  },
};
