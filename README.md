[English](README.en.md) | 简体中文

# dsh-damage-pulse

<p align="center">
  <img src="docs/assets/dsh-damage-pulse-peak-valley-whale-poster.png" alt="dsh-damage-pulse 实时用量、鲸鱼娘、提醒规则、微信通知与安全更新功能总览" width="100%">
</p>

<p align="center">
  <a href="https://linux.do/t/topic/2773449" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/LINUX-DO-FFB003.svg?logo=data:image/svg%2bxml;base64,DQo8c3ZnIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiPjxwYXRoIGQ9Ik00Ni44Mi0uMDU1aDYuMjVxMjMuOTY5IDIuMDYyIDM4IDIxLjQyNmM1LjI1OCA3LjY3NiA4LjIxNSAxNi4xNTYgOC44NzUgMjUuNDV2Ni4yNXEtMi4wNjQgMjMuOTY4LTIxLjQzIDM4LTExLjUxMiA3Ljg4NS0yNS40NDUgOC44NzRoLTYuMjVxLTIzLjk3LTIuMDY0LTM4LjAwNC0yMS40M1EuOTcxIDY3LjA1Ni0uMDU0IDUzLjE4di02LjQ3M0MxLjM2MiAzMC43ODEgOC41MDMgMTguMTQ4IDIxLjM3IDguODE3IDI5LjA0NyAzLjU2MiAzNy41MjcuNjA0IDQ2LjgyMS0uMDU2IiBzdHlsZT0ic3Ryb2tlOm5vbmU7ZmlsbC1ydWxlOmV2ZW5vZGQ7ZmlsbDojZWNlY2VjO2ZpbGwtb3BhY2l0eToxIi8+PHBhdGggZD0iTTQ3LjI2NiAyLjk1N3EyMi41My0uNjUgMzcuNzc3IDE1LjczOGE0OS43IDQ5LjcgMCAwIDEgNi44NjcgMTAuMTU3cS00MS45NjQuMjIyLTgzLjkzIDAgOS43NS0xOC42MTYgMzAuMDI0LTI0LjM4N2E2MSA2MSAwIDAgMSA5LjI2Mi0xLjUwOCIgc3R5bGU9InN0cm9rZTpub25lO2ZpbGwtcnVsZTpldmVub2RkO2ZpbGw6IzE5MTkxOTtmaWxsLW9wYWNpdHk6MSIvPjxwYXRoIGQ9Ik03Ljk4IDcwLjkyNmMyNy45NzctLjAzNSA1NS45NTQgMCA4My45My4xMTNRODMuNDI2IDg3LjQ3MyA2Ni4xMyA5NC4wODZxLTE4LjgxIDYuNTQ0LTM2LjgzMi0xLjg5OC0xNC4yMDMtNy4wOS0yMS4zMTctMjEuMjYyIiBzdHlsZT0ic3Ryb2tlOm5vbmU7ZmlsbC1ydWxlOmV2ZW5vZGQ7ZmlsbDojZjlhZjAwO2ZpbGwtb3BhY2l0eToxIi8+PC9zdmc+" alt="LINUX DO 社区认可"></a>
  <a href="#sponsor"><img src="assets/fastai-sponsor.svg" alt="Fastai 模型赞助商"></a>
  <a href="#support"><img src="https://img.shields.io/badge/%E8%B5%9E%E5%8A%A9%E6%9C%AC%E9%A1%B9%E7%9B%AE-%E5%BE%AE%E4%BF%A1-07C160.svg?logo=wechat&logoColor=white" alt="微信 · 赞助本项目"></a>
</p>

在 DeepSeek Harness 桌面版中，悬浮卡会显示余额和最近一次请求的 Token 用量。右键点击卡片，选择「用量明细」，就能查到每次请求花了多少钱。

