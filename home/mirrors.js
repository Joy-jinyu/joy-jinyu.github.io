// 首页作品窗口的「半真实」镜像：按真实界面重搭 DOM，再按脚本演一段操作。
// 只在窗口进入视口时计时，离开就停；减少动态效果时直接摆出演完的画面（FB-30）。样式在 mirrors.css
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const W = 1120

function mount(win, html) {
  const box = document.createElement('div')
  box.className = 'mirror'
  box.setAttribute('aria-hidden', 'true')
  box.innerHTML = `<div class="mx">${html}</div>`
  win.append(box)
  win.classList.add('has-mirror')
  const mx = box.firstElementChild
  // 宽度按 1120 缩放；高度跟容器走，容器比 16:10 高时界面往下铺满
  new ResizeObserver(() => { if (!box.clientWidth) return; const s = box.clientWidth / W; mx.style.setProperty('--s', s); mx.style.height = `${Math.max(700, box.clientHeight / s)}px` }).observe(box)
  // 计时只算窗口可见的时间：wait() 用 rAF 累加，不可见时不累加
  let visible = false
  new IntersectionObserver(([e]) => { visible = e.isIntersecting }, { threshold: 0.2 }).observe(box)
  const wait = (ms) => new Promise((done) => {
    let left = ms, last
    const step = (t) => {
      if (!visible) { last = undefined; setTimeout(() => requestAnimationFrame(step), 250); return }
      if (last !== undefined) left -= t - last
      last = t
      left <= 0 ? done() : requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
  const until = () => new Promise((done) => { const f = () => (visible ? done() : setTimeout(f, 200)); f() })
  return { mx, wait, until, isVisible: () => visible }
}

async function type(el, text, wait, cps = 32, onChar) {
  for (const ch of text) { el.textContent += ch; onChar?.(); await wait(1000 / cps * (ch === ' ' ? 0.6 : 1)) }
}

/* ---------- MarketDeck ---------- */

// 固定种子的随机数，保证每次画出来的 K 线一样
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646 }

function candles() {
  const r = rng(7), out = []
  let close = 226.4
  for (let i = 0; i < 52; i++) {
    const open = close
    close = 227 + Math.sin(i / 2.6) * 2.4 + (r() - 0.5) * 1.6
    const hi = Math.max(open, close) + r() * 0.9, lo = Math.min(open, close) - r() * 0.9
    out.push({ open, close, hi, lo })
  }
  out[out.length - 1].close = 227.52
  return out
}

function chartSvg(data) {
  const w = 356, h = 200, min = 222.6, max = 232.2
  const x = (i) => 4 + i * ((w - 8) / (data.length - 1))
  const y = (v) => h - ((v - min) / (max - min)) * h
  const bw = 3.6
  const ma = (n) => data.map((_, i) => { const s = data.slice(Math.max(0, i - n + 1), i + 1); return s.reduce((a, c) => a + c.close, 0) / s.length })
  const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')
  const bars = data.map((c, i) => {
    const up = c.close >= c.open, col = up ? 'var(--up)' : 'var(--down)'
    const top = y(Math.max(c.open, c.close)), body = Math.max(1.2, Math.abs(y(c.open) - y(c.close)))
    return `<g class="c" style="transition-delay:${i * 16}ms" data-i="${i}"><line x1="${x(i)}" x2="${x(i)}" y1="${y(c.hi)}" y2="${y(c.lo)}" stroke="${col}" stroke-width="1"/><rect x="${x(i) - bw / 2}" y="${top}" width="${bw}" height="${body}" fill="${col}" rx="0.6"/></g>`
  }).join('')
  return { svg: `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${bars}<path class="ma" d="${path(ma(7))}" stroke="#e0a458" style="--len:1200"/><path class="ma" d="${path(ma(15))}" stroke="#7a6ad8" style="--len:1200"/></svg>`, x, y, bw }
}

function marketdeck(win) {
  const data = candles(), chart = chartSvg(data)
  const watch = [['苹果', 'AAPL.US', 227.52, 225.0, ''], ['英伟达', 'NVDA.US', 138.85, 139.99, '盘后 139.50 +0.47%'], ['腾讯控股', '700.HK', 420.0, 425.02, '']]
  const { mx, wait, until } = mount(win, `
  <div class="mxm-app">
    <section class="mxm-col">
      <div class="mxm-h">自选</div>
      <div class="mxm-search"><span>⌕&nbsp; 代码、名称或拼音，如 700.HK、</span><b>添加</b><b>编辑</b></div>
      <div class="mxm-list">${watch.map(([n, c, p, pc, ex]) => `<div class="mxm-row ${p >= pc ? 'up' : 'down'}"><strong>${n}</strong><span class="px">${p.toFixed(2)}</span><small>${c}${ex ? `<br>${ex}` : ''}</small><span class="pc"></span></div>`).join('')}</div>
    </section>
    <section class="mxm-col">
      <div class="mxm-title">苹果 AAPL</div>
      <div class="mxm-price"><b>227.52</b><span class="pc up">+1.12%</span></div>
      <div class="mxm-tabs"><i>日 K</i><i>周 K</i><i>分时</i></div>
      <div class="mxm-chart pre"><div class="mxm-legend"><span style="--c:#e0a458">MA7</span><span style="--c:#7a6ad8">MA15</span></div>${chart.svg}
        <div class="mxm-axis"><span>09-09</span><span>11-07</span></div><div class="mxm-hl">最高 231.77&nbsp;&nbsp; 最低 227.02</div></div>
      <div class="mxm-advice-h"><b>操作建议</b><span>重新生成</span></div>
      <div class="mxm-think"><b>思考过程</b><small>用时 0.0 秒</small><i></i></div>
      <div class="mxm-out"><small>今日结论</small><div class="mxm-stream"></div>
        <div class="mxm-act pre"><b>买入</b><em>建议</em><strong>227.40 – 229.71</strong><small>演示：回踩建仓区分批买</small></div>
        <div class="mxm-act pre"><b>卖出</b><em class="no">不建议</em><strong>227.40</strong><small>演示：没跌破离场价就拿着</small></div></div>
    </section>
    <section class="mxm-col">
      <div class="mxm-h">新闻</div>
      <div class="mxm-news"><div><b>AAPL.US 盘后公布季度业绩</b><small>2026 年 11 月 9 日 09:30</small><div class="np">AAPL.US 季度营收高于预期，服务业务继续增长。</div></div><div><b>分析师上调 AAPL.US 目标价</b><small>2026 年 11 月 8 日 09:30</small></div></div>
    </section>
  </div>`)
  const q = (s) => mx.querySelector(s)
  const rows = [...mx.querySelectorAll('.mxm-row')]
  const prices = watch.map((w) => w[2])
  const setRow = (i) => {
    const [, , , pc] = watch[i], p = prices[i], pct = (p / pc - 1) * 100
    rows[i].className = `mxm-row ${pct >= 0 ? 'up' : 'down'}`
    rows[i].querySelector('.px').textContent = p.toFixed(2)
    rows[i].querySelector('.pc').textContent = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`
  }
  rows.forEach((_, i) => setRow(i))
  const big = q('.mxm-price b'), bigPc = q('.mxm-price .pc'), last = mx.querySelector(`.c[data-i="${data.length - 1}"]`)
  const tick = () => {
    const i = Math.floor(Math.random() * 3), d = (Math.random() - 0.5) * (i === 2 ? 0.6 : 0.12)
    // 围着起始价小幅游走，不超出 ±0.8%，最后一根 K 线不会画出图表
    prices[i] = +Math.min(watch[i][2] * 1.008, Math.max(watch[i][2] * 0.992, prices[i] + d)).toFixed(2)
    setRow(i)
    const px = rows[i].querySelector('.px')
    px.classList.remove('mxm-flash-up', 'mxm-flash-down'); void px.offsetWidth; px.classList.add(d >= 0 ? 'mxm-flash-up' : 'mxm-flash-down')
    if (i === 0) {
      const pct = (prices[0] / 225 - 1) * 100
      big.textContent = prices[0].toFixed(2)
      bigPc.textContent = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`
      bigPc.className = `pc ${pct >= 0 ? 'up' : 'down'}`
      big.classList.remove('mxm-flash-up', 'mxm-flash-down'); void big.offsetWidth; big.classList.add(d >= 0 ? 'mxm-flash-up' : 'mxm-flash-down')
      // 最后一根 K 线的实体跟着现价伸缩
      const c = data[data.length - 1], rect = last.querySelector('rect')
      const top = chart.y(Math.max(c.open, prices[0])), bottom = chart.y(Math.min(c.open, prices[0]))
      rect.setAttribute('y', top); rect.setAttribute('height', Math.max(1.2, bottom - top))
    }
  }
  const stream = q('.mxm-stream'), think = q('.mxm-think'), thinkT = think.querySelector('small'), acts = mx.querySelectorAll('.mxm-act'), regen = q('.mxm-advice-h span')
  const advise = async () => {
    stream.textContent = ''; acts.forEach((a) => a.classList.add('pre')); think.classList.remove('done')
    for (let t = 0; t <= 1.4; t += 0.1) { thinkT.textContent = `用时 ${t.toFixed(1)} 秒`; await wait(100) }
    think.classList.add('done'); stream.style.setProperty('--caret', 1)
    await type(stream, '演示数据：价位由程序按规则算出，这里是 AI 解读的位置。', wait, 26)
    stream.style.setProperty('--caret', 0)
    for (const a of acts) { await wait(260); a.classList.remove('pre') }
  }
  const final = () => {
    q('.mxm-chart').classList.remove('pre'); think.classList.add('done'); thinkT.textContent = '用时 1.4 秒'
    stream.textContent = '演示数据：价位由程序按规则算出，这里是 AI 解读的位置。'; acts.forEach((a) => a.classList.remove('pre'))
  }
  if (reduce) return final()
  ;(async () => {
    await until(); await wait(300)
    q('.mxm-chart').classList.remove('pre')
    ;(async () => { for (;;) { await wait(900); tick() } })()
    await wait(1100)
    for (;;) {
      await advise()
      await wait(4200)
      regen.classList.add('press'); await wait(160); regen.classList.remove('press')
      await wait(200)
    }
  })()
}

/* ---------- Pairdown ---------- */

function pairdown(win) {
  const { mx, wait, until } = mount(win, `
  <div class="mxp-app">
    <header class="mxp-top"><span class="ic"></span><b>Field Notes</b><span class="mxp-meta"><span class="wc">41</span> words · <span class="cc">236</span> characters</span><span class="sync">Signed out</span><span class="dots"><i></i><i></i><i></i></span></header>
    <div class="mxp-body">
      <aside class="mxp-side"><div class="hd"><span>▢</span><span>Outline</span><span>⌕</span></div>
        <ul><li class="on">Field Notes</li><li data-s="plan">The plan</li><li data-s="travel" class="pre">How the notes travel</li><li data-s="small">Small details</li></ul></aside>
      <main class="mxp-doc mxp-fade">
        <div class="h1">Field Notes</div>
        <div class="para">A working document for people who like plain Markdown.</div>
        <div class="h2t">The plan</div>
        <div class="para p1"></div>
        <table class="mxp-table"><tr><th>Milestone</th><th>Owner</th><th>Status</th></tr>
          <tr><td>Gather examples</td><td>Joy</td><td>Done</td></tr>
          <tr><td>Review the draft</td><td>Team</td><td class="st">In progress</td></tr>
          <tr><td>Share the notes</td><td>Joy</td><td>Next</td></tr></table>
        <div class="mxp-line"></div>
        <div class="mxp-flow"><span class="pre">Capture</span><i class="pre"></i><span class="pre">Edit</span><i class="pre"></i><span class="pre">Review</span><i class="pre"></i><span class="pre">Share</span></div>
        <div class="h2t">Small details</div>
        <div class="mxp-check on"><i></i>Keep the source portable</div>
        <div class="mxp-check c2"><i></i>Add a follow-up after review</div>
      </main>
    </div>
  </div>`)
  const q = (s) => mx.querySelector(s)
  const doc = q('.mxp-doc'), p1 = q('.p1'), line = q('.mxp-line'), st = q('.st'), wc = q('.wc'), cc = q('.cc')
  const side = (s) => mx.querySelectorAll('.mxp-side li').forEach((li) => li.classList.toggle('on', li.dataset.s === s))
  const caret = document.createElement('span'); caret.className = 'mxp-caret'
  let chars = 236
  const count = () => { chars++; cc.textContent = chars; wc.textContent = Math.round(chars / 5.6) }
  const typeAt = async (host, text, cps) => {
    const t = document.createElement('span'); host.append(t, caret); caret.classList.add('typing')
    await type(t, text, wait, cps, count); caret.classList.remove('typing'); return t
  }
  const reset = () => {
    p1.textContent = ''; line.textContent = ''; line.className = 'mxp-line'; st.textContent = 'In progress'; st.classList.remove('focus')
    mx.querySelectorAll('.mxp-flow .pre, .mxp-flow span, .mxp-flow i').forEach((el) => el.classList.add('pre'))
    q('.c2').classList.remove('on'); q('[data-s="travel"]').classList.add('pre'); chars = 236; cc.textContent = chars; wc.textContent = 41
  }
  const flow = async () => { for (const el of mx.querySelectorAll('.mxp-flow > *')) { el.classList.remove('pre'); await wait(170) } }
  const final = () => {
    p1.textContent = 'Collect research, write in place, and keep the original .md file.'
    line.textContent = 'How the notes travel'; line.classList.add('h2'); st.textContent = 'Done'
    mx.querySelectorAll('.mxp-flow > *').forEach((el) => el.classList.remove('pre')); q('.c2').classList.add('on'); q('[data-s="travel"]').classList.remove('pre')
    cc.textContent = 319; wc.textContent = 58
  }
  if (reduce) return final()
  ;(async () => {
    await until()
    for (;;) {
      reset(); doc.classList.remove('out'); side('plan'); await wait(700)
      // 1. 在「The plan」下写一段正文
      await typeAt(p1, 'Collect research, write in place, and keep the original .md file.', 34)
      await wait(500)
      // 2. 敲 Markdown 标题语法，原地变成标题，大纲多出一项
      side('travel'); const mk = document.createElement('span'); mk.className = 'mxp-mk'; line.append(mk)
      await typeAt(mk, '## ', 10); await typeAt(line, 'How the notes travel', 30)
      await wait(350); mk.remove(); line.classList.add('h2'); q('[data-s="travel"]').classList.remove('pre')
      await wait(400); await flow()
      await wait(500)
      // 3. 表格里改状态：选中「In progress」，改成「Done」
      side('plan'); st.classList.add('focus'); st.innerHTML = '<span class="mxp-sel">In progress</span>'; st.append(caret); await wait(650)
      st.textContent = ''; await typeAt(st, 'Done', 14); await wait(500); st.classList.remove('focus')
      // 4. 勾上清单最后一项
      side('small'); caret.remove(); await wait(450); q('.c2').classList.add('on')
      await wait(3200)
      doc.classList.add('out'); await wait(450)
    }
  })()
}

const players = { marketdeck, pairdown }
document.querySelectorAll('[data-mirror]').forEach((win) => players[win.dataset.mirror]?.(win))
