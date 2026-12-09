/**
 * 访客自己配置的 OpenAI 兼容接口的流式对话：从浏览器直连，拆出思考过程和内容两路。
 * 请求、SSE 解析、思考过程拆分、结构化输出都交给 Vercel AI SDK；这里只把 SDK 的错误换成给访客看的中文。
 * 投稿编辑器（editor-host/ai.ts）和页面上的小猫对话（ai-bridge.ts）共用。
 */
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { APICallError, extractJsonMiddleware, extractReasoningMiddleware, NoObjectGeneratedError, Output, streamText, wrapLanguageModel, type LanguageModelMiddleware } from 'ai'
import type { z } from 'zod'
import type { AiConfig } from './ai-settings'

export type DeltaKind = 'reasoning' | 'content'
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }
type OnDelta = (kind: DeltaKind, text: string) => void

const STOPPED = '已停止'
const EMPTY = 'AI 接口没有返回内容'

const UNREACHABLE = '请求没发出去：可能是这个接口不允许浏览器直接调用（跨域限制），或网络不通'

/** fetch 本身失败（浏览器拦下跨域请求时只给一个 TypeError，看不出原因）；中止照原样抛，交给 SDK 认 */
class Unreachable extends Error {}
const guardedFetch: typeof fetch = async (input, init) => {
  try {
    return await fetch(input, init)
  } catch (err) {
    if (init?.signal?.aborted) throw err
    throw new Unreachable(UNREACHABLE, { cause: err })
  }
}

/** <think>…</think> 拆走之后正文开头会剩下换行；extractJsonMiddleware 只认开头就是 ``` 的围栏，所以先去掉每段文字开头的空白 */
const trimTextStart: LanguageModelMiddleware = {
  specificationVersion: 'v4',
  wrapStream: async ({ doStream }) => {
    const { stream, ...rest } = await doStream()
    const started = new Set<string>()
    return {
      ...rest,
      stream: stream.pipeThrough(
        new TransformStream({
          transform(part, controller) {
            if (part.type !== 'text-delta' || started.has(part.id)) return controller.enqueue(part)
            const delta = part.delta.trimStart()
            if (!delta) return
            started.add(part.id)
            controller.enqueue({ ...part, delta })
          },
        }),
      ),
    }
  },
}

/**
 * 思考过程有的在 reasoning_content / reasoning 字段（provider 解析），有的在 content 的 <think>…</think> 里（DeepSeek R1 类，中间件拆）。
 * 结构化输出时再剥掉模型自己加的 ```json 围栏。中间件数组靠前的在外层：先拆思考、去开头空白，再剥围栏。
 */
function modelOf(config: AiConfig, json: boolean) {
  const provider = createOpenAICompatible({ name: 'visitor', baseURL: config.baseUrl.replace(/\/+$/, ''), apiKey: config.key, fetch: guardedFetch })
  const think = extractReasoningMiddleware({ tagName: 'think' })
  return wrapLanguageModel({ model: provider.chatModel(config.model), middleware: json ? [extractJsonMiddleware(), trimTextStart, think] : think })
}

/** SDK 的错误换成中文提示；SDK 自己的英文说明放在冒号后面，方便访客反馈 */
function explain(err: unknown, signal: AbortSignal): Error {
  if (signal.aborted) return new Error(STOPPED)
  const cause = (err as { cause?: unknown } | null)?.cause
  if (err instanceof Unreachable || cause instanceof Unreachable) return new Error(UNREACHABLE)
  // 状态码 2xx 的 APICallError 是流读到一半断了，不是接口报错
  if (APICallError.isInstance(err) && err.statusCode !== undefined && err.statusCode >= 300) {
    const detail = (err.data as { error?: { message?: unknown } } | undefined)?.error?.message
    return new Error(`AI 接口返回 ${err.statusCode}${typeof detail === 'string' && detail ? `：${detail}` : ''}`)
  }
  // 其余：SSE 里的 error 分片（StreamProviderError）、连接中途断开、流没有正常结束等
  const message = err instanceof Error ? err.message : String((err as { message?: unknown } | null)?.message ?? err)
  return new Error(`AI 接口出错：${message || '未知错误'}`)
}

/**
 * 跑一次流式生成，思考过程逐片交给 onDelta('reasoning')；纯文本时内容逐片交给 onDelta('content')，结构化时每版不完整的对象交给 onPartial。
 * 不重试：跨域失败重试也没用，只会让访客多等。出错、中止都抛中文错误。
 */
async function run<OUT>(config: AiConfig, messages: ChatMessage[], signal: AbortSignal, onDelta: OnDelta, structured?: { schema: z.ZodType<OUT>; onPartial: (partial: unknown) => void }) {
  const result = streamText({
    model: modelOf(config, !!structured),
    // 调用方（小猫）的系统提示可能夹在对话中间，原样发出去
    messages,
    allowSystemInMessages: true,
    abortSignal: signal,
    maxRetries: 0,
    // 错误在下面的 stream 里处理并抛给调用方；SDK 默认还会 console.error 一遍
    onError: () => {},
    ...(structured && { output: Output.object({ schema: structured.schema }) }),
  })
  const partials = structured
    ? (async () => {
        for await (const partial of result.partialOutputStream) structured.onPartial(partial)
      })()
    : undefined
  // 出错时这条也会断，错误以下面 stream 里的为准
  partials?.catch(() => undefined)
  try {
    for await (const part of result.stream) {
      if (part.type === 'reasoning-delta') part.text && onDelta('reasoning', part.text)
      else if (part.type === 'text-delta') part.text && !structured && onDelta('content', part.text)
      else if (part.type === 'error') throw part.error
      else if (part.type === 'abort') throw new Error(STOPPED)
    }
    await partials
  } catch (err) {
    throw explain(err, signal)
  }
  return result
}

/** 中止时抛「已停止」；返回去掉首尾空白的完整内容（不含思考过程） */
export async function chat(config: AiConfig, messages: ChatMessage[], signal: AbortSignal, onDelta: OnDelta): Promise<string> {
  const result = await run(config, messages, signal, onDelta)
  let text: string
  try {
    text = (await result.text).trim()
  } catch (err) {
    throw explain(err, signal)
  }
  if (!text) throw new Error(EMPTY)
  return text
}

/**
 * 结构化生成：按 schema 要 JSON。provider 默认发 response_format: json_object（不带 schema），所以字段说明要写进提示词。
 * 流式期间每版不完整的对象交给 onPartial（没校验过，字段可能缺）；最终结果过 schema 校验，不过就抛 invalid。
 */
export async function chatObject<OUT>(
  config: AiConfig,
  messages: ChatMessage[],
  signal: AbortSignal,
  onDelta: OnDelta,
  schema: z.ZodType<OUT>,
  onPartial: (partial: unknown) => void,
  invalid: string,
): Promise<OUT> {
  const result = await run(config, messages, signal, onDelta, { schema, onPartial })
  try {
    return (await result.output) as OUT
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err)) {
      if (!err.text?.trim()) throw new Error(EMPTY)
      // JSON 写到一半撞上输出长度上限，补不回来
      throw new Error(err.finishReason === 'length' ? 'AI 写到长度上限被截断了，可以缩小范围再试' : invalid)
    }
    throw explain(err, signal)
  }
}
