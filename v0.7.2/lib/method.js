// dsh-xcj 0.7.2 第 2.5 批 · 方法论闸的纯逻辑（不依赖宿主，test.mjs 可单独 import）
//
// 用户 m07344 / m07359：动手前先想清人机分工、主要矛盾、障碍、值不值、预期与退路；
// 不能自己骗自己搞逻辑闭环——所以多问一格「盲点」：哪些因素可能被自己的逻辑先排除。
// 机器只查「答没答、worth 四选一合不合规」；答得对不对，归现实与控卡位。

export const METHOD_FIELDS = [
  { id: "divide", label: "分工", q: "人机分工：哪些归机器做、哪些归人做？" },
  { id: "main", label: "主矛盾", q: "主要矛盾：当前最卡脖子的一个矛盾是什么？" },
  { id: "secondary", label: "次要", q: "次要矛盾：哪些先放下、为什么？" },
  { id: "obstacles", label: "障碍", q: "动手前最可能遇到哪些障碍（按概率×代价排）？" },
  { id: "blindspot", label: "盲点", q: "哪些因素可能被自己的逻辑先排除？这条推理本身最可能错在哪？" },
  { id: "worth", label: "值不值", q: "硬闯／拆小／绕开／不做，四选一＋理由" },
  { id: "forecast", label: "预期", q: "预期什么结果？看到什么算成、看到什么算败？" },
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

function worthValid(value) {
  return WORTH_RE.test(textOf(value));
}

// 机器只查答没答、worth 四选一合不合规；返回 ok / mode / missing / invalid / line。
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
  }
  const parts = METHOD_FIELDS.map((f) => {
    const text = textOf(src[f.id]);
    const bad = f.id === "worth" && text && !worthValid(src[f.id]);
    return `${f.label}=${text ? (bad ? "（不合规：须 硬闯/拆小/绕开/不做 开头）" : text) : "（未答）"}`;
  });
  return {
    ok: missing.length === 0,
    mode: m,
    missing,
    invalid,
    line: "方法：" + parts.join("｜"),
  };
}
