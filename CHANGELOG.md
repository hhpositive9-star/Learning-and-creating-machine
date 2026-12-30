# 学创机（XCJ · dsh-xcj）版本变化

> 给第一次进来的人看：每个版本做了什么、加了什么功能。
> 仓库根目录就是当前可安装插件（2026-12-21 起）；`v0.7.1/` ~ `v0.8.4/` 与 `v0.8.6/` 是历史代码快照（0.8.5 只改文档，无单独快照），详细发布说明在 `发布说明/`。商店条目固定指向仓库根，以后升版本不用改条目。

## 0.8.6（2026-12-30）· 巡馆孤件分层 + 硬闸口径纠偏（无新工具）

- **巡馆孤件分层**：`xcj_patrol` 报「真无主角落新件」；三类归口不报——已入日索引的自动卡/自省卡、日索引页、`00-自改提案/<提案>/` 下带 `proposal.json` 或 `manifest.json` 的档案文件。返回增加 `exemptCount`/`exemptIndexedCards`/`exemptProposalArchives`/`exemptIndexPages`；`test.mjs` 新增 4 条回归。
- **硬闸口径纠偏**：`xcj_check4` 同时是联网工具与 `xcj_*`；原逻辑把「联网前置」误当「用了卡」并挂 `pendingLink`，逼出凑数边。`lib/guard.js` 改为 `isCardTool(name) && !isNetTool(name)` 才挂补边；`xcj_check4` 只算联网、不挂补边。新增 3 条回归。
- **验证**：发布仓七套测试全绿；`test.mjs` 404 过 / 0 败。文档同步：技术参考显示 0.8.6 身份哈希 `c3146cc6bea30419f31e856669154e21f5d994d2641606c616d03920b5d0ee6d`；新增 `发布说明/发布说明-0.8.6.md` 与 `v0.8.6/` 快照。
- **工具/库格式**：21 个工具，无新增、无删除；库数据格式不变。

## 0.8.5（2026-12-30）· 发布口径收口（无新工具）

- 对外说明整理：`使用说明-技术参考.md` 的安装说明列出 GitHub、Gitee 与 DSH 插件商店（Gitee 供国内下载更方便）；npm 示例更新为 `dsh-xcj@0.8.5`；历史快照范围标注为 `v0.7.1/` ~ `v0.8.4/`；0.8.4 回归计数校正为 397 过 / 0 败。
- 包版本 0.8.4 → 0.8.5；21 个工具、模块文件、库格式与各工具模块哈希不变；整份身份哈希随版本号更新为 `8fa22e4b45cea6e27d3b320331539c57b05a84af4b78cc14739f44d7771e9f02`。
- 不新建 `v0.8.5/` 快照，仓库根即当前可安装版本。七套回归：`test.mjs` 397/0、`test-library.mjs` 49/0、`test-client-panel.mjs` 7/7、`test-deposit.mjs` 16/0、`test-temporal.mjs` 31/0、`test-totalroot.mjs` PASS 5 checks、`test-semantic.mjs` 7/0。

## 0.8.4（2026-12-30）· 取用留痕 xcj_use + 图书馆逐层钻取 + 多根检索 + 科普简介重写
- 0.8.4：新增第 21 个工具 `xcj_use`（取用留痕：谁取／取哪件／用在哪／结果；写 `00-造-台账-取用.tsv`，自动补日期，只追加、不改旧行、写前留底）；`xcj_lookup` 尾注取用统计；`xcj_doctor` 增加只读取用账统计；多根检索默认覆盖总馆三根；`xcj_init` 种子与 `identity` 同步。七套测试全绿（397/0、49/0、7/7、16/0、31/0、5 checks、7/0）。
- 0.8.3：图书馆只读面板逐层钻取（总览→书→层→卡／笔记原文），非 GET 返回 405；客户端源文件同步。
- 0.8.2.1：增量读法热修（`increment` 与 `dedup.increment` 等价、`xcj_hand` 可带 `author`）；0.8.2：兼容 DSH 0.4.0-rc.1 系列宿主接口。
- 整理补丁：`scripts/self-apply.mjs` 支持 git C 风格引号中文路径解码（修 `manifest`／`backup`／`--revert`）；去掉根 `package.json` 多余的 `repository.directory`；文档与测试同步。
- 对外说明重写：`README.md` 改成通俗的「功能／解决什么问题／适合谁」；新增 `项目简介.md`（「你攒下的，不会白攒」与刷子比喻）；原技术长文移到 `使用说明-技术参考.md`。历史 5 份发布说明的 13 处本机路径已改为通用占位，新增 0.8.4 发布说明与 `v0.8.4/` 快照，版本号统一为 0.8.4。

