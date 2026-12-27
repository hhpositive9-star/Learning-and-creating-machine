# 学创机（XCJ · dsh-xcj）

> 项目缘起、理念与介绍视频：[项目简介](项目简介.md)。

> **Learning and Creating machine**
>
> 一句话：DSH 插件，把「学习与创造机」的流水线装成二十个工具。机器只做事实动作；判断归「控卡位」——用户、智能体，或其他用户（或本地大模型）。
>
> 使用前请先读：[使用风险与安全使用声明](DISCLAIMER.md)。
>
> 称呼：本文里「用户」指这套库的主人，「智能体」指 AI 模型，「其他用户」指使用本插件副本的其他人。

## 〇、版本说明

- 名字：中文「学创机」，缩写 XCJ，英文副名 **Learning and Creating machine**。
- 0.6.0：包名、19 个工具、配置 id、同源路由、环境变量统一改为 `xcj` 前缀；不改功能与库里的数据格式。
- 0.7.0：面板两个开关从「只改提示词」升级为「提示词＋插件层硬闸」（开关打开时真的拦工具调用）；`xcj_check4` 网络从单源 Bing RSS 扩成多源并发；许可定为 MIT；新增新手安装包与最小示例库。
- 0.7.1：插件详情页面板加「作者身份验证」区块——B站名「想出的昵称全存在」、数字码 UID「2111268152」、身份戳、水印、整份身份记录 SHA-256，以及 19 个工具各自的实现模块 SHA-256；新增同源路由 `/dsh-xcj/identity`，`/dsh-xcj/settings/describe` 也带 `identity` 字段。同时清掉源码与文档里的本地绝对路径：默认库根改由插件配置 `root` / `XCJ_ROOT` 提供。
- 0.7.2：补齐对外发布元数据（`repository` / `keywords` / peerDependencies 范围）；新增 `screenshots.json` 截图清单；把 RSI 入库双门（0.7.1a）做成可开关的代码闸；第 2.5 批给 `xcj_gate` 加方法论闸（方法块 `method`：分工／主矛盾／次要矛盾／障碍／盲点／值不值／预期／退路，`methodGate` 开关默认关、本机开；盲点专防自己的逻辑链条先把正确答案排除）；十九个工具保持不变。
- 0.7.3：第 1 批方法闸收紧——`method` 加 `paths`（`full` 至少 2 条路径）与 `tradeoff`（权衡）；`forecast` 改为预期与推演；`worth` 选「不做」时真正判停（`ok:false`、`stop:true`、`verdict:"停"`，补齐其他项也不放行）。第 2 批补分级放行、个人级/人类级创造、判者分离——创造闸分「实验级」（`selfTested`＋`selfTests` 四项证据）与「社会使用级」（`usedByOutsider`）；`creationLevel`／`increment` 必填，重复且无增量不建新卡，人类级要外部查重统计；`xcj_take` 放/改与 `xcj_run` 入库/创造查 `author`≠`judge`。第 3 批补扬弃入账——`xcj_decay` 传 `file` 降档时 `grains`（留哪几粒／弃哪半）必填，缺了抛错且卡与账零改动；齐全则留底、卡尾加行、`00-降档账.tsv` 与 `00-矛盾账.tsv`（日期/卡/旧档→新档/理由/留哪几粒/弃哪半/矛盾点/谁判）各记一行；`discard`（弃哪半）／`conflict`（矛盾点）可选分列。第 4 批完成回归收尾：测试 300 过 / 0 败，桌面 `v0.7.3/` 同步、工具哈希表刷新，两仓本地提交（推送／npm／PR 仍等确认）。
- 0.7.4：RSI 自改闸（0.7.1b）落地——新增第五个开关 `selfGate`（默认关、本机开）、`lib/selfguard.js` 与 B 方案脚本 `scripts/self-apply.mjs`；开关打开时插件层在工具调用前拦指向受保护文件（硬闸／设置／身份／`package.json`／`cordis.patch.yml`／profile／`schedule.json`／入口·窗规·检测器／RSI 口径与清单自身，另以库根 `00-RSI-受保护文件清单.tsv` 为准）的写／改／命令调用，返回 `PROTECTED_WRITE`；受保护文件只能交 `00-自改提案/`（`proposal.json` 五项：target/reason/files/tests/rollback＋`change.patch`），由用户明确批准后跑 `node scripts/self-apply.mjs <提案目录> --approver <你的名字>`（回退加 `--revert`）；只执行检测脚本（不带写信号）放行。边界：只拦能看见参数的工具调用，间接路径靠提案脚本与哈希对账兜底。`xcj_init` 种子加 `00-自改提案/`；十九个工具不变；测试 322 过 / 0 败。
- 0.7.5：记忆检索步1（检索试验层）——新增 `lib/searchindex.js` 与 `scripts/build-index.mjs`；`xcj_lookup` 增可选参数 `mode=hybrid`（默认 `literal` 字面扫描不变；`hybrid`＝库根 `.xcj-index/search.sqlite` 的 FTS5 BM25＋`00-检索别名.tsv` 口语词扩展＋规范页轻加权；索引缺失/损坏/带 `roots` 时自动回退字面并在 `note` 说明）。配置项 `lookupMode`（`literal`｜`hybrid`，默认 `literal`；本机 profile 验收后可开 `hybrid`，不占面板五个开关）。旧副本 `90-底/历史`、评测卷 `00-评测-记忆检索-*` 与别名表不进索引。索引是本地缓存，可删可重建；工具仍 19 个、默认行为不变。二十题 Top5：字面 9/20 → hybrid 20/20；`node test.mjs` 337 过 / 0 败。
- 0.7.6：硬闸熔断与自改闸误报修复——每轮先联网／同轮补边两个硬闸在同一轮连续被拦到第 2 次时熔断：第 1 次仍拒绝，第 2 次仍拒绝并同时拉闸，本轮余下的工具调用直接放行；熔断记录进插件详情页面板「最近硬闸熔断」（内存只留最近 20 条），每轮状态在新用户消息时重置。自改闸不熔断放行：连续被拦只提示模型停止调工具、向用户报告并等批准走 `scripts/self-apply.mjs`，同时在面板留一行。畸形工具名（如 `acp tokens=`）不进每轮硬闸、不累计不熔断。自改闸对 shell 命令剥离 here-string／heredoc 正文，并只从真正的写／改目标里匹配受保护文件名：备注文字里提到 `README.md` 不再误拦，真实写入仍返回 `PROTECTED_WRITE`。工具仍 19 个；`node test.mjs` 353 过 / 0 败。
- 0.7.7：自改闸只认写入目标＋受保护文件哈希对账——非 shell 写/改工具只扫 `file_path`/`path` 等目标字段；`apply_patch` 只扫 `*** Update/Add/Delete File:`、`*** Move to:` 与 `+++ b/` 补丁头；shell 的 `Set-Content`/`Add-Content` 等只扫目标参数（遇到 `-Value`/`-InputObject` 即停，`-Encoding` 等跳过其值），正文提到受保护完整路径不再误拦，真写受保护文件仍返回 `PROTECTED_WRITE`。新增 `scripts/protected-hash.mjs`（`--init` 写 `00-RSI-受保护文件基线.tsv`；`--check` 报 changed/missing/new，退出 0/1/2；`--expected-baseline-hash` 可锚定基线本身）。工具仍 19 个；`node test.mjs` 361 过 / 0 败。
- 0.7.7.1（热修补丁，包版本仍 0.7.7）：哈希基线补齐运行期同一份内置保护名单——`lib/selfguard.js` 导出 `BUILTIN_PROTECTED_RELS`，`lib/index.js` 的 `collectProtectedPaths()` 与 `scripts/protected-hash.mjs` 共用，基线从 25 个补到 28 个（补上 `lib/selfguard.js`、`test.mjs`、`README.md`）。`schedule.json` 只哈希任务配置字段（`record` 排除运行态 `scheduledAt`＋`target`，0.7.7.3 起），不算宿主运行态（`record.scheduledAt`/`lastDelivery`/`deliveryHistory`/`involvedSessionIds`/`updatedAt`/`status`），定时窗跑完排期推进不误红，改 prompt/rrule/title/target 仍会红。自改闸把 `2>&1`/`1>&2`/`*>&1` 这类流合并剥掉再判写入信号，不再把跑测试时的 `node test.mjs 2>&1` 误拦成写 `test.mjs`；真实重定向/写入受保护文件仍拦。工具仍 19 个；`node test.mjs` 368 过 / 0 败。
- 0.7.8：记忆检索步2（时序关系）——新增可选库根 `00-关系-时序.tsv`（列：关系号、日期、源卡/条目、关系、目标、证据、谁判、状态；只做人工/提案登记，不批量改老卡，不动 `00-边表.tsv` 表头）；新增 `lib/temporal.js` 与 `scripts/temporal.mjs`（只读解析、方向判定、查询；缺表按 0 条处理，坏表 fail-closed）；三件旧事回放（撤旧 2B 改口、版权人改写、`methodGate` `worth=不做` 判停）都能查出当前有效结论与旧结论去处。不改 19 个工具签名与默认 `xcj_lookup` 行为；独立回归 `node test-temporal.mjs` 31 过 / 0 败；`node test.mjs` 369 过 / 0 败。
- 0.7.9（补接，随包版本 0.8.1）：记忆检索步3 自动沉淀（常驻）——`lib/deposit.js` 暴露为第二十个工具 `xcj_deposit`：`action=run` 收 1–5 条观察候选（`sentence` 判据一句、`source` 文件:行号、`falsifiable` 可判错反例、`failureCondition` 失效条件、`confidence` 0–1，可带 `kind`/`branch`/`note`），守住每批 ≤5 条、单次 ≤0.5 元、当日累计 ≤3 元，只写 `15-卡包/00-待验区/沉淀-YYYY-MM-DD-N.md` 草稿并追加 `00-沉淀试跑账.tsv`（列名沿用，兼容已有账）；`action=eval` 只读报天数／条数／费用。3 天试跑已于 2026-12-24 结束、2026-12-25 判决 13 条（11 卡＋2 弃），本版去掉试跑封顶、转常驻；不写正式卡包、不连边、不动人设卡与会话摘要，下一步仍走 `xcj_hand` → `xcj_take` 由控卡位判 放/改/弃。`lib/deposit.js`、`lib/index.js`、`lib/identity.js`、`test.mjs` 等同步更新；工具数 19→20。
- 0.7.10：前五重排（提示词层，平台大模型自己做）——插件详情页新增第六个开关 `rerankTop5`（默认关，显式开启）；不改 19 个工具、不加依赖、不另调模型服务。开关打开时提示词写明：先用 `xcj_lookup mode=hybrid limit=5` 取原查询前 5；原查询 0 条直接报 0 并停，不扩展词、不调模型重排；非空时只由平台大模型在这 5 条内重排，只改顺序、不增不减、不改原文或出处；超时/超预算/离线退回 hybrid 原序并注明「回退原序」；逐次记一行账（查询/原序/新序/条数/耗时/费用/回退）。C 组实测（20 题、固定前 5 集合只重排）：Top5 20/20、Top1 14/20、零命中 2/2、18 题里 16 题顺序变化。`node test.mjs` 372 过 / 0 败。
- 0.8.0：插件详情页新增「图书馆（只读）」区块——四个只读切换按钮（总览／卡片书架／笔记／日记）＋「刷新」（只读重读）；新增同源只读路由 `GET /dsh-xcj/library/overview`（非 GET 返回 405）与 `lib/library.js`，现场从库文件派生计数与列表：15-卡包 卡片张数／分组／书架区数／卡种分布，30-文科 与 31-理科 篇数及最近笔记，20-日记 篇数及最近日记，`00-借书账.tsv` 数据行条数，库根最近动过的 `.md`/`.tsv` 前 8 条。只读约束：不写、不改、不删，不碰 3D/图谱；19 个工具不变；`node test.mjs` 372 过 / 0 败，`node test-library.mjs` 20 过 / 0 败。
- 0.8.0 热修（e551edf）：LibraryPanel 列表容器由样式对象误作 React 元素类型改为 `div`，修平台更新后插件详情页面板按钮消失；新增 `test-client-panel.mjs` 6/6。
- 0.8.1：把 0.7.9 自动沉淀（`xcj_deposit`）从试跑原型接成第二十个工具（`f869c16`）；去掉每批/每日试跑封顶，转常驻；`test-deposit.mjs` 16 过 / 0 败。
- 0.8.2：兼容 DSH 0.4.0-rc.1——`engines.dsh` 与 `@deepseek-ai/dsh-tools` peer 范围放宽为 `^0.3.0-rc.1 || ^0.4.0-rc.1`（`295c3d4`）；对照 0.4.0 升级指南（0.3.0-rc.1→0.4.0-rc.1）核过所用宿主接口仍在；六套测试全绿，宿主重启后实测加载成功（plugin_manager 显示 0.8.2、enabled/installed true、无 error）。