[安装](#安装) · [功能介绍](#功能介绍) · [常见问题](#常见问题) · [高级配置与接口](docs/REFERENCE.zh-CN.md) · [更新记录](https://github.com/wssfk12138/dsh-damage-pulse/releases)

<a id="model-sponsor"></a>
> **赞助商**：[FastAI](https://www.fastaitoken.com/register?aff=BF9KNKFHX725&promo=WSSFK&utm=dsh-damage-pulse) 是本项目的模型赞助商。如果你需要接入 DeepSeek、GLM、Kimi、GPT、Claude 等模型，可以了解其模型中转服务；注册即送 3 美元体验金。通过此链接注册或充值，作者会获得返利，用于继续维护本项目。[查看赞助说明 ↓](#sponsor)

**液态玻璃界面**随桌面主题切换。夜间概览里，人民币和美元消费分开统计。[查看日间主题与逐笔费用](#用量明细历史统计与-plan-额度)

<p align="center"><img src="docs/assets/readme/usage-overview.png" alt="夜间液态玻璃主题下的消费概览，分别显示人民币和美元费用、Token 数及缓存命中率" width="100%"></p>

## 安装

**4.3.33** 新增对 DeepSeek Harness 桌面版 `0.4.1-alpha.1` 的支持，并已在 `0.4.0-rc.2` 验证。请从 DSH 插件管理安装完整包并重启。仅更新功能模块会保留旧的宿主兼容声明。[适用版本与升级说明](docs/releases/v4.3.33.md)

桌面版「插件」页可添加 `dsh-damage-pulse`。也可以从 [npm](https://www.npmjs.com/package/dsh-damage-pulse) 安装，或从 [GitHub Releases](https://github.com/wssfk12138/dsh-damage-pulse/releases) 下载对应版本的完整 `.tgz`。

```powershell
dsh plugin --profile desktop add dsh-damage-pulse
```

将 `desktop` 换成实际使用的 profile 名。安装后**完整退出桌面程序（含托盘）再启动**，在悬浮卡右键的「卸载与更新」核对版本。

- 使用带依赖兼容检查的插件市场时，请选择完整 4.3.8 或更高版本；4.3.7 及更早版本可能被旧工具包依赖声明拦截。安装前请核对所选渠道提供的版本。
- 需要指定版本时，使用对应 Release 的预编译 `.tgz`；不要直接安装仓库 URL、`github:` 地址、`Source code` 压缩包或未打包的源码目录，它们缺少运行载荷。
- 页面提示已安装时，先移除再添加完整包；保留配置和历史数据，不用清空账本解决启动问题。
- 官方 API 余额通过 DSH 凭据机制配置 `DEEPSEEK_API_KEY`；没有余额凭据也可记录用量和费用。

<details>
<summary>查看往期更新与适用的桌面版本</summary>

**4.3.22** 已在 DeepSeek Harness 桌面版 `0.3.0-rc.4` 验证。新增日夜玻璃主题、可搜索的厂商价格模板和人民币、美元分开统计。请安装完整插件包并重启桌面应用。[更新内容与预留兼容范围](docs/releases/v4.3.22.md)

**4.3.18** 修复 DeepSeek Harness 桌面版 `0.3.0-rc.2` 和 `0.3.0-rc.3` 启动时跳过插件的问题。[版本说明](docs/releases/v4.3.18.md)

**4.3.16** 修复 DeepSeek Harness 桌面版 `0.3.0-rc.1` 启动时跳过插件的问题。[版本说明](docs/releases/v4.3.16.md)

**4.3.15** 新增 DeepSeek Harness 桌面版 `0.3.0-alpha.1` 兼容。[版本说明](docs/releases/v4.3.15.md)

**4.3.14** 新增 DeepSeek Harness 桌面版 `0.2.3-alpha.4` 兼容。[版本说明](docs/releases/v4.3.14.md)

**4.3.13** 直接显示错误类别与 HTTP 状态码。[版本说明](docs/releases/v4.3.13.md)

**4.3.12** 精简用量明细，Token 缺失时留白，服务计量随名称显示。[版本说明](docs/releases/v4.3.12.md)

**4.3.11** 修复服务错误分类、历史清理和补录账单异常，分行显示服务与工具标签。[版本说明](docs/releases/v4.3.11.md)

**4.3.10** 新增 Harness 0.2.3-alpha.3 兼容、2027 年节假日峰谷计费和模型与官方服务统一用量明细。[版本说明](docs/releases/v4.3.10.md)

</details>

<details>
<summary>旧版宿主兼容说明</summary>

保留 `0.1.0-rc.5`、`0.1.1-rc.2`、Desktop 2.0.4（`0.1.2-alpha.1`）、`0.1.5-alpha.2` 等旧版兼容段，精确范围见 [package.json](package.json)。各版本的桌面验收范围见对应版本说明。

标准包自带会话金额：使用 `conversation.session.header.actions`，并按宿主能力挂接 `sidebar.workspaces.sessionRow.trailing` 或新版 `sidebar.session.row.trailing`。旧客户端使用严格 fail-closed 的兼容桥，只有唯一匹配原生会话行时才显示，检测到已有金额或正式席位即停用，避免重复。

旧宿主沿用自身 lock 与依赖，不混装不同预发行版本。更多恢复与源码部署说明见[参考文档](docs/REFERENCE.zh-CN.md)。

</details>

## 功能介绍

截图来自 DeepSeek Harness 桌面版 **0.3.0-rc.5** 和插件 **4.3.23**。会话、余额、用量、Plan 额度和微信连接状态均为演示数据。

### 余额悬浮卡与鲸鱼娘

悬浮卡显示输入、输出和缓存 Token 数、首字耗时、总耗时与当前峰谷状态。插件会定期校准余额，查不到余额时隐藏金额，继续统计用量。用鼠标或键盘移动卡片后，插件会记住位置。

鲸鱼娘会待机、眨眼，并对扣费、缓存未命中、余额耗尽和充值恢复作出反应；可以单独隐藏。动画默认按卡片宽度的 80% 显示，已有自定义比例保留。

<p align="center"><img src="docs/assets/readme/balance-card-usage.png" alt="鲸鱼娘与悬浮卡，显示余额、Token 用量、首字和总耗时" width="400"></p>

<details>
<summary>查看无余额状态、右键菜单、工作区与角色细节</summary>

<p align="center"><img src="docs/assets/readme/balance-card-no-credentials.png" alt="无可用余额时，悬浮卡仍显示 Token 用量和耗时" width="360"></p>

<p align="center"><img src="docs/assets/readme/balance-card-context-menu.png" alt="右键菜单中的用量明细、通知设置、计费规则和卸载与更新" width="400"></p>

<p align="center"><img src="docs/assets/readme/workspace-overview.png" alt="桌面会话中显示的侧栏金额、会话累计和悬浮卡" width="100%"></p>

<p align="center"><img src="docs/assets/readme/whale-girl-idle-bite-finger.png" alt="鲸鱼娘待机原画" width="260"></p>

<p align="center"><img src="docs/assets/readme/whale-girl-critical-damage.png" alt="鲸鱼娘扣费反馈原画" width="260"></p>

</details>

### 用量明细、历史统计与 Plan 额度

对话里能看到每次请求的用量，输入框下方显示本次会话的累计费用。打开「用量明细」后，可以按时间、模型、项目或对话筛选。点击金额旁的 **ⓘ**，就能看到输入、缓存和输出各花了多少钱。窗口可以拖动、缩放，也可以自选显示列。

在「消费概览」里切换今日、近 7 天、近 30 天或全部历史，可以查看消费、请求数、Token 总数和缓存命中率。

检测到订阅套餐后，「Plan 额度」会显示 5 小时、每周等不同周期的剩余额度和下次刷新时间。

<p align="center"><img src="docs/assets/readme/usage-details.png" alt="日间液态玻璃主题下的用量明细，按时间、模型、项目和对话筛选账单" width="100%"></p>

<details>
<summary>查看供应商筛选、列设置、费用构成与 Plan 额度</summary>

<p align="center"><img src="docs/assets/readme/usage-details-by-provider.png" alt="只看 DeepSeek 官方服务的消费与缓存统计" width="740"></p>

<p align="center"><img src="docs/assets/readme/usage-details-columns.png" alt="选择明细表中的模型、Token、本地费用和记录时间列" width="220"></p>

<p align="center"><img src="docs/assets/readme/fee-explanation.png" alt="单次请求的输入、缓存和输出费用，合计 0.434 元" width="400"></p>

截图展开了完整的费用明细。在应用中，向下滚动浮层即可看到合计。

<p align="center"><img src="docs/assets/readme/plan-quota.png" alt="Plan 额度的 5 小时与每周用量、剩余比例和下次刷新时间" width="100%"></p>

</details>

### 计费规则与供应商余额

按 **provider + model** 判断计费资格，未知模型不套用 Flash 价格；输入、缓存与输出分项计费，推理 Token 不重复叠加。历史保存在本地持久账本，重启后恢复，事件重放不会重复扣费。

在余额卡上右键打开「计费规则」，选择供应商和模型后可搜索、预览并应用价格模板。使用人民币和美元分别统计，不做汇率换算。现有自定义价格会保留，人民币预算仅统计人民币消费。

可编辑固定价、峰谷价、阶梯与倍率，也可为第三方供应商配置余额查询脚本，显示金额、自定义文字或额度窗口。DeepSeek 默认高峰为北京时间工作日 09:00–12:00、14:00–18:00；周末（含调休上班）与法定节假日全天按谷价。内置价格按生效时间分段，具体价格以[官方说明](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)及已加载规则为准。

<p align="center"><img src="docs/assets/readme/billing-rules.png" alt="模型计价页中的价格模板、计费币种和工作日高峰时段" width="100%"></p>

<details>
<summary>查看余额脚本与高级设置</summary>

<p align="center"><img src="docs/assets/readme/balance-script.png" alt="夜间主题下的 DeepSeek 内置余额查询脚本" width="100%"></p>

脚本返回格式、历史计价和动画比例配置见[高级参考](docs/REFERENCE.zh-CN.md)。

</details>

### 提醒与微信通知

可设置每日预算、峰谷切换和连续缓存命中异常提醒，通过鲸鱼娘气泡或 ClawBot 微信发送。预算提醒不会阻止或取消请求。业务通知默认关闭，测试消息可独立发送；设置面板提供扫码登录、连接状态、刷新、重连与断开操作。

<p align="center"><img src="docs/assets/readme/settings-dialog.png" alt="日间通知设置中的预算、峰谷、缓存提醒和微信登录入口" width="760"></p>

<details>
<summary>查看提醒规则与微信示例</summary>

<p align="center"><img src="docs/assets/readme/notification-settings.png" alt="夜间主题下的预算、峰谷切换和缓存命中异常提醒" width="380"></p>

<p align="center"><img src="docs/assets/readme/dsh-damage-pulse-wechat-live.jpg" alt="微信通知示例" width="520"></p>

</details>

### 模块管理与更新

桌宠、数据概览、通知、计费规则和微信渠道五个模块可独立卸载，状态在重启与升级后保留。默认保留配置和历史；取消保留选项会清除对应模块的数据。整体卸载会停止用量采集。

「卸载与更新」可检查 GitHub Release，并在校验版本、下载来源与 SHA-256 后安装。正常升级保留设置、账本和已卸载模块状态。

<p align="center"><img src="docs/assets/readme/module-management.png" alt="卸载与更新面板中的插件版本和五个已安装模块" width="720"></p>

## 常见问题

- **没有余额？** 先检查对应供应商凭据与连接；缺少余额凭据不影响用量统计。支持 IPv4 TUN/Fake-IP（`198.18.0.0/15`），暂不支持 IPv6 或 IPv4-mapped Fake-IP；查询失败时不显示金额或错误码。
- **安装后不出现或仍是旧界面？** 完整退出并重启目标 profile，核对插件自身版本；旧源码集成用户检查是否重复挂载。若宿主因启动失败禁用了插件，修复安装后需重新启用。
- **缺少 `runtime/manifest.json`？** 从 npm 或 GitHub Releases 重新安装已打包的完整 `.tgz`。
- **启动时提示插件不兼容？** 在 [package.json](package.json) 核对宿主版本，并安装匹配的插件版本。
- **旧会话没有金额？** 重启后等待历史投影补齐；标准包已有会话金额能力，无需手工改宿主源码。异常时附宿主版本、插件版本和错误内容到 [Issues](https://github.com/wssfk12138/dsh-damage-pulse/issues)。

接口、ClawBot 配置、旧版恢复及源码开发见[高级参考](docs/REFERENCE.zh-CN.md)。历史修复见 [Releases](https://github.com/wssfk12138/dsh-damage-pulse/releases)。

## 社区与支持

欢迎在 [LINUX DO](https://linux.do/t/topic/2773449) 交流。感谢社区贡献者，包括 `@gurio-wine`（PR #17，桌面卡片位置与鲸鱼娘开关修复）。[MIT 许可证](LICENSE)。

<a id="sponsor"></a>
### 模型赞助商

如果你正在寻找稳定、实惠的 AI 模型中转服务，可以看看 [FastAI](https://www.fastaitoken.com/register?aff=BF9KNKFHX725&promo=WSSFK&utm=dsh-damage-pulse)。它支持 DeepSeek、GLM、Kimi、GPT、Claude 等模型，也提供图片与视频生成能力；国模分组采用大厂自部署模型，注册即送 3 美元体验金。

通过上方链接注册或充值，作者会获得返利，用于继续维护本项目。

<p><img src="assets/fastaitoken-account-usage.png" alt="Fastai 账户使用记录" width="100%"></p>

<p><img src="assets/fastaitoken-request-history.png" alt="Fastai 调用记录" width="100%"></p>

<a id="support"></a>

### 微信赞赏，支持项目开发

<p align="center"><img src="docs/assets/readme/wechat-sponsor-qr.png" alt="微信赞赏码" width="300"></p>
