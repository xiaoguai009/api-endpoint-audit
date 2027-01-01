# api-endpoint-audit

**AI API 中转站 / 模型端点体检器**：本地运行，一键检查连通性、流式稳定性、Token 用量与缓存命中，并生成可分享的体检报告。

简体中文 | [English](README.en.md)

`MIT` · `Node.js >= 20` · `React 18` · `TypeScript 5` · `Vite 6` · `Tailwind CSS 3` · 无遥测

<p align="center">
  <img src="docs/screenshots/home-light.png" alt="api-endpoint-audit 首页：直接可用的体检表单" width="880" />
</p>

<p align="center">
  <img src="docs/screenshots/report-light.png" alt="api-endpoint-audit 体检报告：评分、指标卡、体检项目与流式时序" width="880" />
</p>

> 以上截图由本地 mock 端点（`127.0.0.1:8787`）实际运行生成，不是真实中转站数据。深色主题见 [report-dark.png](docs/screenshots/report-dark.png)，可分享 PNG 见 [poster.png](docs/screenshots/poster.png)，移动端见 [mobile-home.png](docs/screenshots/mobile-home.png) 与 [mobile-report.png](docs/screenshots/mobile-report.png)。
>
> 演示 GIF 预留位：录制约 10–15 秒的“填写表单 → 实时探测 → 生成报告”流程，保存为 `docs/screenshots/demo.gif` 后即可替换本段。

## 为什么需要它

中转站和模型端点的问题，往往不是“完全连不上”，而是“能返回，但不对劲”。本工具把一次请求中可观测的信号拆开，给出分项结论，而不是只返回一个 HTTP 200：

| 你遇到的问题 | 可观测的信号 | 本工具给出的判断 |
|---|---|---|
| 怀疑降智、掺水、模型被替换 | 响应中的 `model` 字段 | 与请求模型逐字比较；不同模型系列判为风险，仅有日期快照或路由前缀差异判为警告 |
| 流式看似正常，实际中途断开 | SSE 结束事件、内容分片到达时间 | 未收到协议结束信号就关闭或超时，判为流式中断并给 0 分；分片几乎同时到达时提示“疑似整体缓冲” |
| 首字慢、TPS 虚标或输出卡顿 | 首字延迟 TTFT、总耗时、输出 tokens | 分别计算 TTFT、总耗时和 TPS；缺少 usage 时明确标记 TPS 为文本估算值 |
| Token 注水、计费不透明 | `usage` 输入/输出字段与请求文本 | 按请求文本估算输入 tokens；报告值显著偏高或合计不自洽时给出风险/警告 |
| 号称支持缓存但并未生效 | 第二次相同长前缀请求的缓存读取计数 | 比较两次请求的 `cached_tokens` / `cache_read_input_tokens`，区分“命中”“读取为 0”“未提供缓存计数” |
| 配置报错，不知道是 Key、路径还是上游 | HTTP 状态码、响应 Content-Type 与错误体 | 为 401/404/429/502/503/522、超时、CORS/网络失败、HTML 错误页给出原因与排查建议 |

> 说明：单次探测只能证明“这次请求的响应路由、时序与计数是否正常”。模型名一致不等同于模型能力未被降质，Token 估算也是启发式信号。建议在成本敏感场景中多时段复测并与官方端点对照。

## 功能列表

