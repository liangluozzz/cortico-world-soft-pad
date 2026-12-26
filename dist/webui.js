/*
 * 「桌宠软垫」面板前端（v2.5.0，极简实时同步版，零依赖原生 ESM）。
 */

const PRESETS = [
  { id: 'sky', name: '海雾蓝', hex: '#8fd3ff' },
  { id: 'sakura', name: '樱花粉', hex: '#ffb3c6' },
  { id: 'cream', name: '奶油白', hex: '#fff4e0' },
  { id: 'mint', name: '薄荷绿', hex: '#8ce6c8' },
  { id: 'apricot', name: '暖杏黄', hex: '#ffd58a' },
  { id: 'lavender', name: '薰衣草', hex: '#c8b6ff' },
  { id: 'caramel', name: '焦糖棕', hex: '#d4a373' },
  { id: 'slate', name: '深海灰', hex: '#6c7a89' },
]

const SKINS = [
  { file: 'pad-starry.png', label: '星空丝绒', bg: 'linear-gradient(135deg,#2a3f88,#5c84de 70%,#f8d470)' },
  { file: 'pad-strawberry.png', label: '草莓奶霜', bg: 'linear-gradient(135deg,#ffb8ca,#fff1df 65%,#e8586c)' },
  { file: 'pad-gingham.png', label: '奶咖格子', bg: 'linear-gradient(135deg,#f8ecd4,#d4a474 65%,#9e6e48)' },
  { file: 'pad-knit.png', label: '抹茶针织', bg: 'linear-gradient(135deg,#e8e8cf,#8ebc7c 65%,#6a965e)' },
  { file: 'pad-cloud.png', label: '晴空云朵', bg: 'linear-gradient(135deg,#9cd2fc,#f2f8ff 72%,#ffe082)' },
  { file: 'softpad.png', label: '纯色绒面', bg: '' },
]

const PAD_SVG = `<svg viewBox="0 0 64 48" width="40" height="30" aria-hidden="true">
  <defs>
    <linearGradient id="sp-icon-g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d7efff"/><stop offset="1" stop-color="#7ec4f5"/>
    </linearGradient>
  </defs>
  <rect x="6" y="16" width="52" height="22" rx="11" fill="url(#sp-icon-g)" stroke="#4f95d8" stroke-width="2"/>
  <path d="M16 25c6 3 26 3 32 0" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".75"/>
  <path d="M22 10l1.6 3.4L27 15l-3.4 1.6L22 20l-1.6-3.4L17 15l3.4-1.6z" fill="#ffd257"/>
  <circle cx="44" cy="11" r="2.2" fill="#8fd3ff"/>
</svg>`

function el(doc, tag, cls, text) {
  const n = doc.createElement(tag)
  if (cls) n.className = cls
  if (text != null) n.textContent = text
  return n
}

function button(doc, cls, text) {
  const b = el(doc, 'button', cls, text)
  b.type = 'button'
  return b
}

function toggle(doc, value, onChange) {
  const b = el(doc, 'button', 'sp-switch')
  b.type = 'button'
  b.setAttribute('role', 'switch')
  b.setAttribute('aria-checked', value ? 'true' : 'false')
  b.classList.toggle('on', Boolean(value))
  b.appendChild(el(doc, 'span', 'sp-knob'))
  b.addEventListener('click', () => {
    const next = !b.classList.contains('on')
    b.classList.toggle('on', next)
    b.setAttribute('aria-checked', next ? 'true' : 'false')
    onChange(next)
  })
  return b
}

function slider(doc, { min, max, step, value, format, disabled, onInput, onCommit }) {
  const box = el(doc, 'div', 'sp-slide')
  const input = doc.createElement('input')
  input.type = 'range'
  input.min = String(min)
  input.max = String(max)
  input.step = String(step)
  input.value = String(value)
  input.disabled = Boolean(disabled)
  const out = el(doc, 'span', 'sp-value', format(value))
  input.addEventListener('input', () => {
    const v = Number(input.value)
    out.textContent = format(v)
    onInput(v)
  })
  input.addEventListener('change', () => {
    const v = Number(input.value)
    out.textContent = format(v)
    onCommit?.(v)
  })
  box.append(input, out)
  return box
}

