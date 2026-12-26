(() => {
  const cv = document.getElementById('cv');
  const halo = document.getElementById('halo');
  const ctx = cv.getContext('2d');
  let cur = { color: '#8fd3ff', opacity: 1, image: 'softpad.png', locked: false, widthPx: 380 };
  let texSrc = '', texLoadedSrc = '', texData = null, texW = 0, texH = 0;
  const texCache = new Map();
  let tintedCanvas = null, lastTintKey = '';
  let pressTimer = 0, locateTimer = 0, dragging = false;

  const isSkin = (urlOrName) => /(^|\/)pad-[a-z0-9_-]+\.(png|webp)$/i.test(String(urlOrName || ''));

  function parseHex(hex) {
    let h = String(hex || '#8fd3ff').trim().replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return [143, 211, 255];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function loadTex(name) {
    const safe = /^[a-zA-Z0-9._-]+\.(png|webp|svg|jpg|jpeg)$/i.test(name) ? name : 'softpad.png';
    const url = `/web/${safe}`;
    if (texSrc === url) return;
    texSrc = url;
    const hit = texCache.get(url);
    if (hit) {
      texLoadedSrc = url;
      texW = hit.w; texH = hit.h; texData = hit.data;
      return;
    }
    const im = new Image();
    im.onload = () => {
      const w = im.naturalWidth || 768;
      const h = im.naturalHeight || 287;
      let data = null;
      try {
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d');
        octx.drawImage(im, 0, 0, w, h);
        data = octx.getImageData(0, 0, w, h).data;
      } catch {
        data = null;
      }
      if (data) texCache.set(url, { w, h, data });
      if (texSrc !== url) return;
      texLoadedSrc = url;
      texW = w; texH = h; texData = data;
      draw();
    };
    im.onerror = () => {
      if (texSrc === url) { texLoadedSrc = ''; texData = null; draw(); }
    };
    im.src = url;
  }

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  function hash2i(x, y) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function drawFallback(w, h, r, g, b) {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.fillStyle = 'rgba(14, 18, 30, 0.22)';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.905, w * 0.43, h * 0.068, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const padX = w * 0.03, padY = h * 0.06;
    const rw = w - padX * 2, rh = h - padY * 2 - h * 0.07;
    const rad = Math.min(rw * 0.24, rh * 0.46);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(padX, padY, rw, rh, rad);
    else ctx.rect(padX, padY, rw, rh);
    const grad = ctx.createLinearGradient(0, padY, 0, padY + rh);
    grad.addColorStop(0, `rgb(${Math.min(255, Math.round(r + (255 - r) * 0.34))},${Math.min(255, Math.round(g + (255 - g) * 0.34))},${Math.min(255, Math.round(b + (255 - b) * 0.34))})`);
    grad.addColorStop(0.58, `rgb(${r},${g},${b})`);
    grad.addColorStop(1, `rgb(${Math.round(r * 0.68)},${Math.round(g * 0.68)},${Math.round(b * 0.68)})`);
    ctx.fillStyle = grad;
    ctx.fill();
    const shine = ctx.createRadialGradient(w * 0.5, padY + rh * 0.24, 2, w * 0.5, padY + rh * 0.24, rw * 0.36);
    shine.addColorStop(0, 'rgba(255,255,255,0.34)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.fill();
  }

  function buildVelvetCanvas(cr, cg, cb) {
    const off = document.createElement('canvas');
    off.width = texW;
    off.height = texH;
    const octx = off.getContext('2d');
    const out = octx.createImageData(texW, texH);
    const dst = out.data;

    // Harmonized illustration ink color (keeps line art crisp & rich)
    const inkR = 36 + cr * 0.17;
    const inkG = 34 + cg * 0.16;
    const inkB = 46 + cb * 0.18;

    // Deepened, richer velvet shadow fold tone (non-muddy)
    const shR = Math.pow(cr / 255, 1.42) * 0.56 * 255;
    const shG = Math.pow(cg / 255, 1.42) * 0.56 * 255;
    const shB = Math.pow(cb / 255, 1.36) * 0.60 * 255;

    // Warm creamy velvet top highlight
    const hiR = cr + (255 - cr) * 0.34;
    const hiG = cg + (255 - cg) * 0.32;
    const hiB = cb + (255 - cb) * 0.28;

    const invW = 1 / texW, invH = 1 / texH;
    for (let y = 0; y < texH; y++) {
      const vf = y * invH;
      const ny = (vf - 0.28) / 0.34;
      const ny2 = ny * ny;
      const sd1y = (vf - 0.913) / 0.068;
      const sd1y2 = sd1y * sd1y;
      const sd2y = (vf - 0.922) / 0.038;
      const sd2y2 = sd2y * sd2y;
      const rim = vf > 0.72 ? smoothstep(0.72, 0.93, vf) * 0.08 : 0;
      const row = y * texW * 4;
      for (let x = 0; x < texW; x++) {
        const i = row + x * 4;
        const xf = x * invW;

        // Two-layer grounded contact shadow (baked once per color -> zero drag cost)
        let sa = 0;
        const sx1 = (xf - 0.5) / 0.44;
        const d1 = sx1 * sx1 + sd1y2;
        if (d1 < 1) {
          const k1 = 1 - d1;
          sa = k1 * k1 * 0.24;
        }
        const sx2 = (xf - 0.5) / 0.36;
        const d2 = sx2 * sx2 + sd2y2;
        if (d2 < 1) {
          const k2 = 1 - d2;
          sa = Math.min(0.42, sa + k2 * k2 * 0.26);
        }

        const aByte = texData[i + 3];
        if (aByte === 0) {
          if (sa > 0.002) {
            dst[i] = 14;
            dst[i + 1] = 18;
            dst[i + 2] = 30;
            dst[i + 3] = Math.round(sa * 255);
          }
          continue;
        }

        const gray = texData[i] / 255;
        const bodyT = smoothstep(0.48, 0.91, gray);
        const hiT = smoothstep(0.84, 1.0, gray);
        let bR = shR + (cr - shR) * bodyT;
        let bG = shG + (cg - shG) * bodyT;
        let bB = shB + (cb - shB) * bodyT;
        bR = bR + (hiR - bR) * hiT * 0.72;
        bG = bG + (hiG - bG) * hiT * 0.72;
        bB = bB + (hiB - bB) * hiT * 0.72;

        // Soft overhead velvet crown bloom
        const nx = (xf - 0.5) / 0.42;
        const sheen = Math.max(0, 1 - (nx * nx + ny2)) * 0.14 * bodyT;
        bR += (255 - bR) * sheen;
        bG += (255 - bG) * sheen;
        bB += (255 - bB) * sheen;

        // Organic brushed peach-skin micro-nap grain inside solid body only
        const inkMix = smoothstep(0.30, 0.62, gray);
        const nap = (hash2i(x, y) - 0.5) * 4.4 * inkMix * (1 - hiT * 0.35);
        let rr = inkR + (bR - inkR) * inkMix + nap;
        let gg = inkG + (bG - inkG) * inkMix + nap;
        let bb = inkB + (bB - inkB) * inkMix + nap;

        if (rim > 0) {
          const rm = rim * inkMix;
          rr *= 1 - rm;
          gg *= 1 - rm;
          bb *= 1 - rm * 0.7;
        }

        if (aByte === 255 || sa <= 0.002) {
          dst[i] = Math.min(255, Math.max(0, Math.round(rr)));
          dst[i + 1] = Math.min(255, Math.max(0, Math.round(gg)));
          dst[i + 2] = Math.min(255, Math.max(0, Math.round(bb)));
          dst[i + 3] = aByte;
        } else {
          const fa = aByte / 255;
          const oa = fa + sa * (1 - fa);
          dst[i] = Math.min(255, Math.max(0, Math.round((rr * fa + 14 * sa * (1 - fa)) / oa)));
          dst[i + 1] = Math.min(255, Math.max(0, Math.round((gg * fa + 18 * sa * (1 - fa)) / oa)));
          dst[i + 2] = Math.min(255, Math.max(0, Math.round((bb * fa + 30 * sa * (1 - fa)) / oa)));
          dst[i + 3] = Math.round(oa * 255);
        }
      }
    }
    octx.putImageData(out, 0, 0);
    return off;
  }

  function buildSkinCanvas() {
    const off = document.createElement('canvas');
    off.width = texW;
    off.height = texH;
    const octx = off.getContext('2d');
    const out = octx.createImageData(texW, texH);
    const dst = out.data;
    const invW = 1 / texW, invH = 1 / texH;
    for (let y = 0; y < texH; y++) {
      const vf = y * invH;
      const sd1y = (vf - 0.913) / 0.068;
      const sd1y2 = sd1y * sd1y;
      const sd2y = (vf - 0.922) / 0.038;
      const sd2y2 = sd2y * sd2y;
      const row = y * texW * 4;
      for (let x = 0; x < texW; x++) {
        const i = row + x * 4;
        const xf = x * invW;
        let sa = 0;
        const sx1 = (xf - 0.5) / 0.44;
        const d1 = sx1 * sx1 + sd1y2;
        if (d1 < 1) { const k1 = 1 - d1; sa = k1 * k1 * 0.24; }
        const sx2 = (xf - 0.5) / 0.36;
        const d2 = sx2 * sx2 + sd2y2;
        if (d2 < 1) { const k2 = 1 - d2; sa = Math.min(0.42, sa + k2 * k2 * 0.26); }

        const aByte = texData[i + 3];
        if (aByte === 0) {
          if (sa > 0.002) { dst[i] = 14; dst[i + 1] = 18; dst[i + 2] = 30; dst[i + 3] = Math.round(sa * 255); }
          continue;
        }
        if (aByte === 255 || sa <= 0.002) {
          dst[i] = texData[i]; dst[i + 1] = texData[i + 1]; dst[i + 2] = texData[i + 2]; dst[i + 3] = aByte;
        } else {
          const fa = aByte / 255;
          const oa = fa + sa * (1 - fa);
          dst[i] = Math.round((texData[i] * fa + 14 * sa * (1 - fa)) / oa);
          dst[i + 1] = Math.round((texData[i + 1] * fa + 18 * sa * (1 - fa)) / oa);
          dst[i + 2] = Math.round((texData[i + 2] * fa + 30 * sa * (1 - fa)) / oa);
          dst[i + 3] = Math.round(oa * 255);
        }
      }
    }
    octx.putImageData(out, 0, 0);
    return off;
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.max(40, window.innerWidth || 380);
    const cssH = Math.max(20, window.innerHeight || 141);
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);

    const [cr, cg, cb] = parseHex(cur.color);
    halo.style.setProperty('--locate-col', isSkin(cur.image) ? '#ffd58a' : (cur.color || '#7cc4ff'));
    const opNum = Number(cur.opacity);
    const op = Number.isFinite(opNum) ? Math.min(1, Math.max(0.1, opNum)) : 1;
    cv.style.opacity = op >= 0.999 ? '1' : String(op);
    cv.classList.toggle('locked', !!cur.locked);

    if (cur.image === 'none') {
      drawFallback(pw, ph, cr, cg, cb);
      return;
    }
    loadTex(cur.image || 'softpad.png');
    if (!texData || texLoadedSrc !== texSrc) {
      if (tintedCanvas) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tintedCanvas, 0, 0, pw, ph); }
      return;
    }

    const skinMode = isSkin(texSrc);
    const tintKey = skinMode ? `${texSrc}|SKIN` : `${texSrc}|${cr},${cg},${cb}`;
    if (!tintedCanvas || lastTintKey !== tintKey) {
      lastTintKey = tintKey;
      tintedCanvas = skinMode ? buildSkinCanvas() : buildVelvetCanvas(cr, cg, cb);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tintedCanvas, 0, 0, pw, ph);
  }

  function applyState(st) {
    if (!st || typeof st !== 'object') return;
    cur = { ...cur, ...st };
    draw();
  }

  function setDragging(active) {
    dragging = !!active;
    cv.classList.toggle('dragging', dragging);
  }

  function playPress(impact) {
    const v = Number(impact) || 600;
    const k = Math.min(1, Math.max(0.25, v / 1200));
    // Stay strictly inside the sprite's transparent margins (2.1% top/sides, 7% bottom) so no edge ever clips
    cv.style.setProperty('--sy', (0.82 - 0.16 * k).toFixed(3));
    cv.style.setProperty('--sx', (1.024 + 0.016 * k).toFixed(3));
    cv.style.setProperty('--dy', (1 + 2.5 * k).toFixed(1) + 'px');
    cv.classList.remove('press');
    void cv.offsetWidth;
    cv.classList.add('press');
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => cv.classList.remove('press'), 490);
  }

  function playLocate() {
    halo.classList.remove('locate');
    void halo.offsetWidth;
    halo.classList.add('locate');
    clearTimeout(locateTimer);
    locateTimer = setTimeout(() => halo.classList.remove('locate'), 1200);
    playPress(520);
  }

  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || cur.locked) return;
    e.preventDefault();
    try { cv.setPointerCapture?.(e.pointerId); } catch {}
    setDragging(true);
    window.padHost?.dragStart({ x: e.clientX, y: e.clientY });
  });
  cv.addEventListener('dblclick', () => playPress(680));
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.padHost?.action('togglePin');
  });
  window.addEventListener('wheel', (e) => {
    if (!e.altKey || cur.locked) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 15 : -15;
    const base = Number(cur.widthPx) || window.innerWidth || 380;
    const nextW = Math.min(800, Math.max(120, Math.round(base + step)));
    cur.widthPx = nextW;
    window.padHost?.update({ widthPx: nextW, heightPx: null }, false);
  }, { passive: false });

  const endDrag = () => {
    if (!dragging) return;
    setDragging(false);
    window.padHost?.dragEnd();
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', endDrag);
  window.addEventListener('pointerenter', () => {
    cv.classList.add('hover');
    window.padHost?.hover(true);
  });
  window.addEventListener('pointerleave', () => {
    cv.classList.remove('hover');
    if (!dragging) window.padHost?.hover(false);
  });
  window.addEventListener('resize', draw);

  window.padHost?.onState(applyState);
  window.padHost?.onPress(playPress);
  window.padHost?.onLocate?.(playLocate);
  window.padHost?.onDragState?.(setDragging);
  window.padHost?.ready('pad');
  draw();
})();
