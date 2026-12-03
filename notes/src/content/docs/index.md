---
title: 前端基础知识库
description: 前端基础知识库，涵盖 JavaScript、框架、工程化、性能、浏览器与常用工具
---

这里按主题整理前端基础知识，每篇尽量讲清楚原理、给出可运行的示例，并在结尾列出要点和官方参考。打开菜单可以按主题浏览，也可以用搜索框全文搜索（桌面快捷键为 `⌘K` / `Ctrl K`）。

## 语言基础

- [执行机制与事件循环](/notes/fronted/language/javascript/eventLoop.html)：调用栈、宏任务与微任务、渲染时机、浏览器与 Node.js 的差异
- [作用域与闭包](/notes/fronted/language/javascript/theJavaScriptYouDontKonw/scopeAndClosure_01.html)、[this 与原型链](/notes/fronted/language/javascript/theJavaScriptYouDontKonw/thisAndPrototype_02.html)
- [ES2015+ 核心特性](/notes/fronted/language/javascript/es6.html)、[错误类型与异常处理](/notes/fronted/language/javascript/basic.html)、[AST 与代码转换](/notes/fronted/language/javascript/ast.html)
- [TypeScript 类型系统](/notes/fronted/language/typescript/basic.html)
- [HTML5 新特性](/notes/fronted/language/html/h5_standard.html)、[CSS 核心概念](/notes/fronted/language/css/introduction.html)、[媒体查询与响应式](/notes/fronted/language/css/media.html)

## 框架

- React：[项目搭建](/notes/fronted/language/react/createProject.html)、[核心概念与 Hooks](/notes/fronted/language/react/notes.html)、[协调与 Fiber](/notes/fronted/language/react/algorithm.html)、[Redux 状态管理](/notes/fronted/language/react/redux.html)
- Vue：[Vue 3 项目搭建](/notes/fronted/language/vue/createProject.html)、[Vite 原理与使用](/notes/fronted/language/vue/vite/introduction.html)

## Node.js

- [架构与运行机制](/notes/fronted/language/node/introduction.html)、[异步与并发](/notes/fronted/language/node/problem.html)、[npm 依赖管理](/notes/fronted/language/node/node_package.html)、[Deno 简介](/notes/fronted/language/deno/introduction.html)

## 工程化

- [前端构建工具概览](/notes/fronted/projectBuild/introduction.html)
- webpack：[由来](/notes/fronted/projectBuild/webpack/background.html)、[核心概念](/notes/fronted/projectBuild/webpack/concept.html)、[配置详解](/notes/fronted/projectBuild/webpack/configuration.html)、[实践指南](/notes/fronted/projectBuild/webpack/guide.html)、[常用 Loader 与 Plugin](/notes/fronted/keyword/webpackDependencies.html)、[Loader 与 Plugin 开发](/notes/fronted/projectBuild/webpack/api.html)、[搭建 Vue 项目](/notes/fronted/projectBuild/webpack/vueProject.html)
- PostCSS：[简介](/notes/fronted/projectBuild/postcss/introduction.html)、[工作原理](/notes/fronted/projectBuild/postcss/translate.html)
- [前端单元测试](/notes/fronted/test/karma.html)

## 性能与架构

- [前端性能优化总览](/notes/fronted/optimization/introduction.html)
- 白屏：[问题分析](/notes/fronted/optimization/blankScreen/background.html)、[优化方案](/notes/fronted/optimization/blankScreen/case.html)
- 微前端：[概念](/notes/fronted/optimization/microFronted/introduction.html)、[方案与实践](/notes/fronted/optimization/microFronted/practise.html)

## 浏览器

- [浏览器工作原理](/notes/system/browser/basic.html)、[Cookie 详解](/notes/system/browser/cookies.html)、[前端实时通信方案](/notes/fronted/instantMessage/introduction.html)、[浏览器兼容性问题汇总](/notes/fronted/compatible/browsers.html)

## 编码实践

- [前端开发规范](/notes/fronted/codeBasic/developRule.html)、[《编写可读代码的艺术》读书笔记](/notes/fronted/codeBasic/codeArtReading.html)、[开发踩坑记录](/notes/fronted/codeBasic/problemRecord.html)

## 移动端

- [跨平台开发概览](/notes/fronted/mobile/introduction.html)、[Flutter 环境搭建](/notes/fronted/mobile/flutter/environment.html)
- Dart：[基础概念](/notes/fronted/mobile/flutter/dart/basic.html)、[语法](/notes/fronted/mobile/flutter/dart/grammar.html)、[编码规范](/notes/fronted/mobile/flutter/dart/codeRule.html)

## 工具与系统

- [Git 常用操作](/notes/others/git.html)、[VS Code 插件推荐](/notes/fronted/soft/vsCodePlugin.html)、[常用工具库速查](/notes/fronted/keyword/others.html)、[Markdown 语法速查](/notes/others/markdown.html)
- [Linux 常用命令](/notes/system/linux/basic.html)、[Linux 软件安装与管理](/notes/system/linux/soft.html)、[Vim 使用指南](/notes/system/linux/vim.html)
- [MySQL 安装与基础配置](/notes/databases/mysql/install.html)
- [前端常用英文术语](/notes/language/english/professional.html)