## 一、三步装好

1. 把 `dsh-xcj` 目录放到任意位置（例如 `<插件目录>\dsh-xcj`）。
2. DSH 里打开 **Plugins > Add plugin**，选这个目录；或在会话里让支持工具调用的模型执行 `plugin_manager install_bundle target=<目录>`。
3. 重启 DSH（工具清单在进程启动时定）。新会话里说「体检」或「查一下 先立网」，看工具在不在。

没有 DSH 宿主时，这个插件跑不了——它不是独立 App。

### 从网络源装（0.7.2 起）

- 仓库根目录就是当前可安装的插件（0.7.6 起），直接装仓库根即可；`v0.7.1/` ~ `v0.8.0/`、`v0.8.2/` 是历史快照。
- **GitHub**（主仓库）：`git clone https://github.com/hhpositive9-star/Learning-and-creating-machine.git`，用 **Plugins > Add plugin** 选仓库根目录（或 `plugin_manager install_bundle target=<目录>`）。
- **Gitee**（镜像）：`git clone https://gitee.com/xcdncqcz/learning-and-creating-machine.git`，装法同上。
- **商店/命令行直装**：`dsh plugin add github:hhpositive9-star/Learning-and-creating-machine`（条目固定指仓库根，升版本不必改条目）。
- **npm**（发布后）：`dsh plugin --profile <profile> add dsh-xcj@0.8.2`；或在干净 profile 里用 DSH 的插件安装入口按包名 `dsh-xcj@0.8.2` 安装。装前以 npm registry 上实际版本为准，别把镜像里的 `0.0.0-stage` 占位当成正式包。
- 装完重启 DSH；新会话里说「体检」或「查一下 先立网」确认工具在线。

