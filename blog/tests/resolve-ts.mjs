/**
 * node --test 用的解析钩子：博客源码里的相对导入不写扩展名（Astro / Vite 的习惯），这里补上 .ts。
 */
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return next(`${specifier}.ts`, context)
      } catch {
        // 不是 .ts 文件就照原样解析
      }
    }
    return next(specifier, context)
  },
})
