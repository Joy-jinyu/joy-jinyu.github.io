#!/usr/bin/env node
/**
 * 按 writing-blog-posts 的结构规则检查一篇稿子，只报格式问题，不改文件。有问题时退出码为 1。
 * 用法：node check-draft.mjs <文章路径> [--type teach|tool|intro]
 */
import { existsSync, readFileSync, statSync } from 'node:fs'

const USAGE = '用法：node check-draft.mjs <文章路径> [--type teach|tool|intro]'
const args = process.argv.slice(2)
let type = 'teach'
let file
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--type') type = args[++i]
  else if (args[i].startsWith('--type=')) type = args[i].slice(7)
  else if (!file) file = args[i]
}
if (!file || !['teach', 'tool', 'intro'].includes(type)) {
  console.error(USAGE)
  process.exit(2)
}
if (!existsSync(file) || !statSync(file).isFile()) {
  console.error(`不是一个能读的文件：${file}\n${USAGE}`)
  process.exit(2)
}

// 段落长度按「汉字 + 英文单词」计，和 blog/src/lib/posts.ts 的 readingMinutes 同一口径
const PARA_LONG = 120
const PARA_AVG = 60
const HEADING_WIDTH = 32 // 显示宽度：汉字算 2、其余算 1；约 16 个汉字，交稿截图时以目录实际不折行为准
const SCENE_MAX = 4

const lines = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n')
const issues = []
const warn = (line, msg) => issues.push({ line, msg })