- **端点输入**：Base URL、API Key、模型名称；仅支持 `http://` / `https://`，拒绝把凭据或查询参数写进 URL。
- **URL 自动规范化**：缺少 `/v1` 时自动补全并提示；也可直接粘贴完整的 `/chat/completions`、`/responses`、`/messages` 地址，自动推断协议。
- **三种协议**：OpenAI Chat Completions、OpenAI Responses、Anthropic Messages；自动模式按地址/模型名推断，仅在 404 / 405 / 501 或 HTML 页面时回退到下一协议。
- **连通与错误诊断**：HTTP 状态码、响应类型（SSE / JSON / HTML）、服务端错误消息（自动脱敏）、错误片段与排查建议。
- **流式与时序**：真实流式请求；记录 TTFT、总耗时、TPS、内容分片数、最大分片间隔、结束原因、内容到达曲线与疑似缓冲。
- **模型一致性**：请求模型 vs 响应 `model` 字段；区分完全一致、快照/别名警告、缺失与不同系列风险。
- **用量与 Token 核验**：统一解析三种协议的输入、输出、缓存读取、缓存写入与推理 tokens；检测输入注水、usage 合计不自洽、输出计数与可见文本明显不符等情况。
- **缓存复测**：默认开启。主请求携带约 6.1K 估算 tokens 的固定长前缀，随后追加一次相同提示词的非流式请求；对 Anthropic 协议在长前缀上使用 `cache_control: {"type":"ephemeral"}`，对 OpenAI 兼容端点依赖自动前缀缓存。
- **评分与状态灯**：7 项指标共 100 分，输出“通过 / 警告 / 风险”三级状态与可解释的分项得分。
- **结果与分享**：响应式结果页（浅色/深色）、JSON 报告、1080px 宽 PNG 分享海报、可复制分享文本。
- **中英文界面**：全站中文优先，可一键切换 English；报告、分享文本与海报随语言切换。
- **本地优先**：纯前端静态站点，默认无后端、无账号、无遥测、无第三方字体/统计脚本；同时提供可选 CLI，便于 CI 或浏览器 CORS 受限时使用。
- **可选演示/赞助节点**：通过 `config/sponsors.json` 配置，不配置时不显示任何推荐内容。

## 快速开始

环境要求：Node.js >= 20（开发时使用 24.22.3 验证），npm >= 10（开发时使用 10.9.8 验证）。

### 本地运行

```bash
npm install && npm run dev
```

打开 <http://127.0.0.1:5173>，首页即体检表单。其他命令：

```bash
npm run build     # 类型检查 + 生产构建，输出到 dist/
npm run preview   # 预览生产构建：http://127.0.0.1:4173
npm test          # 运行 Vitest 单元测试
```

### Docker

仓库提供多阶段 [Dockerfile](Dockerfile)、nginx 配置与安全响应头。构建后由 nginx 在 80 端口托管静态站点：

```bash
docker build -t api-endpoint-audit:0.1.0 .
docker run --rm -p 8080:80 api-endpoint-audit:0.1.0
```

打开 <http://localhost:8080>。如果要把可选演示节点一起打进镜像，请先在本地创建并填写 `config/sponsors.json`，再执行 `docker build`；该文件不会被提交到 Git。

### CLI（可选，适合 CI 与 CORS 受限环境）

CLI 与 Web 共用同一套探测、评分和脱敏逻辑，不受浏览器跨域限制。推荐通过环境变量提供 Key，避免写入 shell 历史：

```bash
# Linux / macOS
export API_ENDPOINT_AUDIT_KEY="sk-..."
npm run audit -- --url https://relay.example.com --model gpt-4o-mini --lang zh --out report.json

# Windows PowerShell
$env:API_ENDPOINT_AUDIT_KEY = "sk-..."
npm run audit -- --url https://relay.example.com --model gpt-4o-mini --lang zh --out report.json
```

常用选项：

| 选项 | 说明 |
|---|---|
| `--url <URL>` | 必填；缺少 `/v1` 自动补全 |
| `--model <name>` | 必填；模型 ID |
| `--key <key>` / 环境变量 `API_ENDPOINT_AUDIT_KEY` | API Key；环境变量优先推荐 |
| `--protocol auto\|openai-chat\|openai-responses\|anthropic` | 默认 `auto` |
| `--no-cache` | 关闭缓存复测 |
| `--max-tokens <n>` | 最大输出 tokens，16–4096，默认 192 |
| `--timeout <seconds>` | 单次请求超时，3–300 秒，默认 45 |
| `--lang zh\|en` | 报告语言，默认 `zh` |
| `--json` | 完整 JSON 报告输出到 stdout（不含 API Key） |
| `--out <file>` | 将 JSON 报告写入文件 |

退出码：`0` 通过，`1` 警告，`2` 风险，`3` 输入或运行错误。示例：`npm run audit -- --url http://127.0.0.1:8787 --model gpt-4o-mini --no-cache --json > report.json`。

仓库附带本地开发用 mock 端点，便于离线验证 UI：

```bash
node scripts/mock-endpoint.mjs   # http://127.0.0.1:8787/v1，POST /chat/completions
```

## 支持的协议

Base URL 规范化后均已包含 `/v1`。实际探测地址为 `<Base URL><路径>`。

