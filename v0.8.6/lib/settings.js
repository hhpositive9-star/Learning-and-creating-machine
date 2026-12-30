// dsh-xcj 0.7.0 · 面板开关的纯逻辑（不依赖宿主，test.mjs 可单独 import）
//
// 0.7.0 起：开关同时控制注入模型的提示词 与 插件层硬闸（guard.js / selfguard.js，拦工具调用）。
//   netEachTurn  = 每个有工具调用的轮必须联网一次（xcj_check4 网络 / web_search）
//   linkEachTurn = 这一轮用了 xcj_* 工具（xcj_link 自身不算）就要先补边才能继续调别的工具
//   0.7.2 起：intakeGate 入库双门；0.7.3 起：methodGate 方法闸；0.7.4 起：selfGate 自改闸；
//   0.7.10 起：rerankTop5 前五重排（提示词层，默认关）
// 默认关闭。

export const DEFAULT_SETTINGS = Object.freeze({
  netEachTurn: false,
  linkEachTurn: false,
  intakeGate: false,
  methodGate: false,
  selfGate: false,
  rerankTop5: false,
});

export const SETTING_KEYS = Object.freeze(["netEachTurn", "linkEachTurn", "intakeGate", "methodGate", "selfGate", "rerankTop5"]);

function unwrap(value) {
  if (value !== null && typeof value === "object" && typeof value.get === "function") {
    try {
      return value.get();
    } catch {
      return undefined;
    }
  }
  return value;
}

export function readXcjConfig(config) {
  const source = config && typeof config === "object" ? config : {};
  const out = {};
  for (const key of SETTING_KEYS) {
    const raw = unwrap(source[key]);
    out[key] = typeof raw === "boolean" ? raw : DEFAULT_SETTINGS[key];
  }
  return out;
}

// 0.7.1 起：可选默认库根目录放在 profile 配置里，源码不写死路径。
export function readLibraryRoot(config) {
  const source = config && typeof config === "object" ? config : {};
  const raw = unwrap(source.root);
  return typeof raw === "string" ? raw.trim() : "";
}

export function validateSettingPatch(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "请求体必须是 JSON 对象" };
  }
  const patch = {};
  for (const key of Object.keys(input)) {
    if (!SETTING_KEYS.includes(key)) {
      return { ok: false, error: `未知配置项：${key}` };
    }
    if (typeof input[key] !== "boolean") {
      return { ok: false, error: `${key} 必须是 true 或 false` };
    }
    patch[key] = input[key];
  }
  if (Object.keys(patch).length === 0) {
    return { ok: false, error: "没有要改的配置项" };
  }
  return { ok: true, patch };
}

