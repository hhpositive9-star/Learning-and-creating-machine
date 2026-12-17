# 学创机（XCJ · dsh-xcj）

> 一句话：DSH 插件，把「学习与创造机」的流水线装成十九个工具。机器只做事实动作；判断归「控卡位」——用户、智能体，或别人本地的大模型。
>
> 使用前请先读：[使用风险与安全使用声明](DISCLAIMER.md)。

## 〇、名字与历史说明

- 本项目从 **2026 年 11 月初**开始，在记忆库里慢慢演变完善；**插件代码记录从 2026-12-11 从体系里剥离出来**那天起（之前都在脚本和窗口里）。
- 0.6.0 改名：包名 `dsh-kn` → `dsh-xcj`；19 个工具 `kn_*` → `xcj_*`；配置条 id `kn` → `xcj`；同源路由 `/dsh-kn/settings/*` → `/dsh-xcj/settings/*`；环境变量 `KN_*` → `XCJ_*`。改名不改功能、不改库里的数据格式；旧日记、旧交接条、旧账行、旧软著材料保留旧名作历史。
- 0.7.0：面板两个开关从「只改提示词」升级为「提示词＋插件层硬闸」（开关打开时真的拦工具调用）；`xcj_check4` 网络从单源 Bing RSS 扩成多源并发；许可定为 MIT；新增新手安装包与最小示例库。
- 0.7.1：插件详情页面板加「作者身份验证」区块——B站名「想出的昵称全存在」、数字码 UID「2111268152」、身份戳、水印、整份身份记录 SHA-256，以及 19 个工具各自的实现模块 SHA-256（只公开 B站名与数字码，不含真实姓名）；新增同源路由 `/dsh-xcj/identity`，`/dsh-xcj/settings/describe` 也带 `identity` 字段。同时清掉源码与文档里的本机绝对路径：默认库根改由插件配置 `root` / `XCJ_ROOT` 提供（源码不写死本机路径）。

## 一、三步装好

1. 把 `dsh-xcj` 目录放到本机任意位置（例如 `<插件目录>\dsh-xcj`）。
2. DSH 里打开 **Plugins > Add plugin**，选这个目录；或在会话里让支持工具调用的模型执行 `plugin_manager install_bundle target=<目录>`。
3. 重启 DSH（工具清单在进程启动时定）。新会话里说「体检」或「查一下 先立网」，看工具在不在。

没有 DSH 宿主时，这个插件跑不了——它不是独立 App。

## 二、第一次用

```text
xcj_init root=D:\my-kit
```

先建自己的树：入口（定义＋十九工具表）、动作层六页正文、骨-类目表、边表、卡格式、流水线状态、卡种表、图书馆总纲/管理员/研究员/分区表、借书账、15-卡包、30-文科、31-理科、三本空账（样本/取用/产出）。然后往里塞自己的料。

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

## 三、十九个工具

| 工具 | 器官 | 干什么 |
|---|---|---|
| `xcj_init` | 骨 | 给空目录立最小树：入口（定义＋十九工具表）＋动作层六页＋骨/边表/卡格式/状态＋卡种表＋图书馆总纲/管理员/研究员/分区表/借书账＋三本空账（样本/取用/产出） |
| `xcj_lookup` | 查 | 报「有没有、第几件、哪一行」+ 扫描统计 |
| `xcj_hand` | 递 | 把候选判据做成「候选卡」，不写盘 |
| `xcj_take` | 收 | 收控卡位的「放/改/弃」：放改→写卡+样本账+吸收台账；弃→取用账 |
| `xcj_ledger` | 记 | 单独记账（样本账/取用账/产出账三本），只追加，写前留底 |
| `xcj_doctor` | 检 | 门类 00- 数（入口/骨/卡格式）／入口唯一／账指文件在不在／层级成长 |
| `xcj_link` | 连边 | 写边表一行：源｜目标｜为什么连｜哪次走过 |
| `xcj_borrow` | 借书 | 图书馆进料三档：借＝只留指针／抄＝摘句成笔记（带出处）／复印＝原文搬进库；都记 `00-借书账.tsv` |
| `xcj_patrol` | 巡查 | 管理员只读巡查：近 N 天动过却不在目录页/产出账/词表/账里的角落新件＋没挂目录页的目录 |
| `xcj_grow` | 长大 | 按卡种前缀认卡（00-/README/_ 不算），报哪一组攒够该规整（规模线默认 10，可调；零散/单组/该规整） |
| `xcj_run` | 循环 | 八步状态机，每步报「机器做什么／控卡位判什么／下一步」 |
| `xcj_gate` | 闸 | 动手前七问逐项答，机器只查答没答（full/small/urgent） |
| `xcj_move` | 成法 | 创造后半段（剥→验→移→连），查每格填没填；点子/候选/法 |
| `xcj_level` | 登记 | 五级登记（形→件→卡→节→枝），带 `kind`+`grid` 按卡种格表（规：单一 形卡/概念卡/法卡/判据卡；复合 书卡/章卡/场卡/事件卡/人物卡/……/世界卡；用途 样卡）判格3，报现在第几级、升下一级缺什么 |
| `xcj_up` | 往上走 | 落盘前问「能不能上移一层」＋标签三档（域内已用/桌面跨域/实地跨域/格式） |
| `xcj_two` | 判两问 | 判据（界内·人/界外·事）＋落笔（不写 X 写 Y）；缺判据标「未验证」 |
| `xcj_check4` | 查内外 | 只分本地/网络：本地=库内扫（同 xcj_lookup），网络默认多源并发搜公开页（Bing RSS／360 搜索／Hacker News／Stack Exchange／Crossref／GitHub，全部无 key；`XCJ_SEARCH_SOURCES` 只留某些源，`XCJ_SEARCH_URL` 换 Bing RSS 地址）；每源独立失败，全部失败才报网络失败；返回每源成败与去重后带 `source` 的命中；只报候选与统计，空不空归控卡位 |
| `xcj_orphan` | 孤卡清点 | 读边表比卡：没连任何一条边的卡列出来（只读） |
| `xcj_decay` | 过期降档 | 不传 file=只读扫候选（未核年份/被推翻/过期）；传 file=控卡位判后写卡尾＋`00-降档账.tsv`，写前留底 |