| 协议 | 请求路径 | 鉴权请求头 | 流式读取与结束判定 | usage / 缓存字段 |
|---|---|---|---|---|
| OpenAI Chat Completions | `POST /chat/completions` | `Authorization: Bearer <key>` | 请求体带 `stream:true` 与 `stream_options.include_usage:true`；读取 `choices[0].delta.content`；收到 `[DONE]`，或收到非空 `finish_reason` 后流正常关闭，视为完整结束 | `usage.prompt_tokens`、`completion_tokens`、`total_tokens`、`prompt_tokens_details.cached_tokens`；兼容 `prompt_cache_hit_tokens`、`cached_tokens` 等字段 |
| OpenAI Responses | `POST /responses` | `Authorization: Bearer <key>` | 请求体带 `instructions`、`input`、`stream:true`；读取 `response.output_text.delta`；以 `response.completed` 或 `response.incomplete` 结束，`response.failed` / `error` 为上游错误 | `response.usage.input_tokens`、`output_tokens`、`total_tokens`、`input_tokens_details.cached_tokens` |
| Anthropic Messages | `POST /messages` | `x-api-key: <key>`、`anthropic-version: 2023-06-01`、`anthropic-dangerous-direct-browser-access: true` | 读取 `message_start`、`content_block_delta`（`text_delta`）、`message_delta`；以 `message_stop` 结束 | `input_tokens`、`output_tokens`、`cache_read_input_tokens`、`cache_creation_input_tokens`；报告将缓存读写并入“总输入 tokens”以统一口径 |

OpenAI Chat 的 `max_tokens` / `max_completion_tokens` 选择：模型名以 `o1`–`o4` 或 `gpt-5` 开头时使用 `max_completion_tokens`，其余使用 `max_tokens`。

### 自动识别与回退

1. 若粘贴的 URL 带完整接口路径，优先采用路径推断的协议。
2. 否则，模型名或主机名包含 `claude` / `anthropic` 时优先 Anthropic Messages，其余优先 OpenAI Chat Completions。
3. 自动模式下，若首选协议返回 HTTP 404 / 405 / 501，或返回了 HTTP 200 的 HTML 页面，则依次尝试其余候选协议。
4. 401、403、429、5xx、网络错误、超时与流式中断 **不会** 触发协议回退，避免重复扣费；`attempts` 会记录在报告中。

## 评分与判定口径

一次体检默认发出 **2 次请求**：1 次流式主请求 + 1 次非流式缓存复测（可在高级选项关闭）。开启缓存复测时，两次请求都携带固定的参考长前缀（本地估算约 6,079 tokens / 24,312 字符；含用户提示后的总输入估算约 6,177 tokens），实际 token 数由服务端 tokenizer 决定。因此一次完整体检的总输入量级约为 12K tokens，另加少量输出 tokens；`--no-cache` 可退回单次短请求。

| 检查项 | 权重 | 通过条件与主要档位 |
|---|---:|---|
| 连通性与 HTTP | 25 | HTTP 2xx 且响应可解析：25；否则 0 并给出错误诊断 |
| 首字延迟 | 15 | 流式：TTFT ≤ 1.5 s 得 15（迅速），≤ 3 s 得 11（良好），≤ 6 s 得 7（偏慢，警告），> 6 s 得 3（警告）。非流式或疑似整体缓冲：按总耗时 ≤ 3 s 得 10、≤ 8 s 得 6、> 8 s 得 2；缓冲迹象强制警告 |
| 流式完整性 | 15 | SSE 完整结束且分片正常到达：15；完整但疑似整体缓冲：10（警告）；忽略 `stream:true` 返回普通 JSON：6（警告）；结束事件前断开或超时：0（风险） |
| 模型一致性 | 15 | 请求与响应 `model` 完全一致：15；仅日期快照/路由前缀差异：10（警告）；缺少 `model`：6（警告）；不同模型系列：0（风险） |
| Usage 完整性 | 10 | 输入与输出 tokens 均可用：10；字段不完整或完全没有 usage：4（警告）；流式缺失但复测响应返回 usage 时按通过并注明来源 |
| Token 可信度 | 10 | 未发现异常：10；合计不自洽或输出计数明显高于可见文本：5（警告）；输入为 0、输入显著注水或输出有内容但输出计数为 0：0（风险） |
| 缓存命中 | 10 | 任一次请求缓存读取 > 0：10；返回了缓存计数但读取为 0：3（警告）；未返回缓存计数字段：4（警告）；复测失败：0（警告）；关闭复测或主请求失败：不计分 |

