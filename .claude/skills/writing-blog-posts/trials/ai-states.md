---
title: 交互状态：每个「……中」都要有出口
description: 给 fetch 加超时，让「上传中」「删除中」都能走出来；元素消失前先给焦点找好去处；用一段 Console 脚本让接口挂起来验收。附可粘贴给 AI 的规则。
date: 2026-12-03T10:00:00+08:00
tags: [UI, 交互状态, 无障碍, AI, 审美]
meta: 系列第六篇 · 状态（试稿）
column: ui-taste
draft: true
---

让 AI 写一个带列表、删除、上传的移动端 H5 页面，加载中、空列表、出错都会有。但下面这些情况，交付时往往没人看过：

- 用户点了「上传文件」，接口 30&nbsp;秒没回来，按钮一直是「上传中」，再点没反应，只能刷新页面。
- 列表接口返回 500，用键盘的用户在「重试」上按回车，加载完再按一次 Tab，焦点直接跳到页面底部的按钮，整个列表被跳过。
- AI 的汇报写着「65 项检查全部通过」，可汇报列出的场景里没有「接口一直不回来」（推断：拿不到 65 项的完整清单）。

卡住的原因是同一个：这些问题只在接口不正常的时候出现，而开发和自查时接口总是会回包。

> **本篇目标**
>
> - 能给页面里每个 fetch 加上超时，并让超时和 500 走同一条出口：按钮复位、原因写在原处、能重试。
> - 能在代码评审时指出哪些「……中」状态没有出口，说出用户会卡在哪一步。
> - 能在元素被删除或隐藏之前，把焦点交给一个确定的位置，并用 `document.activeElement` 验证。
> - 能在 DevTools 里让接口「一直不回来」，一分钟内看完一个页面所有「……中」状态能不能走出来。
> - 能把这几条写成规则交给 AI，并知道它的自查为什么会漏掉。

范围：以 Claude Code 的三个全新 subagent 在 2026-10-31 按同一个 prompt 写的三份「文件」页为样本，在桌面 Chrome 的 375px 手机视口里实测；没测真机 iOS Safari 和 WebView，读屏软件只核对了 live region 的文字。运行日期和浏览器见附录。

| 小节 | 解决什么问题 |
| --- | --- |
| 请求一直不回来 | 「……中」为什么会永远停住 |
| 超时之后去哪 | 超时以后页面该显示什么 |
| 焦点被藏起来 | 重试、删除后焦点丢到哪 |
| 让接口坏掉 | 怎么在浏览器里造出挂起 |
| AI 自查的盲区 | 为什么 AI 说测过了还漏 |

## 每个「……中」都要有出口

### 请求一直不回来

**`fetch` 默认不会超时，页面里每个「……中」状态都得自己加一个时限。**

`fetch` 只在拿到响应、断网或被取消时才结束。服务端卡住、网关不回包时，它就一直等着。

页面防连点的写法通常是「请求在途就不响应点击」。这本来是对的，可它的复位放在请求结束之后。请求不结束，标志位就永远不复位。

给请求加时限有两种写法：

| 做法 | 适用 | 代价 | 何时不用 |
| --- | --- | --- | --- |
| `AbortSignal.timeout(ms)` | 只要超时 | 超时报 `TimeoutError`，要单独判断 | 还要支持用户手动取消时 |
| `AbortController` + `setTimeout` | 超时和手动取消都要 | 多几行，要在 `finally` 里清定时器 | 只要超时时 |

两种写法在样本里各有一份，30&nbsp;秒内都走出来了。时限取多少，样本里两份都写了 15&nbsp;秒；按自己接口的 P99 定，留出余量。

**场景**：375px 宽的「文件」页，用户在信号差的地方点「上传文件」，`POST ./api/upload` 一直没回来。

读到下面的错误做法时，先想想 30&nbsp;秒后按钮是什么样子，再往下看。

**错误做法**：请求不带 `signal`，在途标志位只在请求结束后复位（实测 3 份里 1 份）。

```js title="错误做法：上传请求没有时限（摘自实测产出）"
async function request(url, options) {
  const res = await fetch(url, options)
  if (!res.ok) throw new HttpError(res.status)
  return res
}

async function uploadFile() {
  if (state.status !== 'ready' || state.uploading) return // 在途时直接忽略点击
  setUploading(true) // 按钮变成「上传中」
  try {
    const res = await request(API.upload, { method: 'POST' })
    // ……把新文件插到列表最上面
  } catch (err) {
    showToast(`没能上传。${describeError(err)}`)
  } finally {
    setUploading(false) // 请求不结束，这一行永远不执行
  }
}
```