// 生成注入提示词里的「每次互动」那一段。模板里留 {{USAGE_RULES}} 占位。
export function usageRules(config) {
  const s = readXcjConfig(config);
  const parts = ["①用之前也要学——生搬硬套也要搬了再说"];
  if (s.netEachTurn) {
    parts.push(
      "②每个有工具调用的轮必须联网一次——本馆与联网并列，先调 xcj_check4（网络）或 web_search 一次，不许只扫本馆（纯聊天轮不记）；开关打开时插件层硬闸会拦下没先联网的其它工具调用（同一轮连续被拦到第 2 次会熔断：第 2 次仍拒绝并拉闸，本轮余下工具调用直接放行，在插件详情页「最近硬闸熔断」留一行）"
    );
  }
  if (s.linkEachTurn) {
    parts.push(
      "③这一轮用了 xcj_* 里的取用/写入工具（xcj_link 自身不算；xcj_check4 这类联网查询只算联网、不算用卡、不挂补边）就在同轮用 xcj_link 补一条边（源=卡或方法，目标=题:用在哪，为什么连=这次怎么用上的，哪次走过=这次），把这一轮用到的卡出边／入边补全；连谁／为什么归控卡位，机器只记；开关打开时插件层硬闸会拦下用了卡之后、补边之前的非 xcj_link 工具调用（同一轮连续被拦到第 2 次会熔断：第 2 次仍拒绝并拉闸，本轮余下工具调用直接放行，在面板「最近硬闸熔断」留一行；仅拦工具调用；模型直接收尾不再调工具时不会触发拦截）"
    );
  }
  if (s.intakeGate) {
    parts.push(
      "④入库双门（0.7.2 起）：xcj_hand 候选与 xcj_take 放／改 要带 dedup（门一·查重：查询词、库内统计 files/hits、库外统计 ok/total/hits、与旧卡关系 重复/部分重叠/新；零命中也要带统计）与 practice（门二·实践：真实任务谁/哪次/结果，或可复现实验 命令/脚本/读数）；缺门或证据不全只写 15-卡包/00-待验区/，不进 15-卡包 正式层；别的模型说好不算实践；开关关闭＝不拦"
    );
  }
  if (s.methodGate) {
    parts.push(
      "⑤方法闸（0.7.3 第 1 批起）：xcj_gate 过闸时还要答 method 块（分工 divide／主要矛盾 main／次要矛盾 secondary／障碍 obstacles／盲点 blindspot／值不值 worth／预期与推演 forecast／路径 paths／权衡 tradeoff／退路 rollback）；full 十项全答且 paths 至少列 2 条，small 只要 main＋worth，urgent 只要 worth＋rollback；worth 必须以「硬闯/拆小/绕开/不做」之一开头并写理由，worth=不做 时闸判停（ok:false、stop:true，补齐其他项也不放行）；盲点要写「哪些因素可能被自己的逻辑先排除、这条推理本身最可能错在哪」；forecast 往后看几步、逐段可能怎么变；paths 写路径/前提/代价/风险/最坏结果/可逆性；tradeoff 写取什么、舍什么、谁承担代价；机器只查答没答、paths 条数、worth 选项合不合规，不判对不对，答完还要让现实与事后对账来验；开关关闭＝不拦"
    );
  }
  if (s.selfGate) {
    parts.push(
      "⑥自改闸（0.7.4 起；0.7.6 起连续被拦不自动放行）：插件层在工具调用前检查写／改／命令参数，指向受保护文件（lib/guard.js、lib/selfguard.js、lib/settings.js、lib/index.js、lib/client.js、lib/identity.js、package.json、cordis.patch.yml、test.mjs、本机 profile、schedule.json、入口／窗规／检测器脚本与 RSI 口径清单自身，另以库根 00-RSI-受保护文件清单.tsv 为准）的写入返回 PROTECTED_WRITE 并拦下；受保护文件只能改前留底、一次一改，由智能体交差异 patch＋理由＋测试输出＋回退方案到 00-自改提案/，用户明确批准后运行 scripts/self-apply.mjs 应用（回退加 --revert）；不得自改检测器／审批链／计数与记分脚本；只执行检测脚本（不带写入）放行。边界：只拦能看见参数的工具调用；脚本内部拼路径或间接调用由 B 方案哈希对账与提案脚本兜底；开关关闭＝不拦。连续被拦到第 2 次时不熔断放行：只告诉模型「硬闸不会放行；停止调工具，向用户报告并等待批准走 self-apply」，并在面板「最近硬闸熔断」留一行"
    );
  }
  if (s.rerankTop5) {
    parts.push(
      "⑦前五重排（0.7.10 起，提示词层，默认关）：查记忆先用 xcj_lookup mode=hybrid limit=5 取原查询的前5条；原查询 0 条就如实报 0 并停，不扩展词、不调模型重排；非空时只由平台大模型在这 5 条里按题意重排——只改顺序，不增不减、不改原文或出处、不造新依据；超时、超预算或离线就退回 hybrid 原序并注明「回退原序」；把同一组 5 条按新顺序报给用户，每行保留原文件:行号；逐次记账：每次重排（含回退）当轮记一行「重排：查询=… 原序=原序号列 新序=新序号列 条数=… 耗时=… 费用=… 回退=否/原因」；不另调模型服务。开关关闭＝不做重排建议"
    );
  }
  const noSwitch = !s.netEachTurn && !s.linkEachTurn && !s.intakeGate && !s.methodGate && !s.selfGate && !s.rerankTop5;
  const head = noSwitch
    ? "每次互动（由插件详情页开关控制提示词与插件层硬闸；当前六个开关均关闭，按轮规则不生效）"
    : "每次互动（由插件详情页开关控制提示词与插件层硬闸）";
  let tail = "";
  if (noSwitch) {
    tail = "互动仍按上面四步做；联网、同轮补边、入库双门、方法闸、自改闸与前五重排不按轮强制，也不拦工具调用，需要时自行调用 xcj_check4 / web_search / xcj_link，或在插件页打开「每轮先联网」「同轮补边」「入库双门」「方法闸」「自改闸」「前五重排」开关。";
  } else {
    if (!s.netEachTurn) tail += "（「每轮先联网」开关关闭：当前 profile 不按轮强制联网。）";
    if (!s.linkEachTurn) tail += "（「同轮补边」开关关闭：当前 profile 不按轮强制补边。）";
    if (!s.intakeGate) tail += "（「入库双门」开关关闭：当前 profile 不拦入库放／改。）";
    if (!s.methodGate) tail += "（「方法闸」开关关闭：当前 profile 不要求 xcj_gate 答 method 块。）";
    if (!s.selfGate) tail += "（「自改闸」开关关闭：当前 profile 不拦受保护文件写入。）";
    if (!s.rerankTop5) tail += "（「前五重排」开关关闭：当前 profile 不做 hybrid 前5重排。）";
  }
  const line = `${head}：${parts.join(" ")}${tail ? " " + tail : ""}`;
  return line.endsWith("。") ? line : line + "。";
}

export function composePrompt(template, config) {
  return String(template).replace("{{USAGE_RULES}}", usageRules(config));
}
