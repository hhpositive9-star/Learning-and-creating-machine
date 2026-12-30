// dsh-xcj 0.7.6 · 每轮硬闸的纯逻辑（不依赖宿主，test.mjs 可单独 import）
//
// 「轮」= 一次用户输入到收尾之间的全部工具调用。
//   联网工具 = xcj_check4 / kn_check4 / web_search / free_search_test / multi_search / advanced_search / research
//   补边工具 = xcj_link / kn_link
//   用卡     = 名字以 xcj_ 或 kn_ 开头，且不是补边工具
//
// 开关（settings.js）：
//   netEachTurn  = 这一轮还没联网时，拦下所有非联网工具调用
//   linkEachTurn = 这一轮用了卡还没补边时，拦下所有非补边工具调用
//
// 0.7.6 · 熔断：同一轮里连续被拦到第 2 次时，第 2 次仍拒绝并同时拉闸；
// 本轮余下的工具调用直接放行，不再反复拦（状态随新一轮用户消息清空）。
// 不认识的畸形工具名不进入闸，直接交宿主报 unknown tool。
//
// 边界（别夸大）：插件层只拦「工具调用」。用了卡后如果模型不再调工具、直接
// 纯文字收尾不触发工具调用，硬闸拦不到。

export const NET_TOOLS = Object.freeze([
  "xcj_check4",
  "kn_check4",
  "web_search",
  "free_search_test",
  "multi_search",
  "advanced_search",
  "research",
]);

export const LINK_TOOLS = Object.freeze(["xcj_link", "kn_link"]);
export const GUARD_TRIP_THRESHOLD = 2;

export function isNetTool(name) {
  return NET_TOOLS.includes(String(name || ""));
}

export function isLinkTool(name) {
  return LINK_TOOLS.includes(String(name || ""));
}

export function isCardTool(name) {
  const n = String(name || "");
  if (isLinkTool(n)) return false;
  return n.startsWith("xcj_") || n.startsWith("kn_");
}

// 0.7.6：畸形工具名（含空格、=、中文等）不进闸，交回宿主报 unknown tool。
export function looksLikeToolName(name) {
  return /^[A-Za-z0-9_][A-Za-z0-9_.:-]*$/.test(String(name || ""));
}

export function createGuardState() {
  return { netDone: false, pendingLink: false, blockStreak: 0, tripped: false, tripCode: "" };
}

function normalizeGuardState(state) {
  const cur = state && typeof state === "object" ? state : {};
  return {
    netDone: cur.netDone === true,
    pendingLink: cur.pendingLink === true,
    blockStreak: Number.isInteger(cur.blockStreak) && cur.blockStreak > 0 ? cur.blockStreak : 0,
    tripped: cur.tripped === true,
    tripCode: typeof cur.tripCode === "string" ? cur.tripCode : "",
  };
}

export function normalizeGuardSettings(settings) {
  const s = settings && typeof settings === "object" ? settings : {};
  return { netEachTurn: s.netEachTurn === true, linkEachTurn: s.linkEachTurn === true };
}

function applyCallEffects(cur, name) {
  const next = { ...cur };
  if (isNetTool(name)) next.netDone = true;
  if (isLinkTool(name)) next.pendingLink = false;
  // 0.8.7：联网工具（xcj_check4）只记 netDone，不挂「待补边」；
  // 否则「每轮先联网」会逼出每轮凑一条假边。
  else if (isCardTool(name) && !isNetTool(name)) next.pendingLink = true;
  return next;
}

/**
 * 判一次工具调用让不让过。
 * 不改传入的 state，返回 { allow, code, reason, state, trip }；
 * state 是这调用处理后的新状态；trip 非空表示这一下刚好触发熔断（本次仍拒绝）。
 */
export function evaluateGuard(state, toolName, settings) {
  const cur = normalizeGuardState(state);
  const s = normalizeGuardSettings(settings);
  const name = String(toolName || "");

  if (!looksLikeToolName(name)) {
    return { allow: true, code: "", reason: "", state: cur, trip: null };
  }
  if (!s.netEachTurn && !s.linkEachTurn) {
    return {
      allow: true,
      code: "",
      reason: "",
      state: { ...cur, blockStreak: 0, tripped: false, tripCode: "" },
      trip: null,
    };
  }
  if (cur.tripped) {
    return { allow: true, code: "", reason: "", state: applyCallEffects(cur, name), trip: null };
  }

  let block = null;
  if (s.netEachTurn && !cur.netDone && !isNetTool(name)) {
    block = {
      code: "NET_FIRST",
      reason: `学创机硬闸（每轮先联网）：这一轮还没调联网工具，先调 xcj_check4（网络）或 web_search，再调 ${name || "工具"}。`,
    };
  } else if (s.linkEachTurn && cur.pendingLink && !isLinkTool(name)) {
    block = {
      code: "LINK_FIRST",
      reason: `学创机硬闸（同轮补边）：这一轮用了卡还没补边，先调 xcj_link（源／目标／为什么连／哪次走过），再调 ${name || "工具"}。`,
    };
  }

  if (block) {
    const blockStreak = cur.blockStreak + 1;
    const tripped = blockStreak >= GUARD_TRIP_THRESHOLD;
    const switchKey = block.code === "NET_FIRST" ? "netEachTurn" : "linkEachTurn";
    const next = {
      ...cur,
      blockStreak,
      tripped: tripped || cur.tripped,
      tripCode: tripped ? block.code : cur.tripCode,
    };
    const reason = tripped
      ? `${block.reason}（连续被拦 ${blockStreak} 次：触发熔断；本轮余下工具调用将直接放行，这次仍拒绝。）`
      : block.reason;
    return {
      allow: false,
      code: block.code,
      reason,
      state: next,
      trip: tripped ? { code: block.code, count: blockStreak, switchKey } : null,
    };
  }

  const next = applyCallEffects(cur, name);
  next.blockStreak = 0;
  next.tripped = false;
  next.tripCode = "";
  return { allow: true, code: "", reason: "", state: next, trip: null };
}