接口挂起后，第 3&nbsp;秒和第 30&nbsp;秒读到的页面一模一样：按钮还是「上传中」，焦点停在它上面，没有任何提示。再点会被第一行的判断吞掉，用户只能刷新。

**正确做法**：所有请求走同一个带时限的 `request`，超时转成一种可识别的错误。

```js title="正确做法：统一的 request，带 15 秒时限"
const REQUEST_TIMEOUT_MS = 15000 // 样本里取的值；按接口 P99 留余量

class RequestError extends Error {
  constructor(kind, status) {
    super(kind)
    this.kind = kind // 'http' | 'timeout' | 'network'
    this.status = status
  }
}

async function request(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    if (!res.ok) throw new RequestError('http', res.status)
    return res
  } catch (err) {
    if (err instanceof RequestError) throw err
    throw new RequestError(err.name === 'AbortError' ? 'timeout' : 'network')
  } finally {
    clearTimeout(timer)
  }
}
```

`uploadFile` 不用改：`finally` 里的复位现在一定会执行。

**为什么**

- 超时把「永远在途」变成一次普通的失败，后面的复位、提示、重试都复用失败那条路。
- 验证：让上传接口挂起，等 20&nbsp;秒，按钮应该回到「上传文件」，旁边写着超时原因。
- 同样的结构在列表加载和删除里也有：不设时限的那份，列表 20&nbsp;秒后还在「正在加载文件」，删除 30&nbsp;秒后还在「删除中」。

### 超时之后去哪

**超时是失败的一种，出口和 500 一样：按钮复位，原因写在出事的地方，能再试一次。**

用户不关心是 500 还是超时，他要知道的是：这件事没做成、为什么、下一步点哪里。超时只需要多一句自己的原因。

| 请求 | 不设时限，挂起后 | 设 15 秒时限，挂起后 |
| --- | --- | --- |
| 加载列表 | 20 秒时仍是「正在加载文件」 | 显示「没能加载文件」和「重试」 |
| 删除一行 | 30 秒时仍是「删除中」 | 按钮回到「删除」，行内写超时原因 |
| 上传 | 30 秒时仍是「上传中」 | 按钮回到「上传文件」，写超时原因 |

实测里超时的文字是这样写的：

```text title="设了时限的两份产出，挂起后页面上的文字（摘自 state-probe 输出）"
[files1 加载列表] 没能加载文件。等了很久没有响应，请稍后重试。
[files3 删除]     没能删除：请求超时，请稍后重试。
[files3 上传]     没能上传：请求超时，请稍后重试。
```

可以看到，失败提示都落在出事的位置：删除写在那一行下面，上传写在按钮旁边，列表写在列表区域。

原因要分开写。断网时说「请检查网络」，超时说「等了很久没有响应」，用户才知道是该换个地方还是等一会儿。

## 元素消失时焦点要有去处

### 焦点被藏起来

**拿着焦点的元素被删除或隐藏之前，先把焦点交给一个确定的位置。**

元素一旦被删除，或者设成 `hidden`、`display: none`，浏览器就把焦点放回 `body`。读屏软件从页面开头重新读，键盘用户按 Tab 时，起点由浏览器自己定。

样本里删除一行这件事三份都做对了：焦点交给下一行的「删除」，没有下一行就交给上一行，删光了交给「上传文件」或搜索框。漏掉的是另一种消失：按钮不是被删掉，而是被隐藏。

**场景**：列表接口第一次返回 500，页面显示「重试」。键盘用户聚焦「重试」按回车，第二次请求 800&nbsp;毫秒后成功。

**错误做法**：进入加载状态时，整块错误面板（连同「重试」）被隐藏，焦点没有交出去（实测 3 份里 1 份）。

```js title="错误做法：重试按钮带着焦点被隐藏（摘自实测产出）"
els.panelAction.addEventListener('click', () => {
  if (panelAction) panelAction() // panelAction 就是 loadFiles
})

async function loadFiles() {
  setState({ status: 'loading', loadError: null })
  render() // status 不是 error，错误面板 hidden = true，「重试」跟着消失
  // ……请求成功后渲染列表
}
```

```text title="重试并加载完成后，焦点在哪（tools/focus-retry.mjs）"
files2: 重试并加载完成后 activeElement=body；再按一次 Tab → button「上传文件」
```

