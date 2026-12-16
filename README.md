# Paseo Beacon

Project-grouped agent task dashboard, status lights, token and API cost tracking, auto-refreshing account quota usage, and per-scenario alerts for [Paseo](https://paseo.sh) (`>=0.21.5`).

[中文说明](#中文说明)

![Paseo Beacon Task Overview](assets/screenshot-overview-en.png)

![Paseo Beacon Usage & Quotas](assets/screenshot-usage-en.png)

## Features

- **Project & Turn Task Dashboard**: Tracks every turn across all Paseo providers (Codex, Antigravity, Claude, Copilot, etc.) grouped by project and conversation, sorted by active status and turn number, with scoped KPI cards and search/provider/state filters.
- **Multi-Host Fleet Aggregation**: Combines tasks and quotas across your local Paseo daemon and connected remote hosts, with per-host filtering and smart cross-device account deduplication.
- **Presence-Aware Read Tracking**: Switching to an agent tab marks prior unread turns read; newly arriving turns stay unread while idle until real user activity (click, keypress, mouse move, or wheel scroll).
- **Auto-Refreshing Account Quotas**: Periodically and post-turn refreshes quotas via `paseo usage --refresh --json` (including manual-only sources), shown in both the full Usage tab and compact sidebar footer rows with focused per-account popovers.
- **Scenario Notifications & Audio**: Native Paseo push notifications plus synthesized PCM WAV chimes or custom local `.wav` / `.mp3` files per scenario (`done`, `approval`, `question`, `failed`) with volume control.
- **Cross-Platform Client UI**: Built strictly with React Native primitives and `@getpaseo/plugin/client/ui` so it runs cleanly on desktop, web, iOS, and Android.
- **Bilingual**: Instant switch between Simplified Chinese (`zh-CN`) and English (`en`).

## Installation

Make sure plugins are enabled in `~/.paseo/config.json` (`"pluginsEnabled": true`), then install directly from GitHub:

```bash
paseo plugin add github:Young581/paseo-beacon
```

Once published to the official Paseo Plugin Registry:

```bash
paseo plugin add Young581/paseo-beacon
```

## Development & Verification

```bash
npm install
npm run typecheck
npm test
```

Install a local checkout into your Paseo daemon for development:

```bash
paseo plugin install /absolute/path/to/paseo-beacon
paseo plugin reload paseo-beacon
paseo plugin logs paseo-beacon
```

---

## 中文说明

**Paseo Beacon · 灯塔** 是为 [Paseo](https://paseo.sh)（`>=0.21.5`）打造的跨 Provider 任务监控与配额自动刷新插件：

- **按项目与轮数追踪任务**：统一监控本机与远端主机（如 SSH 远端守护进程）上所有 Provider 的 Agent 任务状态、未读标记、Token 消耗与 API 估算费用。
- **存在感感知已读**：切到对应会话自动消除历史未读；停留在页面但处于空闲状态时新回复仍保持未读，直到检测到真实鼠标/键盘/滚轮操作。
- **使用用量自动刷新**：支持定时刷新与每轮完成后自动更新，在侧边栏底部展示紧凑配额并支持点击单行查看该账号精简详情卡，跨设备同账号自动合并去重、不同账号自动标注主机区分。
- **分场景通知与自定义提示音**：支持本轮完成、等待审批、等待回答、任务失败 4 类场景独立开关与自定义本地 WAV / MP3 提示音及音量控制。

### 安装方式

在 `~/.paseo/config.json` 中启用插件（`"pluginsEnabled": true`）后执行：

```bash
paseo plugin add github:Young581/paseo-beacon
```

## License

[MIT](./LICENSE)
