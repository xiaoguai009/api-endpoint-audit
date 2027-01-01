# api-endpoint-audit v0.1.0 — MVP

发布日期：2027-01-01

首个公开版本：本地运行的 AI API 中转站 / 模型端点体检器。输入 Base URL、API Key 与模型名，一次体检生成 7 项指标、100 分制评分与可分享报告。

## 亮点

- **支持三种协议**：OpenAI Chat Completions、OpenAI Responses 与 Anthropic Messages；自动模式按 URL/模型名推断，并仅在 404 / 405 / 501 或 HTML 页面时回退。
- **真正的流式探测**：记录 TTFT、总耗时、TPS、内容分片、最大分片间隔、finish reason、累计字符时序，识别中断与疑似整体缓冲。
- **用量与缓存核验**：统一解析 input/output/cache/reasoning tokens；通过两次相同长前缀请求检查缓存读取；对疑似输入 Token 注水给出风险提示。
- **模型一致性检查**：区分完全一致、日期快照/路由前缀警告、字段缺失与不同模型系列风险。
- **可执行的错误诊断**：覆盖 401、403、404、429、502、503、522、400、500/504、超时、网络/CORS 与 HTML 错误页。
- **报告与分享**：可导出 JSON、1080px PNG 海报、复制分享文本；界面支持中英文、浅色/深色主题与移动端。
- **隐私优先**：API Key 默认仅驻留内存；可选 `sessionStorage` 仅本次会话；不写 `localStorage`、不进入日志/报告/分享文本；无遥测、无远程字体、无第三方统计。
- **额外交付**：可选 Node.js CLI（适合 CI 与 CORS 受限环境）、多阶段 Dockerfile + nginx 安全头、可选演示/赞助节点配置、本地 mock 端点、中英双语 README。

## 新增

- Web UI：React 18 + TypeScript + Vite 6 + Tailwind CSS 3。
- 体检核心库：`src/lib/url.ts`、`prompt.ts`、`probe.ts`、`audit.ts`、`usage.ts`、`scoring.ts`、`redact.ts`、`share.ts`。
- CLI：`npm run audit -- --url ... --model ...`；退出码 0 通过 / 1 警告 / 2 风险 / 3 输入或运行错误。
- 配置示例：`config/sponsors.example.json`（字段 `name`、`url`、`note`、`freeTrial`）。
- 容器与安全响应头：`Dockerfile`、`nginx.conf`、`security-headers.conf`。
- 文档：`README.md`、`README.en.md`、`CONTRIBUTING.md`、`docs/PUBLISHING.md`。
- 截图与海报：`docs/screenshots/`（由本地 mock 端点实际运行生成）。

## 隐私与安全

- 默认不持久化 API Key；勾选“仅本次会话记住”后才写入 `sessionStorage`，并可在页面上一键清除。
- 报告与分享内容不包含 API Key；错误体与响应片段在输出前脱敏。
- 含内嵌凭据、查询参数或片段的 URL 会被拒绝，避免密钥进入预览或报告。
- 前端直连用户填写的端点，不经过项目服务器。

## 快速开始

```bash
npm install && npm run dev
# http://127.0.0.1:5173
npm run build
npm run preview
npm test
```

也可使用 Docker（见 README）或 CLI：

```bash
export API_ENDPOINT_AUDIT_KEY="sk-..."
npm run audit -- --url https://relay.example.com --model gpt-4o-mini --out report.json
```

## 验证记录

- `npm test`：3 个测试文件、45 个测试全部通过（URL 规范化 13 项、协议探测/解析 14 项、评分/诊断 18 项）。
- `npm run build`：TypeScript 类型检查与 Vite 生产构建通过（构建产物约 336 KB JS / 43 KB CSS，gzip 后约 105 KB JS / 10.6 KB CSS，不含字体）。
- 浏览器端到端验证（生产构建 + 本地 mock 端点）：通过、缓存未命中警告、模型不一致风险、流式中断、401、502 HTML、会话级 Key 存储/清除、取消体检、移动端 390px 布局、高级选项校验、JSON/PNG 导出与分享文本复制均通过；应用无控制台异常。
- 开发服务器 + 临时 `config/sponsors.json`：节点卡片渲染与“填入此地址”验证通过；该临时文件未提交。
- Dockerfile 与 nginx 配置已提供；当前构建环境未安装 Docker 引擎，因此未在本机执行镜像构建。

## 已知限制

- 单次探测不能作为模型能力的完整基准；模型名一致仅说明响应字段一致，不保证能力未被降质。
- 浏览器直连受目标端点 CORS 策略影响；受限时请使用 CLI。
- Token 估算为启发式（ASCII/4 + 非 ASCII×1.1 + 结构开销），实际值由服务端 tokenizer 决定。
- 缓存复测依赖服务端返回缓存计数；未返回计数字段时只能给出“无法确认”的警告，不能断定缓存一定失效。
- v0.1.0 不包含历史记录、批量检测、CI 阈值与 GitHub Actions 模板。

## 下一步（v0.2 方向）

历史趋势与官方端点对照、批量端点/模型矩阵、CI 门禁阈值、缓存 TTL/前缀长度实验、更多原生协议、PDF/多语言报告、可选自托管分享短链。

## 完整变更

初始提交见仓库首个 commit；标签 `v0.1.0`。