总分 = `round(实得分 / 计分项权重和 × 100)`。计分项权重和默认为 100；跳过项不计入分母。

- **通过**：请求成功，无风险项、无警告项，且得分 ≥ 85。
- **警告**：请求成功，无风险项，但存在警告项或得分 < 85。
- **风险**：请求失败，或出现任一风险项，或得分 < 60。

### 关键计算口径

- **TTFT（ms）**：从 `fetch` 发起前到首个包含非空白字符的可见文本分片到达的耗时。非流式 JSON 不计算 TTFT。
- **总耗时（ms）**：主请求从发起到流结束或响应读取完成的耗时；缓存复测独立计时，不计入主请求总耗时。
- **TPS**：优先使用服务端返回的输出 tokens ÷ 首字后生成时长（需首字后 ≥ 50 ms 且未判定为整体缓冲）；否则按输出 tokens ÷ 总耗时计算。服务端未返回输出 tokens 时，按可见文本 `ASCII 字符 / 4 + 非 ASCII 字符 × 1.1` 估算并标为 `≈`，同时在报告中标记 `tpsEstimated: true`。
- **缓存命中率**：缓存读取 tokens ÷ 总输入 tokens。OpenAI 的 `prompt_tokens` 已包含缓存读取；Anthropic 的 `input_tokens` 不含缓存读写，因此报告会加上 `cache_read_input_tokens` 与 `cache_creation_input_tokens` 后作为总输入。
- **Token 估算**：`ASCII 字符数 / 4 + 非 ASCII 字符数 × 1.1`，另加约 24 tokens 的消息结构开销。若报告 `prompt_tokens > 2 × 估算值 + 180`，判为输入 Token 可能注水；这是启发式判断，不替代服务端账单明细。
- **流式中断**：SSE 响应开始后，在协议规定的结束信号之前连接关闭、被重置或超时。判定为中断时仍保留已收到的部分输出、首个 token 时序与分片数，便于定位断点。

## 安全与隐私

- **默认只放内存**：API Key 默认只存在于当前页面内存，刷新或关闭页面即清除；不写入 `localStorage`、Cookie、IndexedDB 或任何前端日志。
- **可选“仅本次会话”**：仅在用户主动勾选后写入 `sessionStorage`（键名 `api-endpoint-audit:session-key`，关闭标签页即清除），可随时点击“清除”。`localStorage` 仅保存 `api-endpoint-audit:theme` 与 `api-endpoint-audit:locale` 两个非敏感偏好。
- **Key 不进入产物**：JSON 报告、PNG 海报、复制出的分享文本与可视化界面均不包含 API Key；错误消息与响应片段在展示前会替换当前 Key 以及 `sk-`、`Bearer`、`x-api-key` 等常见凭据形态。
- **直连端点**：Web 端从浏览器直接请求用户填写的 Base URL，不经过本项目的服务器，也没有遥测、统计、广告或第三方字体请求。字体通过 `@fontsource-variable` 打包进静态资源。
- **CORS 说明**：部分中转站未对浏览器开放跨域请求，此时浏览器只会报网络错误（与 DNS/连接失败表现相同）；可使用同仓库的本地 CLI 复测。
- **输入 URL 限制**：包含用户名/密码、查询参数或 `#` 片段的 URL 会被拒绝，避免把 `?key=...` 之类的凭据带进预览与报告；请把密钥填入 API Key 栏。
- **报告可见内容**：报告包含端点主机与路径、模型名、HTTP 状态、时序指标、用量统计、脱敏后的响应片段与请求 ID（如有）。分享前请确认这些信息适合公开。
- **站长配置**：`config/sponsors.json` 是可选的公开配置，不应放置任何 API Key、私有 Token 或未公开的内部地址；该文件已加入 `.gitignore`。
- **依赖与构建**：运行时不加载任何远程脚本；生产构建不包含统计代码。

## 常见错误诊断表