// 去掉 frontmatter、import / export、MDX 注释、代码块，留下行号
const body = []
let fence = null // 当前围栏，例如 '```' 或 '~~~~'
let inFront = lines[0].trim() === '---'
lines.forEach((text, i) => {
  if (i === 0 && inFront) return
  if (inFront) {
    if (text.trim() === '---') inFront = false
    return
  }
  const m = text.match(/^\s*(`{3,}|~{3,})/)
  if (m) {
    if (!fence) fence = m[1]
    else if (m[1][0] === fence[0] && m[1].length >= fence.length && !text.trim().slice(m[1].length)) fence = null
    return
  }
  if (fence || /^(import|export) /.test(text) || /^\s*\{\/\*.*\*\/\}\s*$/.test(text)) return
  body.push({ n: i + 1, text })
})

const headings = body.filter((l) => /^#{2,4} /.test(l.text))
const h2s = headings.filter((l) => l.text.startsWith('## '))
const h2 = h2s.map((l) => l.text.slice(3).trim())
const appendixAt = h2s.find((l) => /^## 附录/.test(l.text))?.n ?? Infinity
const tailAt = h2s.find((l) => /^## (常见坑|自检题|附录)/.test(l.text))?.n ?? Infinity
const size = (s) => {
  const t = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`[^`]*`/g, ' x ').replace(/&nbsp;/g, ' ')
  return (t.match(/[一-鿿]/g) || []).length + (t.replace(/[一-鿿]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length
}
const width = (s) => [...s].reduce((w, c) => w + (/[⺀-￿]/.test(c) ? 2 : 1), 0)

// 本篇目标：开头的引用块，3–5 条
const goal = body.findIndex((l) => /^> \*\*本篇目标\*\*\s*$/.test(l.text))
if (goal < 0) warn(1, '缺本篇目标：开头要有 `> **本篇目标**` 引用块')
let goals = 0
if (goal >= 0) {
  for (let k = goal + 1; k < body.length && body[k].text.startsWith('>'); k++) {
    if (!/^> - /.test(body[k].text)) continue
    goals++
    if (/了解|理解|熟悉/.test(body[k].text)) warn(body[k].n, '本篇目标写成了「了解 / 理解」，改成能检验的动作')
  }
  if (goals < 3 || goals > 5) warn(body[goal].n, `本篇目标有 ${goals} 条，要 3–5 条`)
  if (goal > 0 && body.slice(0, goal).some((l) => /^## /.test(l.text))) warn(body[goal].n, '本篇目标要放在第一个 ## 之前')
}

if (inFront) {
  console.error(`${file}：frontmatter 只有开头的 ---，没有收尾`)
  process.exit(1)
}

// 必要的部分
const has = (name) => h2.some((h) => h === name || h.startsWith(`${name}：`) || h.startsWith(`${name} `))
if (type !== 'intro' && !has('常见坑')) warn(1, '缺 `## 常见坑`')
if (type === 'teach' && !has('自检题')) warn(1, '缺 `## 自检题`')
if (type !== 'intro' && !h2.some((h) => h.startsWith('附录'))) warn(1, '缺 `## 附录`')
if (h2.some((h) => /^(总结|小结|结语)/.test(h))) warn(1, '不写总结段落')

// 场景剖析：四个标签成套，正文里 1–4 个
const labelRe = (t) => new RegExp(`^\\*\\*${t}[：:]?\\*\\*`)
const count = (t) => body.filter((l) => l.n < tailAt && labelRe(t).test(l.text)).length
const labels = ['场景', '错误做法', '正确做法', '为什么'].map((t) => [t, count(t)])
const sceneN = labels[0][1]
if (type === 'teach' && sceneN < 1) warn(1, '没有场景剖析，教学类至少 1 个')
if (sceneN > SCENE_MAX) warn(1, `场景剖析 ${sceneN} 个，超过 ${SCENE_MAX} 个就拆成两篇`)
if (labels.some(([, c]) => c !== sceneN)) warn(1, `场景剖析标签不成套：${labels.map(([t, c]) => `${t} ${c}`).join('，')}`)

// 按 ## 切出一节里的编号列表项（续行并进上一项）
const items = (name) => {
  const start = h2s.find((l) => l.text.slice(3).trim().startsWith(name))?.n
  if (!start) return []
  const end = h2s.find((l) => l.n > start)?.n ?? Infinity
  const out = []
  for (const l of body) {
    if (l.n <= start || l.n >= end || /^#{3,4} /.test(l.text)) continue
    if (/^\d+\. /.test(l.text)) out.push({ n: l.n, text: l.text })
    else if (out.length && /^\s+\S/.test(l.text)) out[out.length - 1].text += l.text
  }
  return out
}
const pits = items('常见坑')
if (has('常见坑') && pits.length < 3) warn(1, `常见坑只有 ${pits.length} 条，要 3–8 条`)
pits.filter((p) => (p.text.match(/→/g) || []).length < 2).forEach((p) => warn(p.n, '常见坑不是「现象 → 原因 → 解决」格式'))
if (pits.length > 8) warn(1, `常见坑 ${pits.length} 条，只留最常踩的 8 条以内`)

// 自检题：题目和参考答案在同一节，答案放在「### 参考答案」下
const quiz = h2s.find((l) => /^## 自检题/.test(l.text))
if (quiz) {
  const end = h2s.find((l) => l.n > quiz.n)?.n ?? Infinity
  const ansAt = body.find((l) => l.n > quiz.n && l.n < end && /^### 参考答案/.test(l.text))?.n
  const all = items('自检题')
  const qs = all.filter((q) => !ansAt || q.n < ansAt)
  const as = ansAt ? all.filter((q) => q.n > ansAt) : []
  if (!ansAt) warn(quiz.n, '自检题下面缺 `### 参考答案`')
  else if (qs.length !== as.length) warn(ansAt, `自检题 ${qs.length} 道，参考答案 ${as.length} 条，对不上`)
  if (qs.length < 3 || qs.length > 6) warn(quiz.n, `自检题 ${qs.length} 道，要 3–6 道`)
  if (goals && qs.length < Math.min(goals, 3)) warn(quiz.n, '自检题太少，检验不到大部分本篇目标')
}

// 标题：只查进目录的 h2 / h3
headings
  .filter((h) => /^#{2,3} /.test(h.text))
  .forEach((h) => {
    const t = h.text.replace(/^#+ /, '').trim()
    if (width(t) > HEADING_WIDTH) warn(h.n, `标题宽 ${width(t)}（汉字算 2），超过 ${HEADING_WIDTH} 会在目录里折行`)
    if (/^\d+[.、]/.test(t)) warn(h.n, '标题里不写序号，CSS 自动编号')
  })

// 段落：正文里成段的文字（不含列表、表格、引用、组件）
const paras = []
let cur = null
for (const l of body) {
  if (l.n >= tailAt) break
  const t = l.text
  const prose = t.trim() && !/^(#|\||<|>|!|\{|\s*[-*+] |\s*\d+\. |\s{2,}|\*\*(场景|错误做法|正确做法|为什么)[：:]?\*\*\s*$)/.test(t)
  if (prose) cur ? (cur.text += t) : paras.push((cur = { n: l.n, text: t }))
  else cur = null
}
paras.filter((p) => size(p.text) > PARA_LONG).forEach((p) => warn(p.n, `段落 ${size(p.text)} 字，超过 ${PARA_LONG}，拆开或改成表格 / 列表`))
const avg = paras.length ? Math.round(paras.reduce((s, p) => s + size(p.text), 0) / paras.length) : 0
if (avg > PARA_AVG) warn(1, `正文段落平均 ${avg} 字，目标 ${PARA_AVG} 以内`)

// 实验对象当主语、限定语堆叠（只查成段的文字，代码块里的原样输出不算）
paras.forEach((p) => {
  const subj = p.text.match(/第\s*\d\s*份|[两三四五六]份(页面|产出)?|files\d/g) || []
  if (subj.length >= 2) warn(p.n, `一段里 ${subj.length} 次拿实验对象（${[...new Set(subj)].join('、')}）当主语，改写成现象本身`)
  const hedge = p.text.match(/没有测|没测|没量|没有量|推断|不代表|只说明|不能证明|没有验证/g) || []
  if (hedge.length >= 2) warn(p.n, `一段里 ${hedge.length} 处限定语（${hedge.join('、')}），集中到范围说明或附录`)
})

const tables = body.filter((l) => l.n < appendixAt && /^\|\s*:?-{2,}/.test(l.text)).length
console.log(`${file}（${type}）：正文段落 ${paras.length} 个，平均 ${avg} 字；表格 ${tables} 张；场景剖析 ${sceneN} 个`)
if (!issues.length) {
  console.log('没有发现格式问题。内容好不好，还要自己读。')
  process.exit(0)
}
issues.sort((a, b) => a.line - b.line).forEach((it) => console.log(`  ${it.line}: ${it.msg}`))
process.exit(1)