卡种：卡有种类，格子不同（正本 `15-卡包\00-卡-是什么.md:110-132`）。书卡＝复合（装章卡，书→章→卡，0.3.30）。`xcj_hand`/`xcj_take` 用 `kind` 标卡种，`xcj_level` 用 `kind`+`grid` 按该种格表判格3（首格有字＋填够 3 格；样卡不升格），`xcj_orphan`/`xcj_grow` 按卡种前缀认卡（书/章/章节/场/人物/事件/世界规则/规则/语法/动作/对话/概念/判据卡/主线/骨架/主题/线索/地图/基本认知/人设卡/世界），`xcj_init` 种子带 `15-卡包/00-卡种表.md`、`00-骨-类目表.md`、`00-卡格式.md`、`00-流水线状态.tsv`。

## 四、判据（不替用户把关）

- 机器只判「有没有、齐不齐、在不在」，不判「好不好、要不要」。
- 每条判断都停在控卡位；控卡位可以是用户、智能体，或别人本地的大模型。
- `xcj_run` 四道自动闸：校验缺出处/枝位/能判真假 → blocked；融入缺枝位 → blocked；入库没判过 → 不收；创造缺三条验收 → blocked（v3 认「没参与的人用过 或 自己实验验证 selfTested」）。
- 维护：`xcj_grow` 只报数不合卡（合卡归控卡位判断）；`xcj_orphan` 只读清点；`xcj_decay` 扫描候选，判后写卡尾＋降档账。
- 红了先修，别边红边造。
- 用向（2026-12-15 用户 m04666 立；2026-12-16 加面板开关；0.7.0 起带插件层硬闸）：用之前也要学；「每个有工具调用的轮必须联网一次」（`xcj_check4` 网络 / `web_search` 等）和「这一轮用了 `xcj_*` 工具就在同轮用 `xcj_link` 补一条边」这两条，由插件详情页两个开关控制（默认关，本机开着）。开关打开时同时改提示词并拦工具调用：没先联网时非联网工具调用被拒（`NET_FIRST`），用了卡还没补边时非 `xcj_link` 工具调用被拒（`LINK_FIRST`）。**边界**：插件层只拦工具调用；模型用了卡后直接文字收尾、不再调工具的漏网，硬闸拦不到，由 `查-用向落实.ps1` 事后查红。本机制经控制面 `ctx.tools.guard` 实现，开关关＝不拦。

## 五、换机器用（环境变量，都不强求）

所有工具都收可选 `root`；不填时依次取 `XCJ_ROOT` 环境变量、插件配置 `root`、当前工作目录。下面这些都可以不设，用默认就行：

| 变量 | 默认 | 干什么 |
|---|---|---|
| `XCJ_ROOT` | 未设（再取插件配置 `root`，再取当前工作目录） | 工具的默认库根目录 |
| `XCJ_SEARCH_URL` | Bing RSS | `xcj_check4` 的网络搜索地址；写 `{q}` 作查询词占位，不写占位就把编码后的词拼末尾 |
| `XCJ_SEARCH_SOURCES` | `bing-rss,so360,hn,stackexchange,crossref,github` | `xcj_check4` 用哪些网络源（逗号分隔）；只留 `bing-rss` 可退回单源 |
| `XCJ_LOG` | 系统临时目录下 `dsh-xcj-load.log` | 插件加载日志（失败不影响主流程） |
| `XCJ_TEST_TMP` | 系统临时目录（不可写时退回当前目录/插件目录） | `node test.mjs` 的临时目录；`XCJ_TEST_KEEP=1` 保留现场不乱清 |
| （测试不读真库） | — | `node test.mjs` 自造小树，不依赖本机真库；换机器不配路径也能跑 |

