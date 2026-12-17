# Paseo Beacon · 灯塔

Paseo Beacon 面向 Paseo 全部 Provider 提供按项目与轮数分组的任务总览、状态灯、工作区侧栏徽章、Token 与 API 费用估算、账号配额自动刷新，以及分场景系统通知与提示音。

## 工作方式

服务端通过 Paseo 原生生命周期钩子（`agent.turn.before`、`agent.turn.after`、`agent.permission.before`、`agent.permission.after`、`agent.create.after`、`agent.close.after`、`agent.archive.after`、`workspace.create.after`、`workspace.archive.after`）与 Paseo SDK 同步工作区和 Agent 状态，并在守护进程本机持久化每轮记录、未读状态、Token 增量与估算费用。

当某轮对话完成、失败或等待审批/回答时，插件会更新仪表盘与工作区徽章、发送 Paseo 原生系统通知，并在未聚焦目标会话时触发程序内 Toast 弹窗提醒（即便系统通知被拦截或桌面缺少通知服务也可用），同时通过单一共享实时流触发桌面、Web 和移动端客户端播放内置合成提示音或用户指定的本地 WAV / MP3 音频。

客户端支持聚合本机及已连接远端 Paseo 主机的任务视图，结合标签页聚焦与真实用户操作（点击、按键、鼠标移动或滚轮滚动）自动消除未读状态，并在完整「使用用量」页及侧边栏底部展示剩余账号配额。

自动刷新用量功能会在守护进程上按设定周期或每轮完成后调用 `paseo usage --refresh --json`（开启远端同步时会为 `~/.paseo/hosts.json` 中已配置的在线远端主机附带 `--host` 参数），并在客户端对跨设备登录的同一账号自动去重、不同账号保留主机区分。

## 配置与环境

需要 Paseo 0.21.5 及以上版本并在守护进程上启用插件。无需额外采集脚本、Python 环境或 Provider 钩子文件，兼容桌面端、Web、iOS 与 Android 客户端。

可在侧边栏底部的 **Paseo Beacon · 灯塔**、**剩余用量**、Command Center、`/beacon` 命令或 **设置 > 插件 > Paseo Beacon** 中调整语言（简体中文 / English）、提醒开关、音量、分场景音频路径、计费档位、自定义模型单价与用量自动刷新间隔。

## 能力说明、数据访问与限制

- 通过 Paseo SDK 读取已连接 Paseo 守护进程上的工作区、项目、Agent、权限请求与 Token 元数据。
- 仅在刷新用量时读取守护进程本地 `~/.paseo/server-id` 与 `~/.paseo/hosts.json` 以识别本机与已配置的远端主机连接信息。
- 通过 Paseo 的 `execCommand` 调用 `paseo usage --refresh --json` 刷新已在 Paseo 中登录的账号配额，配额请求由 Paseo CLI 发往对应 Provider。
- 在守护进程本地 `~/.paseo/plugin-data/paseo-beacon/state-v1.json` 持久化任务历史与未读标记。
- 仅在用户主动填写音频路径时读取守护进程本地的 WAV 或 MP3 文件。
- 本插件不向任何第三方统计服务器发送遥测或任务数据。
- 费用数字基于上报 Token 数量与配置单价进行 API 估算，仅供参考，不代表实际账单。
- 点击任务卡片的「打开会话」会聚焦到对应 Agent 标签页；由于当前 Paseo 插件导航 API 未开放按轮次滚动定位参数，暂不支持直接跳转到聊天记录中的特定历史轮数。
