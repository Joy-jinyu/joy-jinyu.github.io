// AI 对话：用假的 fetch 回放 OpenAI 兼容接口的 SSE，只看对外能看到的东西：onDelta 收到什么、最后返回或抛出什么。
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { chat, type DeltaKind } from '../src/lib/ai-chat.ts'
import { complete } from '../src/lib/editor-host/ai.ts'

const CONFIG = { baseUrl: 'https://llm.test/v1/', key: 'sk-test', model: 'test-model' }
const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const chunk = (delta: Record<string, string>) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'test-model', choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`
const done = `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'test-model', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`

/** 假接口：按顺序吐出这些 SSE 片段；每吐一片前先让出一轮，好让测试在中途中止 */
function serve(pieces: string[], requests: { url: string; body: Record<string, unknown> }[] = []) {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), body: JSON.parse(String(init?.body)) })
    const signal = init?.signal
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        for (const piece of pieces) {
          await new Promise((r) => setTimeout(r, 1))
          if (signal?.aborted) return controller.error(signal.reason)
          controller.enqueue(new TextEncoder().encode(piece))
        }
        controller.close()
      },
    })
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }) as typeof fetch
  return requests
}

/** 收集 onDelta；相邻同类的片段合并（分片怎么切由 SDK 决定，访客看到的是拼起来的文字）。replace 的片段换掉这一类已有的文字，和应用的处理一致 */
function recorder() {
  const seen: [DeltaKind, string][] = []
  const onDelta = (kind: DeltaKind, text: string, replace?: boolean) => {
    const last = seen.at(-1)
    if (last?.[0] === kind) last[1] = replace ? text : last[1] + text
    else seen.push([kind, text])
  }
  return { seen, onDelta }
}

test('reasoning_content 进思考过程，content 进内容，[DONE] 收尾', async () => {
  const requests = serve([chunk({ reasoning_content: '先想' }), chunk({ reasoning_content: '一想。' }), chunk({ content: '  你好' }), chunk({ content: '，世界  ' }), done])
  const { seen, onDelta } = recorder()
  const text = await chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, onDelta)
  assert.equal(text, '你好，世界')
  assert.deepEqual(seen, [
    ['reasoning', '先想一想。'],
    ['content', '  你好，世界  '],
  ])
  assert.equal(requests[0].url, 'https://llm.test/v1/chat/completions')
  assert.equal(requests[0].body.model, 'test-model')
  assert.equal(requests[0].body.stream, true)
})

test('content 里的 <think>…</think> 拆进思考过程，标签被切在两片之间也认得', async () => {
  serve([chunk({ content: '<thi' }), chunk({ content: 'nk>想想' }), chunk({ content: '再说</th' }), chunk({ content: 'ink>答案' }), done])
  const { seen, onDelta } = recorder()
  const text = await chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, onDelta)
  assert.equal(text, '答案')
  assert.deepEqual(seen, [
    ['reasoning', '想想再说'],
    ['content', '答案'],
  ])
})

test('流里的 error 分片：抛出接口给的说明', async () => {
  serve([chunk({ content: '写了一半' }), `data: ${JSON.stringify({ error: { message: '额度用完了', type: 'rate_limit' } })}\n\n`, done])
  const { seen, onDelta } = recorder()
  await assert.rejects(chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, onDelta), { message: 'AI 接口出错：额度用完了' })
  assert.deepEqual(seen, [['content', '写了一半']])
})

test('中途停止：抛「已停止」，之后不再有片段', async () => {
  serve([chunk({ reasoning_content: '想' }), chunk({ content: '第一句' }), chunk({ content: '第二句' }), chunk({ content: '第三句' }), done])
  const ctrl = new AbortController()
  const { seen, onDelta } = recorder()
  const stopAfterFirstContent = (kind: DeltaKind, text: string) => {
    onDelta(kind, text)
    if (kind === 'content') ctrl.abort()
  }
  await assert.rejects(chat(CONFIG, [{ role: 'user', content: 'hi' }], ctrl.signal, stopAfterFirstContent), { message: '已停止' })
  assert.deepEqual(seen, [
    ['reasoning', '想'],
    ['content', '第一句'],
  ])
})

test('接口返回错误状态：带上状态码和接口的说明', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401, headers: { 'content-type': 'application/json' } })) as typeof fetch
  await assert.rejects(chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, () => {}), { message: 'AI 接口返回 401：Invalid API key' })
})

test('请求发不出去（跨域、断网）：提示可能是跨域', async () => {
  let calls = 0
  globalThis.fetch = (async () => {
    calls++
    throw new TypeError('Failed to fetch')
  }) as typeof fetch
  await assert.rejects(chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, () => {}), {
    message: '请求没发出去：可能是这个接口不允许浏览器直接调用（跨域限制），或网络不通',
  })
  assert.equal(calls, 1, '不重试')
})

test('连接中途断开：说接口出错，不说跨域', async () => {
  globalThis.fetch = (async () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(chunk({ content: '写了' })))
          setTimeout(() => controller.error(new TypeError('network error')), 5)
        },
      }),
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    )) as typeof fetch
  const err = await chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, () => {}).catch((e: Error) => e)
  assert.match((err as Error).message, /^AI 接口出错：/)
})

test('调用方的 onDelta 自己出错：原样说出来，不当成跨域', async () => {
  serve([chunk({ content: '你好' }), done])
  const broken = () => {
    throw new TypeError('callback broke')
  }
  const err = await chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, broken).catch((e: Error) => e)
  assert.match((err as Error).message, /callback broke/)
})

test('只有思考、没有内容：提示没有返回内容', async () => {
  serve([chunk({ reasoning_content: '想了半天' }), done])
  await assert.rejects(chat(CONFIG, [{ role: 'user', content: 'hi' }], new AbortController().signal, () => {}), { message: 'AI 接口没有返回内容' })
})

/** 把一段 JSON 切成几片流出去，模拟模型边写边吐 */
const jsonPieces = (value: unknown, size = 7) => {
  const json = JSON.stringify(value)
  const out: string[] = []
  for (let i = 0; i < json.length; i += size) out.push(chunk({ content: json.slice(i, i + size) }))
  return out
}

const FINISH = { checkMermaid: async () => {}, storeSvg: async () => ({ path: '', url: '' }) }

test('起稿：按 JSON 要结构化结果，流式期间给出可读的预览，结果按上限截断、标签去重', async () => {
  const draft = { title: `  ${'长'.repeat(90)}  `, description: '一句摘要', tags: ['AI', 'AI', ' 写作 '], body: '## 小节\n\n正文。' }
  serve([chunk({ reasoning_content: '先列提纲。' }), ...jsonPieces(draft), done])
  const { seen, onDelta } = recorder()
  const result = await complete(CONFIG, { task: 'draft', input: '写一篇投稿指南' }, new AbortController().signal, onDelta, FINISH)
  assert.deepEqual(result, { title: '长'.repeat(80), description: '一句摘要', tags: ['AI', '写作'], body: '## 小节\n\n正文。' })
  assert.equal(seen[0][0], 'reasoning')
  assert.equal(seen[0][1], '先列提纲。')
  // 预览是「标题：… / 摘要：… / 标签：… / --- / 正文」，不是原始 JSON
  assert.equal(seen.length, 2)
  assert.equal(seen[1][0], 'content')
  assert.match(seen[1][1], /^标题：\s*长+\s*\n摘要：一句摘要\n标签：.*\n---\n## 小节\n\n正文。$/)
})

test('起稿：<think> 后面跟着 ```json 围栏也能解析', async () => {
  const draft = { title: '标题', description: '摘要', tags: ['AI'], body: '正文' }
  serve([chunk({ content: '<think>想想</think>\n\n```json\n' }), ...jsonPieces(draft), chunk({ content: '\n```' }), done])
  const { seen, onDelta } = recorder()
  const result = await complete(CONFIG, { task: 'draft', input: '写一篇' }, new AbortController().signal, onDelta, FINISH)
  assert.deepEqual(result, draft)
  assert.deepEqual(seen[0], ['reasoning', '想想'])
})

