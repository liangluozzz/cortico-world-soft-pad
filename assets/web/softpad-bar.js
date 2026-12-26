(() => {
  const COLORS = ['#8fd3ff', '#ffb3c6', '#8ce6c8', '#fff4e0', '#c8b6ff', '#ffd58a', '#d4a373', '#6c7a89', '#ff9aa2'];
  const SKINS = [
    { file: 'pad-starry.png', name: '星空丝绒' },
    { file: 'pad-strawberry.png', name: '草莓奶霜' },
    { file: 'pad-gingham.png', name: '奶咖格子' },
    { file: 'pad-knit.png', name: '抹茶针织' },
    { file: 'pad-cloud.png', name: '晴空云朵' },
    { file: 'softpad.png', name: '纯色绒面' },
  ];
  const skinLabel = (file) => SKINS.find((s) => s.file === file)?.name || '';
  let cur = { color: '#8fd3ff', opacity: 1, image: 'softpad.png', locked: false, widthPx: 380, pinBar: false, notifyCoo: true, bounce: true, bounceStrength: 0.62, autoPlay: true, theme: 'dark' };
  let activeDrawer = ''; // '' | 'size' | 'opacity' | 'color'
  let drawerLocked = false;
  let enterTimer = 0;

  const shell = document.getElementById('shell');
  const drawer = document.getElementById('drawer');
  const bSize = document.getElementById('bSize');
  const bOp = document.getElementById('bOp');
  const bColor = document.getElementById('bColor');
  const bFloor = document.getElementById('bFloor');
  const bLock = document.getElementById('bLock');
  const lockIcon = document.getElementById('lockIcon');
  const bHide = document.getElementById('bHide');

  const drawerBtns = { size: bSize, opacity: bOp, color: bColor };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
  }

  function updateRailIcons() {
    Object.entries(drawerBtns).forEach(([k, btn]) => btn.classList.toggle('active', activeDrawer === k));
    bLock.classList.toggle('locked', !!cur.locked);
    bLock.title = cur.locked ? '已锁定 · 点击解锁拖动' : '锁定位置（防误拖）';
    lockIcon.innerHTML = cur.locked
      ? '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
      : '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.3-2.2"/>';
  }

  function mk(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function renderDrawer() {
    drawer._syncColor = null;
    if (!activeDrawer) {
      drawer.hidden = true;
      drawer.innerHTML = '';
      updateRailIcons();
      return;
    }
    drawer.hidden = false;
    drawer.innerHTML = '';

    if (activeDrawer === 'size') {
      const w = Math.round(clamp(Number(cur.widthPx) || 380, 120, 800));
      const head = mk('div', 'd-head');
      head.append(mk('span', 'd-title', '大小'), mk('span', 'd-val', `${w}px`));
      const row = mk('div', 'ctl-row');
      const bM = mk('button', 'step', '−'); bM.type = 'button';
      const r = document.createElement('input'); r.type = 'range'; r.min = '120'; r.max = '800'; r.step = '5'; r.value = String(w);
      const bP = mk('button', 'step', '+'); bP.type = 'button';
      row.append(bM, r, bP);
      const chips = mk('div', 'chips');
      const presets = [['小', 260], ['中', 380], ['大', 520]];
      const applyW = (px, imm) => {
        const v = Math.round(clamp(px, 120, 800));
        cur.widthPx = v; cur.heightPx = null;
        head.lastChild.textContent = `${v}px`;
        if (document.activeElement !== r) r.value = String(v);
        [...chips.children].forEach((c, idx) => c.classList.toggle('on', Math.abs(presets[idx][1] - v) <= 10));
        window.padHost?.update({ widthPx: v, heightPx: null }, imm);
      };
      presets.forEach(([label, val]) => {
        const c = mk('button', 'chip', `${label} ${val}`); c.type = 'button';
        c.classList.toggle('on', Math.abs(val - w) <= 10);
        c.addEventListener('click', () => applyW(val, true));
        chips.appendChild(c);
      });
      bM.addEventListener('click', () => applyW((Number(cur.widthPx) || 380) - 20, true));
      bP.addEventListener('click', () => applyW((Number(cur.widthPx) || 380) + 20, true));
      r.addEventListener('input', () => applyW(Number(r.value), false));
      r.addEventListener('change', () => applyW(Number(r.value), true));
      r.addEventListener('wheel', (e) => { e.preventDefault(); applyW((Number(cur.widthPx) || 380) + (e.deltaY < 0 ? 10 : -10), false); }, { passive: false });
      drawer.append(head, row, chips);
    } else if (activeDrawer === 'opacity') {
      const opNum = Number(cur.opacity);
      const op = Number.isFinite(opNum) ? clamp(opNum, 0.1, 1) : 1;
      const head = mk('div', 'd-head');
      head.append(mk('span', 'd-title', '透明度'), mk('span', 'd-val', `${Math.round(op * 100)}%`));
      const row = mk('div', 'ctl-row');
      const r = document.createElement('input'); r.type = 'range'; r.min = '0.1'; r.max = '1'; r.step = '0.02'; r.value = String(op);
      row.append(r);
      const chips = mk('div', 'chips');
      const vals = [0.35, 0.7, 1];
      const applyOp = (v, imm) => {
        const n = Math.round(clamp(v, 0.1, 1) * 100) / 100;
        cur.opacity = n;
        head.lastChild.textContent = `${Math.round(n * 100)}%`;
        if (document.activeElement !== r) r.value = String(n);
        [...chips.children].forEach((c, idx) => c.classList.toggle('on', Math.abs(vals[idx] - n) < 0.04));
        window.padHost?.update({ opacity: n }, imm);
      };
      vals.forEach((v) => {
        const c = mk('button', 'chip', `${Math.round(v * 100)}%`); c.type = 'button';
        c.classList.toggle('on', Math.abs(v - op) < 0.04);
        c.addEventListener('click', () => applyOp(v, true));
        chips.appendChild(c);
      });
      r.addEventListener('input', () => applyOp(Number(r.value), false));
      r.addEventListener('change', () => applyOp(Number(r.value), true));
      r.addEventListener('wheel', (e) => { e.preventDefault(); applyOp((Number(cur.opacity) || 1) + (e.deltaY < 0 ? 0.05 : -0.05), false); }, { passive: false });
      drawer.append(head, row, chips);
    } else if (activeDrawer === 'color') {
      const head = mk('div', 'd-head');
      const curImg = cur.image || 'softpad.png';
      const curLbl = curImg === 'softpad.png'
        ? (cur.color || '#8fd3ff').toUpperCase()
        : (curImg === 'none' ? '渐变款' : (skinLabel(curImg) || '插画款'));
      head.append(mk('span', 'd-title', '款式与配色'), mk('span', 'd-val', curLbl));

      const skinGrid = mk('div', 'skins');
      const syncActive = () => {
        const imgNow = cur.image || 'softpad.png';
        const colNow = String(cur.color || '#8fd3ff').toLowerCase();
        head.lastChild.textContent = imgNow === 'softpad.png'
          ? colNow.toUpperCase()
          : (imgNow === 'none' ? '渐变款' : (skinLabel(imgNow) || '插画款'));
        [...skinGrid.children].forEach((n) => n.classList.toggle('on', n.dataset.file === imgNow));
        [...box.querySelectorAll('.dot')].forEach((n) => n.classList.toggle('on', imgNow === 'softpad.png' && n.title.toLowerCase() === colNow));
        const sw = skinGrid.querySelector('.skin-solid');
        if (sw) sw.style.background = cur.color || '#8fd3ff';
        if (typeof picker !== 'undefined' && document.activeElement !== picker && /^#[0-9a-f]{6}$/.test(colNow)) picker.value = colNow;
        if (typeof bPin !== 'undefined') {
          bPin.textContent = cur.pinBar ? '已钉住' : '钉住';
          bPin.classList.toggle('on', !!cur.pinBar);
        }
        if (typeof bBounce !== 'undefined') {
          bBounce.textContent = cur.bounce !== false ? '弹力' : '稳落';
          bBounce.classList.toggle('on', cur.bounce !== false);
        }
      };

      SKINS.forEach((s) => {
        const btn = mk('button', 'skin'); btn.type = 'button'; btn.dataset.file = s.file; btn.title = s.name;
        if (s.file === 'softpad.png') {
          const dot = mk('span', 'skin-solid');
          dot.style.background = cur.color || '#8fd3ff';
          btn.appendChild(dot);
        } else {
          const im = document.createElement('img');
          im.src = `/web/${s.file}`; im.alt = s.name; im.draggable = false;
          btn.appendChild(im);
        }
        btn.addEventListener('pointerenter', () => { head.lastChild.textContent = s.name; });
        btn.addEventListener('pointerleave', syncActive);
        btn.addEventListener('click', () => {
          cur.image = s.file;
          syncActive();
          window.padHost?.update({ image: s.file }, true);
        });
        skinGrid.appendChild(btn);
      });

      const box = mk('div', 'swatches');
      COLORS.forEach((hex) => {
        const d = mk('button', 'dot'); d.type = 'button'; d.style.background = hex; d.title = hex;
        d.addEventListener('click', () => {
          cur.color = hex;
          cur.image = 'softpad.png';
          if (/^#[0-9a-f]{6}$/.test(hex)) picker.value = hex;
          syncActive();
          window.padHost?.update({ color: hex, image: 'softpad.png' }, true);
        });
        box.appendChild(d);
      });
      const picker = document.createElement('input');
      picker.type = 'color'; picker.className = 'picker'; picker.title = '自定义纯色';
      const colLow = String(cur.color || '#8fd3ff').toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(colLow)) picker.value = colLow;
      picker.addEventListener('input', () => {
        cur.color = picker.value.toLowerCase();
        cur.image = 'softpad.png';
        syncActive();
        window.padHost?.update({ color: cur.color, image: 'softpad.png' }, false);
      });
      picker.addEventListener('change', () => window.padHost?.update({ color: cur.color, image: 'softpad.png' }, true));
      box.appendChild(picker);

      const minis = mk('div', 'mini-row');
      const bRand = mk('button', 'mini', '换一款'); bRand.type = 'button';
      bRand.addEventListener('click', () => {
        const pool = SKINS.slice(0, 5).map((s) => s.file);
        const curIdx = pool.indexOf(cur.image);
        const nextFile = pool[(curIdx + 1) % pool.length];
        cur.image = nextFile;
        syncActive();
        window.padHost?.update({ image: nextFile }, true);
      });
      const bBounce = mk('button', 'mini', cur.bounce !== false ? '弹力' : '稳落'); bBounce.type = 'button';
      bBounce.title = '切换弹力床模式（越高越弹 / 稳稳吸震）';
      bBounce.classList.toggle('on', cur.bounce !== false);
      bBounce.addEventListener('click', () => {
        cur.bounce = cur.bounce === false;
        syncActive();
        window.padHost?.update({ bounce: cur.bounce }, true);
      });
      const bPin = mk('button', 'mini', cur.pinBar ? '已钉住' : '钉住'); bPin.type = 'button';
      bPin.classList.toggle('on', !!cur.pinBar);
      bPin.addEventListener('click', () => {
        cur.pinBar = !cur.pinBar;
        bPin.textContent = cur.pinBar ? '已钉住' : '钉住';
        bPin.classList.toggle('on', !!cur.pinBar);
        window.padHost?.update({ pinBar: cur.pinBar }, true);
      });
      minis.append(bRand, bBounce, bPin);
      drawer.append(head, skinGrid, box, minis);
      drawer._syncColor = syncActive;
      syncActive();
    }
    updateRailIcons();
  }

  function setDrawer(name, lock = false) {
    if (lock && activeDrawer === name && drawerLocked) {
      activeDrawer = '';
      drawerLocked = false;
      renderDrawer();
      window.padHost?.setBarMode?.('');
      return;
    }
    const changed = activeDrawer !== name;
    activeDrawer = name;
    drawerLocked = lock && !!name;
    if (changed) {
      window.padHost?.setBarMode?.(name);
      renderDrawer();
    } else {
      updateRailIcons();
    }
  }

  function syncDrawerValues() {
    if (!activeDrawer || drawer.hidden) return;
    if (activeDrawer === 'size') {
      const w = Math.round(clamp(Number(cur.widthPx) || 380, 120, 800));
      const val = drawer.querySelector('.d-val');
      const r = drawer.querySelector('input[type="range"]');
      if (val) val.textContent = `${w}px`;
      if (r && document.activeElement !== r) r.value = String(w);
    } else if (activeDrawer === 'opacity') {
      const opNum = Number(cur.opacity);
      const op = Number.isFinite(opNum) ? clamp(opNum, 0.1, 1) : 1;
      const val = drawer.querySelector('.d-val');
      const r = drawer.querySelector('input[type="range"]');
      if (val) val.textContent = `${Math.round(op * 100)}%`;
      if (r && document.activeElement !== r) r.value = String(op);
    } else if (typeof drawer._syncColor === 'function') {
      drawer._syncColor();
    } else {
      renderDrawer();
    }
  }

  Object.entries(drawerBtns).forEach(([name, btn]) => {
    btn.addEventListener('pointerenter', () => {
      if (!drawerLocked && activeDrawer !== name) setDrawer(name, false);
    });
    btn.addEventListener('click', () => setDrawer(name, true));
  });

  bFloor.addEventListener('click', () => { window.padHost?.action('snapFloor'); });
  bLock.addEventListener('click', () => {
    cur.locked = !cur.locked;
    updateRailIcons();
    window.padHost?.update({ locked: cur.locked }, true);
  });
  bHide.addEventListener('click', () => {
    activeDrawer = '';
    drawerLocked = false;
    window.padHost?.action('hide');
  });

  window.addEventListener('pointerdown', () => window.padHost?.hover(true));
  window.addEventListener('pointermove', () => window.padHost?.hover(true));
  window.addEventListener('pointerenter', () => window.padHost?.hover(true));
  window.addEventListener('pointerleave', () => window.padHost?.hover(false));

  window.padHost?.onBarPhase?.((info) => {
    const phase = typeof info === 'string' ? info : info?.phase;
    const side = typeof info === 'object' ? info?.side : '';
    if (side === 'left' || side === 'right' || side === 'top') {
      shell.classList.remove('side-left', 'side-right', 'side-top');
      shell.classList.add(`side-${side}`);
    }
    if (phase === 'enter') {
      clearTimeout(enterTimer);
      shell.classList.remove('leaving');
      shell.classList.remove('entering');
      void shell.offsetWidth;
      shell.classList.add('entering');
      enterTimer = setTimeout(() => shell.classList.remove('entering'), 450);
    } else if (phase === 'stay') {
      shell.classList.remove('leaving');
    } else if (phase === 'leave') {
      clearTimeout(enterTimer);
      shell.classList.remove('entering');
      shell.classList.add('leaving');
    } else if (phase === 'reset') {
      shell.classList.remove('entering', 'leaving');
      activeDrawer = '';
      drawerLocked = false;
      renderDrawer();
    }
  });

  window.padHost?.onState((st) => {
    if (!st || typeof st !== 'object') return;
    cur = { ...cur, ...st };
    applyTheme(cur.theme);
    updateRailIcons();
    syncDrawerValues();
  });

  applyTheme(cur.theme);
  updateRailIcons();
  window.padHost?.ready('bar');
})();