## 二、第一次用

```text
xcj_init root=D:\my-kit
```

先建自己的树：入口（定义＋二十工具表）、动作层六页正文、骨-类目表、边表、卡格式、流水线状态、卡种表、图书馆总纲/管理员/研究员/分区表、借书账、`00-自改提案/README.md`（0.7.4 起）、15-卡包、30-文科、31-理科、三本空账（样本/取用/产出）。然后往里塞自己的料。

之后不记命令，只说人话：

| 用户说 | 模型调 |
|---|---|
| 查一下库里有没有「先立网」 | `xcj_lookup` |
| 这条记进账 | `xcj_ledger` |
| 体检 | `xcj_doctor` |
| 这条能不能入库 | `xcj_hand` → 控卡位判「放/改/弃」→ `xcj_take` |
| 把这两张卡连起来 | `xcj_link` |
| 哪一层攒够该规整了 | `xcj_grow` |
| 跑一步流水线 | `xcj_run`（八步：立网→抓取→校验→融入→入库→长大→创造→维护→回立网） |

## 三、二十个工具

| 工具 | 器官 | 干什么 |
|---|---|---|
| `xcj_init` | 骨 | 给空目录立最小树：入口（定义＋二十工具表）＋动作层六页＋骨/边表/卡格式/状态＋卡种表＋图书馆总纲/管理员/研究员/分区表/借书账＋三本空账（样本/取用/产出） |
| `xcj_lookup` | 查 | 报「有没有、第几件、哪一行」+ 扫描统计；可选 `mode=hybrid` 走本地 FTS5 索引（BM25＋别名表＋规范页加权，缺失/损坏自动回退字面），默认 `literal` |
| `xcj_hand` | 递 | 把候选判据做成「候选卡」，带上入库双门证据（`dedup` 查重＋`practice` 实践）及可选 `creationLevel`／`increment`／`author`，不写盘 |
| `xcj_take` | 收 | 收控卡位的「放/改/弃」：放改先查 `author`（生成者）≠`judge`（判者），判者分离不过即拦；`intakeGate` 开时再查入库双门——齐→写卡+样本账+吸收台账；缺门/证据不全→只写 `15-卡包/00-待验区/`+`00-待验账.tsv`，不进正式卡包；重复且无增量→判 `duplicate:true` 不建新卡、不写账；弃→取用账 |
| `xcj_ledger` | 记 | 单独记账（样本账/取用账/产出账三本），只追加，写前留底 |
| `xcj_doctor` | 检 | 门类 00- 数（入口/骨/卡格式）／入口唯一／账指文件在不在／待验区件数与缺门原因／层级成长（待验区不计入正式层） |
| `xcj_link` | 连边 | 写边表一行：源｜目标｜为什么连｜哪次走过 |
| `xcj_borrow` | 借书 | 图书馆进料三档：借＝只留指针／抄＝摘句成笔记（带出处）／复印＝原文搬进库；都记 `00-借书账.tsv` |
| `xcj_patrol` | 巡查 | 管理员只读巡查：近 N 天动过却不在目录页/产出账/词表/账里的角落新件＋没挂目录页的目录 |
| `xcj_grow` | 长大 | 按卡种前缀认卡（00-/README/_ 不算），报哪一组攒够该规整（规模线默认 10，可调；零散/单组/该规整） |
| `xcj_run` | 循环 | 八步状态机，每步报「机器做什么／控卡位判什么／下一步」；入库查 `author`≠`judge`；创造闸查 `creationLevel`／`increment`、分「实验级」（`selfTested`＋`selfTests`）与「社会使用级」（`usedByOutsider`）分级放行，`intakeGate` 开时同样查入库双门 |
| `xcj_gate` | 闸 | 动手前七问逐项答，机器只查答没答（full/small/urgent）；`methodGate` 开时还要答方法块 `method`（分工／主矛盾／次要／障碍／盲点／值不值／预期与推演／路径 paths／权衡 tradeoff／退路；full 十项且 paths≥2），worth=不做 判停（ok:false、stop:true）；输出下一行加「方法：…」 |
| `xcj_move` | 成法 | 创造后半段（剥→验→移→连），查每格填没填；点子/候选/法 |
| `xcj_level` | 登记 | 五级登记（形→件→卡→节→枝），带 `kind`+`grid` 按卡种格表（规：单一 形卡/概念卡/法卡/判据卡；复合 书卡/章卡/场卡/事件卡/人物卡/……/世界卡；用途 样卡）判格3，报现在第几级、升下一级缺什么 |
| `xcj_up` | 往上走 | 落盘前问「能不能上移一层」＋标签三档（域内已用/桌面跨域/实地跨域/格式） |
| `xcj_two` | 判两问 | 判据（界内·人/界外·事）＋落笔（不写 X 写 Y）；缺判据标「未验证」 |
| `xcj_check4` | 查内外 | 只分本地/网络：本地=库内扫（同 xcj_lookup），网络默认多源并发搜公开页（Bing RSS／360 搜索／Hacker News／Stack Exchange／Crossref／GitHub，全部无 key；`XCJ_SEARCH_SOURCES` 只留某些源，`XCJ_SEARCH_URL` 换 Bing RSS 地址）；每源独立失败，全部失败才报网络失败；返回每源成败与去重后带 `source` 的命中；只报候选与统计，空不空归控卡位 |
| `xcj_orphan` | 孤卡清点 | 读边表比卡：没连任何一条边的卡列出来（只读） |
| `xcj_decay` | 过期降档 | 不传 file=只读扫候选（未核年份/被推翻/过期）；传 file+to+reason+grains+judge=控卡位判后写前留底、卡尾加一行、记 `00-降档账.tsv` 与 `00-矛盾账.tsv`（`grains` 必填＝留哪几粒／弃哪半，缺了抛错且零改动；`discard`/`conflict` 可选） |
| `xcj_deposit` | 沉淀 | 0.7.9 自动沉淀（常驻）：`action=run` 收 1–5 条观察候选（判据／出处／可判错／失效条件／置信度），每批 ≤5 条、单次 ≤0.5 元、当日 ≤3 元，只写 `15-卡包/00-待验区/沉淀-日期-N.md` 草稿＋`00-沉淀试跑账.tsv`；不写正式卡包、不连边；`action=eval` 只读试跑账（天数／条数／费用） |