## 0.8.2（2026-12-28）· 兼容 DSH 0.4.0-rc.1 + 自动沉淀入包（含 0.8.1）
- 0.8.2：兼容 DSH 0.4.0-rc.1——`engines.dsh` 与 `@deepseek-ai/dsh-tools` peer 范围放宽为 `^0.3.0-rc.1 || ^0.4.0-rc.1`（`295c3d4`）；对照 0.4.0 升级指南核过所用宿主接口仍在；六套测试全绿；重启加载实测 version 0.8.2、enabled/installed true、无 error。
- 0.8.1：把 0.7.9 自动沉淀（`xcj_deposit`）从试跑原型接成第二十个工具（`f869c16`），去掉试跑封顶转常驻；3 天试跑 12-22～12-24，12-25 判决 13 条（11 卡＋2 弃）；`test-deposit.mjs` 16/0，`test.mjs` 372/0。
- 同包带入 0.8.0 图书馆只读面板与 0.8.0 热修（e551edf ListBox→div）、0.7.10 提示词层 rerankTop5（默认关）。
- 新增 `v0.8.2/` 快照（52 文件）与 0.8.2 发布包；README/package 同版 0.8.2。

## 0.8.0（2026-12-25）· 图书馆只读面板 v1 + ListBox 热修
- 新增 `lib/library.js`、同源只读路由 `GET /dsh-xcj/library/overview`（非 GET 返回 405）、插件详情页「图书馆（只读）」区块：总览／卡片书架／笔记／日记四个只读切换按钮＋刷新；现场从库文件派生卡片张数/分组/卡种、文科/理科篇数、日记篇数、借书账条数、最近改动；只读，不写不改不删，不碰 3D/图谱；19 个工具不变。
- 0.8.0 热修（`e551edf`）：LibraryPanel 列表容器把样式对象误当 React 元素类型（`h(listBox, …)`）导致平台更新后详情页面板整块消失；改用 `div` 容器并新增 `test-client-panel.mjs`（6/6）。
- 同包带入 0.7.10 提示词层「前五重排」第六开关 `rerankTop5`（默认关；hybrid 前 5 固定集合只由平台大模型重排、只改顺序、0 命中不调模型、超时/超预算/离线退回原序并逐次记账；不改 19 个工具、不加依赖、不另调模型服务）。0.7.9 自动沉淀原型不在运行链路（由日记窗试跑，冻结）。
- 验证：`node test.mjs` 372 过 / 0 败；`test-client-panel.mjs` 6/6；`test-deposit.mjs` 16/0；`test-semantic.mjs` 7/0；`test-library.mjs` 20/0；`test-temporal.mjs` 31/0。
- 新增 `v0.8.0/` 快照与 `发布说明/发布说明-0.8.0.md`；19 工具模块哈希未变。

## 0.7.8（2026-12-22）· 记忆检索步2：时序关系表
- 新增可选库根 `00-关系-时序.tsv`（关系号／日期／源卡/条目／关系／目标／证据／谁判／状态）：只做人工或提案登记，不批量改老卡，不动 `00-边表.tsv` 表头。
- 新增 `lib/temporal.js` 与 `scripts/temporal.mjs`（只读解析、方向判定、查询；缺表按 0 条处理，坏表 fail-closed）。三件旧事回放（撤旧 2B 改口、版权人改写、`methodGate` `worth=不做` 判停）都能查出当前有效结论与旧结论去处；`node test-temporal.mjs` 31 过 / 0 败，`node test.mjs` 369 过 / 0 败。
- 版本号升 0.7.8：`package.json`（插件仓 `repository.directory` 为 `v0.7.8`）；新增 `v0.7.8/` 快照；README 补 0.7.8 条目、安装示例与哈希表标题更新；身份哈希随版本号重算为 `22effe38c8d56b6c1ac36ae9e7cb6bf487fd333744aee502672903083b854ca6`。
- 应用 0.7.8 自改提案（`00-自改提案/0.7.8-closure-readme-version-20261222`）。
- 基线重登 28 个，sha256 `d4d2ce7927242ef06b3233faadf8a7b1928b0fdb055381332f6ab94a576c0a50`；`--check` 一致 28 / 0 差异。

