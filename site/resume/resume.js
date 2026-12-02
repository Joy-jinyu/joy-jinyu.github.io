// 简历页交互：明暗切换、章节入场 / 导航、项目筛选与手风琴、五个项目的在线演示。页面结构在 index.html，没有 JS 时内容照常可读
(function () {
  const $ = (s, r = document) => r.querySelector(s)
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  /** 建元素；文字一律走 textContent，演示里有读者输入的内容 */
  const el = (tag, cls, text) => {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text != null) n.textContent = text
    return n
  }
  const clock = () => new Date().toTimeString().slice(0, 8)

  /* ---------- 明暗切换：新主题从点击处以圆形扩散铺满全屏（View Transitions）；不支持或减少动效时直接切换 ---------- */
  const root = document.documentElement
  const themeLink = $('#theme-toggle')
  const syncTheme = () => {
    const light = root.dataset.theme === 'light'
    themeLink.href = light ? '?theme=dark' : '?theme=light' // 没有 JS 时链接照常可用
    themeLink.setAttribute('aria-label', light ? '切换到深色' : '切换到浅色')
  }
  const applyTheme = (next) => {
    root.dataset.theme = next
    try { localStorage.setItem('starlight-theme', next) } catch (e) { console.warn('[resume] 主题没能记住', e) }
    const u = new URL(location.href)
    if (u.searchParams.has('theme')) { u.searchParams.delete('theme'); history.replaceState(history.state, '', u) }
    syncTheme()
  }
  syncTheme()
  themeLink.addEventListener('click', (e) => {
    e.preventDefault()
    const next = root.dataset.theme === 'light' ? 'dark' : 'light'
    if (!document.startViewTransition || reduced) { applyTheme(next); return }
    const r = themeLink.getBoundingClientRect()
    const x = e.detail ? e.clientX : r.left + r.width / 2
    const y = e.detail ? e.clientY : r.top + r.height / 2
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    root.classList.add('theme-reveal')
    const t = document.startViewTransition(() => applyTheme(next))
    t.ready.then(() => {
      root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 500, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' })
    }).catch(() => {})
    t.finished.finally(() => root.classList.remove('theme-reveal'))
  })

  /* ---------- 下载简历 = 打印 / 存为 PDF（打印样式在 resume.css 末尾）；和小猫聊聊 = 打开 pet-ai.js 的对话面板 ---------- */
  $$('[data-print]').forEach((b) => b.addEventListener('click', () => print()))
  const openPetChat = () => {
    const pet = window.pairwisePet
    if (pet && pet.isHidden()) $('#pet-launcher')?.click()
    const btn = $('.joy-ai-btn')
    if (btn) { if (btn.getAttribute('aria-expanded') !== 'true') btn.click() }
    else pet?.say('我还在醒过来，稍等一下再点我～', 3)
  }
  $$('[data-pet-chat]').forEach((b) => b.addEventListener('click', openPetChat))

  /* ---------- 章节：滚进视口才播入场动画；底部 Dock 高亮当前章节；顶栏进度条 ---------- */
  const secs = $$('[data-sec]')
  const dock = $('#dock')
  const dockLinks = $$('[data-dock]')
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.12 })
    const spy = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return
      const id = e.target.dataset.sec
      dockLinks.forEach((a) => a.setAttribute('aria-current', a.dataset.dock === id ? 'true' : 'false'))
    }), { rootMargin: '-40% 0px -55% 0px' })
    secs.forEach((s) => { io.observe(s); spy.observe(s) })
  } else secs.forEach((s) => s.classList.add('in'))
  addEventListener('beforeprint', () => secs.forEach((s) => s.classList.add('in')))

  const bar = $('#progress')
  let raf = 0
  const onScroll = () => {
    if (raf) return
    raf = requestAnimationFrame(() => {
      raf = 0
      const h = document.documentElement.scrollHeight - innerHeight
      bar.style.transform = `scaleX(${(h > 0 ? Math.min(1, scrollY / h) : 0).toFixed(4)})`
      dock.classList.toggle('show', scrollY > 360)
    })
  }
  addEventListener('scroll', onScroll, { passive: true })
  onScroll()

  /* ---------- 卡片：光泽跟随指针 + 轻微倾斜（只在有鼠标的设备上） ---------- */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced) {
    $$('[data-tilt]').forEach((c) => {
      c.addEventListener('mousemove', (e) => {
        const r = c.getBoundingClientRect()
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
        c.style.setProperty('--mx', (x * 100).toFixed(1) + '%')
        c.style.setProperty('--my', (y * 100).toFixed(1) + '%')
        c.style.setProperty('--ry', ((x - 0.5) * 6).toFixed(2) + 'deg')
        c.style.setProperty('--rx', ((0.5 - y) * 6).toFixed(2) + 'deg')
      })
      c.addEventListener('mouseleave', () => { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg') })
    })
  }

  /* ---------- 技术栈：点一下弹一下 ---------- */
  $$('.stack-chip').forEach((c) => c.addEventListener('click', () => {
    c.classList.remove('boing'); void c.offsetWidth; c.classList.add('boing')
  }))

  /* ---------- 项目：筛选 + 一次只展开一个 ---------- */
  const projs = $$('[data-proj]')
  const demos = {} // 各演示的 { start, stop }，展开时启动，收起时停掉定时器
  const setOpen = (p, open) => {
    p.classList.toggle('open', open)
    $('.proj-head', p).setAttribute('aria-expanded', String(open))
    $('.try', p).textContent = open ? '收起' : '在线试试'
    const d = demos[p.dataset.proj]
    if (d) open ? d.start?.() : d.stop?.()
  }
  projs.forEach((p) => $('.proj-head', p).addEventListener('click', () => {
    const open = !p.classList.contains('open')
    projs.forEach((q) => { if (q !== p && q.classList.contains('open')) setOpen(q, false) })
    setOpen(p, open)
  }))
  const segBtns = $$('[data-filter]')
  const segInd = $('.seg-ind')
  segBtns.forEach((b, i) => b.addEventListener('click', () => {
    const f = b.dataset.filter
    segBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
    segInd.style.transform = `translateX(${i * b.offsetWidth}px)`
    let n = 0
    projs.forEach((p) => {
      const show = f === 'all' || (f === 'own') === p.hasAttribute('data-own')
      if (p.classList.contains('open')) setOpen(p, false)
      p.hidden = !show
      if (show) { p.style.animation = 'none'; void p.offsetWidth; p.style.animation = ''; p.style.animationDelay = (n++ * 0.06).toFixed(2) + 's' }
    })
  }))

  /* ---------- 演示 1：MarketDeck 模拟行情，每秒刷新 ---------- */
  demos.md = (() => {
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const ticks = [['AAPL', 'Apple', 230], ['NVDA', 'NVIDIA', 180], ['TSLA', 'Tesla', 400], ['00700', '腾讯控股', 600]].map(([sym, name, p]) => {
      const hist = [p]
      for (let i = 1; i < 60; i++) hist.push(hist[i - 1] * (1 + (rnd() - 0.5) * 0.006))
      return { sym, name, hist, open: hist[0] }
    })
    let sel = 0, iv = 0
    const starred = {}
    const last = (t) => t.hist[t.hist.length - 1]
    const pct = (t) => (last(t) - t.open) / t.open * 100
    const fmt = (c) => (c >= 0 ? '+' : '') + c.toFixed(2) + '%'
    const rowsBox = $('#md-rows'), star = $('#md-star')
    const rows = ticks.map((t, i) => {
      const b = el('button', 'md-row'); b.type = 'button'
      const id = el('span'); id.style.minWidth = '0'
      id.append(el('span', 'md-sym', t.sym), el('span', 'md-co', t.name))
      b.append(id, el('span', 'md-px'), el('span', 'chg'))
      b.addEventListener('click', () => { sel = i; draw() })
      rowsBox.append(b)
      return b
    })
    star.addEventListener('click', () => { const s = ticks[sel].sym; starred[s] = !starred[s]; draw() })
    function draw() {
      ticks.forEach((t, i) => {
        const c = pct(t), r = rows[i]
        r.setAttribute('aria-pressed', String(i === sel))
        r.children[1].textContent = last(t).toFixed(2)
        r.children[2].textContent = fmt(c)
        r.children[2].className = 'chg ' + (c >= 0 ? 'up' : 'dn')
      })
      const t = ticks[sel], c = pct(t), up = c >= 0
      $('#md-name').textContent = `${t.name} · ${t.sym}`
      $('#md-price').textContent = last(t).toFixed(2)
      $('#md-chg').textContent = fmt(c)
      $('#md-chg').className = 'chg ' + (up ? 'up' : 'dn')
      $('#md-open').textContent = '开 ' + t.open.toFixed(2)
      const mn = Math.min(...t.hist), span = Math.max(...t.hist) - mn || 1
      const pts = t.hist.map((v, i) => (i * 300 / 59).toFixed(1) + ',' + (110 - (v - mn) / span * 96).toFixed(1)).join(' ')
      const line = $('#md-line'), area = $('#md-area')
      line.setAttribute('points', pts)
      line.setAttribute('stroke', up ? 'var(--rise)' : 'var(--fall)')
      area.setAttribute('points', '0,120 ' + pts + ' 300,120')
      area.setAttribute('fill', up ? 'rgba(var(--rise-rgb), .12)' : 'rgba(var(--fall-rgb), .10)')
      const on = !!starred[t.sym]
      star.setAttribute('aria-pressed', String(on))
      star.lastElementChild.textContent = on ? '已加自选' : '加自选'
    }
    draw()
    return {
      start() {
        if (iv) return
        iv = setInterval(() => {
          if (document.hidden) return
          ticks.forEach((t) => { t.hist.push(last(t) * (1 + (Math.random() - 0.5) * 0.006)); t.hist.shift() })
          draw()
        }, 1000)
      },
      stop() { clearInterval(iv); iv = 0 },
    }
  })()

  /* ---------- 演示 2：Pairdown 左写右渲染（只认标题、列表、引用、段落） ---------- */
  ;(() => {
    const src = $('#pd-src'), out = $('#pd-out'), dot = $('#pd-dot'), save = $('#pd-save')
    let t = 0
    const render = () => {
      const rules = [[/^## /, 'pd-h2'], [/^# /, 'pd-h1'], [/^[-*] /, 'pd-li'], [/^> /, 'pd-q']]
      out.replaceChildren(...src.value.split('\n').filter((l) => l.trim()).map((l) => {
        const hit = rules.find(([re]) => re.test(l))
        return hit ? el('div', hit[1], l.replace(hit[0], '')) : el('div', 'pd-p', l)
      }))
      $('#pd-count').textContent = src.value.replace(/\s/g, '').length
    }
    src.addEventListener('input', () => {
      render()
      dot.classList.add('busy'); save.textContent = '正在保存到本地…'
      clearTimeout(t)
      t = setTimeout(() => { dot.classList.remove('busy'); save.textContent = '已保存到本地' }, 600)
    })
    render()
  })()

  /* ---------- 演示 3：nsh 菜单栏、Tab 焦点、Dock ---------- */
  ;(() => {
    const bar = $('#ns-menubar'), msg = $('#ns-msg'), spacer = bar.children[1]
    const say = (t) => { msg.textContent = t }
    const menus = [['文件', [['新建窗口', '⌘N'], ['打开…', '⌘O'], ['关闭窗口', '⌘W']]], ['编辑', [['撤销', '⌘Z'], ['拷贝', '⌘C'], ['粘贴', '⌘V']]], ['窗口', [['最小化', '⌘M'], ['缩放', ''], ['全部置于前台', '']]]]
    const closeAll = () => $$('.ns-mi', bar).forEach((b) => { b.setAttribute('aria-expanded', 'false'); b.nextElementSibling.hidden = true })
    menus.forEach(([label, items]) => {
      const wrap = el('span', 'ns-menu')
      const btn = el('button', 'ns-mi', label); btn.type = 'button'; btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false')
      const drop = el('span', 'ns-drop'); drop.setAttribute('role', 'menu'); drop.hidden = true
      items.forEach(([name, key]) => {
        const it = el('button', 'ns-item'); it.type = 'button'; it.setAttribute('role', 'menuitem')
        it.append(el('span', '', name), el('span', 'mono', key))
        it.addEventListener('click', () => { closeAll(); say('已执行：' + name); btn.focus() })
        drop.append(it)
      })
      btn.addEventListener('click', () => {
        const open = btn.getAttribute('aria-expanded') !== 'true'
        closeAll()
        if (open) { btn.setAttribute('aria-expanded', 'true'); drop.hidden = false; drop.firstElementChild.focus() }
      })
      drop.addEventListener('keydown', (e) => {
        const list = $$('.ns-item', drop), i = list.indexOf(document.activeElement)
        if (e.key === 'Escape') { closeAll(); btn.focus() }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length].focus() }
      })
      wrap.append(btn, drop)
      bar.insertBefore(wrap, spacer)
    })
    document.addEventListener('click', (e) => { if (!bar.contains(e.target)) closeAll() })

    const names = ['搜索框', '取消', '确定']
    let f = 0
    const setFocus = (n) => {
      f = n
      $$('[data-ns-focus]').forEach((x) => x.classList.toggle('fr', +x.dataset.nsFocus === f))
      $('#ns-focus-name').textContent = names[f]
    }
    $('#ns-next').addEventListener('click', () => setFocus((f + 1) % 3))
    $('#ns-prev').addEventListener('click', () => setFocus((f + 2) % 3))
    setFocus(0)

    const dockBox = $('#ns-dock')
    ;[['文件', 'F', true], ['终端', '>_'], ['行情', 'Q'], ['笔记', 'N'], ['设置', 'S']].forEach(([label, glyph, running]) => {
      const b = el('button', 'ns-app' + (running ? ' run' : '')); b.type = 'button'; b.setAttribute('aria-label', '打开' + label)
      b.append(el('span', 'ns-tip', label), el('span', 'ns-ic', glyph), el('span', 'ns-run'))
      b.addEventListener('click', () => {
        b.classList.add('run'); b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce')
        closeAll(); say('打开：' + label)
      })
      b.addEventListener('animationend', () => b.classList.remove('bounce'))
      dockBox.append(b)
    })
  })()

  /* ---------- 演示 4：droidpier 旋转、缩放、TUN 代理、网关自恢复 ---------- */
  ;(() => {
    const phone = $('#dp-phone'), logBox = $('#dp-log'), tun = $('#dp-tun'), kill = $('#dp-kill')
    let rot = false, scale = 100, on = true
    const log = (text) => {
      const line = el('div', 'dp-line'); line.append(el('span', '', clock()), ' ' + text)
      logBox.append(line)
      while (logBox.children.length > 5) logBox.firstElementChild.remove()
    }
    const place = () => { phone.style.transform = `rotate(${rot ? -90 : 0}deg) scale(${scale / 100})` }
    $('#dp-rotate').addEventListener('click', () => { rot = !rot; place(); log(rot ? '旋转为横屏' : '旋转为竖屏') })
    $$('[data-dp-scale]').forEach((b) => b.addEventListener('click', () => {
      const z = +b.dataset.dpScale
      if (z === scale) return
      scale = z; place(); log('缩放到 ' + z + '%')
      $$('[data-dp-scale]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
    }))
    tun.addEventListener('click', () => {
      on = !on
      tun.classList.toggle('on', on); tun.setAttribute('aria-checked', String(on))
      $('#dp-net').textContent = on ? 'TUN' : '离线'
      $('#dp-sig').classList.toggle('off', !on)
      log(on ? '网络：经 TUN 代理' : '已断开代理，模拟器离线')
    })
    const gw = (state) => {
      const down = state !== 'ok'
      $('#dp-cover').hidden = !down
      $('#dp-cover-text').textContent = state === 'down' ? '网关断开' : '正在自动恢复…'
      $('#dp-status').textContent = down ? '网关重连中' : '运行中'
      kill.disabled = down
    }
    kill.addEventListener('click', () => {
      gw('down'); log('网关进程退出')
      setTimeout(() => { gw('recovering'); log('检测到断开，后台重启网关') }, 700)
      setTimeout(() => { gw('ok'); log('网关已恢复，会话保持'); kill.focus() }, 2300)
    })
    log('emulator-5554 已连接'); log('网络：经 TUN 代理')
  })()

  /* ---------- 演示 5：pairwise.site 小猫从页面里找答案（预设问答，逐字打出） ---------- */
  ;(() => {
    const msgs = $('#pw-msgs'), asks = $('#pw-asks')
    const qa = [
      ['Joy 是做什么的？', 0, 'Joy 是 AI Agent UI Engineer，关注三件事：AI Agent 界面、原生桌面体验和 AI 辅助研发。'],
      ['做过哪些项目？', 1, '这页列了 5 个：MarketDeck、Pairdown、longbridge/nsh、twosugar/droidpier，还有 pairwise.site。'],
      ['常用什么技术？', 2, 'React、TypeScript、Next.js、Vite、SSE、MCP、Tauri、Node、Go、Python、Rust。'],
    ]
    const btns = qa.map(([q, read, a]) => {
      const b = el('button', 'ask', q); b.type = 'button'
      b.addEventListener('click', () => ask(q, read, a))
      asks.append(b)
      return b
    })
    const busy = (v) => btns.forEach((b) => { b.disabled = v })
    const push = (cls, text) => { const m = el('div', 'pwd-m ' + cls, text); msgs.append(m); msgs.scrollTop = msgs.scrollHeight; return m }
    function ask(q, read, a) {
      busy(true)
      push('me', q)
      const sec = $(`[data-pw-sec="${read}"]`)
      sec.classList.add('read')
      setTimeout(() => {
        const m = push('ai', '')
        const txt = document.createTextNode(''), caret = el('span', 'caret')
        m.append(txt, caret)
        let n = 0
        const iv = setInterval(() => {
          txt.data = a.slice(0, ++n)
          msgs.scrollTop = msgs.scrollHeight
          if (n < a.length && !reduced) return
          txt.data = a
          clearInterval(iv); caret.remove()
          setTimeout(() => { sec.classList.remove('read'); busy(false) }, 900)
        }, 30)
      }, 700)
    }
  })()

  // 默认展开的项目（HTML 里带 .open 的那个）也要启动它的演示
  projs.forEach((p) => { if (p.classList.contains('open')) demos[p.dataset.proj]?.start?.() })
})()
