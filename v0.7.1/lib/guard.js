// dsh-xcj 0.7.0 · 每轮硬闸的纯逻辑（不依赖宿主，test.mjs 可单独 import）
//
// 「轮」的切法与 查-用向落实.ps1 一致：一次用户输入到收尾之间的全部工具调用。
//   联网工具 = xcj_check4 / kn_check4 / web_search / free_search_test / multi_search / advanced_search / research
//   补边工具 = xcj_link / kn_link
//   用卡     = 名字以 xcj_ 或 kn_ 开头，且不是补边工具
//
// 开关（settings.js）：
//   netEachTurn  = 这一轮还没联网时，拦下所有非联网工具调用
//   linkEachTurn = 这一轮用了卡还没补边时，拦下所有非补边工具调用
//
// 边界（别夸大）：插件层只拦「工具调用」。用了卡后如果模型不再调工具、直接
// 给文字收尾，硬闸拦不到——这种漏网由 查-用向落实.ps1 事后查红。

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

export function createGuardState() {
  return { netDone: false, pendingLink: false };
}

export function normalizeGuardSettings(settings) {
  const s = settings && typeof settings === "object" ? settings : {};
  return { netEachTurn: s.netEachTurn === true, linkEachTurn: s.linkEachTurn === true };
}

/**
 * 判一次工具调用让不让过。
 * 不改传入的 state，返回 { allow, code, reason, state }；state 是这调用通过后的新状态。
 * 被拦下的调用不改变 state。
 */
export function evaluateGuard(state, toolName, settings) {
  const cur =
    state && typeof state === "object"
      ? { netDone: state.netDone === true, pendingLink: state.pendingLink === true }
      : createGuardState();
  const s = normalizeGuardSettings(settings);
  const name = String(toolName || "");

  if (!s.netEachTurn && !s.linkEachTurn) {
    return { allow: true, code: "", reason: "", state: cur };
  }
  if (s.netEachTurn && !cur.netDone && !isNetTool(name)) {
    return {
      allow: false,
      code: "NET_FIRST",
      reason: `学创机硬闸（每轮先联网）：这一轮还没调联网工具，先调 xcj_check4（网络）或 web_search，再调 ${name || "工具"}。`,
      state: cur,
    };
  }
  if (s.linkEachTurn && cur.pendingLink && !isLinkTool(name)) {
    return {
      allow: false,
      code: "LINK_FIRST",
      reason: `学创机硬闸（同轮补边）：这一轮用了卡还没补边，先调 xcj_link（源／目标／为什么连／哪次走过），再调 ${name || "工具"}。`,
      state: cur,
    };
  }

  const next = { netDone: cur.netDone, pendingLink: cur.pendingLink };
  if (isNetTool(name)) next.netDone = true;
  if (isLinkTool(name)) next.pendingLink = false;
  else if (isCardTool(name)) next.pendingLink = true;
  return { allow: true, code: "", reason: "", state: next };
}
