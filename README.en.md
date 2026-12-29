English | [简体中文](README.md)

# dsh-damage-pulse

<p align="center">
  <img src="docs/assets/dsh-damage-pulse-peak-valley-whale-poster.png" alt="dsh-damage-pulse overview: live usage, the Whale Girl companion, alerts, WeChat notifications, and verified updates" width="100%">
</p>

<p align="center">
  <a href="https://linux.do/t/topic/2773449" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/LINUX-DO-FFB003.svg" alt="LINUX DO community"></a>
  <a href="#sponsors"><img src="assets/fastai-sponsor.svg" alt="Fastai model sponsor"></a>
</p>

Track AI spending in DeepSeek Harness Desktop. The floating card shows your balance and latest token usage. Right-click it to open **Usage details** and see what each request cost.

[Install](#installation) · [Features](#features) · [Troubleshooting](#troubleshooting) · [Advanced reference](docs/REFERENCE.en.md) · [Release notes](https://github.com/wssfk12138/dsh-damage-pulse/releases)

The **liquid glass** interface follows the desktop theme. The dark overview below shows costs in CNY and USD separately. [See the light theme and itemized charges](#usage-history-and-plan-quotas).

<p align="center"><img src="docs/assets/readme/usage-overview.png" alt="Dark liquid glass overview with separate CNY and USD totals, token usage and cache hit rate" width="100%"></p>

## Installation

**4.3.32** adds support for DeepSeek Harness Desktop `0.4.1-alpha.1` and has also been tested on `0.4.0-rc.2`. Install the full package in DSH and restart the app. Module updates keep the original host compatibility declaration. [Compatibility and upgrade notes](docs/releases/v4.3.32.md)

Add `dsh-damage-pulse` in the desktop Plugins page, install from [npm](https://www.npmjs.com/package/dsh-damage-pulse), or download the complete `.tgz` for your version from [GitHub Releases](https://github.com/wssfk12138/dsh-damage-pulse/releases).

```powershell
dsh plugin --profile desktop add dsh-damage-pulse
```

Replace `desktop` with your actual profile name. **Fully quit the desktop application, including its tray process, and reopen it.** Check the version in the balance card’s Uninstall / Update menu.

- For marketplaces that check host dependencies, choose the full 4.3.8 package or newer. Version 4.3.7 and earlier can be rejected because of their old utility dependency declarations. Check which version your chosen channel provides before installing.
- For a specific version, use its prebuilt release `.tgz`. Repository URLs, `github:` specifications, Source code archives, and unbuilt source folders lack the runtime payload.
- If the Plugins page reports an existing installation, remove it before adding the complete package again. Keep settings and history; do not clear the ledger to fix startup errors.
- Configure `DEEPSEEK_API_KEY` through DSH credentials for official API balance queries. Usage collection and billing also work without balance credentials.

<details>
<summary>Earlier releases and supported desktop versions</summary>

**4.3.22** added light and dark glass themes, searchable pricing templates, and separate CNY and USD totals. [Release notes](docs/releases/v4.3.22.md)

**4.3.18** fixes an issue where DeepSeek Harness Desktop `0.3.0-rc.2` and `0.3.0-rc.3` skipped the plugin at startup. [Release notes](docs/releases/v4.3.18.md)

**4.3.16** fixes an issue where DeepSeek Harness Desktop `0.3.0-rc.1` skipped the plugin at startup. [Release notes](docs/releases/v4.3.16.md)

**4.3.15** adds compatibility with DeepSeek Harness Desktop `0.3.0-alpha.1`. [Release notes](docs/releases/v4.3.15.md)

**4.3.14** adds compatibility with DeepSeek Harness Desktop `0.2.3-alpha.4`. [Release notes](docs/releases/v4.3.14.md)

**4.3.13** shows each error category and HTTP status directly in the failed requests table. [Release notes](docs/releases/v4.3.13.md)

**4.3.12** leaves missing token counts blank and displays service quantities beside the service name. [Release notes](docs/releases/v4.3.12.md)

**4.3.11** fixes service error classification, history removal and recovery from unreadable statements. Confirmed services and requested tools appear on separate lines. [Release notes](docs/releases/v4.3.11.md)

**4.3.10** adds Harness 0.2.3-alpha.3 compatibility, the 2027 holiday calendar and unified model and official service usage with per-request service labels. [Release notes](docs/releases/v4.3.10.md)

</details>

<details>
<summary>Older host compatibility</summary>

The declared peer ranges retain older hosts, including `0.1.0-rc.5`, `0.1.1-rc.2`, Desktop 2.0.4 (`0.1.2-alpha.1`), and `0.1.5-alpha.2`. See [package.json](package.json) for exact ranges and the release notes for desktop verification coverage.

Session amounts are included in the standard package through `conversation.session.header.actions` and either `sidebar.workspaces.sessionRow.trailing` or the newer `sidebar.session.row.trailing`, according to host capabilities. A fail-closed bridge supports older clients only when a native session row can be matched unambiguously; it stops when formal slots or existing amounts are detected.

Keep older hosts on their own lockfile and dependency versions. See the [reference](docs/REFERENCE.en.md) for recovery and source deployment details.

</details>

## Features

These screenshots show plugin **4.3.23** on DeepSeek Harness Desktop **0.3.0-rc.5**. The conversations, balances, token counts, Plan quotas and WeChat status use sample data.

### Balance card and Whale Girl

The card shows input, output and cached tokens, time to first token, total duration and the current pricing period. It refreshes your balance periodically. If the provider cannot return a balance, the card hides the amount and keeps tracking usage. Drag the card or use the keyboard to move it. It remembers its position.

Whale Girl idles, blinks, and reacts to charges, cache misses, depleted balance, and recharge recovery. She can be hidden independently. Animation defaults to 80% of the card width while preserving existing custom settings.

<p align="center"><img src="docs/assets/readme/balance-card-usage.png" alt="Whale Girl above the balance, token counts, time to first token and total duration" width="400"></p>

<details>
<summary>View the card without a balance, the context menu, the workspace and character artwork</summary>

<p align="center"><img src="docs/assets/readme/balance-card-no-credentials.png" alt="Token counts and timings when the balance is unavailable" width="360"></p>

<p align="center"><img src="docs/assets/readme/balance-card-context-menu.png" alt="Menu for usage details, notifications, pricing rules and updates" width="400"></p>

<p align="center"><img src="docs/assets/readme/workspace-overview.png" alt="Desktop conversation with sidebar costs, session totals and the floating card" width="100%"></p>

<p align="center"><img src="docs/assets/readme/whale-girl-idle-bite-finger.png" alt="Idle character artwork" width="260"></p>

<p align="center"><img src="docs/assets/readme/whale-girl-critical-damage.png" alt="Charge reaction artwork" width="260"></p>

</details>

### Usage history and Plan quotas

The conversation shows usage per request, and the composer shows session totals. In **Usage details**, filter by time, model, project or conversation. Select the **i** next to a charge to see input, cache and output costs. You can move or resize the window and choose which columns to show.

The overview shows spending, requests, tokens and cache hits for today, the last 7 or 30 days, or all available history.

When a subscription is detected, **Plan quotas** shows the remaining allowance and next reset for each window, such as five hours or one week.

<p align="center"><img src="docs/assets/readme/usage-details.png" alt="Light liquid glass view with time, model, project and conversation filters above itemized costs" width="100%"></p>

<details>
<summary>View provider filters, columns, cost breakdown and Plan quotas</summary>

<p align="center"><img src="docs/assets/readme/usage-details-by-provider.png" alt="Spending and cache metrics filtered to DeepSeek’s official service" width="740"></p>

<p align="center"><img src="docs/assets/readme/usage-details-columns.png" alt="Column picker with model, tokens, cost and timestamp selected" width="220"></p>

<p align="center"><img src="docs/assets/readme/fee-explanation.png" alt="Input, cache and output charges totaling CNY 0.434 for one request" width="400"></p>

The screenshot shows the full cost breakdown. In the app, scroll inside the popover to see the total.

<p align="center"><img src="docs/assets/readme/plan-quota.png" alt="Five-hour and weekly Plan usage, remaining percentages and reset times" width="100%"></p>

</details>

### Pricing and provider balances

Billing eligibility depends on **provider + model**. Unknown models never fall back to Flash rates. Input, cache, and output are billed separately without counting reasoning tokens twice. The persistent local ledger survives restarts and prevents duplicate charges from event replay.

Right-click the balance card, open the pricing rules, and select a provider and model to search, preview, and apply a template. Existing custom rates are preserved. CNY and USD totals stay separate without conversion. Only CNY charges count toward the CNY budget.

Edit fixed or peak/off-peak prices, tiers, and multipliers, or configure provider scripts that return a balance, custom text, or quota windows. DeepSeek’s default peak hours are 09:00–12:00 and 14:00–18:00 Beijing time on weekdays; weekends, including adjusted workdays, and public holidays are off-peak all day. Built-in prices are segmented by effective date; consult [official pricing](https://api-docs.deepseek.com/zh-cn/quick_start/pricing) and the loaded rules for actual rates.

<p align="center"><img src="docs/assets/readme/billing-rules.png" alt="Model pricing with a rate template, billing currency and weekday peak hours" width="100%"></p>

<details>
<summary>View the provider balance script and advanced settings</summary>

<p align="center"><img src="docs/assets/readme/balance-script.png" alt="Built-in DeepSeek balance script in the dark theme" width="100%"></p>

See the [reference](docs/REFERENCE.en.md) for script output, historical pricing, and animation scale.

</details>

### Alerts and WeChat

Set daily budget, peak/off-peak, and consecutive cache-anomaly alerts through companion bubbles or ClawBot WeChat messages. Budget alerts do not block or cancel requests. Business notifications default to off; test messages work independently. Settings include QR login, connection status, refresh, reconnect, and disconnect.

<p align="center"><img src="docs/assets/readme/settings-dialog.png" alt="Light notification settings with budget, peak pricing, cache alerts and WeChat sign-in" width="760"></p>

<details>
<summary>View alert rules and a sample WeChat notification</summary>

<p align="center"><img src="docs/assets/readme/notification-settings.png" alt="Budget, peak and off-peak transitions, and cache alerts in the dark theme" width="380"></p>

<p align="center"><img src="docs/assets/readme/dsh-damage-pulse-wechat-live.jpg" alt="WeChat notification example" width="520"></p>

</details>

### Modules and updates

Pet, overview, notifications, billing, and WeChat are independently removable modules. Removal state survives restarts and upgrades. Settings and history are retained by default; deselecting retention deletes the corresponding module’s data. Removing the entire plugin stops usage collection.

Uninstall / Update checks GitHub Releases and verifies the version, download source, and SHA-256 before installing. Normal upgrades retain settings, the ledger, and module-removal state.

<p align="center"><img src="docs/assets/readme/module-management.png" alt="Uninstall and update panel with the plugin version and five installed modules" width="720"></p>

## Troubleshooting

- **No balance?** Check the provider’s credentials and connection. Usage accounting does not need balance credentials. IPv4 TUN/Fake-IP (`198.18.0.0/15`) is supported; IPv6 and IPv4-mapped Fake-IP are not. A failed query hides the amount without an error code.
- **No plugin or an old interface after installation?** Fully restart the target profile and check the plugin’s own version. Remove duplicate mounts from old source integrations. If the host disabled the plugin after a startup failure, re-enable it after repairing the installation.
- **Missing `runtime/manifest.json`?** Reinstall the complete prebuilt `.tgz` from npm or GitHub Releases.
- **Plugin reported incompatible on startup?** Look up the Harness version in [package.json](package.json) and install a matching plugin version.
- **Old conversations have no amount?** Wait for history projection after restarting. The standard package includes session amounts without host source edits. Report persistent issues with host/plugin versions and error text in [Issues](https://github.com/wssfk12138/dsh-damage-pulse/issues).

See the [advanced reference](docs/REFERENCE.en.md) for APIs, ClawBot setup, recovery, and development; see [Releases](https://github.com/wssfk12138/dsh-damage-pulse/releases) for historical fixes.

## Community and support

Join the discussion on [LINUX DO](https://linux.do/t/topic/2773449). Thanks to community contributors, including `@gurio-wine` (PR #17: desktop position and Whale Girl toggle fixes). [MIT license](LICENSE).

<a id="sponsors"></a>
### Model sponsor

[FastAI](https://www.fastaitoken.com/register?aff=BF9KNKFHX725&promo=WSSFK&utm=dsh-damage-pulse) provides an AI model gateway with models including DeepSeek, GLM, Kimi, GPT, and Claude, plus image and video generation. The provider describes its Chinese-model groups as self-hosted deployments and advertises US$3 in trial credit on registration.

The author receives referral compensation when you register or purchase through the links above. This supports project maintenance.

### Support development with WeChat

<p align="center"><img src="docs/assets/readme/wechat-sponsor-qr.png" alt="WeChat sponsorship QR code" width="300"></p>
