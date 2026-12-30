// dsh-xcj 0.7.3 第 2 批 · 分级放行＋个人级/人类级双级创造＋判者分离（纯逻辑）
//
// 创造闸分两档证据：
//   - 实验级（个人级／半格）：selfTested=true 且 selfTests 含 runs（次数）／conditions（条件）／readings（读数或可复现命令）／failures（失败或反例记录）。
//   - 社会使用级（满格）：usedByOutsider=true 且 outsiderUse 含 who（谁）／when（哪次）／result（结果）。
//   个人级自验不冒充社会使用级；两者都齐时按社会使用级记。
// 个人级／人类级创造分开：
//   - creationLevel 只能是 个人级 / 人类级；increment 必须写（新在哪）。
//   - dedup.relation 是 重复／部分重叠 时，没有增量就不建新卡，转「取用旧卡／复现验证」。
//   - 人类级要求 dedup.outside.ok ≥ 1 且写 dedup.query（外部前人成果与关系由控卡位填）。
// 判者分离：author（生成者）与 judge（判者）都非空且不相等；只查声明，不核真人。

export const CREATION_LEVELS = Object.freeze(["个人级", "人类级"]);
export const CREATION_TIERS = Object.freeze(["实验级", "社会使用级"]);

function text(v) {
  return typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : String(v).trim();
}

function nonEmpty(v) {
  return text(v).length > 0;
}

function obj(v) {
  return v && typeof v === "object" && !Array.isArray(v) ? v : null;
}

function intOrNull(v) {
  return typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) && v >= 0 ? v : null;
}

/** increment 必须有字，且不能拿「无／没有／无增量」这类空话顶替。 */
export function hasIncrement(v) {
  const t = text(v);
  if (!t) return false;
  return !["无", "没有", "无增量", "无新意", "none", "n/a", "na", "无新增"].includes(t.toLowerCase());
}

/**
 * 0.8.2.1 · 增量读法统一：顶层 `increment` 与 `dedup.increment` 等价。
 * 两处都写且顶层是空话（「无」「没有」）时，退到 dedup 里那份；都没有或都是空话 → 空串。
 */
export function resolveIncrement(fields = {}) {
  const f = obj(fields) || {};
  if (hasIncrement(f.increment)) return text(f.increment);
  const d = obj(f.dedup);
  if (d && hasIncrement(d.increment)) return text(d.increment);
  return "";
}

/** 实验级证据：次数、条件、读数（或可复现命令）、失败/反例记录，四样缺一不可。 */
export function checkSelfTests(selfTests) {
  const st = obj(selfTests) || {};
  const missing = [];
  const runs = intOrNull(st.runs);
  if (runs === null || runs < 1) missing.push("selfTests.runs（次数，正整数）");
  for (const [k, label] of [
    ["conditions", "条件"],
    ["readings", "读数或可复现命令"],
    ["failures", "失败/反例记录"],
  ]) {
    if (!nonEmpty(st[k])) missing.push(`selfTests.${k}（${label}）`);
  }
  return { ok: missing.length === 0, missing };
}

/** 社会使用级证据：谁、哪次、结果，三样缺一不可。 */
export function checkOutsiderUse(outsiderUse) {
  const u = obj(outsiderUse) || {};
  const missing = [];
  for (const [k, label] of [
    ["who", "谁用过"],
    ["when", "哪次"],
    ["result", "结果"],
  ]) {
    if (!nonEmpty(u[k])) missing.push(`outsiderUse.${k}（${label}）`);
  }
  return { ok: missing.length === 0, missing };
}

/** 判者分离：生成者 author 与判者 judge 都非空，且不能同名。 */
export function checkAuthorJudge(fields = {}) {
  const f = obj(fields) || {};
  const author = text(f.author);
  const judge = text(f.judge);
  const missing = [];
  if (!author) missing.push("author（生成者）");
  if (!judge) missing.push("judge（判者）");
  if (author && judge && author === judge) {
    missing.push("判者分离（author 与 judge 须为不同名，不能自判）");
  }
  return { ok: missing.length === 0, missing, author, judge };
}

