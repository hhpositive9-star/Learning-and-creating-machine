// dsh-xcj 0.7.2 · RSI 第二步：入库双门（0.7.1a）纯逻辑
//
// 门一·查重：库内 xcj_lookup + 库外 xcj_check4 / web_search。
//   必须记：查询词、库内统计（扫了多少文件、命中多少）、库外统计（几个源成功／共几个、命中多少）、
//   与旧卡关系（重复／部分重叠／新）。零命中也要带统计。
// 门二·实践：二选一——
//   real（真实任务）：who 谁、when 哪次、result 结果；
//   experiment（可复现实验）：command 命令、script 脚本或步骤、readings 读数。
//   别的模型说好、讲得通，都不算实践。
//
// 机器只查「字段齐不齐、统计有没有」；证据真假、要不要放，归控卡位判。

export const DEDUP_RELATIONS = Object.freeze(["重复", "部分重叠", "新"]);
export const PRACTICE_TYPES = Object.freeze(["real", "experiment"]);

function text(v) {
  return typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : String(v).trim();
}

function nonEmpty(v) {
  return text(v).length > 0;
}

function intOrNull(v) {
  return typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) && v >= 0 ? v : null;
}

function obj(v) {
  return v && typeof v === "object" && !Array.isArray(v) ? v : null;
}

/**
 * 检查一张候选卡的两门证据齐不齐。
 * 返回 { ok, missing[], gate1{ok,missing}, gate2{ok,missing} }；缺项写成人能看懂的一句。
 */
export function checkIntake(fields = {}) {
  const f = fields && typeof fields === "object" ? fields : {};
  const missing = [];
  const g1 = [];
  const g2 = [];
  const dedup = obj(f.dedup);
  if (!dedup) {
    missing.push("门一·查重（dedup）");
    g1.push("缺 dedup");
  } else {
    if (!nonEmpty(dedup.query)) {
      missing.push("门一·查询词（dedup.query）");
      g1.push("缺查询词");
    }
    const inside = obj(dedup.inside);
    if (!inside || intOrNull(inside.files) === null || intOrNull(inside.hits) === null) {
      missing.push("门一·库内统计（dedup.inside.files 与 hits 须为非负整数）");
      g1.push("缺库内统计");
    } else if (inside.hits === 0 && inside.files < 1) {
      missing.push("门一·库内零命中统计（dedup.inside.files 须≥1）");
      g1.push("零命中无统计");
    } else if (inside.hits > 0 && inside.files < 1) {
      missing.push("门一·库内统计（dedup.inside.files 须≥1）");
      g1.push("库内统计无效");
    }
    const outside = obj(dedup.outside);
    if (
      !outside ||
      intOrNull(outside.ok) === null ||
      intOrNull(outside.total) === null ||
      intOrNull(outside.hits) === null
    ) {
      missing.push("门一·库外统计（dedup.outside.ok、total 与 hits 须为非负整数）");
      g1.push("缺库外统计");
    } else if (outside.total < 1 || outside.ok > outside.total) {
      missing.push("门一·库外统计（dedup.outside 须 total≥1 且 ok≤total）");
      g1.push("库外统计无效");
    } else if (outside.hits === 0 && outside.ok < 1) {
      missing.push("门一·库外零命中统计（dedup.outside.ok 须≥1）");
      g1.push("零命中无成功源");
    } else if (outside.hits > 0 && outside.ok < 1) {
      missing.push("门一·库外统计（dedup.outside.ok 须≥1）");
      g1.push("库外统计无效");
    }
    if (!DEDUP_RELATIONS.includes(text(dedup.relation))) {
      missing.push(`门一·与旧卡关系（dedup.relation 只能 ${DEDUP_RELATIONS.join("/")}）`);
      g1.push("缺与旧卡关系");
    }
  }

  const practice = obj(f.practice);
  if (!practice) {
    missing.push("门二·实践（practice）");
    g2.push("缺 practice");
  } else {
    const type = text(practice.type);
    if (!PRACTICE_TYPES.includes(type)) {
      missing.push("门二·实践类型（practice.type 只能 real 或 experiment；别的模型说好不算实践）");
      g2.push("实践类型不对");
    } else if (type === "real") {
      for (const k of ["who", "when", "result"]) {
        if (!nonEmpty(practice[k])) {
          missing.push(`门二·真实任务（practice.${k}）`);
          g2.push("真实任务缺字段");
        }
      }
    } else {
      for (const k of ["command", "script", "readings"]) {
        if (!nonEmpty(practice[k])) {
          missing.push(`门二·可复现实验（practice.${k}）`);
          g2.push("实验缺字段");
        }
      }
    }
  }

  return {
    ok: missing.length === 0,
    missing,
    gate1: { ok: g1.length === 0, missing: g1 },
    gate2: { ok: g2.length === 0, missing: g2 },
  };
}

/** 把两门证据写成人能读的几行，供 xcj_hand 候选卡和入库卡正文用。 */
export function describeIntake(fields = {}) {
  const f = fields && typeof fields === "object" ? fields : {};
  const gate = checkIntake(f);
  const lines = [];
  lines.push(`- 入库双门：${gate.ok ? "齐" : `未过（缺：${gate.missing.join("、")}）`}`);
  const dedup = obj(f.dedup);
  if (dedup) {
    const inside = obj(dedup.inside) || {};
    const outside = obj(dedup.outside) || {};
    lines.push(
      `- 门一·查重：查询词=${text(dedup.query) || "（未给）"}；库内 files=${inside.files ?? "（未给）"} hits=${inside.hits ?? "（未给）"}；` +
        `库外 ${outside.ok ?? "（未给）"}/${outside.total ?? "（未给）"} 源 hits=${outside.hits ?? "（未给）"}；` +
        `与旧卡关系=${text(dedup.relation) || "（未给）"}`
    );
  }
  const practice = obj(f.practice);
  if (practice) {
    const type = text(practice.type);
    if (type === "real") {
      lines.push(
        `- 门二·实践：真实任务；谁=${text(practice.who) || "（未给）"}；哪次=${text(practice.when) || "（未给）"}；结果=${text(practice.result) || "（未给）"}`
      );
    } else if (type === "experiment") {
      lines.push(
        `- 门二·实践：可复现实验；命令=${text(practice.command) || "（未给）"}；脚本=${text(practice.script) || "（未给）"}；读数=${text(practice.readings) || "（未给）"}`
      );
    } else {
      lines.push(`- 门二·实践：类型=${type || "（未给）"}（只能 real 或 experiment）`);
    }
  }
  return lines;
}
