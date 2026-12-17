import type { AlertScenario, TaskState } from "./types";

export type BeaconLocale = "zh-CN" | "en";

export function resolveLocale(setting: "auto" | "zh-CN" | "en", hostLocale?: string): BeaconLocale {
  if (setting === "zh-CN" || setting === "en") return setting;
  const normalized = (hostLocale || "").toLowerCase();
  if (normalized.startsWith("zh")) return "zh-CN";
  return "zh-CN";
}

export interface BeaconStrings {
  brand: string;
  eyebrow: string;
  dashboardTitle: string;
  dashboardSubtitle: string;
  tabOverview: string;
  tabUsage: string;
  tabManagement: string;
  projectsAndChats: string;
  allProjects: string;
  allHosts: string;
  allProviders: string;
  hostLabel: string;
  hostsSummary: (online: number, total: number) => string;
  allChats: string;
  projects: string;
  tasksCount: (n: number) => string;
  conversationsCount: (n: number) => string;
  running: string;
  runningSubSummary: (completed: number, failed: number) => string;
  trackedTokensTitle: string;
  trackedTokensSub: (metered: number, costLabel: string | null) => string;
  blocked: string;
  completed: string;
  failedOrCancelled: string;
  unread: string;
  all: string;
  unreadCount: (n: number) => string;
  markedAllReadToast: string;
  clearTestRecords: string;
  confirmActionAgain: string;
  viewAllTasks: string;
  searchPlaceholder: string;
  pauseAlerts: string;
  resumeAlerts: string;
  pausedBanner: string;
  markAllRead: string;
  markRead: string;
  openChat: string;
  openWorkspace: string;
  deleteTask: string;
  details: string;
  hideDetails: string;
  copyDetails: string;
  copiedToast: string;
  syncNow: string;
  syncedToast: string;
  soundButton: string;
  previewSound: string;
  soundPlayedToast: string;
  roundLabel: (n: number) => string;
  roundsCount: (n: number) => string;
  unnamedChat: string;
  testGroupTitle: string;
  emptyTitle: string;
  emptySubtitle: string;
  noMatches: string;
  resetFilters: string;
  footerHint: string;
  tokenSummary: string;
  costEstimate: string;
  noUsage: string;
  unpriced: string;
  partialMark: string;
  inputTokens: string;
  cachedInput: string;
  outputTokens: string;
  contextWindow: string;
  providerLabel: string;
  modelLabel: string;
  workspaceLabel: string;
  tabsCount: (n: number) => string;
  cwdLabel: string;
  agentIdLabel: string;
  turnIdLabel: string;
  pendingPermissionLabel: string;
  errorLabel: string;
  costDisclaimer: string;
  stateLabels: Record<TaskState, string>;
  badgeRunning: (n: number) => string;
  badgeApproval: (n: number) => string;
  badgeQuestion: (n: number) => string;
  badgeUnread: (n: number) => string;
  badgeFailed: (n: number) => string;
  scenarioLabels: Record<AlertScenario, string>;
  // Settings / management
  sectionAlerts: string;
  sectionSound: string;
  sectionPricing: string;
  sectionTesting: string;
  languageLabel: string;
  languageHint: string;
  languageAuto: string;
  languageZh: string;
  languageEn: string;
  notificationsEnabledLabel: string;
  notificationsEnabledHint: string;
  inAppToastEnabledLabel: string;
  inAppToastEnabledHint: string;
  pausedLabel: string;
  pausedHint: string;
  notifyOnDoneLabel: string;
  notifyOnQuestionLabel: string;
  notifyOnApprovalLabel: string;
  notifyOnFailedLabel: string;
  includeBackgroundLabel: string;
  includeBackgroundHint: string;
  soundEnabledLabel: string;
  soundEnabledHint: string;
  soundOnDoneLabel: string;
  soundOnQuestionLabel: string;
  soundOnApprovalLabel: string;
  soundOnFailedLabel: string;
  soundVolumeLabel: string;
  soundVolumeHint: string;
  soundFileCommonLabel: string;
  soundFileDoneLabel: string;
  soundFileQuestionLabel: string;
  soundFileApprovalLabel: string;
  soundFileFailedLabel: string;
  soundFilePlaceholder: string;
  soundFileHint: string;
  soundBuiltin: string;
  soundFollowCommon: string;
  savePath: string;
  resetPath: string;
  validatePath: string;
  pricingContextLabel: string;
  pricingContextShort: string;
  pricingContextLong: string;
  pricingTierLabel: string;
  modelPricesLabel: string;
  modelPricesHint: string;
  savePrices: string;
  resetSettings: string;
  testDoneAlert: string;
  testApprovalAlert: string;
  testQuestionAlert: string;
  testFailedAlert: string;
  clearReadHistory: string;
  clearAllHistory: string;
  savedToast: string;
  clearedToast: string;
  connectedLive: string;
  reconnecting: string;
  popoverQuickActions: string;
  popoverOpenDashboard: string;
  popoverOpenUsage: string;
  // Usage quota view
  usageTitle: string;
  usageSubtitle: string;
  usageAutoRefreshLabel: string;
  usageAutoRefreshHint: string;
  usageIntervalLabel: string;
  usageAfterTurnLabel: string;
  usageAfterTurnHint: string;
  usageIncludeRemoteLabel: string;
  usageIncludeRemoteHint: string;
  usageShowUnavailableLabel: string;
  usageShowInSidebarLabel: string;
  usageShowInSidebarHint: string;
  usageSidebarTitle: string;
  usageRemainingTitle: string;
  usageAutoEveryMin: (min: number) => string;
  usageOpenFullPage: string;
  activeFilterLabel: string;
  localHostShort: string;
  usageRefreshNow: string;
  usageRefreshing: string;
  usageRefreshedToast: string;
  usageLastUpdated: string;
  usageNextRefresh: string;
  usageManualOnly: string;
  usageRemaining: string;
  usageUsed: string;
  usageResetsIn: (text: string) => string;
  usageNoReports: string;
  usageNoReportsHint: string;
  usageUnavailableCount: (n: number) => string;
  sectionUsage: string;
}

