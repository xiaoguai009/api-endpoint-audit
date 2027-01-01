# GitHub 发布命令清单

本仓库已发布在 <https://github.com/xiaoguai009/api-endpoint-audit>，`main` 分支、`v0.1.0` 标签与 Release 均已创建。以下命令用于复现发布流程，或把项目发布到你自己的 GitHub 账号、发布后续版本。**不要把密码或明文 Token 发到聊天、Issue 或提交里。**

## 1. 登录 GitHub CLI

```bash
gh auth status
gh auth login --hostname github.com --git-protocol https --web
```

按终端提示在浏览器完成授权（或使用设备码流程）。再次确认：

```bash
gh auth status
```

## 2. 创建公开仓库并推送

在项目根目录执行（创建新仓库时使用；已存在的仓库可直接跳到推送步骤）：

```bash
gh repo create api-endpoint-audit --public --source=. --remote=origin \
  --description "Local-first AI API endpoint health checker: streaming, TTFT/TPS, usage integrity, prompt cache, model consistency, shareable reports."
git push -u origin main
git push origin v0.1.0
```

如果 `origin` 已存在或你想在网页端手动创建空仓库，则改为：

```bash
# 将 <GITHUB_USER> 换成你的 GitHub 用户名；仓库保持为空，不要初始化 README
git remote add origin https://github.com/<GITHUB_USER>/api-endpoint-audit.git
git push -u origin main
git push origin v0.1.0
```

## 3. 创建 Release

```bash
gh release create v0.1.0 --title "v0.1.0 — MVP" --notes-file docs/RELEASE_NOTES_v0.1.0.md
```

可选补充仓库主题与主页：

```bash
gh repo edit --add-topic ai-api,openai,anthropic,observability,self-hosted,developer-tools
```

## 4. 可选：把仓库地址写进页脚

仓库推送后，可在构建环境中设置 `VITE_REPO_URL=https://github.com/<GITHUB_USER>/api-endpoint-audit`，页脚会出现 GitHub 源码链接。GitHub Actions 或静态托管（如 GitHub Pages / Cloudflare Pages / Vercel）可执行 `npm run build` 并发布 `dist/` 目录；若部署在子路径，需要同步设置 Vite 的 `base`。

## 5. 推送前本地检查

```bash
git status
git log --oneline --decorate -5
git ls-files | Select-String -Pattern "^(\.env$|config/sponsors\.json$|dist/|node_modules/)"   # PowerShell；应无匹配
git grep -n -E "sk-(proj|ant-)?[A-Za-z0-9_-]{20,}" -- . ":(exclude)package-lock.json"          # 应无真实 Key
npm test
npm run build
```

若当前提交使用的是本机占位身份（`day <day@localhost>`），推送前可改成你自己的 GitHub 提交身份：

```bash
git config user.name "你的名字"
git config user.email "你的 GitHub noreply 邮箱"
git commit --amend --reset-author --no-edit
git tag -fa v0.1.0 -m "api-endpoint-audit v0.1.0"
```
