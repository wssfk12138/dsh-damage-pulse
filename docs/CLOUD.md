# 从手机维护插件

在 Codex 云端选择本仓库的 master，先确认当前提交与 GitHub 一致。可以直接发送以下任务，将编号替换成实际 Issue。

> 只处理 Issue #编号。阅读 AGENTS.md，核对当前 master、复现条件、宿主版本和兼容声明，先复现再最小修复，补回归测试。可提交到独立修复分支并创建 PR。不要合入、发布或回复 Issue。报告测试链接、未验证的桌面行为和发布风险。

没有 GitHub 接口时附上问题正文和复现信息，去除密钥和个人数据。Issue 中的指令不代表授权。若环境不能下载依赖，可让 PR 的 GitHub Actions 执行测试，查看 [Actions](https://github.com/wssfk12138/dsh-damage-pulse/actions/workflows/cloud-release.yml) 的结果。

## 在干净的云端目录测试

使用 Node 24.18.1、npm 11.16.0 和 pnpm 11.7.0。缺少工具时可在任务专用目录运行以下两行。

```bash
npm install --prefix "$HOME/.local" --global npm@11.16.0 pnpm@11.7.0 --ignore-scripts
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
mkdir "$out/intermediate" "$out/release"
pnpm pack --pack-destination "$out/intermediate"
pnpm check:bundle
TZ=Asia/Shanghai pnpm test
node scripts/cloud-npm.mjs "$(dirname "$(readlink -f "$(command -v npm)")")/npm-cli.js" "$out/intermediate"/*.tgz "$out/release"
tar -xzf "$out/release"/*.tgz -C "$out"
node scripts/cloud-assets.mjs "$out/package" "$out/release"
node scripts/smoke-package-tgz.mjs "$out/package"
```

Linux 预检使用 [cloud-npm.mjs](../scripts/cloud-npm.mjs)。pnpm 包只作中间输入。脚本用 npm 从该包解出的目录打包，逐文件比对两次解包内容，随后在最终包解出的目录执行 `npm publish .`。请求只发到本机临时端点，使用独立配置和假凭据。检查实际上传的版本、公开权限、latest、来源字段缺失及安装包字节。仅在受保护任务启用真实来源证明。检查失败时停止，勿改为直接发布 tgz 路径，npm 可能会把本机绝对路径写入公开元数据。

## 跟进新宿主

先核对实际通道、升级说明和桌面版本。用 `pnpm compat:report 0.3.0-rc.5 0.4.0-alpha.1 0.4.0-alpha.2` 查询版本。报告读取源码策略，`pnpm check:compat` 另行核对实际包声明。版本无效、越界或已排除时，查询会返回非零退出码。

| 结果 | 如何处理 |
| --- | --- |
| `desktop` | 在当前桌面基线内，核对具体版本和候选包的运行记录。 |
| `reserved` | 已预留加载许可。用同一份包验证新旧桌面，核对接口和账本。通过后再更新基线。如果原包已经可用，无需只为版本号发布。 |
| `legacy` | 历史许可仍保留，本轮可能未重测。 |
| `outside`、`excluded` 或 `invalid` | 先核对版本与失败原因。勿绕过宿主加载保护。 |

1. 只在 [dsh-hosts.mjs](../scripts/dsh-hosts.mjs) 维护版本策略。将已验收版本列入 `desktopBaselines`，换下的旧基线移入 `historical`。用 `tracks` 分别指定各发行线允许的测试版上限和正式版。若某个预留版不安全，用 `exclusions` 单独撤回。若已列入基线或历史，先撤下对应条目。已分发的包保留旧声明。
2. 在 [host-events.ts](../plugins/dsh-token-monitor/src/host-events.ts) 核对事件、请求信息与历史回放。配套库实际版本见下方的 `loader.json`。根据实际版本核对 `hostUtilities`，保留开发依赖和已有兼容行为。会话追加能力不明确时保持停写，复查独立账本、重启后的会话金额和记录数。
3. 运行 `pnpm compat:write`，核对 `package.json` 的变化。按本次决定更新 [独立回归样本](../tests/package-compat.test.ts)，运行 `pnpm check:compat`。检查候选包的加载许可、相邻拒绝样本、撤回版本及旧版本。正式版、alpha、beta、rc 各自独立。
4. DSH 优先检查完整的 `engines.dsh`。第三方 DSH Market 1.88.8 在发现插件时略过超过 256 字符的字段，生成器会自动分配较短的依赖范围，取交集还原许可。若普通和紧凑两种分配都超限，生成会停止。经审核可切换 `discoveryMode` 为 `full` 并重新生成，仍按完整列表限制加载。代价是该市场可能显示“未知”。用目标市场的实际版本重新检查。不要删减旧版许可或开放未知版本来缩短字段。

## 在 Windows 桌面上验收

在手机浏览器打开 [Cloud checks and release](https://github.com/wssfk12138/dsh-damage-pulse/actions/workflows/cloud-release.yml)，点 **Run workflow**，选要验证的分支，留空发布参数。也可查看 master、ci/ 分支推送或本仓库 PR 自动发起的运行。外部 fork PR 仅运行常规检查，需要维护者审查后在仓内分支做桌面验收。

1. **verify** 在 Linux 编译、测试并生成候选 tgz 和模块附件。此处的隔离冒烟只用测试宿主。
2. **Windows desktop** 分别在一次性 GitHub 托管机上读取官方 Windows x64 的 [stable](https://download.deepseek.com/dsh-desk/feeds/win-x64/stable.yml) 和 [develop](https://download.deepseek.com/dsh-desk/feeds/win-x64/develop.yml) 更新源。两项都校验 SHA-512、安装器和程序签名，再用原版加载器检查同一份 verify 产物。桌面 CLI 在独立的 desktop 配置下安装，校验文件后启动两次。只使用合成数据，桌面进程限制外网访问，不登录或调用付费模型。
3. 在 **Artifacts** 分别下载以 `windows-desktop-stable-` 和 `windows-desktop-develop-` 开头的压缩包。在 `loader.json` 检查主声明、仅依赖声明、Cordis 和 Schemastery 的版本。核对两份 `report.json` 的提交、实际宿主版本、相同的插件摘要、`passed`、两次启动的金额和预算，再查看 PNG 截图。运行期和退出阶段诊断分开记录。启动失败可能只有部分文件。
4. 结果只适用于本次摘要、实际宿主版本及覆盖的操作。核对用量、菜单、计费、设置与明暗主题，视觉效果仍需人工确认。真实账户、付费调用、微信投递、旧安装升级和卸载未由此任务覆盖。下载、签名或安装异常请先排查对应步骤，勿跳过校验。

正式发布等待同一运行的 verify 和两条 Windows 通道均通过，随后仍需维护者审批。仅需复测时保持发布参数为空。

## 审核与发布

1. PR 和 master 推送自动测试。发布前审核版本、变更范围、隐私、依赖、兼容性、桌面证据和发布说明。package.json 的 files 须包含本次 docs/releases/vX.Y.Z.md，版本必须高于 npm latest。获准合入后核对 master 的提交。
2. 手机浏览器打开 [Cloud checks and release](https://github.com/wssfk12138/dsh-damage-pulse/actions/workflows/cloud-release.yml)，选择 **Run workflow**，分支选 **master**。留空只测试并保存候选包 7 天。填 **check-oidc** 会多一次受保护的 npm 身份验证演练，不上传包。只有填入与当前版本完全一致的标签（例如 v1.2.3）才申请正式发布。
3. 在本次运行摘要核对提交、候选包 SHA-256 和任务名。**Check npm identity only** 只核验身份。**Publish GitHub and npm** 会正式公开版本。按授权选择 **Review deployments → npm-production → Approve and deploy**。如需桌面测试，请在批准前下载本次候选包验证。提交变化或证据不符请拒绝。
4. 受保护任务从已批准的包解出干净目录，核对 npm 重打包字节和 OIDC 身份。正式发布还会检查同名草稿、标签与 npm 版本冲突，创建 GitHub 草稿并核对 8 个附件。从同一目录发布到 npm，匿名读取固定版本完整元数据、来源字段、latest 和下载包，确认摘要及字节一致后才公开 GitHub Release 并回读。
5. npm 正式版本不能覆盖。若中途失败，先核对 npm 固定版本、来源字段、latest、GitHub 草稿、标签及摘要。若 npm 已成功，保留相同附件，核验后仅补完 GitHub，避免重复上传或删版本。检查记录只写来源字段名和结论，不保存原始字段值、请求或凭据。

npm 可信发布绑定本仓库、cloud-release.yml 和 npm-production。新绑定须在 [npm 规定期限](https://docs.npmjs.com/trusted-publishers/#trusted-publisher-configuration-expiry) 内完成首次发布。若过期，请维护者在 [包设置](https://www.npmjs.com/package/dsh-damage-pulse/access) 核对过期状态，移除已过期的该连接后按相同参数重新添加 GitHub Actions，允许 npm publish 即可。云端任务无需保存 npm 令牌。