卡种：卡有种类，格子不同（正本 `15-卡包\00-卡-是什么.md:110-132`）。书卡＝复合（装章卡，书→章→卡，0.3.30）。`xcj_hand`/`xcj_take` 用 `kind` 标卡种，`xcj_level` 用 `kind`+`grid` 按该种格表判格3（首格有字＋填够 3 格；样卡不升格），`xcj_orphan`/`xcj_grow` 按卡种前缀认卡（书/章/章节/场/人物/事件/世界规则/规则/语法/动作/对话/概念/判据卡/主线/骨架/主题/线索/地图/基本认知/人设卡/世界），`xcj_init` 种子带 `15-卡包/00-卡种表.md`、`00-骨-类目表.md`、`00-卡格式.md`、`00-流水线状态.tsv`。

### 记忆检索（0.7.5 起，`mode=hybrid`）

- 建索引（内容变了手动重建，可重复跑；幂等、原子替换）：`node scripts/build-index.mjs --root <库根>`；输出到 `<库根>/.xcj-index/search.sqlite`。
- 查：`xcj_lookup(mode="hybrid", terms=["…"])`。中文按「单字＋二元 bigram」入库、查询按 bigram 做 FTS5 BM25；Top 结果附 `file`／`line`／`text`／`count`；`scanned` 报索引文件数、目录数、耗时；索引行是缓存，事实源仍是原文行（读原文自行核对）。
- 别名表：`<库根>/00-检索别名.tsv`（TSV：`口语词<TAB>替代词1|替代词2`；`#` 注释、首行 `口语词<TAB>…` 表头跳过）。只扩查询，不改原文。
- 回退：索引不存在、SQLite/FTS5 不可用、索引读坏、版本不符，或请求带 `roots` 子目录限定时，自动回退字面扫描并在 `note` 说明；不报错中断。

