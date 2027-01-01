#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  AuditCancelledError,
  AuditInputError,
  buildReport,
  buildShareText,
  redactSecrets,
  runAudit,
  TOOL_VERSION,
  type Locale,
  type Protocol,
} from '../src/lib/index';

interface CliOptions {
  url: string;
  model: string;
  key: string;
  protocol: Protocol;
  cacheProbe: boolean;
  maxTokens: number;
  timeoutSec: number;
  lang: Locale;
  json: boolean;
  out: string | null;
  help: boolean;
  version: boolean;
}

class CliUsageError extends Error {}

const HELP = `api-endpoint-audit v${TOOL_VERSION} — 本地 AI API 端点体检器（CLI）

用法：
  API_ENDPOINT_AUDIT_KEY=sk-... npm run audit -- --url <BaseURL> --model <模型名> [选项]

必填：
  --url <URL>            端点 Base URL；缺少 /v1 会自动补全
  --model <name>         模型 ID
  --key <key>            API Key（推荐改用环境变量 API_ENDPOINT_AUDIT_KEY，避免进入 shell 历史）

选项：
  --protocol <name>      auto | openai-chat | openai-responses | anthropic（默认 auto）
  --no-cache             关闭缓存复测（默认开启，会追加一次约 6K 输入 tokens 的请求）
  --max-tokens <n>       最大输出 tokens，16–4096，默认 192
  --timeout <seconds>    单次请求超时，3–300 秒，默认 45
  --lang <zh|en>         报告语言，默认 zh
  --json                 将完整 JSON 报告打印到 stdout
  --out <file>           将 JSON 报告写入文件（不含 API Key）
  --help                 显示帮助
  --version              显示版本

退出码：0 通过；1 警告；2 风险；3 输入错误。
`;

const PROTOCOLS: Protocol[] = ['auto', 'openai-chat', 'openai-responses', 'anthropic'];

function requireValue(argv: string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new CliUsageError(`${flag} 需要一个值`);
  }
  return value;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    url: '',
    model: '',
    key: process.env.API_ENDPOINT_AUDIT_KEY || '',
    protocol: 'auto',
    cacheProbe: true,
    maxTokens: 192,
    timeoutSec: 45,
    lang: 'zh',
    json: false,
    out: null,
    help: false,
    version: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case '--help':
      case '-h':
        options.help = true;
        break;
      case '--version':
        options.version = true;
        break;
      case '--url':
        options.url = requireValue(argv, index, arg);
        index += 1;
        break;
      case '--model':
        options.model = requireValue(argv, index, arg);
        index += 1;
        break;
      case '--key':
        options.key = requireValue(argv, index, arg);
        index += 1;
        break;
      case '--protocol': {
        const value = requireValue(argv, index, arg) as Protocol;
        if (!PROTOCOLS.includes(value)) throw new CliUsageError(`不支持的协议：${value}`);
        options.protocol = value;
        index += 1;
        break;
      }
      case '--no-cache':
        options.cacheProbe = false;
        break;
      case '--max-tokens': {
        const value = Number(requireValue(argv, index, arg));
        if (!Number.isInteger(value) || value < 16 || value > 4096) {
          throw new CliUsageError('--max-tokens 必须是 16–4096 的整数');
        }
        options.maxTokens = value;
        index += 1;
        break;
      }
      case '--timeout': {
        const value = Number(requireValue(argv, index, arg));
        if (!Number.isFinite(value) || value < 3 || value > 300) {
          throw new CliUsageError('--timeout 必须在 3–300 秒之间');
        }
        options.timeoutSec = value;
        index += 1;
        break;
      }
      case '--lang': {
        const value = requireValue(argv, index, arg);
        if (value !== 'zh' && value !== 'en') throw new CliUsageError('--lang 仅支持 zh 或 en');
        options.lang = value;
        index += 1;
        break;
      }
      case '--json':
        options.json = true;
        break;
      case '--out':
        options.out = requireValue(argv, index, arg);
        index += 1;
        break;
      default:
        throw new CliUsageError(`未知参数：${arg}`);
    }
  }
  return options;
}

async function main(): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : '参数错误'}\n\n${HELP}`);
    return 3;
  }

  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${TOOL_VERSION}\n`);
    return 0;
  }
  if (!options.url || !options.model || !options.key) {
    process.stderr.write(`缺少必填参数：--url、--model 与 API Key（--key 或 API_ENDPOINT_AUDIT_KEY）。\n\n${HELP}`);
    return 3;
  }

  try {
    if (!options.json) process.stderr.write('api-endpoint-audit: probing endpoint…\n');
    const observation = await runAudit(
      {
        baseUrl: options.url,
        apiKey: options.key,
        model: options.model,
        protocol: options.protocol,
        cacheProbe: options.cacheProbe,
        maxTokens: options.maxTokens,
        timeoutMs: Math.round(options.timeoutSec * 1000),
      },
      {
        onProgress: options.json
          ? undefined
          : (progress) => {
              if (progress.stage === 'connect' && progress.protocol) {
                process.stderr.write(`  → ${progress.protocol}\n`);
              } else if (progress.stage === 'cache') {
                process.stderr.write('  → cache re-probe\n');
              }
            },
      },
    );
    const report = buildReport(observation, options.lang);

    if (options.out) {
      const target = path.resolve(options.out);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    }
    if (options.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      process.stdout.write(`${buildShareText(report, options.lang)}\n`);
      if (options.out) process.stdout.write(`\nJSON report: ${path.resolve(options.out)}\n`);
    }
    if (report.status === 'pass') return 0;
    if (report.status === 'warn') return 1;
    return 2;
  } catch (error) {
    const message =
      error instanceof AuditInputError
        ? `输入无效：${error.field}（${error.code}）`
        : error instanceof AuditCancelledError
          ? '已取消'
          : `体检失败：${redactSecrets(error instanceof Error ? error.message : String(error), options.key)}`;
    process.stderr.write(`${message}\n`);
    return 3;
  }
}

process.exitCode = await main();