const ZH: BeaconStrings = {
  brand: "Paseo Beacon · 灯塔",
  eyebrow: "工作空间动态",
  dashboardTitle: "项目任务总览",
  dashboardSubtitle: "跨全部 Provider 实时追踪每轮 Agent 任务状态、Token 用量与 API 费用估算。",
  tabOverview: "项目任务总览",
  tabUsage: "使用用量",
  tabManagement: "管理与设置",
  projectsAndChats: "项目 · 对话",
  allProjects: "全部项目",
  allHosts: "全部主机",
  allProviders: "全部 Provider",
  hostLabel: "主机",
  hostsSummary: (online, total) => `${online}/${total} 主机在线`,
  allChats: "全部对话",
  projects: "项目",
  tasksCount: (n) => `${n} 轮任务`,
  conversationsCount: (n) => `${n} 个对话`,
  running: "进行中",
  runningSubSummary: (completed, failed) =>
    failed > 0 ? `已完成 ${completed} · 失败/取消 ${failed}` : `已完成 ${completed} 轮`,
  trackedTokensTitle: "累计 Token",
  trackedTokensSub: (metered, costLabel) =>
    costLabel ? `已统计 ${metered} 轮 · 估算 ${costLabel}` : `已统计 ${metered} 轮任务`,
  blocked: "等待处理",
  completed: "本轮完成",
  failedOrCancelled: "失败或取消",
  unread: "未读",
  all: "全部",
  unreadCount: (n) => `${n} 未读`,
  markedAllReadToast: "已全部标为已读",
  clearTestRecords: "清空测试记录",
  confirmActionAgain: "再点一次确认",
  viewAllTasks: "查看全部任务",
  searchPlaceholder: "搜索任务名称、项目、Provider 或模型",
  pauseAlerts: "暂停提醒",
  resumeAlerts: "恢复提醒",
  pausedBanner: "提醒已暂停，仍会继续记录任务状态与用量。",
  markAllRead: "全部已读",
  markRead: "标为已读",
  openChat: "打开会话",
  openWorkspace: "打开工作空间",
  deleteTask: "删除",
  details: "任务详情",
  hideDetails: "收起详情",
  copyDetails: "复制详情",
  copiedToast: "已复制任务详情",
  syncNow: "刷新同步",
  syncedToast: "已同步最新 Agent 状态",
  soundButton: "提示音",
  previewSound: "试听",
  soundPlayedToast: "已播放提示音",
  roundLabel: (n) => `第 ${n} 轮`,
  roundsCount: (n) => `${n} 轮`,
  unnamedChat: "未命名对话",
  testGroupTitle: "测试记录",
  emptyTitle: "还没有项目任务",
  emptySubtitle: "在 Paseo 中启动任意 Agent 对话后，每轮状态、Token 与估算费用会自动出现在这里。",
  noMatches: "没有匹配当前筛选条件的任务",
  resetFilters: "重置筛选",
  footerHint: "完成表示本轮回复结束；金额为 API 估算，不是实际账单。",
  tokenSummary: "已采集 Token",
  costEstimate: "API 估算",
  noUsage: "无用量",
  unpriced: "未配置单价",
  partialMark: "部分统计",
  inputTokens: "输入",
  cachedInput: "缓存命中",
  outputTokens: "输出",
  contextWindow: "上下文窗口",
  providerLabel: "Provider",
  modelLabel: "模型",
  workspaceLabel: "工作区",
  tabsCount: (n) => `${n} 个标签页`,
  cwdLabel: "工作目录",
  agentIdLabel: "Agent ID",
  turnIdLabel: "Turn ID",
  pendingPermissionLabel: "等待确认",
  errorLabel: "错误信息",
  costDisclaimer: "金额为 API 估算或 Provider 上报值，仅供参考。",
  stateLabels: {
    running: "进行中",
    waiting_input: "阻塞 · 等待回答",
    waiting_approval: "阻塞 · 等待审批",
    completed: "本轮完成",
    failed: "失败",
    cancelled: "已取消",
    unknown: "状态未确认",
  },
  badgeRunning: (n) => `运行 ${n}`,
  badgeApproval: (n) => `待审批 ${n}`,
  badgeQuestion: (n) => `待回答 ${n}`,
  badgeUnread: (n) => `${n} 未读`,
  badgeFailed: (n) => `失败 ${n}`,
  scenarioLabels: {
    done: "本轮完成",
    question: "等待回答",
    approval: "等待审批",
    failed: "任务失败",
    test: "通用 / 测试",
  },
  sectionAlerts: "提醒与显示",
  sectionSound: "分场景提示音与音量",
  sectionPricing: "费用估算与自定义单价",
  sectionTesting: "测试与数据管理",
  languageLabel: "界面语言",
  languageHint: "可随时在简体中文与 English 之间即时切换。",
  languageAuto: "跟随系统（默认中文）",
  languageZh: "简体中文",
  languageEn: "English",
  notificationsEnabledLabel: "开启系统 / 推送提醒",
  notificationsEnabledHint: "调用 Paseo 原生通知（聚焦对应会话时自动抑制，离开桌面可推到手机）。",
  inAppToastEnabledLabel: "开启程序内 Toast 提醒",
  inAppToastEnabledHint: "任务完成、失败或需要确认时在 Paseo 窗口内弹出浮动提示条（系统通知不可用或被勿扰屏蔽时仍可正常提醒）。",
  pausedLabel: "暂停全部提醒",
  pausedHint: "暂停弹窗与声音，但仍继续记录任务与用量。",
  notifyOnDoneLabel: "本轮完成时推送通知",
  notifyOnQuestionLabel: "等待回答时推送通知",
  notifyOnApprovalLabel: "等待审批时推送通知",
  notifyOnFailedLabel: "任务失败时推送通知",
  includeBackgroundLabel: "追踪后台辅助 Agent",
  includeBackgroundHint: "默认忽略隐藏的后台子代理，开启后也会纳入统计。",
  soundEnabledLabel: "开启声音提醒",
  soundEnabledHint: "通过 Paseo 客户端队列播放，桌面端、Web 与移动端通用。",
  soundOnDoneLabel: "本轮完成时播放提示音",
  soundOnQuestionLabel: "等待回答时播放提示音",
  soundOnApprovalLabel: "等待审批时播放提示音",
  soundOnFailedLabel: "任务失败时播放提示音",
  soundVolumeLabel: "提示音音量",
  soundVolumeHint: "0% 为静音，100% 为原始音量；内置提示音与自定义 WAV 实时生效。",
  soundFileCommonLabel: "通用自定义音频（WAV / MP3 绝对路径）",
  soundFileDoneLabel: "本轮完成提示音路径",
  soundFileQuestionLabel: "等待回答提示音路径",
  soundFileApprovalLabel: "等待审批提示音路径",
  soundFileFailedLabel: "任务失败提示音路径",
  soundFilePlaceholder: "留空使用内置灯塔提示音，例如 D:\\sounds\\done.wav",
  soundFileHint: "填写守护进程所在机器的 WAV 或 MP3 绝对路径；未单独配置的场景会跟随通用音频。",
  soundBuiltin: "内置灯塔提示音",
  soundFollowCommon: "跟随通用提示音",
  savePath: "保存路径",
  resetPath: "恢复默认",
  validatePath: "校验",
  pricingContextLabel: "默认上下文计费档位",
  pricingContextShort: "短上下文（默认）",
  pricingContextLong: "长上下文",
  pricingTierLabel: "服务档位倍率",
  modelPricesLabel: "自定义模型单价（JSON，美元 / 百万 Token）",
  modelPricesHint: '示例：{"my-model":{"input":2,"cachedInput":0.2,"output":10}}，覆盖后不再乘服务档位系数。',
  savePrices: "保存单价配置",
  resetSettings: "恢复默认设置",
  testDoneAlert: "测试：本轮完成提醒",
  testApprovalAlert: "测试：等待审批提醒",
  testQuestionAlert: "测试：等待回答提醒",
  testFailedAlert: "测试：任务失败提醒",
  clearReadHistory: "清空已读历史",
  clearAllHistory: "清空全部历史",
  savedToast: "设置已保存",
  clearedToast: "历史记录已清理",
  connectedLive: "实时连接中",
  reconnecting: "正在同步连接",
  popoverQuickActions: "快捷状态",
  popoverOpenDashboard: "打开灯塔仪表盘",
  popoverOpenUsage: "查看使用用量",
  usageTitle: "账号配额与使用用量",
  usageSubtitle: "支持定时自动刷新与每轮完成后自动更新，弥补 Paseo 原版手动刷新的限制，统一查看本机与远端主机配额。",
  usageAutoRefreshLabel: "自动定时刷新用量",
  usageAutoRefreshHint: "按设定间隔在后台强制拉取最新配额（含 Antigravity、Codex、Copilot 等手动刷新源），同时同步更新 Paseo 内置缓存。",
  usageIntervalLabel: "自动刷新间隔",
  usageAfterTurnLabel: "每轮回复结束后自动刷新",
  usageAfterTurnHint: "Agent 完成一轮对话后自动延迟刷新一次用量（带 30 秒冷却防抖）。",
  usageIncludeRemoteLabel: "同步刷新已连接的远端主机用量",
  usageIncludeRemoteHint: "同时通过已配置的远端连接拉取远端守护进程上的账号配额。",
  usageShowUnavailableLabel: "显示不可用 / 未登录账号",
  usageShowInSidebarLabel: "在侧边栏底部显示实时用量",
  usageShowInSidebarHint: "在 Paseo 侧边栏底部以紧凑样式常驻显示自动刷新的账号配额，点击可展开详情。",
  usageSidebarTitle: "自动刷新用量",
  usageRemainingTitle: "剩余用量",
  usageAutoEveryMin: (min) => `每 ${min} 分钟自动更新`,
  usageOpenFullPage: "打开完整用量页",
  activeFilterLabel: "当前筛选",
  localHostShort: "本机",
  usageRefreshNow: "立即刷新用量",
  usageRefreshing: "正在刷新...",
  usageRefreshedToast: "已刷新最新账号用量",
  usageLastUpdated: "最近更新",
  usageNextRefresh: "下次自动刷新",
  usageManualOnly: "已关闭自动刷新",
  usageRemaining: "剩余",
  usageUsed: "已用",
  usageResetsIn: (text) => `重置：${text}`,
  usageNoReports: "暂无可用配额数据",
  usageNoReportsHint: "点击「立即刷新用量」拉取本机及远端主机上已登录的账号配额。",
  usageUnavailableCount: (n) => `另有 ${n} 个不可用/未登录账号`,
  sectionUsage: "使用用量自动更新",
};

