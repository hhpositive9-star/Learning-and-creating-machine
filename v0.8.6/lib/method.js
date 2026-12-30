// dsh-xcj 0.7.3 第 1 批 · 方法论闸的纯逻辑（不依赖宿主，test.mjs 可单独 import）
//
// 用户 m07344 / m07359：动手前先想清人机分工、主要矛盾、障碍、值不值、预期与退路；
// 不能自己骗自己搞逻辑闭环——所以多问一格「盲点」：哪些因素可能被自己的逻辑先排除。
// 用户 m07654 / m07774：能预测预演就多摆几条路径、权衡利弊，走一步看十步，全局与细处一起看。
// 用户 m07758：worth 选「不做」必须真停，不能当合规选项放行。
// 机器只查「答没答、paths 是否至少两条、worth 四选一合不合规」；答得对不对，归现实与控卡位。

export const METHOD_FIELDS = [
  { id: "divide", label: "分工", q: "人机分工：哪些归机器做、哪些归人做？" },
  { id: "main", label: "主矛盾", q: "主要矛盾：当前最卡脖子的一个矛盾是什么？" },
  { id: "secondary", label: "次要", q: "次要矛盾：哪些先放下、为什么？" },
  { id: "obstacles", label: "障碍", q: "动手前最可能遇到哪些障碍（按概率×代价排）？" },
  { id: "blindspot", label: "盲点", q: "哪些因素可能被自己的逻辑先排除？这条推理本身最可能错在哪？" },
  { id: "worth", label: "值不值", q: "硬闯／拆小／绕开／不做，四选一＋理由（选「不做」＝判停）" },
  { id: "forecast", label: "预期", q: "预期与推演：往后看几步、逐段可能怎么变？看到什么算成、看到什么算败？" },
  { id: "paths", label: "路径", q: "可选路径：至少列 2 条（每条写路径／前提／代价／风险／最坏结果／可逆性）" },
  { id: "tradeoff", label: "权衡", q: "权衡利弊：取什么、舍什么、谁承担代价、为什么走这条、何时复盘？" },
  { id: "rollback", label: "退路", q: "错了怎么退？留底/备份在哪？" },
];

export const METHOD_MODES = {
  full: METHOD_FIELDS.map((f) => f.id),
  small: ["main", "worth"],
  urgent: ["worth", "rollback"],
};

export const WORTH_OPTIONS = Object.freeze(["硬闯", "拆小", "绕开", "不做"]);

const WORTH_RE = /^(硬闯|拆小|绕开|不做)(?:$|[：:，,。.、；;\s（(—\-])/;

function textOf(value) {
  if (Array.isArray(value)) {
    return value
      .map((x) => (x === null || x === undefined ? "" : String(x).replace(/\s+/g, " ").trim()))
      .filter(Boolean)
      .join("；");
  }
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

function pathCount(value) {
  if (Array.isArray(value)) {
    return value.map((x) => textOf(x)).filter(Boolean).length;
  }
  if (value === null || value === undefined) return 0;
  return String(value)
    .split(/\r?\n|[;；]/)
    .map((x) => x.trim())
    .filter(Boolean).length;
}

function worthValid(value) {
  return WORTH_RE.test(textOf(value));
}

export function worthChoice(value) {
  const text = textOf(value);
  if (!WORTH_RE.test(text)) return "";
  const m = text.match(/^(硬闯|拆小|绕开|不做)/);
  return m ? m[1] : "";
}

// 机器只查答没答、paths 至少两条、worth 四选一合不合规；
// 返回 ok / stop / mode / missing / invalid / worthChoice / line。
// worth 选「不做」时：ok=false、stop=true（补齐其他字段也不放行）。
export function checkMethod(mode = "full", method = {}) {
  const m = METHOD_MODES[mode] ? mode : "full";
  const required = METHOD_MODES[m];
  const src = method && typeof method === "object" && !Array.isArray(method) ? method : {};
  const missing = [];
  const invalid = [];
  for (const id of required) {
    const text = textOf(src[id]);
    if (!text) {
      missing.push(id);
      continue;
    }
    if (id === "worth" && !worthValid(src[id])) {
      missing.push(id);
      invalid.push(id);
    }
    if (id === "paths" && pathCount(src[id]) < 2) {
      missing.push(id);
      invalid.push(id);
    }
  }
  const parts = METHOD_FIELDS.map((f) => {
    const text = textOf(src[f.id]);
    const bad =
      (f.id === "worth" && text && !worthValid(src[f.id])) ||
      (f.id === "paths" && text && pathCount(src[f.id]) < 2);
    let shown = text;
    if (bad) {
      shown =
        f.id === "worth"
          ? "（不合规：须 硬闯/拆小/绕开/不做 开头）"
          : "（不合规：至少列 2 条，用换行或分号隔开）";
    }
    return `${f.label}=${text ? shown : "（未答）"}`;
  });
  const choice = worthChoice(src.worth);
  const stop = choice === "不做";
  const stopLine = stop
    ? "\n方法闸：停（worth=不做——本计划不授权动手；先重议价值/方向，补齐其他项也不放行）"
    : "";
  return {
    ok: missing.length === 0 && !stop,
    stop,
    mode: m,
    missing,
    invalid,
    worthChoice: choice,
    line: "方法：" + parts.join("｜") + stopLine,
  };
}