## 四、判据（不替用户把关）

- 机器只判「有没有、齐不齐、在不在」，不判「好不好、要不要」。
- 每条判断都停在控卡位；控卡位可以是用户、智能体、其他用户或本地大模型。
- `xcj_run` 四道自动闸：校验缺出处/枝位/能判真假 → blocked；融入缺枝位 → blocked；入库没判过或 `author`/`judge` 缺/同名 → 不收；创造缺三条验收 → blocked（0.7.3 第 2 批起分级：`selfTested:true` 且 `selfTests` 的 runs/conditions/readings/failures 齐 → 实验级；`usedByOutsider:true` → 社会使用级；另查 `creationLevel`、`increment`，重复且无增量判 `duplicate`；0.7.2 开关 `intakeGate` 开时再加 `dedup`＋`practice` 两门）。
- 维护：`xcj_grow` 只报数不合卡（合卡归控卡位判断）；`xcj_orphan` 只读清点；`xcj_decay` 扫描候选，判后写卡尾＋降档账＋矛盾账（扬弃入账：留哪几粒／弃哪半必填，缺 grains 先验拒绝、零改动）。
- 红了先修，别边红边造。
- 用向（可选，0.7.0 起带插件层硬闸）：用之前也要学；「每个有工具调用的轮必须联网一次」（`xcj_check4` 网络 / `web_search` 等）和「这一轮用了 `xcj_*` 工具就在同轮用 `xcj_link` 补一条边」这两条，由插件详情页的「每轮先联网」「同轮补边」开关控制（默认关）。开关打开时同时改提示词并拦工具调用：没先联网时非联网工具调用被拒（`NET_FIRST`），用了卡还没补边时非 `xcj_link` 工具调用被拒（`LINK_FIRST`）。**边界**：插件层只拦工具调用；模型用了卡后直接文字收尾、不再调工具时不会触发拦截。本机制经控制面 `ctx.tools.guard` 实现，开关关＝不拦。0.7.2 的「入库双门」开关（`intakeGate`）不是每轮硬闸，它在 `xcj_take` 放/改与 `xcj_run` 创造闸时查 `dedup`（查重）＋`practice`（实践）；缺门只写待验区（默认关，本机开；关＝不拦）。「方法闸」开关（`methodGate`）同样不是每轮硬闸，它在 `xcj_gate` 过闸时要求 `method` 方法块（默认关，本机开；关＝旧行为；0.7.3 起舞 worth=不做 判停）。「自改闸」开关（`selfGate`，0.7.4）在工具调用层拦指向受保护文件的写／改／命令调用（`PROTECTED_WRITE`），受保护文件只能走 `00-自改提案/`＋用户批准后 `scripts/self-apply.mjs`；只执行检测脚本放行；开关默认关、本机开；关＝不拦。**边界**：只拦能看见参数的工具调用，脚本内部拼路径或间接调用由提案脚本与哈希对账兜底。0.7.10 的「前五重排」开关（`rerankTop5`，默认关）只是提示词层：hybrid 前5固定集合由平台大模型自己重排（只改顺序、不增不减；0 命中不调模型；超时/超预算/离线退回原序；逐次记一行账），不改 `xcj_lookup` 默认行为，也不属于插件层硬闸。

