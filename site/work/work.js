// 作品页交互：明暗切换、章节滚进视口时播入场动画。没有 JS 时内容照常可读，主题链接走 ?theme= 也能切
(function () {
  const root = document.documentElement
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  /* 明暗切换：行为与简历页（/resume/resume.js）一致，新主题从点击处圆形扩散铺满；简历页的脚本带着它独有的演示，没法直接引用 */
  const themeLink = document.getElementById('theme-toggle')
  const syncTheme = () => {
    const light = root.dataset.theme === 'light'
    themeLink.href = light ? '?theme=dark' : '?theme=light'
    themeLink.setAttribute('aria-label', light ? '切换到深色' : '切换到浅色')
  }
  const applyTheme = (next) => {
    root.dataset.theme = next
    try { localStorage.setItem('starlight-theme', next) } catch (e) { console.warn('[work] 主题没能记住', e) }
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
    t.finished.finally(() => root.classList.remove('theme-reveal')).catch(() => {})
  })

  /* 章节：resume.css 让 .sec 在加上 .in 之前停在动画第一帧 */
  const secs = Array.from(document.querySelectorAll('[data-sec]'))
  if (!('IntersectionObserver' in window)) { secs.forEach((s) => s.classList.add('in')); return }
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
  }), { threshold: 0.08 })
  secs.forEach((s) => io.observe(s))
})()