/** 创造闸的全部机械检查：四层、三条验收（分档）、双级创造、判者分离。 */
export function checkCreation(fields = {}) {
  const f = obj(fields) || {};
  const missing = [];

  const four = obj(f.fourLayer) || {};
  for (const layer of ["库", "别人", "人类", "世界"]) {
    if (!nonEmpty(four[layer])) missing.push(`四层·${layer}`);
  }
  if (f.falsifiable !== true) missing.push("能被判错");
  if (!nonEmpty(f.failureCondition)) missing.push("失效条件");

  const level = text(f.creationLevel);
  if (!CREATION_LEVELS.includes(level)) missing.push("creationLevel（个人级／人类级）");
  const incOk = hasIncrement(resolveIncrement(f));
  if (!incOk) missing.push("increment（新在哪：本地场景/新条件/新组合/与外部已有的差别）");

  const dedup = obj(f.dedup);
  const relation = dedup ? text(dedup.relation) : "";
  let duplicate = false;
  let reason = "";
  if (relation && relation !== "新" && !incOk) {
    duplicate = true;
    reason = "重复且无增量：不建新卡，转取用旧卡／复现验证";
    missing.push(reason);
  }

  if (level === "人类级") {
    const outside = dedup ? obj(dedup.outside) : null;
    const okCount = outside ? intOrNull(outside.ok) : null;
    if (okCount === null || okCount < 1) missing.push("人类级·外部查重统计（dedup.outside.ok≥1）");
    if (!dedup || !nonEmpty(dedup.query)) missing.push("人类级·外部前人成果与关系（dedup.query）");
  }

  let tier = "";
  const useOutsider = f.usedByOutsider === true;
  const selfTested = f.selfTested === true;
  if (useOutsider) {
    const ou = checkOutsiderUse(f.outsiderUse);
    if (!ou.ok) {
      for (const m of ou.missing) missing.push(`社会使用级·${m}`);
    } else {
      tier = "社会使用级";
    }
  }
  if (selfTested) {
    const st = checkSelfTests(f.selfTests);
    if (!st.ok) {
      for (const m of st.missing) missing.push(`实验级·${m}`);
    } else if (!tier) {
      tier = "实验级";
    }
  }
  if (!useOutsider && !selfTested) {
    missing.push("第三条验收：没参与的人用过（usedByOutsider + outsiderUse）或自己实验验证（selfTested + selfTests）");
  }

  const aj = checkAuthorJudge(f);
  if (!aj.ok) missing.push(...aj.missing);

  return {
    ok: missing.length === 0,
    missing,
    tier,
    creationLevel: level,
    author: aj.author,
    judge: aj.judge,
    duplicate,
    reason,
  };
}

/** 写成人能读的几行，供候选卡与入库卡正文用。 */
export function describeCreation(fields = {}) {
  const f = obj(fields) || {};
  const c = checkCreation(f);
  const lines = [];
  lines.push(`- 分级创造：${c.ok ? `过（${c.tier || "未分档"}）` : `未过（缺：${c.missing.join("、")}）`}`);
  if (c.creationLevel) lines.push(`- 创造级别：${c.creationLevel}`);
  if (nonEmpty(f.increment)) lines.push(`- 增量：${text(f.increment)}`);
  if (c.author || c.judge) lines.push(`- 生成者／判者：${c.author || "（未给）"} / ${c.judge || "（未给）"}`);
  if (f.usedByOutsider === true) {
    const u = obj(f.outsiderUse) || {};
    lines.push(
      `- 社会使用级证据：谁=${text(u.who) || "（未给）"}；哪次=${text(u.when) || "（未给）"}；结果=${text(u.result) || "（未给）"}`
    );
  }
  if (f.selfTested === true) {
    const st = obj(f.selfTests) || {};
    lines.push(
      `- 实验级证据：runs=${st.runs ?? "（未给）"}；conditions=${text(st.conditions) || "（未给）"}；readings=${text(st.readings) || "（未给）"}；failures=${text(st.failures) || "（未给）"}`
    );
  }
  return lines;
}
