# 参与贡献 / Contributing

感谢你愿意改进 `api-endpoint-audit`。提交 Issue 或 Pull Request 前，请先阅读以下约定。

## 本地开发

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # Vitest 单元测试
npm run build    # tsc --noEmit && vite build
```

需要 Node.js >= 20。可选本地 mock 端点：

```bash
node scripts/mock-endpoint.mjs   # http://127.0.0.1:8787/v1
```

特殊模型名可用于验证不同状态：`nocache`（缓存读取为 0）、`mismatch`（响应模型系列不一致）、`interrupt`（第 5 个内容分片后断开）、包含 `404` / `429` / `html` 的模型名（分别返回 404 / 429 / 502 HTML）。Key 包含 `invalid` 时返回 401。

## 修改约定

- **核心逻辑与 UI 分离**：请求构造、SSE 解析、usage 归一化、评分和错误诊断放在 `src/lib/`；组件只消费结构化结果。CLI 与 Web 必须继续共用 `src/lib/audit.ts` 及其依赖。
- **改动协议或评分必须补测试**：涉及 `src/lib/probe.ts`、`usage.ts`、`scoring.ts`、`url.ts` 的行为变化，请在 `tests/` 中增加或更新测试用例。
- **保持三种协议口径一致**：新增 usage/cache 字段时，同时检查 OpenAI Chat、OpenAI Responses 与 Anthropic Messages 的归一化结果。
- **注释简洁**：关键逻辑写中文注释，解释“为什么”而不是复述代码；避免大段无意义注释。
- **样式**：沿用现有 Tailwind 颜色令牌（`ink`、`surface`、`line`、`accent`、`ok`、`warn`、`danger`、`info`）与组件间距；不要引入远程字体、CDN 脚本或统计代码。
- **依赖**：不引入来源不明、含遥测或安装脚本可疑的依赖。新增运行时依赖前请先开 Issue 讨论必要性与体积影响。

## 隐私红线

以下内容不得进入代码、日志、测试夹具或提交历史：

- 真实 API Key、Token、Cookie、私钥、`.env` 文件内容；
- 能回连到私有服务且带凭据的 URL；
- 用户真实的请求正文或未脱敏响应；
- `config/sponsors.json`（只提交 `config/sponsors.example.json`）。

测试统一使用明显的假 Key（例如 `sk-test-secret-1234567890`）与 `example.com` / `127.0.0.1`。任何错误消息、响应片段、导出 JSON、PNG、分享文本都必须经过脱敏；不要把 API Key 写进 `console.log`、异常消息或测试快照。

## UI 与可访问性

- 新控件需有可见标签或 `aria-label`，键盘可操作，焦点样式沿用 `focus-ring`。
- 状态不能只靠颜色区分，需要同时有文字或图标。
- 改动较大时请检查 390px 宽度移动端与桌面端，确保没有横向溢出。
- 新文案同时补充 `src/i18n/translations.ts` 的中英文条目。

## 提交与 PR 检查清单

1. `npm test` 全部通过；
2. `npm run build` 通过；
3. `git status` 中没有 `.env`、Key 文件、`config/sponsors.json`、`dist/`、`node_modules/` 或临时日志；
4. 变更涉及 UI 时，附上改动前后截图（使用 mock 端点）；
5. Commit message 说明动机与变化，例如 `feat(probe): accept finish_reason without [DONE]`。

## 报告问题

提交 Issue 时请附上：浏览器或 Node 版本、所选协议、HTTP 状态、脱敏后的错误片段，以及复现步骤。**不要粘贴完整 API Key、Cookie 或 Authorization 头。**