function row(doc, title, control, hint) {
  const wrap = el(doc, 'div', 'sp-row')
  wrap.appendChild(el(doc, 'div', 'sp-label', title))
  const right = el(doc, 'div', 'sp-rowctl')
  right.appendChild(control)
  wrap.appendChild(right)
  if (hint) wrap.appendChild(el(doc, 'div', 'sp-hint', hint))
  return wrap
}

export function mount(ctx) {
  const doc = ctx.root.ownerDocument
  const app = el(doc, 'div', 'sp-app')
  ctx.root.appendChild(app)

  const head = el(doc, 'div', 'sp-head')
  const badge = el(doc, 'div', 'sp-badge')
  badge.innerHTML = PAD_SVG
  const headtext = el(doc, 'div', 'sp-headtext')
  headtext.append(
    el(doc, 'h1', 'sp-title', '桌宠软垫'),
    el(doc, 'p', 'sp-sub', '改动自动实时同步到桌宠软垫，无需手动保存。'),
  )
  head.append(badge, headtext, el(doc, 'span', 'sp-ver', 'v2.5.0'))
  app.appendChild(head)

  /* ---------- 1. 软垫设置（无位置示意，改动即同步） ---------- */
  const cardPad = el(doc, 'section', 'sp-card')
  const rows = el(doc, 'div', 'sp-rows')
  rows.style.marginTop = '0'
  cardPad.appendChild(rows)

  const moreDet = el(doc, 'details', 'sp-more')
  moreDet.appendChild(el(doc, 'summary', '', '更多设置'))
  const moreRows = el(doc, 'div', 'sp-rows')
  const posInfo = el(doc, 'p', 'sp-path', '')
  const pathPad = el(doc, 'p', 'sp-path', '')
  moreDet.append(moreRows, posInfo, pathPad)
  cardPad.appendChild(moreDet)

  const foot = el(doc, 'div', 'sp-foot')
  const bUnder = button(doc, 'sp-btn primary', '放到她脚下')
  const bReset = button(doc, 'sp-btn ghost', '恢复默认')
  const msgPad = el(doc, 'p', 'sp-msg', '读取中…')
  foot.append(bUnder, bReset, msgPad)
  cardPad.appendChild(foot)
  app.appendChild(cardPad)

  const draft = {
    on: true, x: 0.5, y: 0.91, w: 0.16, h: null,
    widthPx: 300, heightPx: null, screenX: null, screenY: null,
    locked: false, pinBar: false, color: '#8fd3ff', opacity: 1,
    image: 'pad-starry.png', notifyCoo: true,
    bounce: true, bounceStrength: 0.62, autoPlay: true, autoPlayFreq: 'mid', paddleMode: false,
  }
  let presets = PRESETS
  let busy = false
  let disposed = false
  let syncTimer = 0
  let pendingPatch = {}
  let editUntil = 0
  let inFlight = false
  let queued = false
  let lastPadJson = ''

  const updateMeta = () => {
    posInfo.textContent = draft.screenX !== null && draft.screenY !== null
      ? `桌面坐标：(${draft.screenX}, ${draft.screenY}) · 尺寸 ${draft.widthPx}×${draft.heightPx ?? Math.round(draft.widthPx * 0.37)}px`
      : '桌面坐标：首次显示后自动锁定（横竖屏等大）'
  }

  const flushPatch = async () => {
    if (disposed) return
    clearTimeout(syncTimer)
    syncTimer = 0
    const patch = pendingPatch
    if (!Object.keys(patch).length) return
    if (inFlight) { queued = true; return }
    pendingPatch = {}
    inFlight = true
    msgPad.textContent = '同步中…'
    msgPad.classList.remove('ok', 'err')
    try {
      const r = await ctx.invoke('set', [patch])
      if (r?.pad && !Object.keys(pendingPatch).length) {
        Object.assign(draft, r.pad)
        lastPadJson = JSON.stringify(r.pad)
        updateMeta()
      }
      if (!disposed) {
        msgPad.textContent = '已同步'
        msgPad.classList.add('ok')
      }
    } catch (err) {
      if (!disposed) {
        msgPad.textContent = `出错：${err?.message ?? err}`
        msgPad.classList.add('err')
      }
    } finally {
      inFlight = false
      if (queued && Object.keys(pendingPatch).length) {
        queued = false
        void flushPatch()
      }
    }
  }

  const pushPatch = (patch, immediate = false) => {
    Object.assign(draft, patch)
    Object.assign(pendingPatch, patch)
    editUntil = Date.now() + 800
    updateMeta()
    if (immediate) {
      void flushPatch()
    } else {
      clearTimeout(syncTimer)
      syncTimer = setTimeout(() => { void flushPatch() }, 90)
    }
  }

  const paintRows = () => {
    rows.replaceChildren()
    moreRows.replaceChildren()

    rows.appendChild(row(doc, '显示软垫', toggle(doc, draft.on, (v) => pushPatch({ on: v }, true))))

    // 6 款皮肤选择
    const skinWrap = el(doc, 'div', 'sp-rowctl sp-skin-list')
    for (const sk of SKINS) {
      const sb = button(doc, `sp-btn sp-chip-btn${draft.image === sk.file ? ' primary' : ''}`, sk.label)
      const dot = el(doc, 'span', 'sp-sdot')
      dot.style.background = sk.bg || draft.color || '#8fd3ff'
      sb.prepend(dot)
      sb.addEventListener('click', () => {
        pushPatch({ image: sk.file }, true)
        paintRows()
      })
      skinWrap.appendChild(sb)
    }
    rows.appendChild(row(doc, '软垫款式', skinWrap))

    // 仅在「纯色绒面」时展开色盘，界面更清爽
    if (draft.image === 'softpad.png') {
      const colorWrap = el(doc, 'div', 'sp-rowctl')
      const swatchBox = el(doc, 'div', 'sp-swatches')
      const colorPicker = doc.createElement('input')
      colorPicker.type = 'color'
      colorPicker.className = 'sp-color-picker'
      colorPicker.value = /^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : '#8fd3ff'
      const swatchButtons = []
      const syncColor = (c, imm) => {
        if (/^#[0-9a-fA-F]{6}$/.test(c)) colorPicker.value = c
        swatchButtons.forEach(({ btn, hex }) => btn.classList.toggle('on', hex.toLowerCase() === c.toLowerCase()))
        pushPatch({ color: c }, imm)
      }
      for (const p of presets) {
        const sb = el(doc, 'button', 'sp-swatch')
        sb.type = 'button'
        sb.title = p.name
        sb.style.background = p.hex
        if (p.hex.toLowerCase() === draft.color.toLowerCase()) sb.classList.add('on')
        sb.addEventListener('click', () => syncColor(p.hex, true))
        swatchButtons.push({ btn: sb, hex: p.hex })
        swatchBox.appendChild(sb)
      }
      colorPicker.addEventListener('input', () => syncColor(colorPicker.value, false))
      colorPicker.addEventListener('change', () => syncColor(colorPicker.value, true))
      colorWrap.append(swatchBox, colorPicker)
      rows.appendChild(row(doc, '绒面颜色', colorWrap))
    }

    rows.appendChild(row(doc, '大小', slider(doc, {
      min: 120, max: 800, step: 10, value: draft.widthPx ?? 300,
      format: (v) => `${Math.round(v)}px`,
      onInput: (v) => pushPatch({ widthPx: v }, false),
      onCommit: (v) => pushPatch({ widthPx: v }, true),
    })))

    const opWrap = el(doc, 'div', 'sp-rowctl')
    opWrap.appendChild(slider(doc, {
      min: 0.1, max: 1, step: 0.02, value: draft.opacity,
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => pushPatch({ opacity: v }, false),
      onCommit: (v) => pushPatch({ opacity: v }, true),
    }))
    for (const presetOp of [0.35, 0.7, 1]) {
      const cb = button(doc, `sp-btn sp-mini-btn${Math.abs(draft.opacity - presetOp) < 0.03 ? ' primary' : ''}`, `${Math.round(presetOp * 100)}%`)
      cb.addEventListener('click', () => {
        pushPatch({ opacity: presetOp }, true)
        paintRows()
      })
      opWrap.appendChild(cb)
    }
    rows.appendChild(row(doc, '透明度', opWrap))

    // 弹力床合并为一行开关 + 强度预设
    const bWrap = el(doc, 'div', 'sp-rowctl')
    bWrap.appendChild(toggle(doc, draft.bounce !== false, (v) => {
      pushPatch({ bounce: v }, true)
      paintRows()
    }))
    if (draft.bounce !== false) {
      for (const [lbl, val] of [['轻弹', 0.45], ['床感', 0.62], ['蹦床', 0.78]]) {
        const cb = button(doc, `sp-btn sp-mini-btn${Math.abs((draft.bounceStrength ?? 0.62) - val) < 0.04 ? ' primary' : ''}`, lbl)
        cb.addEventListener('click', () => {
          pushPatch({ bounceStrength: val }, true)
          paintRows()
        })
        bWrap.appendChild(cb)
      }
    }
    rows.appendChild(row(doc, '弹力床', bWrap, '越高处落下弹得越高，绝不摔晕；关闭后柔和吸震。'))

    rows.appendChild(row(doc, '弹砖块模式', toggle(doc, !!draft.paddleMode, (v) => pushPatch({ paddleMode: v }, true)), '整活开关：往上拖软垫就能把她弹飞，撞屏幕顶和左右墙会弹回来！'))
    const apWrap = el(doc, 'div', 'sp-rowctl')
    apWrap.appendChild(toggle(doc, draft.autoPlay !== false, (v) => {
      pushPatch({ autoPlay: v }, true)
      paintRows()
    }))
    if (draft.autoPlay !== false) {
      const curF = draft.autoPlayFreq === 'low' || draft.autoPlayFreq === 'high' ? draft.autoPlayFreq : 'mid'
      for (const [lbl, val] of [['偶尔', 'low'], ['适中', 'mid'], ['爱玩', 'high']]) {
        const fb = button(doc, `sp-btn sp-mini-btn${curF === val ? ' primary' : ''}`, lbl)
        fb.addEventListener('click', () => {
          pushPatch({ autoPlayFreq: val }, true)
          paintRows()
        })
        apWrap.appendChild(fb)
      }
    }
    rows.appendChild(row(doc, '自己蹦上去玩', apWrap, '主动跳上软垫时会通知她，让她自己开口说一句；调「爱玩」很快就会去玩。'))

    /* --- 折叠的「更多设置」 --- */
    moreRows.appendChild(row(doc, '弹力微调', slider(doc, {
      min: 0.35, max: 0.85, step: 0.01, value: draft.bounceStrength ?? 0.62,
      disabled: draft.bounce === false,
      format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => pushPatch({ bounceStrength: v }, false),
      onCommit: (v) => pushPatch({ bounceStrength: v }, true),
    })))
    moreRows.appendChild(row(doc, '锁定位置', toggle(doc, draft.locked, (v) => pushPatch({ locked: v }, true)), '开启后防误拖。'))
    moreRows.appendChild(row(doc, '常驻悬浮侧栏', toggle(doc, draft.pinBar, (v) => pushPatch({ pinBar: v }, true)), '关闭时悬停软垫自动出现。'))
    const autoH = draft.heightPx === null
    moreRows.appendChild(row(doc, '自动高度', toggle(doc, autoH, (v) => {
      pushPatch({ heightPx: v ? null : Math.round((draft.widthPx ?? 300) * 0.37) }, true)
      paintRows()
    })))
    if (!autoH) {
      moreRows.appendChild(row(doc, '手动高度', slider(doc, {
        min: 36, max: 360, step: 4, value: draft.heightPx ?? 111,
        format: (v) => `${Math.round(v)}px`,
        onInput: (v) => pushPatch({ heightPx: v }, false),
        onCommit: (v) => pushPatch({ heightPx: v }, true),
      })))
    }
    moreRows.appendChild(row(doc, '通知桌宠', toggle(doc, draft.notifyCoo, (v) => pushPatch({ notifyCoo: v }, true)), '扔到垫子上时触发她回应。'))

    updateMeta()
  }

  const readPad = async (silent = false) => {
    if (disposed || inFlight || Object.keys(pendingPatch).length || Date.now() < editUntil) return
    try {
      const r = await ctx.invoke('get', [])
      if (disposed || inFlight || Object.keys(pendingPatch).length || Date.now() < editUntil) return
      if (Array.isArray(r?.presets) && r.presets.length) presets = r.presets
      if (r?.pad) {
        const nextJson = JSON.stringify(r.pad)
        if (nextJson !== lastPadJson) {
          lastPadJson = nextJson
          Object.assign(draft, r.pad)
          // 正在拖动滑杆/选色器时不整页重绘，避免打断手势
          const tag = doc.activeElement?.tagName
          if (tag !== 'INPUT') paintRows()
          else updateMeta()
        }
      }
      pathPad.textContent = r?.path ? `配置：${r.path}` : ''
      if (!silent) {
        msgPad.textContent = '已同步'
        msgPad.classList.remove('err', 'ok')
      }
    } catch (err) {
      if (!silent) {
        msgPad.textContent = `读取失败：${err?.message ?? err}`
        msgPad.classList.add('err')
      }
    }
  }

  bUnder.addEventListener('click', async () => {
    if (busy) return
    busy = true
    msgPad.textContent = '唤回中…'
    try {
      const r = await ctx.invoke('placeUnderPet', [])
      if (r?.pad) { Object.assign(draft, r.pad); lastPadJson = JSON.stringify(r.pad) }
      paintRows()
      msgPad.textContent = '已放到她脚下'
      msgPad.classList.add('ok')
      setTimeout(() => { void readPad(true) }, 600)
    } catch (err) {
      msgPad.textContent = `出错：${err?.message ?? err}`
      msgPad.classList.add('err')
    } finally {
      busy = false
    }
  })
  bReset.addEventListener('click', async () => {
    if (busy) return
    busy = true
    pendingPatch = {}
    clearTimeout(syncTimer)
    try {
      const r = await ctx.invoke('reset', [])
      if (r?.pad) { Object.assign(draft, r.pad); lastPadJson = JSON.stringify(r.pad) }
      paintRows()
      msgPad.textContent = '已恢复默认'
      msgPad.classList.add('ok')
    } catch (err) {
      msgPad.textContent = `出错：${err?.message ?? err}`
      msgPad.classList.add('err')
    } finally {
      busy = false
    }
  })

  /* ---------- 2. 安装状态（默认折叠文件明细） ---------- */
  const cardPatch = el(doc, 'section', 'sp-card sp-card-compact')
  const stBar = el(doc, 'div', 'sp-status-bar')
  const stBadge = el(doc, 'p', 'sp-state', '检查中…')
  const stBtns = el(doc, 'div', 'sp-status-btns')
  const bApply = button(doc, 'sp-btn primary sp-mini-btn', '安装 / 补回')
  const bForce = button(doc, 'sp-btn sp-mini-btn', '强制应用')
  bForce.hidden = true
  const bRestore = button(doc, 'sp-btn ghost sp-mini-btn', '摘除')
  stBtns.append(bApply, bForce, bRestore)
  stBar.append(stBadge, stBtns)

  const fileDet = el(doc, 'details', 'sp-more')
  const fileSum = el(doc, 'summary', '', '查看文件明细')
  const fileList = el(doc, 'div', 'sp-files')
  const stVer = el(doc, 'p', 'sp-path', '')
  fileDet.append(fileSum, stVer, fileList)

  const msgPatch = el(doc, 'p', 'sp-msg', '')
  cardPatch.append(stBar, msgPatch, fileDet)
  app.appendChild(cardPatch)

  const paintStatus = (s) => {
    if (!s) return
    stBadge.classList.remove('ok', 'warn', 'err')
    bForce.hidden = s.supported !== false
    fileSum.textContent = `查看文件明细（${s.appliedCount}/${s.total}）`
    stVer.textContent = `桌宠 ${s.version || '未知'} · ${s.targetRoot}`
    if (s.allReady) {
      stBadge.textContent = `已就绪（${s.appliedCount}/${s.total}）`
      stBadge.classList.add('ok')
      fileDet.open = false
    } else if (s.targetExists === false) {
      stBadge.textContent = '未找到桌宠目录'
      stBadge.classList.add('err')
      fileDet.open = true
    } else {
      stBadge.textContent = `待补回（${s.appliedCount}/${s.total}）`
      stBadge.classList.add('warn')
      fileDet.open = true
    }
    fileList.replaceChildren()
    for (const f of s.files || []) {
      const r = el(doc, 'div', 'sp-file')
      r.appendChild(el(doc, 'code', '', f.path))
      const cls = !f.exists || f.missingCount > 0 || f.outdatedCount > 0 ? 'warn' : (f.duplicateCount > 0 ? 'err' : 'ok')
      const txt = !f.exists || f.missingCount > 0 ? '缺失' : (f.duplicateCount > 0 ? '重复' : (f.outdatedCount > 0 ? '待更新' : '就绪'))
      r.appendChild(el(doc, 'span', `sp-pill ${cls}`, txt))
      fileList.appendChild(r)
    }
    for (const a of s.assets || []) {
      const r = el(doc, 'div', 'sp-file')
      r.appendChild(el(doc, 'code', '', a.path))
      r.appendChild(el(doc, 'span', `sp-pill ${a.same ? 'ok' : 'warn'}`, a.same ? '就绪' : (a.target ? '待更新' : '缺失')))
      fileList.appendChild(r)
    }
  }

  const readStatus = async () => {
    try { paintStatus(await ctx.invoke('status', [])) }
    catch (err) { stBadge.textContent = `检查失败：${err?.message ?? err}`; stBadge.classList.add('err') }
  }

  const runPatch = async (fn, why, doneText) => {
    if (busy) return
    busy = true
    ;[bApply, bForce, bRestore].forEach((b) => { b.disabled = true })
    msgPatch.classList.remove('ok', 'err')
    msgPatch.textContent = why
    try {
      const r = await fn()
      msgPatch.textContent = doneText(r)
      msgPatch.classList.add('ok')
    } catch (err) {
      msgPatch.textContent = `出错：${err?.message ?? err}`
      msgPatch.classList.add('err')
    } finally {
      busy = false
      ;[bApply, bForce, bRestore].forEach((b) => { b.disabled = false })
      await readStatus()
    }
  }

  bApply.addEventListener('click', () => runPatch(() => ctx.invoke('apply', [false]), '正在安装/补回…', (r) => (r?.needsCooRestart ? '好了，重启 Coo 后生效。' : '好了，刷新桌宠页面生效。')))
  bForce.addEventListener('click', () => runPatch(() => ctx.invoke('apply', [true]), '正在强制应用…', (r) => (r?.needsCooRestart ? '好了，重启 Coo 后生效。' : '好了，刷新桌宠页面生效。')))
  bRestore.addEventListener('click', () => runPatch(() => ctx.invoke('restore', []), '正在摘除…', (r) => (r?.needsCooRestart ? '已摘除，重启 Coo 后生效。' : '已摘除。')))

  paintRows()
  void readPad(false)
  void readStatus()
  // 双向实时同步：桌面悬浮侧栏改了款式/大小/弹力，面板也自动跟着更新
  const pollId = setInterval(() => { void readPad(true) }, 1500)

  return {
    dispose() {
      disposed = true
      clearTimeout(syncTimer)
      clearInterval(pollId)
    },
  }
}

export default { panels: { pad: { mount } } }
