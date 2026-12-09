/**
 * 投稿编辑器的 AI 能力：用访客自己配置的 OpenAI 兼容接口，从浏览器直连，流式拿回思考过程和内容。
 * 提示词（含内置的画图规则）只在这里维护；结果按 contract.ts 的 AiResult 返回。
 */
import type { AiConfig } from '../ai-settings'
import { z } from 'zod'
import { chat, chatObject, type DeltaKind } from '../ai-chat'
import { LIMITS, type AiResult, type AiTask, type Draft } from './contract'

const STYLE = '用简体中文，语气平实，像在跟同行讲清楚一件事；不用夸张修辞；中英文之间加空格。'
const MD = '正文用 Markdown，不能写 HTML 标签，链接只用 http / https。需要流程图、时序图或数据图时，用 ```mermaid 代码块。'
const MERMAID_RULES =
  '只用这些 Mermaid 图：flowchart、sequenceDiagram、stateDiagram-v2、pie、xychart-beta（折线 / 柱状）、timeline、mindmap。节点文字用中文、尽量短；不写 %%{init}%% 指令，不写 click、href、callback，不写 HTML。'

const PROMPTS: Record<AiTask['task'], string> = {
  polish: `你是中文技术博客的编辑。润色用户给的博客正文：改正错别字和病句，让表达更简洁，保留原意、结构、Markdown 格式和其中的代码块、mermaid 图，不新增事实。${STYLE}只输出改好的正文。`,
  meta: `你是中文技术博客的编辑。根据用户给的博客正文，给出 3 个标题备选（每个不超过 ${LIMITS.title} 字）、1 句摘要（不超过 ${LIMITS.description} 字）、最多 ${LIMITS.tags} 个标签（每个不超过 ${LIMITS.tag} 字）。${STYLE}只输出一个 JSON 对象，不要别的内容：{"titles": ["标题", "标题", "标题"], "description": "摘要", "tags": ["标签"]}`,
  draft: `你是中文技术博客的作者。根据用户给的主题或提纲写一篇完整的博客：开头直接讲要解决的问题，用 Markdown 二级、三级标题分节，必要时给代码示例或图，结尾给出可以直接用的结论。${STYLE}${MD}${MERMAID_RULES}只输出一个 JSON 对象，不要别的内容，字段按这个顺序：{"title": "标题，不超过 ${LIMITS.title} 字", "description": "一句摘要，不超过 ${LIMITS.description} 字", "tags": ["最多 ${LIMITS.tags} 个标签"], "body": "Markdown 正文"}`,
  diagram: `你会把一段描述画成 Mermaid 图。${MERMAID_RULES}按内容选最合适的图：步骤和分支用 flowchart，谁调谁用 sequenceDiagram，占比用 pie，随时间或分类变化的数值用 xychart-beta。只输出 Mermaid 代码本身，不要代码块标记，不要解释。`,
  svg: `你会把一段描述画成一张 SVG 插图，用来放进技术博客。只输出一个 <svg> 元素：带 xmlns 和 viewBox，宽 800 左右；背景透明；配色只用青色 #00b8b8、#5eead4，中性灰 #7d8596、#c3c9d4，深灰 #4a5160，强调色 #f5b454，保证深色和浅色背景上都看得清；文字用 font-family="sans-serif"，字号不小于 14。不能有 <script>、<style>、style 属性、<foreignObject>、<image>、<a>、动画、事件属性、外部链接或字体；渐变、箭头用 <defs> 里的 id 引用。不要代码块标记，不要解释。`,
}

const str = (v: string, max: number) => v.trim().slice(0, max)
/** 去重：应用的列表按标签文字做 key，重复的标签会让行错乱 */
const tags = (v: string[]) => [...new Set(v.map((t) => str(t, LIMITS.tag)).filter(Boolean))].slice(0, LIMITS.tags)
const stripFence = (text: string) => text.replace(/^```[\w-]*\s*\n?/, '').replace(/\n?```\s*$/, '').trim()

/** 模型只按 schema 给出字段；标题、正文必须有，摘要、标签缺了或类型不对就当空的。长度上限、去重在校验通过之后做 */
const optionalText = z.string().catch('')
const optionalTags = z.array(z.string()).catch([])
const DRAFT = z.object({ title: z.string(), description: optionalText, tags: optionalTags, body: z.string() })
const META = z.object({ titles: z.array(z.string()), description: optionalText, tags: optionalTags })

const NO_DRAFT = 'AI 返回的稿子缺少标题或正文，可以再试一次'
const NO_TITLE = 'AI 没给出标题，可以再试一次'

function toDraft(raw: z.infer<typeof DRAFT>): Draft {
  const draft = { title: str(raw.title, LIMITS.title), description: str(raw.description, LIMITS.description), tags: tags(raw.tags), body: raw.body.trim() }
  if (!draft.title || !draft.body) throw new Error(NO_DRAFT)
  return draft
}