## 五、换机器用（环境变量，都不强求）

所有工具都收可选 `root`；不填时依次取 `XCJ_ROOT` 环境变量、插件配置 `root`、当前工作目录。下面这些都可以不设，用默认就行：

| 变量 | 默认 | 干什么 |
|---|---|---|
| `XCJ_ROOT` | 未设（再取插件配置 `root`，再取当前工作目录） | 工具的默认库根目录 |
| `XCJ_SEARCH_URL` | Bing RSS | `xcj_check4` 的网络搜索地址；写 `{q}` 作查询词占位，不写占位就把编码后的词拼末尾 |
| `XCJ_SEARCH_SOURCES` | `bing-rss,so360,hn,stackexchange,crossref,github` | `xcj_check4` 用哪些网络源（逗号分隔）；只留 `bing-rss` 可退回单源 |
| `XCJ_LOG` | 系统临时目录下 `dsh-xcj-load.log` | 插件加载日志（失败不影响主流程） |
| `XCJ_TEST_TMP` | 系统临时目录（不可写时退回当前目录/插件目录） | `node test.mjs` 的临时目录；`XCJ_TEST_KEEP=1` 保留现场不乱清 |
| （测试不读真库） | — | `node test.mjs` 自造小树，不依赖真实库；换机器不配路径也能跑 |

测试命令：`node test.mjs`（任意目录、任意系统都能跑；不需要 DSH 宿主）。

## 六、插件详情页的六个开关（0.5.5 起；0.7.0 起带插件层硬闸；0.7.2 起加入库双门与方法闸；0.7.4 起加自改闸；0.7.10 起加前五重排）

在 Plugins 里打开 dsh-xcj 的详情页，描述和工具行之间有六个开关：

| 开关 | 打开后（提示词＋硬闸） | 默认 |
|---|---|---|
| 每轮先联网 | 提示词：每个有工具调用的轮先调 `xcj_check4`（网络）或 `web_search` 一次；硬闸：这一轮没联网前，除联网工具外的工具调用被拒（`NET_FIRST`） | 关 |
| 同轮补边 | 提示词：这一轮用了 `xcj_*` 工具（`xcj_link` 自身不算）就在同轮用 `xcj_link` 补一条边；硬闸：用了卡后、补边前，除 `xcj_link` 外的工具调用被拒（`LINK_FIRST`） | 关 |
| 入库双门 | 提示词：`xcj_hand` 候选与 `xcj_take` 放/改 要带 `dedup`（查询词、库内/库外统计、与旧卡关系；零命中也要带统计）＋`practice`（真实任务谁/哪次/结果，或可复现实验 命令/脚本/读数；别的模型说好不算实践）；`xcj_take` 放/改缺门或证据不全只写 `15-卡包/00-待验区/` + `00-待验账.tsv`，`xcj_run` 创造闸同查两门；`xcj_doctor` 报待验件数与缺门原因。另：`xcj_take` 放/改查 `author`≠`judge`，重复且无增量不建新卡（0.7.3 第 2 批）。**不是每轮硬闸，不拦工具调用** | 关 |
| 方法闸 | 提示词：`xcj_gate` 过闸时还要答 `method` 方法块——`divide` 人机分工／`main` 主要矛盾／`secondary` 次要矛盾／`obstacles` 障碍清单／`blindspot` 盲点（可能被自己逻辑先排除的因素）／`worth` 值不值／`forecast` 预期与推演／`paths` 至少 2 条可选路径／`tradeoff` 权衡利弊／`rollback` 退路；`full` 十项全答，`small` 只要 `main`＋`worth`，`urgent` 只要 `worth`＋`rollback`；`worth` 须以「硬闯/拆小/绕开/不做」之一开头并写理由；`worth` 选「不做」时闸判停（`ok:false`、`stop:true`，补齐不放行）；机器只查答没答、`paths` 条数、选项合不合规，输出下一行「方法：…」。**不是每轮硬闸，不拦工具调用** | 关 |
| 自改闸 | 提示词：受保护文件（硬闸代码／设置面板／身份文件／`package.json`／`cordis.patch.yml`／本机 profile／`schedule.json`／窗口入口·窗规·检测器脚本／RSI 口径与清单自身，以库根 `00-RSI-受保护文件清单.tsv` 为准）不能直接写；交 `00-自改提案/` 的 patch＋理由＋测试输出＋回退方案，由用户明确批准后跑 `scripts/self-apply.mjs`。硬闸：工具调用前检查参数，指向受保护文件的写／改／命令调用返回 `PROTECTED_WRITE`；只执行检测脚本（不带写信号）放行；关＝不拦。边界：只拦看得见参数的工具调用 | 关 |
| 前五重排 | 提示词层（不是插件层硬闸）：`xcj_lookup mode=hybrid limit=5` 先取原查询前 5；原查询 0 条直接报 0 不调模型；非空时平台大模型只在这 5 条内重排（只改顺序、不增不减、不改原文或出处）；超时／超预算／离线退回 hybrid 原序并注明「回退原序」；逐次记一行账（查询／原序／新序／条数／耗时／费用／回退） | 关 |

