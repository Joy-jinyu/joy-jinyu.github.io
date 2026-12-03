#!/usr/bin/env node
/**
 * 按 writing-blog-posts 的结构规则检查一篇稿子，不改文件。
 * 「错误」是结构缺项，有错误时退出码为 1；「警告」是密度和措辞，只提示不拦；
 * 「提示」是博客排版习惯（缺 frontmatter / 附录、标题宽度），默认不显示，加 --verbose 才显示。
 * 规则以 Go 系列原文（~/Documents/Pairdown/Go 资深工程师之路/）能通过为准。
 * 用法：node check-draft.mjs <文章路径> [--type teach|tool|intro] [--verbose]
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const USAGE = '用法：node check-draft.mjs <文章路径> [--type teach|tool|intro] [--verbose]'
const args = process.argv.slice(2)
let type = 'teach'
let file
let verbose = false
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--verbose') verbose = true
  else if (args[i] === '--type') type = args[++i]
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
const PARA_LONG = 120 // Go 系列也有 128–158 字的段落，所以只警告
const PARA_AVG = 60 // Go 系列 01–19 篇平均 31–60
const HEADING_WIDTH = 32 // 显示宽度：汉字算 2、其余算 1；约 16 个汉字
const GOALS = [3, 6] // Go 系列 3–6 条
const PITS_MIN = 3
const QUIZ_MIN = 3
const SCENES_WARN = 8 // Go 系列最多 8 个，再多就该拆篇

const lines = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n')
const issues = []
const error = (line, msg) => issues.push({ line, msg, level: '错误' })
const warn = (line, msg) => issues.push({ line, msg, level: '警告' })
const note = (line, msg) => issues.push({ line, msg, level: '提示' })
// 只有博客文章才按博客的排版习惯查（标题序号）
const isPost = /(^|\/)blog\/src\/content\/posts\//.test(resolve(file))

// frontmatter
const front = {}
let frontEnd = -1
if (lines[0].trim() === '---') {
  frontEnd = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
  if (frontEnd < 0) {
    console.error(`${file}：frontmatter 只有开头的 ---，没有收尾`)
    process.exit(1)
  }
  for (const l of lines.slice(1, frontEnd)) {
    const m = l.match(/^([A-Za-z]+):\s*(.*)$/)
    if (m) front[m[1]] = m[2].trim()
  }
}

/** 从文件所在目录往上找仓库里的专栏 id 列表；找不到返回 null */
function columnIds(from) {
  for (let d = resolve(dirname(from)); ; d = dirname(d)) {
    const p = join(d, 'blog/src/lib/columns.ts')
    if (existsSync(p)) return [...readFileSync(p, 'utf8').matchAll(/^\s*id:\s*'([^']+)'/gm)].map((m) => m[1])
    if (dirname(d) === d) return null
  }
}