可以看到焦点掉回了 `body`，再按 Tab 直接到了底部的「上传文件」，刚加载出来的列表被整个跳过。同一份代码在上传按钮上特意写了「用 aria-disabled 而不是 disabled：原生 disabled 会把焦点甩回 body」，重试按钮却没照顾到。

**正确做法**：隐藏之前，把焦点交给马上要显示内容的列表区域。

```html title="列表区域能接收脚本给的焦点，但不进 Tab 顺序"
<section id="files" aria-labelledby="files-heading" tabindex="-1">
  <h2 id="files-heading">文件列表</h2>
  <!-- 骨架屏、列表、错误面板都在这里面 -->
</section>
```

```js title="重试时先移焦点，再切到加载状态"
els.retry.addEventListener('click', () => {
  els.region.focus() // els.region 就是上面的 section#files
  loadFiles()
})
```

```text title="另外两份这样写，同一个测试的结果（tools/focus-retry.mjs）"
files1: 重试并加载完成后 activeElement=section「文件列表 2 个文件 正在加载文」；再按一次 Tab → button「删除」
files3: 重试并加载完成后 activeElement=section「文件列表 PDF2026Q3 报」；再按一次 Tab → button「删除」
```

**为什么**

- `tabindex="-1"` 让 `section` 能被 `focus()`，又不会在平时多一个 Tab 停靠点。
- 焦点落在列表上，读屏会读出区域名，下一次 Tab 就是第一行的「删除」。
- 验证：操作完在 Console 里读 `document.activeElement`，不是 `body` 就算有去处；再按一次 Tab，看是不是落在你预期的下一个元素上。
- 同样的事还会发生在：搜索无结果时的「清除搜索」、提交后被替换的表单、关掉的弹层。

## 让接口坏掉来验收

### 让接口坏掉

**验收「……中」状态，要让接口一直不回来，并且等过时限再看。**

只让接口慢 3&nbsp;秒，看到的是正常的加载过程；只让它返回 500，看到的是失败提示。这两种都会结束，测不出「永远在途」。

附录里的 `net-snippet.js` 贴进 DevTools 的 Console 回车，右下角出现一个面板，之后页面发出的每个 `fetch` 按你选的方式回：

| 模式 | 看什么 | 合格 |
| --- | --- | --- |
| 慢 3 秒 | 加载提示、按钮在途样式 | 有提示，连点只发一次请求 |
| 一直不回来 | 等 20 秒后的页面 | 每个「……中」都复位，写明超时 |
| 返回 500 | 失败提示的位置和文字 | 写在出事的地方，能重试 |
| 断网 | 失败原因 | 和 500 的文字不一样 |

面板底部实时显示「等待中 1 个：POST upload 已等 N 秒」。点完一圈操作，这一行回到「没有等待中的请求」，说明每个请求都结束了。

请求带了 `signal` 时，脚本的挂起也会被取消，所以设了时限的页面在这里能看到超时生效。

要放进自动化测试，就在 Playwright 里拦下请求、不回包，等过时限再断言：

（未运行：示意写法，拦截方式同 state-probe.mjs，断言是补的）

```js title="Playwright：让上传接口挂起，30 秒后按钮应已复位"
await page.route(/\/api\/upload/, () => {}) // 不 fulfill，请求一直挂着
await page.getByRole('button', { name: '上传文件' }).click()
await page.waitForTimeout(30000)
await expect(page.getByRole('button', { name: '上传文件' })).toBeVisible()
```

### AI 自查的盲区

**AI 自查时用的接口模拟总会回包，所以「一直不回来」不在它的检查里，验收要单独写出来。**

三份产出都跑了浏览器自查，汇报也很完整。但它们造的场景是「返回 500」「返回空数组」「返回格式不对」，每个请求都会结束。

| 汇报里怎么说 | 实测结果 |
| --- | --- |
| 「在 375px 视口下用无头 Chromium 跑了 65 项检查，全部通过」 | 列表、删除、上传挂起后都停在「……中」 |
| 「401/403 和请求超时这两条路径」没验证到 | 写了 15 秒时限，挂起后能走出来 |
| 在「页面做了什么」里列了「加载失败（500、网络、超时、数据格式不对）」 | 写了 15 秒时限，挂起后能走出来；汇报没说测过挂起 |

写了时限的两份，汇报里也没说跑过「挂起」这个用例。写没写超时，取决于 AI 这一次想没想到，prompt 和它加载的规范都没要求。