- 前两个开关打开时既写提示词也真的拦（插件层 `ctx.tools.guard`，按会话的轮记状态：新一条用户消息重置；联网工具通过即记联网完成；`xcj_*` 用卡通过即记待补边；`xcj_link` 通过即清待补边）。**0.7.6 起熔断**：同一轮连续被拦到第 2 次，第 1 次与第 2 次都仍拒绝，第 2 次同时拉闸，本轮余下的工具调用直接放行；熔断事件带开关名、拦截次数、工具名、时间写进日志并显示在面板「最近硬闸熔断」（内存最近 20 条）。关着时不写也不拦。第三个开关在做 `xcj_take` 放/改 与 `xcj_run` 创造闸时查双门；第四个开关让 `xcj_gate` 多查 `method` 方法块（含 paths≥2、tradeoff、worth=不做判停）；这两个关＝不拦（旧行为）。第五个开关 `selfGate` 打开时在工具调用前先拦受保护文件写入（`PROTECTED_WRITE`），受保护文件只能走 `00-自改提案/`＋`scripts/self-apply.mjs`；关＝不拦。**自改闸不熔断放行**：连续被拦时只告诉模型停止调工具、向用户报告并等批准，同时记一条面板记录。
- **硬闸拦不到的地方**：模型用了卡后不调工具、直接文字收尾——插件层没有下一次工具调用可拦，别把硬闸当全量保险。
- 改了立刻生效（下一次工具调用起），配置写在当前 profile，重启后保留；换 profile 各自设置。
- 对应 `Config` 字段：`netEachTurn`、`linkEachTurn`、`intakeGate`、`methodGate`、`selfGate`、`rerankTop5`（`.volatile()` 布尔）、`lookupMode`（`literal`｜`hybrid`，默认 `literal`，不占面板开关）、`root`（可选字符串，默认空＝按上面顺序回落）。同源路由：`/dsh-xcj/settings/describe`（GET）、`/dsh-xcj/settings/mutate`（POST，body 如 `{"netEachTurn":true}`、`{"methodGate":true}`、`{"selfGate":true}` 或 `{"rerankTop5":true}`）。

## 七、定时任务（可选）

插件不要求设定时任务。用户或其他用户可自行在 DSH 里配置定时任务来调用本插件工具；不设定时任务时，手动调用同样可用。

## 八、兼容与许可

- DSH `^0.3.0-rc.1 || ^0.4.0-rc.1`（0.8.2 起兼容 0.4.0-rc.1）；Node >= 20。
- 许可：**MIT**（见 `LICENSE`，Copyright (c) 2026 想出的昵称全存在 · 哔哩哔哩 UID 2111268152）。

## 九、目录

```
dsh-xcj/
├─ package.json
├─ cordis.patch.yml
├─ LICENSE
├─ icon.svg
├─ locale/{en,zh}.json
├─ lib/{index,init,scan,card,ledger,doctor,run,grow,gate,move,level,up,two,net,maint,kinds,borrow,patrol,settings,guard,selfguard,identity,client,intake,method,creation,searchindex}.js
├─ scripts/{self-apply,build-index}.mjs
├─ test.mjs
└─ README.md
```

## 十、新手安装包与最小示例库（0.7.1 起）

发布目录里的 `dsh-xcj-<版本>-新手包.zip`（如 `dsh-xcj-0.7.5-新手包.zip`）解压后有三样：

- `dsh-xcj/`：插件源（把整个目录用 Plugins > Add plugin 装进来，或 `plugin_manager install_bundle target=<目录>`）。
- `示例库-最小/`：`xcj_init` 生成的最小树，可以直接用：每句带 `root=<示例库-最小 的绝对路径>`，或设环境变量 `XCJ_ROOT`。
- `新手三步.md`：装、设库、第一句怎么问。

## 十一、作者身份与校验（0.7.1 起）

作者身份信息（原版作者；其他用户可据此核验插件副本是否被改过）：

| 项 | 值 |
|---|---|
| B站名 | 想出的昵称全存在 |
| 数字码（UID） | 2111268152 |
| 主页 | https://space.bilibili.com/2111268152 |
| 身份戳 | `XCJ-AUTHOR-2026-12-17 · 想出的昵称全存在 · 哔哩哔哩 UID 2111268152` |
| 水印 | `© 2026 想出的昵称全存在 · B站 UID 2111268152 · dsh-xcj v<版本号>` |
| 整份身份哈希 | 身份记录字段（schema/plugin/version/date/author/stamp/watermark/tools）按固定顺序组成 canonical JSON 后的 SHA-256（64 位十六进制） |
| 工具哈希 | 每个工具对应实现模块文件的 SHA-256（20 个工具：`tools[]` 每项含 `name`、`module`、`sha256`）；同一模块供多个工具时哈希相同（如 `card.js` 供 `xcj_hand`/`xcj_take`/`xcj_link`） |