| 状态 / 现象 | 常见原因 | 建议排查 |
|---|---|---|
| **401 Unauthorized** | Key 无效、过期、复制不完整；OpenAI 与 Anthropic 鉴权头用错；Key 与 Base URL 不属于同一服务 | 核对 Key 与前后空格；OpenAI 协议用 `Authorization: Bearer`，Anthropic 用 `x-api-key`；确认 Base URL 与 Key 来源匹配 |
| **404 Not Found** | Base URL 缺少 `/v1`；协议路径不对（如把 Anthropic 模型发到 `/chat/completions`）；模型名在该 Key 下不可见 | 查看预览中的最终地址；尝试“自动识别”或切换协议；核对模型 ID 大小写与版本后缀 |
| **429 Too Many Requests** | 触发 RPM/TPM/并发限流；账户余额或套餐额度耗尽；上游渠道限流 | 检查余额与限额；等待限流窗口重置；不要连续点击体检；查看响应中的错误消息 |
| **502 Bad Gateway** | 中转站无法从上游获得有效响应；渠道故障或配置错误；上游返回了 HTML 错误页 | 稍后重试并观察是否稳定复现；检查中转站渠道状态、上游地址与错误日志；切换节点对照 |
| **503 Service Unavailable** | 上游过载、无可用渠道、模型维护中，或网关主动拒绝 | 查看中转站公告与渠道可用性；稍后重试；持续 503 通常不是本地配置问题 |
| **522 Connection Timed Out** | Cloudflare 等边缘节点无法在超时时间内连接源站；源站离线、防火墙丢包或中转节点故障 | 检查域名解析、源站/节点状态与防火墙、安全组；通常与 API Key 无关 |
| **403 Forbidden** | Key 无该模型权限、IP/来源白名单限制、套餐限制或被风控拦截 | 检查权限、白名单与套餐；查看响应消息；尝试其他模型或来源 |
| **400 Bad Request** | 协议不匹配、模型名错误、参数不被支持，或缓存前缀/长度超限 | 查看响应片段中的字段名；切换协议或关闭缓存复测；确认最大输出 tokens 设置 |
| **500 / 504** | 服务端内部处理失败或上游响应超时 | 查看响应片段与中转站日志；稍后重试；5xx 多与上游或网关有关 |
| **网络错误 / Failed to fetch** | 域名无法解析、TLS 或证书错误、服务未启动，或浏览器 CORS 拦截 | 确认地址能在本机访问；若浏览器控制台提示 CORS，改用本地 CLI 复测 |
| **超时** | 模型排队、推理耗时长、流被网关挂起，或网络不可达 | 在高级选项提高超时（如 90 秒）、换轻量模型，或检查是否在首字前卡住 |
| **HTML 页面而非 API 响应** | 请求打到了站点首页/登录页/人机校验页，或网关返回 HTML 错误页 | 核对 Base URL 是否指向 API 根路径；检查协议路径与网关规则；报告会显示页面标题与状态码 |
| **流式输出中途中断** | 网关缓冲/超时、上游渠道切换、服务端主动断流或网络抖动 | 对比非流式请求与其他协议；检查反向代理缓冲与超时设置；查看部分输出长度与分片间隔 |

## 推荐体验节点 / 赞助节点配置说明

项目不写死任何广告或推荐节点。演示/推荐区域完全由本地可选的 `config/sponsors.json` 驱动：该文件不存在时，页面不渲染任何节点卡片。

1. 复制示例文件：

   ```bash
   cp config/sponsors.example.json config/sponsors.json
   ```

2. 按实际体验填写数组项。每个对象包含以下字段：

   | 字段 | 类型 | 说明 |
   |---|---|---|
   | `name` | string | 节点显示名称，必填 |
   | `url` | string | 仅 `http://` 或 `https://` 的 Base URL；页面“填入此地址”会把它写入表单，必填 |
   | `note` | string | 节点说明、适用模型或限制，必填；不要写无法兑现的承诺 |
   | `freeTrial` | string（布尔值也兼容） | 免费测试额度的真实说明，例如“注册后赠送 $1 测试额度，以站长公告为准”，必填 |

   示例内容见 [config/sponsors.example.json](config/sponsors.example.json)；示例域名 `api.example.com` 不可用，仅用于展示格式。

3. 重新启动 `npm run dev` 或重新执行 `npm run build`。开发服务器与构建产物会以 `/sponsors.json` 暴露该文件，前端校验字段与协议后渲染卡片。

4. 不要把 `config/sponsors.json` 提交到 Git（已在 [.gitignore](.gitignore) 中忽略）；也不要在其中写入 API Key。

### 在线体验 / 演示节点

> **待补充**：公开在线体验地址将在部署后由维护者填写于此处。当前仓库不承诺任何第三方节点的可用性、安全性或免费额度；请只填写你实际验证过的演示环境。