test('起稿：模型先写正文再写标题，预览整段重排，最后看到的和结果一致', async () => {
  serve([...jsonPieces({ body: '正文', title: '标题', description: '摘要', tags: ['AI'] }), done])
  const { seen, onDelta } = recorder()
  await complete(CONFIG, { task: 'draft', input: '写一篇' }, new AbortController().signal, onDelta, FINISH)
  assert.deepEqual(seen, [['content', '标题：标题\n摘要：摘要\n标签：AI\n---\n正文']])
})

test('起标题：缺标签、摘要不是字符串也照样给出标题', async () => {
  serve([...jsonPieces({ titles: ['甲', ' 乙 ', ''], description: 3 }), done])
  const result = await complete(CONFIG, { task: 'meta', input: '正文' }, new AbortController().signal, () => {}, FINISH)
  assert.deepEqual(result, { titles: ['甲', '乙'], description: '', tags: [] })
})

test('起稿：缺正文字段时提示再试一次', async () => {
  serve([...jsonPieces({ title: '只有标题', description: '摘要', tags: ['AI'] }), done])
  await assert.rejects(complete(CONFIG, { task: 'draft', input: '写一篇' }, new AbortController().signal, () => {}, FINISH), { message: 'AI 返回的稿子缺少标题或正文，可以再试一次' })
})
