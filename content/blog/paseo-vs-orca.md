---
discussion_id: D_kwDOLxLKAM4Ast4y
discussion_number: 199
discussion_url: https://github.com/geoqiao/geoqiao.github.io/discussions/199
category: Blog
type: blog
title: Paseo vs Orca 对比：多 Agent 工作台与手机远程 Relay 怎么选
slug: paseo-vs-orca
description: Paseo 和 Orca 怎么选？先说前提：单订阅用官方原生远程就够了；真正需要第三方工作台的是多订阅、多 Agent 并行。基于三个月 Paseo 与近期 Orca 实战，对比两者的账号与 Relay 中继机制、桌面交互范式、选型决策树和常见踩坑。
created_date: '2026-12-29'
update_date: '2026-12-29'
published_at: '2026-12-29T12:52:06Z'
updated_at: '2027-01-02T06:53:55Z'
tags:
- name: ai-agent
  key: ai-agent
- name: ai-workflow
  key: ai-workflow
- name: agent-orchestrator
  key: agent-orchestrator
- name: paseo
  key: paseo
- name: orca
  key: orca
---

> 假舆马者，非利足也，而致千里；假舟楫者，非能水也，而绝江河。——《荀子·劝学》（[原文](https://zh.wikisource.org/zh-hans/%E8%8D%80%E5%AD%90/%E5%8B%B8%E5%AD%B8%E7%AF%87)）

先给结论：

1. **只用一家订阅（比如只用 Claude Code 或只用 Codex）**：直接用官方自带的远程能力（Claude Code Remote Control 或 Codex 原生远程），没必要为了手机控本机强行套一层第三方工具。
2. **有多家订阅、要同时跑多个 Agent，但只想轻装上阵、随时掏手机续聊和亲自盯代码**：选 **Paseo**——免注册登录、扫码直连，本质是极轻的跨端多 Agent 驾驶舱和手机遥控器。
3. **同时推进好几个项目、不想再自己当工头切窗口，想把 AI 当小团队带并要留痕验收**：选 **Orca**——需要登录账号，用「总管 Bot + Items 审批流 + 后台静默 Worker + Automations 巡检 + 隔离 worktree」把所有线收拢到一个入口。

2026 年 8 月横评六款桌面编排工具后，我把 Paseo 当主力用了约三个月，顺手写了 [paseo-stuff](https://github.com/geoqiao/paseo-stuff) 和 [pi-tools](https://github.com/geoqiao/pi-tools)；11 月 17 日切到 Orca 后到现在连续用了一个多月，跨博客、开源插件、独立小工具和日常调研陆续结单了 323 条任务。现在两个软件我都留在本机按场景混用。

## 一、先别急着二选一：什么时候你根本不需要 Paseo 和 Orca？

如果远程连接是你唯一的需求，而且你手里只有单一一家订阅，**官方原生远程工具的体验本来就是最好的**。Claude Code 有官方的 Remote Control，Codex 也有原生远程能力——登录态天然打通、界面渲染和权限提示不会错位，也不用自己多维护一层本地 Daemon 或配对密钥。硬加一层第三方套壳，除了多出一个可能掉线的环节，几乎没有额外收益。

真正让 Paseo 和 Orca 变成刚需的，是**多订阅、多 Agent 并行**这个场景：你电脑里同时装着 Claude Code、Codex、Gemini、Pi、DeepSeek，不同任务想按性价比切不同模型和 Harness，同时又希望在电脑和手机之间无缝接管。官方工具各管各的一亩三分地，这时候才轮到第三方多 Agent 工作台出场。

## 二、核心差异一张表：Paseo vs Orca 到底差在哪？

两款工具都能同时调动多家本地 CLI Agent，也都能用手机穿透外网遥控本机，但产品骨子里的取舍完全不同：

| 对比维度 | Paseo（[paseo.sh](https://paseo.sh/)） | Orca（[onorca.dev](https://www.onorca.dev/)） |
| --- | --- | --- |
| **账号与上手门槛** | 开源自托管，**免登录账号**，本地 Daemon + 二维码直连 | **需要登录账号**（开云端中继前需 `orca auth login`） |
| **核心交互范式** | 多 Agent 分栏驾驶舱 + 轻量化手机多终端遥控器 | 单个总管 Bot 主对话 + 右侧 Items 审批单 + 后台静默 Worker |
| **并行与代码隔离** | 原生 Git Worktree，手动或按 Agent Profile 开独立分栏，随时盯 diff 改代码 | 总管按任务自动拉隔离 Git worktree 派后台 Worker，侧边栏不堆满黑框终端 |
| **手机远程与 Relay** | 有 E2EE 云端中继 `paseo-relay`（默认关闭、开源可自建），也支持 Tailscale / SSH 直连 | 有 E2EE 云端中继 **Orca Relay**（`orca pair --mobile --relay`），局域网/Tailscale 可免中继直连 |
| **任务追踪与巡检** | 偏即时多终端操控与多机切换，带基础调度 | 内置 Items 状态流（`In progress / Needs you / Waiting`）与 Automations 周期/一次性定时唤醒 |
| **生态与扩展** | 开源生态，支持 Pi、DeepSeek 等 39+ Agent 及 Daemon 插件 | 一体化桌面工作台，内置浏览器、Bot/Skill 体系与桌面级协同 |
| **更适合谁** | 个人随时掏手机续聊、切项目、盯终端输出并亲手改代码 | 同时管多个项目，希望把流程压成“说目标 → 点审批 → 看结果” |

## 三、很多人搞混的关键点：Paseo Relay 和 Orca Relay 有什么区别？

先纠一个常见误解——我 11 月写初版体验时也没把这点展开讲透：**并不是只有 Paseo 支持手机外网远程，Orca 和 Paseo 都有云端 Relay 中继能力。**

两者的底线能力是一样的：你的 Mac 或开发机躲在家庭宽带 NAT 或公司内网后面，不用申请公网 IP，也不用配路由器端口映射，两边都能通过加密中继把手机端（iOS / Android）和本机串起来，传输内容均走端到端加密。

真正拉开手感的，是下面三个细节差异：

### 1. 要不要账号，配对摩擦不一样

- **Paseo 完全免账号**：桌面端进 **Settings → 你的主机 → Devices → Relay** 打开 **Enable relay**，或者在命令行跑 `paseo daemon pair`，终端直接吐出二维码和 `https://app.paseo.sh/#offer=...` 配对链接。Daemon 首次启动时会在 `$PASEO_HOME/daemon-keypair.json` 本地生成 Curve25519 密钥对，公钥留在 URL `#` 后面的 fragment 里（不发往服务器），手机扫码完成 Noise NK 握手就能连上。
- **Orca 开云端中继要登录账号**：如果手机和电脑在同一个局域网或 Tailscale 网络里，直接跑 `orca pair --mobile` 扫码就能连；一旦要穿透外网走云端中继，就得先执行 `orca auth login` 登录账号，再用 `orca pair --mobile --relay` 生成配对码。

### 2. 中继能不能自托管

- **Paseo 的中继是开源的**（[getpaseo/paseo-relay](https://github.com/getpaseo/paseo-relay)），而且默认关闭。对网络边界敏感的话，可以自己架私有中继，或者直接关掉 Relay 改走 Tailscale / OpenSSH 隧道（`ssh://user@host`）。
- **Orca 走官方托管中继**，省去自己折腾服务端的心思；不走中继时，可以通过 `--address` 指定局域网 IP 或 Tailscale 地址直连。

### 3. 手机掏出来以后，干的活不一样

- **Paseo 的手机端是“极轻的多终端遥控器”**：通勤或离桌时掏出来，切一下家里和公司的机器，看一眼 CLI 跑到了哪一步，补一句 prompt 或点个权限放行，顺手改几行小问题，几乎零负担。
- **Orca 的手机端更偏“随身审批面板”**：你不用盯着一长串终端输出翻屏，核心动作是在主对话给总管下目标，或者点开卡在 `Needs you` 里的任务卡，看清摘要和按钮，拍板放行让后台 Worker 接着跑。

## 四、桌面体验的分水岭：自己当驾驶员，还是雇一个总管？

把远程能力拉齐之后，真正决定你每天打开哪一个的，其实是你在电脑前怎么和 AI 配合。

### Paseo：像 IDE 一样掌控每一个 Agent 分栏

Paseo 的交互很像“Codex + Herdr + VSCode”：你可以自由拖放多个 Agent 窗口，旁边直接开文件编辑器和 diff，想插手改代码随手就改。再配上 **Agent Profile**，把只读查代码、常规编码和独立复核分给不同 Harness 和模型，既省额度又能交叉把关。

如果你重度依赖 Pi 或喜欢自己写插件补齐显示细节（比如公式渲染、DeepSeek 接入、交互式提问），Paseo 开源、透明的底座会非常顺手。从零安装、Docker 部署和命令行速查可以看 [Paseo 完整安装与使用教程](https://geoqiao.me/blog/paseo-guide/)，进阶的 Profile 分工写在 [Paseo 进阶实战：多 Agent 分工与手机远程验收](https://geoqiao.me/blog/how-i-use-paseo/)。

### Orca：把底层复杂度藏进幕后，只留「对话 + 审批单」

当你手上同时挂着四五个项目，Paseo 那种自由分栏反而会变成负担——半小时后你得花力气回忆“刚才那个分支开在哪个标签页里”。Orca 的做法是把整个界面收拢成**一个总管 Bot 对话口 + 右侧 Items 面板**。

我在主对话里说清目标，总管拆成 Item 派给后台静默 Worker，改代码时自动拉隔离 Git worktree，不往侧边栏塞一堆终端标签；平时只有卡在决策、审稿或授权推送的节点，才会弹进 `Needs you` 变成几个快捷按钮。再加上 **Automations** 接管上游依赖巡检和一次性定时唤醒，人从“盯窗口的工头”退回了“看证据拍板的验收人”。完整实操见 [Orca 使用教程（2027）：快速上手、总管 Bot、Items 审批与多 Agent 工作流](https://geoqiao.me/blog/how-i-use-orca/)，关于怎么控制 Bot 数量和并行上限写在 [别把 AI 养成奏折制造机](https://geoqiao.me/blog/ai-agent-orchestration-and-division-of-labor/)。

## 五、30 秒选型决策树

```mermaid
flowchart TD
    accTitle: Paseo 与 Orca 选型决策树
    accDescr: 先判断是否属于多订阅多 Agent 并行场景，再按是否需要多项目审批留痕或轻量免登录遥控，在官方原生远程、Paseo 和 Orca 之间做选择。
    S["你想解决什么问题？"] --> Q1{"是否同时用多家订阅 /<br/>多种 Agent CLI 并行干活？"}
    Q1 -- "否（只用单一官方订阅）" --> R0["直接用官方原生远程<br/>（Claude Code Remote Control / Codex 原生远程）"]
    Q1 -- "是（多订阅、多 Agent 并行）" --> Q2{"更想要哪种工作方式？"}
    Q2 -- "自己盯代码、自由拖分栏、<br/>极轻免登录手机遥控" --> R1["选 Paseo<br/>（开源免账号、E2EE Relay、Pi/插件生态强）"]
    Q2 -- "同时推多条项目线、<br/>总管派活 + 审批流 + 定时巡检" --> R2["选 Orca<br/>（需登录账号、Items 留痕、后台静默 Worker）"]
    Q2 -- "两个场景都重度需要" --> R3["本机双装混用<br/>（Orca 管多项目与巡检，Paseo 做单仓深挖与轻量遥控）"]
```

我自己目前就是最右边那条路：多项目推进、定时巡检和需要留痕验收的活全部交给 Orca；偶尔想免登录直连某台机器、或者对着单个仓库自由拉分栏看终端输出时，再打开 Paseo。

## 六、实际用下来最容易踩的 3 个坑

1. **单订阅硬上第三方，反而多了一层故障面**：只用 Claude Code 或只用 Codex 时，引入 Daemon 和中继只会平白多出版本同步和环境配置成本，原生远程能解决就别绕远路。
2. **电脑合盖休眠，两家的 Relay 都会断**：无论是 Paseo Relay 还是 Orca Relay，本质都是加密转发管道，并不托管你的代码仓库。主机一休眠服务就失联，真要全天候随时手机遥控，必须保持电脑常开或把服务端跑在常开机器上。
3. **Orca 刚上手建太多常驻 Bot，把自己变成“批奏折机器”**：一上来别给每个项目都建独立 Bot，否则待批阅的 `Needs you` 很快堆到二三十条。先守住「1 个总管 Bot + 临时 Worker + 同时活跃任务不超过 3–4 条」的节奏，真正遇到安全隔离或高频静默巡检再拆新 Bot。

## 延伸阅读

- [Paseo 是什么？怎么用：安装、手机配对与避坑教程](https://geoqiao.me/blog/paseo-guide/)
- [Paseo 进阶实战：多 Agent 分工、Profile 配置与手机远程验收](https://geoqiao.me/blog/how-i-use-paseo/)
- [Orca 使用教程（2027）：快速上手、总管 Bot、Items 审批与多 Agent 工作流](https://geoqiao.me/blog/how-i-use-orca/)
- [别把 AI 养成奏折制造机：我是怎么给 Bot、Worker 和 Skill 分工的](https://geoqiao.me/blog/ai-agent-orchestration-and-division-of-labor/)
- [6 款 AI Agent Orchestrator 对比：Paseo、Orca、Codex Desktop、T3 Code 怎么选](https://geoqiao.me/blog/agent-orchestrator-desktop-selection/)（2026 年 8 月早期横评）