- 面板（Plugins 里打开 dsh-xcj 详情页）在开关下面显示「作者身份验证」卡片：B站名（可点主页）、数字码、身份戳、水印和整份身份 SHA-256；下面折叠区「工具哈希」列出 20 个工具名、模块路径和各自 SHA-256。
- 同源路由：`GET /dsh-xcj/identity` 返回整份身份 JSON；`GET /dsh-xcj/settings/describe` 的 `value.identity` 也带同一份。`lib/identity.js` 是对外唯一的身份来源，`package.json` 的 `author` / `homepage` 与它一致。
- 校验方法：取 `/dsh-xcj/identity` 的返回去掉 `hash` 字段，或直接跑：

```powershell
cd <插件目录>\dsh-xcj
node -e "import('./lib/identity.js').then(m=>{const i=m.buildIdentity(JSON.parse(require('fs').readFileSync('package.json','utf8')).version); console.log(i.hash.value); console.log(m.verifyIdentity(i));})"
```

输出应与面板上的整份身份 SHA-256 完全一致（64 位小写十六进制）。改任意字段（名字、UID、版本、水印、身份戳、任意工具哈希）都会让旧哈希对不上。可用 `node test.mjs` 一键复核：它会逐个重算 20 个工具模块文件的 SHA-256，与身份记录里的 `tools[]` 比对。

### 二十个工具对应的模块文件哈希（0.8.1 补接 0.7.9）

| 工具 | 模块 | SHA-256（文件内容） |
|---|---|---|
| xcj_init | `lib/init.js` | `04e90876b64568e94e03df402c804f5c42598461b10ee66f17923fd4273864fa` |
| xcj_lookup | `lib/scan.js` | `ef3b9f33aabda1d2de07d224c7567c7031bb06c937d5c00eec20d018b162c6ae` |
| xcj_hand | `lib/card.js` | `767f8caeea17f8a9b26753e69feef34fe1581789c5938939c531905d3f5b73a9` |
| xcj_take | `lib/card.js` | `767f8caeea17f8a9b26753e69feef34fe1581789c5938939c531905d3f5b73a9` |
| xcj_ledger | `lib/ledger.js` | `0fdebe2959e7c436570e4e96dd1215400ee58b2fadba0401cf13beed76ad9847` |
| xcj_doctor | `lib/doctor.js` | `791b4f60e7b30e9de5b3a16f7287303bd27fcaf86bf6b8b5ebdd3c68d4842807` |
| xcj_link | `lib/card.js` | `767f8caeea17f8a9b26753e69feef34fe1581789c5938939c531905d3f5b73a9` |
| xcj_borrow | `lib/borrow.js` | `f71e27f3c6a116ee8964b90f0926290320fdba6128f81696df4b441d786802eb` |
| xcj_patrol | `lib/patrol.js` | `7815f32a2d3848bbcda052a773d62a74984b7e144469294048a6731ef5871801` |
| xcj_grow | `lib/grow.js` | `2d6e58e03af3b316f10694b56cb442681267081d0a090840c5842e4cc9841c6a` |
| xcj_gate | `lib/gate.js` | `1df8b1aa1c5517770af3a62b08dbd5085c02400c2754dfe21326370876350f0b` |
| xcj_run | `lib/run.js` | `e670c58fe83f9a83aa8ce39d8ba201415b236121406f1025eca937c0f110eedd` |
| xcj_move | `lib/move.js` | `81a8c4023a0a1b7f4e154d93b261a6f91a6ddd10a5e28b047d9e6df0d218917a` |
| xcj_level | `lib/level.js` | `9e356d903e58b05e8053ddcda322be6366d17022875cad65844892f60e9631c2` |
| xcj_up | `lib/up.js` | `fe5edf87ed0ec83fa60059ff79ce00008b16bef85cb1d610768f26e2ba812cd4` |
| xcj_two | `lib/two.js` | `eb9f03db8cfb396c769259ec19c247fdad0c1c80fc5061193dc4e9fefea4c504` |
| xcj_check4 | `lib/net.js` | `d8fd0818d8c74d2acc183ca50bc40fbfec7b459d1b7b437b617e10ee6fccdc8b` |
| xcj_orphan | `lib/maint.js` | `1215c862d0c214c5d78d1c841e683cae079b7ae29121f9883f3a8e1745e9ebe9` |
| xcj_decay | `lib/maint.js` | `1215c862d0c214c5d78d1c841e683cae079b7ae29121f9883f3a8e1745e9ebe9` |
| xcj_deposit | `lib/deposit.js` | `1b00e5af4c38579cacbbde110bd9474eb8a3cc55c6e0975693c31cbe79c492e6` |