if (frontEnd < 0) {
  if (file.endsWith('.mdx')) error(1, '缺 frontmatter')
  else note(1, '没有 frontmatter，跳过 title / column / meta 检查（博客文章必须有）')
} else {
  for (const k of ['title', 'description', 'date', 'column']) if (!front[k]) error(1, `frontmatter 缺 ${k}`)
  const ids = columnIds(file)
  const col = front.column?.replace(/^['"]|['"]$/g, '')
  if (col && ids && !ids.includes(col)) error(1, `column「${col}」不在 blog/src/lib/columns.ts 里（${ids.join(' / ')}）`)
  if (col && !ids) note(1, '找不到 blog/src/lib/columns.ts，没校验 column 的取值')
  if (!front.meta) warn(1, 'frontmatter 没有 meta：系列文章要写（如「系列第六篇 · 状态」）')
}

// 去掉 frontmatter、import / export、MDX 注释、代码块，留下行号
const body = []
let fence = null
lines.forEach((text, i) => {
  if (i <= frontEnd) return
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
const title = (l) => l.text.slice(3).trim()
const findH2 = (re) => h2s.find((l) => re.test(title(l)))
const tailAt = h2s.find((l) => /^(常见坑|资深视角|放进项目里|练习|自检题|附录)/.test(title(l)))?.n ?? Infinity
const size = (s) => {
  const t = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`[^`]*`/g, ' x ').replace(/&nbsp;/g, ' ')
  return (t.match(/[一-鿿]/g) || []).length + (t.replace(/[一-鿿]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length
}
const width = (s) => [...s].reduce((w, c) => w + (/[⺀-￿]/.test(c) ? 2 : 1), 0)
const listItem = /^(\d+\.|[-*+]) /

// 本篇目标：开头的引用块，第一行「> 本篇目标」（可加粗），条目用 - 或 1.
const goal = body.findIndex((l) => /^>\s*(\*\*)?本篇目标(\*\*)?[：:]?\s*$/.test(l.text))
let goals = 0
if (goal < 0) error(1, '缺本篇目标：开头要有 `> 本篇目标` 引用块')
else {
  for (let k = goal + 1; k < body.length && body[k].text.startsWith('>'); k++) {
    const t = body[k].text.replace(/^>\s*/, '')
    if (!listItem.test(t)) continue
    goals++
    if (/了解|理解|熟悉/.test(t)) warn(body[k].n, '本篇目标写成了「了解 / 理解」，改成能检验的动作')
  }
  if (goals < GOALS[0] || goals > GOALS[1]) error(body[goal].n, `本篇目标有 ${goals} 条，要 ${GOALS[0]}–${GOALS[1]} 条`)
  if (h2s.some((h) => h.n < body[goal].n)) error(body[goal].n, '本篇目标要放在第一个 ## 之前')
}

// 必要的部分
const pitH = findH2(/^常见坑/)
const quizH = findH2(/^自检题$/)
const ansH = findH2(/^自检题参考答案/)
if (type !== 'intro' && !pitH) error(1, '缺 `## 常见坑`')
if (type === 'teach' && !quizH) error(1, '缺 `## 自检题`')
if (type !== 'intro' && !findH2(/^附录/)) note(1, '没有 `## 附录`：有能直接拿走的规则、配置或过程材料时要写')
if (findH2(/^(总结|小结|结语)/)) error(1, '不写总结段落')

// 场景剖析：从 **场景** 起，到下一个 **场景** 或 ## / ### 标题为止，四个标签都要有。
// 标签可以带后缀（「**错误做法一：rows 未关闭**」），也可以和正文同一行（「**场景**：……」）
const LABELS = ['场景', '错误做法', '正确做法', '为什么']
const labelOf = (t) => LABELS.find((x) => new RegExp(`^\\*\\*${x}`).test(t))
const scenes = []
let open = null
for (const l of body) {
  if (l.n >= tailAt) break
  if (/^#{2,3} /.test(l.text)) { open = null; continue }
  const lab = labelOf(l.text)
  if (lab === '场景') scenes.push((open = { n: l.n, has: new Set(['场景']) }))
  else if (lab && open) open.has.add(lab)
}
const full = scenes.filter((sc) => sc.has.size > 1)
scenes.filter((sc) => sc.has.size === 1).forEach((sc) => note(sc.n, '单独一个 **场景**，后面没有错误做法 / 正确做法 / 为什么：不是场景剖析就别用这个标签'))
full.filter((sc) => sc.has.size < 4).forEach((sc) => error(sc.n, `场景剖析缺「${LABELS.filter((x) => !sc.has.has(x)).join('、')}」`))
const sceneN = full.length
if (type === 'teach' && sceneN < 1) error(1, '没有场景剖析，教学类至少 1 个')
if (sceneN > SCENES_WARN) warn(1, `场景剖析 ${sceneN} 个，超过 ${SCENES_WARN} 个考虑拆成两篇`)

/** 一个 ## 节里的编号列表项，续行并进上一项 */
function items(h) {
  if (!h) return []
  const end = h2s.find((l) => l.n > h.n)?.n ?? Infinity
  const out = []
  for (const l of body) {
    if (l.n <= h.n || l.n >= end || /^#{3,4} /.test(l.text)) continue
    if (/^\d+\. /.test(l.text)) out.push({ n: l.n, text: l.text })
    else if (out.length && /^\s+\S/.test(l.text)) out[out.length - 1].text += l.text
  }
  return out
}

const pits = items(pitH)
if (pitH && pits.length < PITS_MIN) error(pitH.n, `常见坑只有 ${pits.length} 条，至少 ${PITS_MIN} 条`)
pits.filter((p) => (p.text.match(/→/g) || []).length < 2 && !/原因[：:].*(解决|做法)[：:]/.test(p.text)).forEach((p) => error(p.n, '常见坑不是「现象 → 原因 → 解决」格式（也可以写成「标题 → 现象：… 原因：… 解决：…」）'))

// 自检题：答案在篇末 `## 自检题参考答案`，或同一节的 `### 参考答案`
if (quizH) {
  const all = items(quizH)
  const quizEnd = h2s.find((h) => h.n > quizH.n)?.n ?? Infinity
  const subAns = body.find((l) => l.n > quizH.n && l.n < quizEnd && /^### 参考答案/.test(l.text))?.n
  const qs = subAns ? all.filter((q) => q.n < subAns) : all
  const as = ansH ? items(ansH) : subAns ? all.filter((q) => q.n > subAns) : []
  if (!ansH && !subAns) error(quizH.n, '自检题没有参考答案：篇末加 `## 自检题参考答案`')
  else if (qs.length !== as.length) error(ansH?.n ?? subAns, `自检题 ${qs.length} 道，参考答案 ${as.length} 条，对不上`)
  if (qs.length < QUIZ_MIN) error(quizH.n, `自检题 ${qs.length} 道，至少 ${QUIZ_MIN} 道`)
} else if (ansH) error(ansH.n, '有参考答案，没有 `## 自检题`')

// 标题：只查进目录的 h2 / h3
headings
  .filter((h) => /^#{2,3} /.test(h.text))
  .forEach((h) => {
    const t = h.text.replace(/^#+ /, '').trim()
    if (width(t) > HEADING_WIDTH) note(h.n, `标题宽 ${width(t)}（汉字算 2），超过 ${HEADING_WIDTH} 会在目录里折行`)
    if (isPost && /^\d+(\.\d+)*[.、 ]/.test(t)) warn(h.n, '标题里写了序号：博客的 CSS 会自动编号，发到博客时去掉')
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
paras.filter((p) => size(p.text) > PARA_LONG).forEach((p) => warn(p.n, `段落 ${size(p.text)} 字，超过 ${PARA_LONG}：能拆就拆，或改成表格 / 列表`))
const avg = paras.length ? Math.round(paras.reduce((s, p) => s + size(p.text), 0) / paras.length) : 0
if (avg > PARA_AVG) warn(1, `正文段落平均 ${avg} 字，目标 ${PARA_AVG} 以内`)

// 实验对象当主语、限定语堆叠（只查成段的文字，代码块里的原样输出不算）
paras.forEach((p) => {
  const subj = p.text.match(/第\s*\d\s*份|[两三四五六]份(页面|产出)?|files\d/g) || []
  if (subj.length >= 2) warn(p.n, `一段里 ${subj.length} 次拿实验对象（${[...new Set(subj)].join('、')}）当主语，改写成现象本身`)
  const hedge = p.text.match(/没有测|没测|没量|没有量|推断|不代表|只说明|不能证明|没有验证/g) || []
  if (hedge.length >= 2) warn(p.n, `一段里 ${hedge.length} 处限定语（${hedge.join('、')}），集中到范围说明或附录`)
})

const tables = body.filter((l) => l.n < tailAt && /^\|\s*:?-{2,}/.test(l.text)).length
const errors = issues.filter((i) => i.level === '错误').length
const warns = issues.filter((i) => i.level === '警告').length
const notes = issues.length - errors - warns
console.log(`${file}（${type}）：错误 ${errors}，警告 ${warns}，提示 ${notes}${verbose || !notes ? '' : '（加 --verbose 显示）'}；本篇目标 ${goals} 条，场景剖析 ${sceneN} 个，常见坑 ${pits.length} 条，正文段落平均 ${avg} 字，表格 ${tables} 张`)
const RANK = { 错误: 0, 警告: 1, 提示: 2 }
issues
  .filter((it) => verbose || it.level !== '提示')
  .sort((a, b) => RANK[a.level] - RANK[b.level] || a.line - b.line)
  .forEach((it) => console.log(`  ${it.level} ${it.line}: ${it.msg}`))
process.exit(errors ? 1 : 0)