function toMeta(raw: z.infer<typeof META>): AiResult['meta'] {
  const titles = raw.titles.map((t) => str(t, LIMITS.title)).filter(Boolean).slice(0, 3)
  if (!titles.length) throw new Error(NO_TITLE)
  return { titles, description: str(raw.description, LIMITS.description), tags: tags(raw.tags) }
}

/**
 * 流式期间不完整的对象排成「标题：… / 摘要：… / 标签：… / --- / 正文」的文字给应用预览（应用的 AiStream 按这个格式排版）。
 * 字段只会往后长，排出来的文字基本只在末尾追加，就只发新增的部分；偶尔不是（模型换了字段顺序），整段重发。
 */
type Fields = { title?: unknown; titles?: unknown; description?: unknown; tags?: unknown; body?: unknown }
const s = (v: unknown) => (typeof v === 'string' ? v : '')
const list = (v: unknown) => (Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [])

function previewOf(p: Fields): string {
  const lines = [...list(p.titles).map((t) => `标题：${t}`), ...(p.title !== undefined ? [`标题：${s(p.title)}`] : [])]
  if (p.description !== undefined) lines.push(`摘要：${s(p.description)}`)
  if (p.tags !== undefined) lines.push(`标签：${list(p.tags).join(', ')}`)
  if (p.body !== undefined) lines.push('---', s(p.body))
  return lines.join('\n')
}

function previewStream(onDelta: OnDelta) {
  let shown = ''
  return (partial: unknown) => {
    const text = previewOf((partial ?? {}) as Fields)
    if (text === shown) return
    if (text.startsWith(shown)) onDelta('content', text.slice(shown.length))
    else onDelta('content', text, true)
    shown = text
  }
}

/** replace：这一片是整段内容，不是接在后面的 */
export type OnDelta = (kind: DeltaKind, text: string, replace?: boolean) => void

/** 渲染前的语法检查交给宿主的 diagram.ts；这里只管拿到代码。onSend：输入检查通过、请求真正发出前调一次 */
export type Finishers = { checkMermaid: (code: string) => Promise<void>; storeSvg: (raw: string) => Promise<AiResult['svg']['image']>; onSend?: () => void }

export async function complete(
  config: AiConfig,
  task: AiTask,
  signal: AbortSignal,
  onDelta: OnDelta,
  finish: Finishers,
): Promise<AiResult[AiTask['task']]> {
  const input = task.input.trim()
  if (!input) throw new Error(task.task === 'polish' || task.task === 'meta' ? '正文还是空的' : '先写下想要什么')
  const system = task.extra?.trim() ? `${PROMPTS[task.task]}\n额外要求：${task.extra.trim()}` : PROMPTS[task.task]
  finish.onSend?.()
  const messages = [{ role: 'system' as const, content: system }, { role: 'user' as const, content: input }]
  switch (task.task) {
    case 'meta':
      return toMeta(await chatObject(config, messages, signal, onDelta, META, previewStream(onDelta), NO_TITLE))
    case 'draft':
      return toDraft(await chatObject(config, messages, signal, onDelta, DRAFT, previewStream(onDelta), NO_DRAFT))
  }
  const text = await chat(config, messages, signal, onDelta)
  switch (task.task) {
    case 'polish':
      return { body: text }
    case 'diagram': {
      const mermaid = stripFence(text)
      await finish.checkMermaid(mermaid)
      return { mermaid }
    }
    case 'svg':
      return { image: await finish.storeSvg(stripFence(text)) }
  }
}

/** AI 设置里「获取模型」：OpenAI 兼容的 /models */
export async function listModels(baseUrl: string, key: string): Promise<string[]> {
  let res: Response
  try {
    res = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, { headers: { Authorization: `Bearer ${key}` } })
  } catch {
    throw new Error('拿不到模型列表：可能是接口不允许浏览器直接调用，或网络不通。可以手动填模型名')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`拿不到模型列表（${res.status}${data?.error?.message ? `：${data.error.message}` : ''}），可以手动填模型名`)
  const ids = (Array.isArray(data?.data) ? data.data : []).map((m: { id?: unknown }) => m?.id).filter((id: unknown): id is string => typeof id === 'string')
  return [...new Set<string>(ids)].sort()
}

/** AI 设置里「测试」：发一句最短的话，看能不能通、要多久 */
export async function ping(config: AiConfig): Promise<{ ms: number; reply: string }> {
  const t = performance.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30_000)
  try {
    const reply = await chat(config, [{ role: 'system', content: '只回复「好」。' }, { role: 'user', content: 'ping' }], ctrl.signal, () => {})
    return { ms: Math.round(performance.now() - t), reply: reply.slice(0, 40) }
  } finally {
    clearTimeout(timer)
  }
}