## 0.7.7.3（2026-12-21）· schedule 稳定口径热修
- `scripts/protected-hash.mjs` 的 `stableScheduleBuffer` 从 record 排除运行态 `scheduledAt`，投影标记升 `schedule-stable-v2`；定时窗运行后 schedule.json 排期推进不再误报 CHANGED，改 prompt/rrule/title/target 仍红。
- 回归更新：`record.scheduledAt` 推进不误红；`node test.mjs` 369 过 / 0 败；热修包内版本号仍 0.7.7。

## 0.7.7.2（2026-12-21）· 基线入保护清单 + 跳过自身对账 + 插件仓目录字段
- `00-RSI-受保护文件清单.tsv` 增加基线文件 `00-RSI-受保护文件基线.tsv`（受保护文件哈希基线自身；防止智能体自改基线掩盖受保护文件改动）。
- `scripts/protected-hash.mjs` 对账时跳过基线自身（不能哈希自己；基线完整性靠 `--expected-baseline-hash` 外层锚或仓库历史验证），并新增回归测试：清单里写有基线时 `--init`/`--check` 均正常、`new 0`。
- 插件仓 `package.json` 的 `repository.directory` 从 `v0.7.6` 改正为 `v0.7.7`；根目录安装包仍不带 `directory`。
- 本机基线重建为 28 个，sha256 `1e87f6404f64a7d168de011e58287c7cdd115308c2c4c3b8f7d37cf79147de18`；`--check` 一致 28 / 0 差异。测试 **369 过 / 0 败**；包内版本号仍 0.7.7（热修不改 package 版本）。
- 提案：`00-自改提案/0.7.7.2-baseline-list-pkgdir-20261221` 与 `0.7.7.2-baseline-to-rsi-list-20261221`。
- 已知边界：`schedule.json` 的 `record.scheduledAt` 是运行态字段，会随后续排期推进；若在定时任务跑过之后对账，仍可能报 CHANGED（待下一版从稳定口径排除）。

## 0.7.7.1（2026-12-21）· 自改闸热修：流合并 + 内置保护 + 基线稳定口径
- 修 shell 流合并误拦：`lib/selfguard.js` 的 `shellWriteTargetText` 与 `evaluateSelfGate` 先从 shell 文本剥掉 `2>&1`/`1>&2` 等流合并符再提取写目标；`node test.mjs 2>&1` 不再被当成写 test.mjs，真重定向/真写受保护文件仍拦。
- 内置受保护名单并进哈希对账：`lib/selfguard.js` 导出 `BUILTIN_PROTECTED_RELS`（package.json、cordis.patch.yml、test.mjs、README.md、lib/guard.js、lib/selfguard.js、lib/settings.js、lib/index.js、lib/client.js、lib/identity.js），运行期自改闸与 `scripts/protected-hash.mjs` 共用一份；对账自动并入内置 10 项 + 库 `00-RSI-受保护文件清单.tsv`（去重后本机 28 个），不需要改受保护清单。
- `schedule.json` 改用稳定字段口径：只哈希 `record` 全字段 + `target`（键排序规范化），忽略宿主更新时变的 `lastDelivery`/`deliveryHistory`/`involvedSessionIds`/`updatedAt`/`status`；基线表加口径列（full / stable:record,target），改 prompt/record 仍报 CHANGED。
- 本机基线重建为 28 个，sha256 `d52e7cb2e3f52bef814d803c31fc6dac819cf52424cf2a422a38d1e83f0c5f54`；`--check` 一致 28 / 0 差异。
- 应用自改提案 `00-自改提案/0.7.7.1-selfgate-hash-fix-20261221`。变更文件：`lib/selfguard.js`、`lib/index.js`、`scripts/protected-hash.mjs`、`test.mjs`、`README.md`。
- 工具仍 19 个，面板 5 个开关不变；测试 **368 过 / 0 败**；19 工具模块哈希与身份哈希未变；包内版本号仍 0.7.7（热修不改 package.json 版本，zip 文件名用 0.7.7.1）。