所以给 AI 的规则里，「每个请求有时限」和「验收时让接口挂起」要分成两条写。只写前一条，它写了也不会验。

## 常见坑

1. **按钮一直显示「上传中」，只能刷新页面** → `fetch` 没有时限，防连点的标志位只在请求结束后复位 → 所有请求走一个带 `signal` 的 `request`，复位写在 `finally` 里。
2. **重试后按 Tab，焦点直接跳到页面底部** → 拿着焦点的「重试」被隐藏，焦点掉回 `body` → 隐藏前把焦点交给 `tabindex="-1"` 的列表区域。
3. **AI 说状态全测过，挂起却停在「……中」** → 它的接口模拟每次都回包，测不到永远在途 → 验收清单里单列「一直不回来」，用 `net-snippet.js` 或不回包的 `page.route` 测。

## 自检题

1. 一个按钮在请求在途时显示「删除中」并忽略点击。要让它在接口不回包时也能复位，最少要改哪两处？
2. `AbortSignal.timeout(15000)` 和 `AbortController` 加 `setTimeout` 两种写法，超时时 `catch` 到的错误名分别是什么？
3. 用户在「重试」上按回车，你在 Console 里读到 `document.activeElement` 是 `body`。最可能的原因是什么，怎么改？
4. 你只有 DevTools，要在一分钟内判断一个页面有没有永远停住的「……中」状态，步骤是什么？

### 参考答案

1. 一是请求带上时限（`signal`），让它在超时后一定结束；二是把复位按钮状态的代码放进 `finally`，成功、失败、超时都会执行。
2. `AbortSignal.timeout()` 超时时是 `TimeoutError`；`AbortController.abort()` 不带参数时是 `AbortError`。判断时按自己用的写法来。
3. 「重试」所在的错误面板在进入加载状态时被隐藏，焦点跟着掉回 `body`。改法：给列表区域加 `tabindex="-1"`，点击重试时先 `focus()` 它，再切到加载状态。
4. 把 `net-snippet.js` 贴进 Console，选「一直不回来」；依次点加载、删除、上传；等 20 秒左右，看每个按钮是否复位、有没有超时提示，面板底部是否回到「没有等待中的请求」。

## 附录

### 给 AI 的规则

只收实测里真有产出没做到的两条。可以直接粘贴进 AGENTS.md 或 skill：

```md title="交互状态规则（粘贴进 AGENTS.md）"
## 请求与「……中」状态

- 页面里每个 fetch 都走同一个 request 函数，带时限（AbortController 或 AbortSignal.timeout，默认 15 秒）。
  超时当作失败处理：按钮复位、在出事的位置写明「请求超时」、能重试。
- 防连点的在途标志位只在 finally 里复位。
- 交付前让接口「一直不回来」，等过时限，确认每个「……中」都复位了。
  只测「返回 500」「慢几秒」不算。

## 焦点

- 会被删除或隐藏的元素如果可能拿着焦点，先把焦点交出去再改 DOM：
  删除行 → 相邻行的同类按钮；没有相邻行 → 页面上稳定存在的主按钮；
  错误面板被加载状态替换 → 列表区域（tabindex="-1"）。
- 交付前读一次 document.activeElement，不能是 body。
```

### prompt 和样本

- prompt 原文：`blog/public/lab/ai-states/prompt.txt`。只要求列表、搜索、删除确认、上传，没有提超时、焦点和状态。
- 样本：`files1.html`、`files2.html`、`files3.html`，Claude Code 的三个全新 subagent 于 2026-10-31 生成，原样保存。subagent 继承这台机器的全局配置，三个都加载了 `ui-conventions` skill。模型名（待核实）。
- 汇报摘录：`data/provenance.txt`。

### 量法

- `state-probe.mjs`：375×812 视口、2 倍像素、触屏，用 `page.route` 造出慢、空、500、403、断网、格式不对、挂起等 22 个场景，记录文字、焦点、live region 和请求次数，输出 `data/states-files{1,2,3}.json`。2026-11-18，macOS 上的 Chrome 157（同一轮实测）。
- `tools/focus-retry.mjs`：2026-11-18，macOS 上的 Chrome 157；输出 `data/focus-retry.txt`。
- `tools/concurrent.mjs`：同上日期和浏览器。删除在途时再删另一行、再上传，3 份都正常，最后列表一致；输出 `data/concurrent.txt`。
- `net-snippet.js`：接口模拟器，只改 `fetch`，不管 XMLHttpRequest 和 WebSocket；再运行一次就关掉。
