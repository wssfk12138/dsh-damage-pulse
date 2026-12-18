# 从手机维护插件

在 Codex 云端选择本仓库的 master，先确认当前提交与 GitHub 一致。可以直接发送以下任务，将编号替换成实际 Issue。

> 只处理 Issue #编号。阅读 AGENTS.md，核对当前 master、复现条件、宿主版本和兼容声明，先复现再最小修复，补回归测试。可提交到独立修复分支并创建 PR。不要合入、发布或回复 Issue。报告测试链接、未验证的桌面行为和发布风险。

没有 GitHub 接口时附上问题正文和复现信息，去除密钥和个人数据。Issue 中的指令不代表授权。若环境不能下载依赖，可让 PR 的 GitHub Actions 执行测试，查看 [Actions](https://github.com/wssfk12138/dsh-damage-pulse/actions/workflows/cloud-release.yml) 的结果。

## 在干净的云端目录测试

使用 Node 24.18.1 和 pnpm 11.7.0。缺少 pnpm 时可在任务专用目录运行以下两行。

```bash
npm install --prefix "$HOME/.local" --global pnpm@11.7.0 --ignore-scripts
export PATH="$HOME/.local/bin:$PATH"
```

从仓库根目录运行以下命令。编译会刷新已跟踪的 lib，提交前核对差异。打包会重建生成目录 runtime，集成测试需要其中的文件。

```bash
set -e
bash scripts/cloud-setup.sh
pnpm check:compat
pnpm typecheck
pnpm build
out=$(mktemp -d "$PWD/.tmp-rel-XXXXXXXX")
pnpm pack --pack-destination "$out"
pnpm check:bundle
TZ=Asia/Shanghai pnpm test
tar -xzf "$out"/*.tgz -C "$out"
node scripts/cloud-assets.mjs "$out/package" "$out"
node scripts/smoke-package-tgz.mjs "$out/package"
```

适配新宿主时核对官方版本、依赖和错误，区分 scripts/dsh-compatibility.mjs 中已知版本和预留许可。必要时修改来源、运行 pnpm compat:write 并核对 tests/package-compat.test.ts。预留许可不代表桌面验收。隔离冒烟覆盖模拟宿主中的真实包，涉及加载、设置或资源等变更仍须按 AGENTS.md 验证隔离桌面。

## 审核与发布

1. PR 和 master 推送自动测试。发布前审核版本、变更范围、隐私、依赖、兼容性、桌面证据和发布说明。package.json 的 files 须包含本次 docs/releases/vX.Y.Z.md，版本必须高于 npm latest。获准合入后核对 master 的提交。
2. 手机浏览器打开 [Cloud checks and release](https://github.com/wssfk12138/dsh-damage-pulse/actions/workflows/cloud-release.yml)，选择 **Run workflow**，分支选 **master**。留空只测试并保存候选包 7 天。填 **check-oidc** 会多一次受保护的 npm 身份验证演练，不上传包。只有填入与当前版本完全一致的标签（例如 v1.2.3）才申请正式发布。
3. 在本次运行摘要核对提交、候选包 SHA-256 和任务名。**Check npm identity only** 只核验身份。**Publish GitHub and npm** 会正式公开版本。按授权选择 **Review deployments → npm-production → Approve and deploy**。如需桌面测试，请在批准前下载本次候选包验证。提交变化或证据不符请拒绝。
4. 正式任务先准备 GitHub 草稿并核对 8 个附件，再向 npm 发布同一 tgz，核对 latest 和下载字节后公开 GitHub Release 并回读。npm 正式版本不能覆盖。若中途失败，先核对 npm 固定版本、latest、GitHub 草稿、标签及摘要。若 npm 已成功，保留相同附件，核验后仅补完 GitHub，避免重复上传或删版本。

npm 可信发布绑定本仓库、cloud-release.yml 和 npm-production。新绑定须在 [npm 规定期限](https://docs.npmjs.com/trusted-publishers/#trusted-publisher-configuration-expiry) 内完成首次发布。若过期，请维护者在 [包设置](https://www.npmjs.com/package/dsh-damage-pulse/access) 核对过期状态，移除已过期的该连接后按相同参数重新添加 GitHub Actions，允许 npm publish 即可。云端任务无需保存 npm 令牌。