## 0.7.7（2026-12-21）· 自改闸只认写入目标 + 受保护文件哈希对账
- 自改闸收窄为只看本次调用要写的目标：`write`/`edit` 只看 `file_path`/`path` 等目标字段；`apply_patch` 只看 `*** Update/Add/Delete File:`、`*** Move to:`、`+++ b/` 补丁头；shell 的 `Set-Content`/`Add-Content`/`Out-File` 只看 `-Path`/`-LiteralPath` 或位置目标（遇 `-Value`/`-InputObject` 停，`-Encoding` 跳过其值）；`git apply` 只看 `+++` 补丁头与补丁参数。
- 正文／备注／`-Value` 里提到受保护完整路径不再误拦；`git apply --check ...; node test.mjs` 不再被当写 test.mjs。取不到目标字段且有写信号时退回全文保守扫描；真写受保护文件仍返回 `PROTECTED_WRITE`。
- 新增 `scripts/protected-hash.mjs`：`--init [--force]` 读 `00-RSI-受保护文件清单.tsv` 写 `00-RSI-受保护文件基线.tsv`（路径/sha256/字节/登记时间，写前留 .bak）；`--check` 对账报 CHANGED/MISSING/NEW/STALE 与统计，退出 0/1/2，`--expected-baseline-hash` 可锚定基线本身。
- 本机已建基线：25 个受保护文件，基线 sha256 `3a4ba03aa2736ea2cda17499ded68cbb329446dc6d4f0dba8c4ff1044173e8e2`；`--check` 一致。
- 应用自改提案 `00-自改提案/0.7.7-selfgate-target-hash-20261221`。变更文件：`lib/selfguard.js`、`scripts/protected-hash.mjs`（新增）、`test.mjs`、`package.json`、`README.md`。
- 工具仍 19 个，面板 5 个开关不变；测试 **361 过 / 0 败**。

## 0.7.6（2026-12-21）· 硬闸熔断与自改闸误报修复
- 2026-12-21 仓库结构调整：当前可安装插件（package.json／lib／scripts／locale／test.mjs 等）提升到仓库根目录；旧快照保留为历史存档；从 GitHub/Gitee 直接装仓库根或在插件商店装即可。
- 每轮先联网／同轮补边两个硬闸：同一轮连续被拦到第 2 次时熔断——第 1 次仍拒绝，第 2 次仍拒绝并同时拉闸，本轮余下的工具调用直接放行；熔断记录进插件详情页面板「最近硬闸熔断」（内存最近 20 条），新用户消息重置。
- 自改闸不熔断放行：连续被拦只提示模型停止调工具、向用户报告并等批准走 `scripts/self-apply.mjs`，同时在面板留一行。
- 畸形工具名（如 `acp tokens=`）不进每轮硬闸、不累计、不熔断。
- 自改闸 shell 检查剥离 here-string／heredoc 正文，只从真正的写／改目标里匹配受保护文件名：备注里提到受保护文件名不再误拦，真实写入仍返回 `PROTECTED_WRITE`。
- 测试 **353 过 / 0 败**；19 个工具不变；面板开关仍 5 个。

## 0.7.5（2026-12-20）· 记忆检索步 1（检索试验层）
- 新增 `lib/searchindex.js`、`scripts/build-index.mjs`，库根 `.xcj-index/search.sqlite` 本地索引（FTS5 BM25）。
- `xcj_lookup` 新增可选参数 `mode=hybrid`：字面 + 别名扩展（`00-检索别名.tsv`）+ 规范页轻加权；索引缺失/损坏/带 `roots` 时自动回退字面。
- 新增配置项 `lookupMode`（`literal`｜`hybrid`，默认 `literal`）。
- 旧副本 `90-底/历史`、评测卷 `00-评测-记忆检索-*` 不进索引；索引可删可重建。
- 二十题 Top5：字面 9/20 → hybrid 20/20；测试 **339 过 / 0 败**；19 个工具不变。
- 2026-12-20 21:43 热修补丁：DSH 0.3.0-rc.4 自带的 schemastery 3.20.1 没有 `z.enum`，`lookupMode` 从 `z.enum(["literal","hybrid"])` 改为 `z.union([z.const("literal"), z.const("hybrid")])`；新增两条 Config 回归用例；重启后插件恢复加载，`xcj_doctor` 绿、`xcj_lookup mode=hybrid` 可用。