## 项目频道

更新与交流频道：[https://t.me/XGYYDS789](https://t.me/XGYYDS789)（`@XGYYDS789`）。应用页脚、分享文本与导出的 PNG 海报均保留该频道入口。

## 项目结构

```text
api-endpoint-audit/
├─ src/
│  ├─ App.tsx                  # 页面状态：表单、探测进度、报告、导出、主题/语言/会话存储
│  ├─ components/              # 表单、进度终端、报告、海报、可选节点等 UI 组件
│  ├─ config/site.ts           # 站点名称、版本、频道与可选仓库地址
│  ├─ i18n/translations.ts     # 中英文界面文案
│  ├─ lib/
│  │  ├─ url.ts                # Base URL 规范化、协议推断与候选顺序
│  │  ├─ prompt.ts             # 固定探测提示词、长前缀生成与 Token 估算
│  │  ├─ probe.ts              # 三协议请求构造、SSE 解析、时序与错误分类
│  │  ├─ audit.ts              # 自动回退、缓存复测与观察结果编排
│  │  ├─ usage.ts              # usage 归一化、Anthropic 缓存口径合并
│  │  ├─ scoring.ts            # 7 项评分、状态、错误诊断与本地化报告
│  │  ├─ share.ts              # 分享文本与文件名
│  │  └─ redact.ts             # 凭据脱敏与错误体提取
│  └─ index.css                # Tailwind 与主题变量
├─ cli/index.ts                # 可选 CLI（与 Web 共用核心逻辑）
├─ config/sponsors.example.json# 可选演示/赞助节点示例
├─ scripts/mock-endpoint.mjs   # 本地开发与截图用 mock 中转站
├─ tests/                      # URL、三协议解析、评分与缓存口径测试
├─ docs/screenshots/           # 实际运行截图与 PNG 海报
├─ docs/RELEASE_NOTES_v0.1.0.md# v0.1.0 Release 说明草稿
├─ docs/PUBLISHING.md          # GitHub 发布命令清单
├─ Dockerfile / nginx.conf     # 多阶段静态镜像与安全响应头
├─ vite.config.ts              # Vite、可选 sponsors.json 插件
└─ README.md / README.en.md    # 中英文文档
```

## 后续 v0.2 可加功能建议

- **历史记录与对比**：在仅本地保存的前提下记录多次体检，展示 TTFT/TPS/缓存命中趋势，并支持对比同一模型在官方端点与中转站的表现。
- **批量与 CI 门禁**：一次检查多个 Endpoint/模型矩阵，提供 `--min-score`、`--max-ttft`、`--require-cache` 阈值与 GitHub Actions 模板，把结果接进发布流水线。
- **更细的缓存实验**：验证不同前缀长度、不同 TTL 与多轮对话下的缓存行为；支持显式缓存 TTL/断点并输出节省金额估算。
- **更多协议与兼容层**：Gemini 原生 API、Azure OpenAI 部署路径、Ollama/vLLM 本地端点、WebSocket Realtime 探测。
- **能力回归对照**：对同一组固定问题比较输出质量、延迟与 token 分布，与官方端点做盲测对照，辅助识别“降智”而非仅看模型名。
- **报告增强**：PDF 导出、更多语言、可选的脱敏分享短链（明确说明自托管/无后端模式），以及带主题切换的 OG 海报。
- **CLI 与配置**：支持配置文件、多个命名端点、机器可读进度（NDJSON）与退出码策略自定义。
- **站长工具**：为自助中转站提供本地配置检查清单、渠道健康面板和演示节点可用性巡检（只检查站长自己拥有的端点）。

## 贡献

欢迎提交 Issue 与 Pull Request。开发、测试和隐私约束见 [CONTRIBUTING.md](CONTRIBUTING.md)。提交前请确保 `npm test` 与 `npm run build` 均通过，并确认没有提交任何 API Key、`.env` 或 `config/sponsors.json`。

## 免责声明

本项目仅用于检测**你有权使用**的 API 端点，不得用于攻击或非法用途。请遵守目标服务条款、所在地区法律法规及所在网络的合规要求。工具输出为基于单次请求的观测与启发式判断，不构成对任何模型、中转站或服务商的完整性、安全性、可用性或计费准确性的保证。

## License

[MIT](LICENSE) © 2027 api-endpoint-audit contributors