测试命令：`node test.mjs`（任意目录、任意系统都能跑；不需要 DSH 宿主）。

## 六、插件详情页的两个开关（0.5.5 起；0.7.0 起带插件层硬闸）

在 Plugins 里打开 dsh-xcj 的详情页，描述和工具行之间有两个开关：

| 开关 | 打开后（提示词＋硬闸） | 默认 |
|---|---|---|
| 每轮先联网 | 提示词：每个有工具调用的轮先调 `xcj_check4`（网络）或 `web_search` 一次；硬闸：这一轮没联网前，除联网工具外的工具调用被拒（`NET_FIRST`） | 关 |
| 同轮补边 | 提示词：这一轮用了 `xcj_*` 工具（`xcj_link` 自身不算）就在同轮用 `xcj_link` 补一条边；硬闸：用了卡后、补边前，除 `xcj_link` 外的工具调用被拒（`LINK_FIRST`） | 关 |

- 开关打开时既写提示词也真的拦（插件层 `ctx.tools.guard`，按会话的轮记状态：新一条用户消息重置；联网工具通过即记联网完成；`xcj_*` 用卡通过即记待补边；`xcj_link` 通过即清待补边）。关着时不写也不拦。
- **硬闸拦不到的地方**：模型用了卡后不调工具、直接文字收尾——插件层没有下一次工具调用可拦，这种漏网由 `查-用向落实.ps1` 事后查红；别把硬闸当全量保险。
- 改了立刻生效（下一次工具调用起），配置写在当前 profile，重启后保留；换 profile 各自设置。
- 本机两个都开；普通用户默认两个都关。
- 对应 `Config` 字段：`netEachTurn`、`linkEachTurn`（`.volatile()` 布尔）、`root`（可选字符串，默认空＝按上面顺序回落；本机自己的库路径只写在 profile 配置里，不进源码/发布包）。同源路由：`/dsh-xcj/settings/describe`（GET）、`/dsh-xcj/settings/mutate`（POST，body 如 `{"netEachTurn":true}`）。

## 七、定时学习与维护（本机自用习惯，可选）

本机用户给这台机器设了每天定时学（读史书、读政治）和定时维护（体检、清账、巡查）——这是用户的操作方法，不是插件要求。别的用法不一定这样；不设定时任务，手动说一声同样能跑同样的工具。

## 八、兼容与许可

- DSH `^0.3.0-rc.1`；Node >= 20。
- 许可：**MIT**（见 `LICENSE`，Copyright (c) 2026 Xuechuangji (XCJ) contributors）。

## 九、目录

```
dsh-xcj/
├─ package.json
├─ cordis.patch.yml
├─ LICENSE
├─ icon.svg
├─ locale/{en,zh}.json
├─ lib/{index,init,scan,card,ledger,doctor,run,grow,gate,move,level,up,two,net,maint,kinds,borrow,patrol,settings,guard,identity,client}.js
├─ test.mjs
└─ README.md
```

## 十、新手安装包与最小示例库（0.7.0 起）

发布目录里的 `dsh-xcj-0.7.0-新手包.zip` 解压后有三样：

- `dsh-xcj/`：插件源（把整个目录用 Plugins > Add plugin 装进来，或 `plugin_manager install_bundle target=<目录>`）。
- `示例库-最小/`：`xcj_init` 生成的最小树，可以直接用：每句带 `root=<示例库-最小 的绝对路径>`，或设环境变量 `XCJ_ROOT`。
- `新手三步.md`：装、设库、第一句怎么问。

## 十一、作者身份与校验（0.7.1 起）

作者身份只公开 B站名与数字码，不写真实姓名：

| 项 | 值 |
|---|---|
| B站名 | 想出的昵称全存在 |
| 数字码（UID） | 2111268152 |
| 主页 | https://space.bilibili.com/2111268152 |
| 身份戳 | `XCJ-AUTHOR-2026-12-17 · 想出的昵称全存在 · 哔哩哔哩 UID 2111268152` |
| 水印 | `© 2026 想出的昵称全存在 · B站 UID 2111268152 · dsh-xcj v<版本号>` |
| 整份身份哈希 | 身份记录字段（schema/plugin/version/date/author/stamp/watermark/tools）按固定顺序组成 canonical JSON 后的 SHA-256（64 位十六进制） |
| 工具哈希 | 每个工具对应实现模块文件的 SHA-256（19 个工具：`tools[]` 每项含 `name`、`module`、`sha256`）；同一模块供多个工具时哈希相同（如 `card.js` 供 `xcj_hand`/`xcj_take`/`xcj_link`） |