## 0.7.4（2026-12-20）· RSI 自改闸（0.7.1b）
- 新增第五个开关 `selfGate`（默认关）、`lib/selfguard.js`、`scripts/self-apply.mjs`。
- 开关开启时，插件层在工具调用前拦截指向受保护文件（硬闸、设置、身份、`package.json`、profile、`schedule.json`、入口/窗规/检测器、RSI 口径与清单自身）的写/改/命令，返回 `PROTECTED_WRITE`。
- 受保护文件只能通过 `00-自改提案/` 提交（`proposal.json` 五项 + `change.patch`），由用户批准后运行 `node scripts/self-apply.mjs <提案目录> --approver <名字>`；支持 `--revert` 回退。
- `xcj_init` 种子加 `00-自改提案/`；测试 **322 过 / 0 败**；19 个工具不变；面板开关共 5 个。

## 0.7.3（2026-12-20）· 方法论闸收紧 + 分级创造 + 扬弃入账
- 方法闸：`method` 加 `paths`（`full` 至少 2 条路径）与 `tradeoff`；`worth` 选「不做」时真正判停（`ok:false`、`stop:true`、`verdict:"停"`）。
- 分级放行与双级创造：创造闸分「实验级」（`selfTested` + `selfTests` 四项证据）与「社会使用级」（`usedByOutsider`）；`creationLevel` / `increment` 必填；重复且无增量不建新卡；人类级要外部查重统计。
- 判者分离：`xcj_take` 放/改与 `xcj_run` 入库/创造查 `author`≠`judge`。
- 扬弃入账：`xcj_decay` 传 `file` 降档时 `grains` 必填，缺了抛错且卡与账零改动；记 `00-降档账.tsv` 与 `00-矛盾账.tsv`。
- 测试 **300 过 / 0 败**；19 个工具不变；面板开关 4 个。

## 0.7.2（2026-12-20）· RSI 入库双门 + 方法论闸
- 对外发布元数据：`repository` / `keywords` / `peerDependencies` 范围。（README 提到 `screenshots.json` 截图清单，但 0.7.2 快照未带该文件，记为遗留。）
- 入库双门（`intakeGate` 开关，默认关）：`xcj_hand` 带查重（库内/库外统计、与旧卡关系）＋实践证据；`xcj_take` 放/改缺门时只进 `15-卡包/00-待验区/` 并记待验账；`xcj_run` 创造闸同查两门；`xcj_doctor` 报待验件数。
- 方法论闸（`methodGate` 开关，默认关）：`xcj_gate` / `xcj_run` 的方法块 `method`——分工／主矛盾／次要矛盾／障碍／盲点／值不值／预期／退路。
- 面板开关 4 个；测试 **248 过 / 0 败**；19 个工具不变。

## 0.7.1（2026-12-17）· 作者身份验证与去本地路径
- 插件详情页面板加「作者身份验证」区块：B站名、UID、身份戳、水印、整份身份记录 SHA-256、19 个工具各自实现模块 SHA-256。
- 新增同源路由 `/dsh-xcj/identity`；`/dsh-xcj/settings/describe` 带 `identity` 字段。
- 清掉源码与文档里的本地绝对路径：默认库根改由插件配置 `root` / `XCJ_ROOT` 提供；补英文副名 Learning and Creating machine。
- 测试 **182 过 / 0 败**。

## 0.7.0（2026-12-17）· 硬闸落地、多源查内外、MIT 与新手包
- 面板两个开关（每轮先联网 / 同轮补边）从「只改提示词」升级为「提示词＋插件层硬闸」：开关打开时在工具调用层真的拦（`NET_FIRST` / `LINK_FIRST`）。
- `xcj_check4` 网络从单源 Bing RSS 扩成多源并发。
- 许可定为 MIT；新增新手安装包与最小示例库。

## 0.6.0（2026-12-17）· 正名「学创机 XCJ」
- 包名 `dsh-kn` → `dsh-xcj`；19 个工具 `kn_*` → `xcj_*`；配置 id、同源路由、环境变量 `KN_*` → `XCJ_*` 统一改前缀。
- 不改功能与库里的数据格式；旧名 `dsh-kn` 只留作历史。

---

## 发布节奏与包

- `0.7.2` ~ `0.7.6` 的主包与新手包放在仓库外本地发布目录；0.7.0 / 0.7.1 旧包与旧说明保留原样、不再对外。
- npm 尚未发布；GitHub 与 Gitee 已同步至 0.7.6，何时发布 npm 由作者按自己的节奏定。
- 版本测试数各自独立（0.7.1 182/0 → 0.7.2 248/0 → 0.7.3 300/0 → 0.7.4 322/0 → 0.7.5 337/0 → 0.7.6 353/0）。