const EN: BeaconStrings = {
  brand: "Paseo Beacon",
  eyebrow: "WORKSPACE PULSE",
  dashboardTitle: "Project Task Overview",
  dashboardSubtitle: "Track agent turns, status lights, token usage, and estimated API cost across every Paseo provider.",
  tabOverview: "Task Overview",
  tabUsage: "Usage & Quotas",
  tabManagement: "Settings & Tools",
  projectsAndChats: "PROJECTS · CHATS",
  allProjects: "All Projects",
  allHosts: "All Hosts",
  allProviders: "All Providers",
  hostLabel: "Host",
  hostsSummary: (online, total) => `${online}/${total} hosts online`,
  allChats: "All Chats",
  projects: "Projects",
  tasksCount: (n) => `${n} turns`,
  conversationsCount: (n) => `${n} ${n === 1 ? "chat" : "chats"}`,
  running: "Running",
  runningSubSummary: (completed, failed) =>
    failed > 0 ? `${completed} done · ${failed} failed/canceled` : `${completed} completed`,
  trackedTokensTitle: "Tracked Tokens",
  trackedTokensSub: (metered, costLabel) =>
    costLabel ? `${metered} metered · est. ${costLabel}` : `${metered} metered turns`,
  blocked: "Needs Attention",
  completed: "Completed",
  failedOrCancelled: "Failed / Canceled",
  unread: "Unread",
  all: "All",
  unreadCount: (n) => `${n} unread`,
  markedAllReadToast: "Marked all tasks as read",
  clearTestRecords: "Clear test alerts",
  confirmActionAgain: "Click again to confirm",
  viewAllTasks: "View all tasks",
  searchPlaceholder: "Search task title, project, provider, or model",
  pauseAlerts: "Pause alerts",
  resumeAlerts: "Resume alerts",
  pausedBanner: "Alerts are paused. Tasks and token usage are still recorded.",
  markAllRead: "Mark all read",
  markRead: "Mark read",
  openChat: "Open chat",
  openWorkspace: "Open workspace",
  deleteTask: "Delete",
  details: "Task details",
  hideDetails: "Hide details",
  copyDetails: "Copy details",
  copiedToast: "Copied task details",
  syncNow: "Sync now",
  syncedToast: "Synced latest agents from daemon",
  soundButton: "Sound",
  previewSound: "Preview",
  soundPlayedToast: "Played alert chime",
  roundLabel: (n) => `Turn ${n}`,
  roundsCount: (n) => `${n} turns`,
  unnamedChat: "Untitled Chat",
  testGroupTitle: "Test Alerts",
  emptyTitle: "No project tasks yet",
  emptySubtitle: "Start any agent turn in Paseo and live progress, token counts, and estimated costs will appear here.",
  noMatches: "No tasks match the current filters",
  resetFilters: "Reset filters",
  footerHint: "Completed marks the end of an agent turn. Costs are API estimates, not billing statements.",
  tokenSummary: "Tokens tracked",
  costEstimate: "Est. API cost",
  noUsage: "No usage",
  unpriced: "No model rate",
  partialMark: "Partial",
  inputTokens: "Input",
  cachedInput: "Cached input",
  outputTokens: "Output",
  contextWindow: "Context window",
  providerLabel: "Provider",
  modelLabel: "Model",
  workspaceLabel: "Workspace",
  tabsCount: (n) => `${n} ${n === 1 ? "tab" : "tabs"}`,
  cwdLabel: "Working directory",
  agentIdLabel: "Agent ID",
  turnIdLabel: "Turn ID",
  pendingPermissionLabel: "Waiting on",
  errorLabel: "Error",
  costDisclaimer: "Amounts are estimated API costs or provider-reported figures.",
  stateLabels: {
    running: "Running",
    waiting_input: "Blocked · Waiting for Answer",
    waiting_approval: "Blocked · Waiting for Approval",
    completed: "Turn Completed",
    failed: "Failed",
    cancelled: "Canceled",
    unknown: "Status Unconfirmed",
  },
  badgeRunning: (n) => `${n} running`,
  badgeApproval: (n) => `${n} approval`,
  badgeQuestion: (n) => `${n} question`,
  badgeUnread: (n) => `${n} unread`,
  badgeFailed: (n) => `${n} failed`,
  scenarioLabels: {
    done: "Turn Completed",
    question: "Waiting for Answer",
    approval: "Waiting for Approval",
    failed: "Turn Failed",
    test: "General / Test",
  },
  sectionAlerts: "Alerts & Display",
  sectionSound: "Per-Scenario Sound & Volume",
  sectionPricing: "Cost Estimation & Custom Rates",
  sectionTesting: "Testing & History",
  languageLabel: "Interface language",
  languageHint: "Switch immediately between Simplified Chinese and English.",
  languageAuto: "Auto (default Chinese)",
  languageZh: "简体中文",
  languageEn: "English",
  notificationsEnabledLabel: "Enable system / push notifications",
  notificationsEnabledHint: "Uses native Paseo notifications (suppressed when focused, pushed to mobile when away).",
  inAppToastEnabledLabel: "Enable in-app toast alerts",
  inAppToastEnabledHint: "Shows a floating Paseo toast when a turn completes, fails, or needs attention (works even when OS notifications are unavailable).",
  pausedLabel: "Pause all alerts",
  pausedHint: "Silences popups and chimes while still tracking tasks and token usage.",
  notifyOnDoneLabel: "Notify on turn completed",
  notifyOnQuestionLabel: "Notify on waiting for answer",
  notifyOnApprovalLabel: "Notify on waiting for approval",
  notifyOnFailedLabel: "Notify on turn failed",
  includeBackgroundLabel: "Track background helper agents",
  includeBackgroundHint: "Hidden background helpers are skipped by default.",
  soundEnabledLabel: "Enable sound alerts",
  soundEnabledHint: "Plays through Paseo's cross-platform client audio queue.",
  soundOnDoneLabel: "Play sound on turn completed",
  soundOnQuestionLabel: "Play sound on waiting for answer",
  soundOnApprovalLabel: "Play sound on waiting for approval",
  soundOnFailedLabel: "Play sound on turn failed",
  soundVolumeLabel: "Sound volume",
  soundVolumeHint: "0% is muted, 100% is full volume. Applied to built-in chimes and custom PCM WAV files.",
  soundFileCommonLabel: "Default custom audio (absolute WAV / MP3 path)",
  soundFileDoneLabel: "Turn completed audio path",
  soundFileQuestionLabel: "Waiting for answer audio path",
  soundFileApprovalLabel: "Waiting for approval audio path",
  soundFileFailedLabel: "Turn failed audio path",
  soundFilePlaceholder: "Leave blank for built-in beacon chime, e.g. D:\\sounds\\done.wav",
  soundFileHint: "Absolute path to a local WAV or MP3 file on the daemon machine. Empty scenarios fall back to the default audio.",
  soundBuiltin: "Built-in beacon chime",
  soundFollowCommon: "Follow default audio",
  savePath: "Save path",
  resetPath: "Reset",
  validatePath: "Validate",
  pricingContextLabel: "Default pricing context",
  pricingContextShort: "Short context (default)",
  pricingContextLong: "Long context",
  pricingTierLabel: "Service tier multiplier",
  modelPricesLabel: "Custom model prices (JSON, USD / 1M tokens)",
  modelPricesHint: 'Example: {"my-model":{"input":2,"cachedInput":0.2,"output":10}}. Custom rates ignore tier multipliers.',
  savePrices: "Save custom prices",
  resetSettings: "Reset all settings",
  testDoneAlert: "Test: Turn completed alert",
  testApprovalAlert: "Test: Approval alert",
  testQuestionAlert: "Test: Question alert",
  testFailedAlert: "Test: Failed alert",
  clearReadHistory: "Clear read history",
  clearAllHistory: "Clear all history",
  savedToast: "Settings saved",
  clearedToast: "History cleared",
  connectedLive: "Live stream connected",
  reconnecting: "Reconnecting stream",
  popoverQuickActions: "Quick Status",
  popoverOpenDashboard: "Open Beacon Dashboard",
  popoverOpenUsage: "View Usage & Quotas",
  usageTitle: "Account Usage & Quotas",
  usageSubtitle: "Auto-refreshes subscription quotas on a schedule and after turns across local and remote hosts, including manual-only Paseo sources.",
  usageAutoRefreshLabel: "Auto-refresh usage on schedule",
  usageAutoRefreshHint: "Periodically force-refreshes quotas in the background (including Antigravity, Codex, Copilot) and keeps Paseo's cache fresh.",
  usageIntervalLabel: "Auto-refresh interval",
  usageAfterTurnLabel: "Auto-refresh after each turn",
  usageAfterTurnHint: "Triggers a debounced quota refresh after an agent turn finishes (30s cooldown).",
  usageIncludeRemoteLabel: "Include connected remote hosts",
  usageIncludeRemoteHint: "Also refreshes account quotas on registered online remote Paseo hosts.",
  usageShowUnavailableLabel: "Show unavailable / signed-out accounts",
  usageShowInSidebarLabel: "Show live usage in sidebar footer",
  usageShowInSidebarHint: "Displays auto-refreshing quota summaries in the Paseo sidebar footer; click for full details.",
  usageSidebarTitle: "Auto-Refresh Usage",
  usageRemainingTitle: "Remaining Usage",
  usageAutoEveryMin: (min) => `Auto every ${min}m`,
  usageOpenFullPage: "Open full usage view",
  activeFilterLabel: "Filtered by",
  localHostShort: "Local",
  usageRefreshNow: "Refresh usage",
  usageRefreshing: "Refreshing...",
  usageRefreshedToast: "Usage quotas refreshed",
  usageLastUpdated: "Last updated",
  usageNextRefresh: "Next auto-refresh",
  usageManualOnly: "Auto-refresh off",
  usageRemaining: "left",
  usageUsed: "used",
  usageResetsIn: (text) => `Resets: ${text}`,
  usageNoReports: "No usage reports yet",
  usageNoReportsHint: "Click Refresh usage to fetch account quotas from your local and remote hosts.",
  usageUnavailableCount: (n) => `${n} unavailable / signed-out account(s) hidden`,
  sectionUsage: "Usage Auto-Refresh",
};

export function getStrings(locale: BeaconLocale): BeaconStrings {
  return locale === "en" ? EN : ZH;
}