- 面板（Plugins 里打开 dsh-xcj 详情页）在开关下面显示「作者身份验证」卡片：B站名（可点主页）、数字码、身份戳、水印和整份身份 SHA-256；下面折叠区「工具哈希」列出 19 个工具名、模块路径和各自 SHA-256。
- 同源路由：`GET /dsh-xcj/identity` 返回整份身份 JSON；`GET /dsh-xcj/settings/describe` 的 `value.identity` 也带同一份。`lib/identity.js` 是对外唯一的身份来源，`package.json` 的 `author` / `homepage` 与它一致。
- 校验方法：取 `/dsh-xcj/identity` 的返回去掉 `hash` 字段，或直接跑：

```powershell
cd <插件目录>\dsh-xcj
node -e "import('./lib/identity.js').then(m=>{const i=m.buildIdentity(JSON.parse(require('fs').readFileSync('package.json','utf8')).version); console.log(i.hash.value); console.log(m.verifyIdentity(i));})"
```

输出应与面板上的整份身份 SHA-256 完全一致（64 位小写十六进制）。改任意字段（名字、UID、版本、水印、身份戳、任意工具哈希）都会让旧哈希对不上。可用 `node test.mjs` 一键复核：它会逐个重算 19 个工具模块文件的 SHA-256，与身份记录里的 `tools[]` 比对。

### 十九个工具对应的模块文件哈希（0.7.1）

| 工具 | 模块 | SHA-256（文件内容） |
|---|---|---|
| xcj_init | `lib/init.js` | `169afb57f9085eaa9b289dbfd27ace2035283731e4e09f1d51ef532f86791d1f` |
| xcj_lookup | `lib/scan.js` | `23303d1d6856dc2ad1eb05d7e873b54587a12e3d23333d2e6151e878ed8eb452` |
| xcj_hand | `lib/card.js` | `f8443a7c2374e9aba7bfb68c2e9abaa6e9e65eba5ac5b2aaf984f08ecc62e9d4` |
| xcj_take | `lib/card.js` | `f8443a7c2374e9aba7bfb68c2e9abaa6e9e65eba5ac5b2aaf984f08ecc62e9d4` |
| xcj_ledger | `lib/ledger.js` | `372299a21afd02ae569f391d45695bd8dcb50dda8380a8f3ab115536022261fd` |
| xcj_doctor | `lib/doctor.js` | `cec32e1de1da5268fb3b8edc9392c55966001f49895381f016a14f9ccdb5c9a0` |
| xcj_link | `lib/card.js` | `f8443a7c2374e9aba7bfb68c2e9abaa6e9e65eba5ac5b2aaf984f08ecc62e9d4` |
| xcj_borrow | `lib/borrow.js` | `5409b8848219d97e22537bed1786e672dab3b53391b6fc4ce68a43541917d55c` |
| xcj_patrol | `lib/patrol.js` | `00583c560efe2901f2b8511cef63c20e2f79542a1f14332aff9327177c62cac6` |
| xcj_grow | `lib/grow.js` | `643bb0fee5dbf7127eeaa5797e8ca5769e24a2d15ecc2a9628dbe1d4001ce60f` |
| xcj_gate | `lib/gate.js` | `770f6e08ce080c9fd858fd2a30f810499ddbdb9946acce73dd243fbdb5b1be48` |
| xcj_run | `lib/run.js` | `6a4f82c9841e3175ddceb0a05b8bcae429361ee38320e93660bce7b2fadf7e9f` |
| xcj_move | `lib/move.js` | `587899093c23b38c04aca69a003d22bba5c3e47c78c7f8a6185731e3cad3b76d` |
| xcj_level | `lib/level.js` | `3fa9c96b69234b66d35457916721cf77f3941dda2fb3adf23668a923caddda80` |
| xcj_up | `lib/up.js` | `c092ff95e8b6b1c9b73cddac864212dabed6f233294bfd2c877705af6d87be04` |
| xcj_two | `lib/two.js` | `68bbbf49e12f122e0e5f61ee758c5e65eeb3d1b9baa6876b4900435ac5bd6cee` |
| xcj_check4 | `lib/net.js` | `599505df43395267e70f9ffb34251e41b2a8657311380dc93c96fd88d0cfdfb2` |
| xcj_orphan | `lib/maint.js` | `9ce22c8b71766495ec498dbc5f66f39e6aebf9d2914eb791f987ccffddc4e5af` |
| xcj_decay | `lib/maint.js` | `9ce22c8b71766495ec498dbc5f66f39e6aebf9d2914eb791f987ccffddc4e5af` |
