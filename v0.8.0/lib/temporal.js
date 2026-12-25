// dsh-xcj · 记忆体系步 2：时序关系（只读；不改原文、不改边表、不自动重写老卡）
// 契约：00-关系-时序.tsv，8 列固定表头：
//   关系号｜日期｜源卡/条目｜关系｜目标｜证据(文件:行)｜谁判｜状态
// 三种关系方向（脚本按此解释，登记时照此填）：
//   改口：源＝新说法/新卡，目标＝被改口的旧说法/旧卡；当前有效＝源，旧结论去处＝目标
//   被取代：源＝被取代的旧条目，目标＝取代它的新条目；当前有效＝目标，旧结论去处＝源
//   有效：源＝当前有效结论（目标可填适用范围，填「—」）
//   矛盾：源与目标冲突、尚无裁决；只列冲突，不替控卡位选
// 状态：生效＝这条关系现在算数；已撤＝登记撤销、不参与解释；待复核＝挂起，不算当前有效

import fs from "node:fs";
import path from "node:path";

export const TEMPORAL_FILE_NAME = "00-关系-时序.tsv";
export const TEMPORAL_COLUMNS = Object.freeze([
  "关系号",
  "日期",
  "源卡/条目",
  "关系",
  "目标",
  "证据",
  "谁判",
  "状态",
]);
export const TEMPORAL_RELATIONS = Object.freeze(["有效", "被取代", "矛盾", "改口"]);
export const TEMPORAL_STATUSES = Object.freeze(["生效", "已撤", "待复核"]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LINE_SPEC_RE = /^\d+(?:\s*[-–—,，]\s*\d+)*$/;

export function temporalFilePath(root, opts = {}) {
  if (opts.file) return path.resolve(opts.file);
  return path.join(path.resolve(root), TEMPORAL_FILE_NAME);
}

function splitEvidence(evidence) {
  return String(evidence ?? "")
    .split(/[;；]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function evidencePartOk(part) {
  const idx = Math.max(part.lastIndexOf(":"), part.lastIndexOf("："));
  if (idx <= 0) return false;
  const file = part.slice(0, idx).trim();
  const spec = part.slice(idx + 1).trim();
  return Boolean(file) && LINE_SPEC_RE.test(spec);
}

/** 解析并校验时序关系表。任何一行不合格都 fail-closed：ok=false、errors 带行号。 */
export function parseTemporalTsv(text) {
  const raw = String(text ?? "").replace(/^\uFEFF/, "").split(/\r?\n/);
  const content = raw
    .map((line, i) => ({ text: line, line: i + 1 }))
    .filter((x) => x.text.trim() && !x.text.trimStart().startsWith("#"));
  if (!content.length) {
    return { ok: false, code: "EMPTY", header: [], rows: [], errors: [{ line: 0, message: "表为空" }] };
  }
  const header = content[0].text.split("\t").map((s) => s.trim());
  if (
    header.length !== TEMPORAL_COLUMNS.length ||
    !TEMPORAL_COLUMNS.every((name, i) => header[i] === name)
  ) {
    return {
      ok: false,
      code: "BAD_HEADER",
      header,
      rows: [],
      errors: [
        {
          line: content[0].line,
          message: `表头须为 8 列：${TEMPORAL_COLUMNS.join("｜")}；实际：${header.join("｜")}`,
        },
      ],
    };
  }
  const rows = [];
  const errors = [];
  const seen = new Set();
  for (const item of content.slice(1)) {
    const cells = item.text.split("\t").map((s) => s.trim());
    const fail = (message) => errors.push({ line: item.line, message });
    if (cells.length !== TEMPORAL_COLUMNS.length) {
      fail(`列数 ${cells.length}，应为 ${TEMPORAL_COLUMNS.length}`);
      continue;
    }
    const [id, date, source, relation, target, evidence, judge, status] = cells;
    if (!id) fail("关系号为空");
    else if (seen.has(id)) fail(`关系号重复：${id}`);
    else seen.add(id);
    if (!DATE_RE.test(date)) fail(`日期须为 YYYY-MM-DD：${date || "（空）"}`);
    if (!source) fail("源卡/条目为空");
    if (!TEMPORAL_RELATIONS.includes(relation)) {
      fail(`关系须为 ${TEMPORAL_RELATIONS.join("/")}：${relation || "（空）"}`);
    }
    if (!target) fail("目标为空（有效关系无目标可填「—」）");
    const parts = splitEvidence(evidence);
    if (!parts.length) fail("证据为空（须写 文件:行，多个用「；」分）");
    else if (!parts.every(evidencePartOk)) fail(`证据须为 文件:行：${evidence}`);
    if (!judge) fail("谁判为空");
    if (!TEMPORAL_STATUSES.includes(status)) {
      fail(`状态须为 ${TEMPORAL_STATUSES.join("/")}：${status || "（空）"}`);
    }
    rows.push({
      id,
      date,
      source,
      relation,
      target,
      evidence,
      judge,
      status,
      line: item.line,
    });
  }
  return { ok: errors.length === 0, code: errors.length ? "BAD_ROW" : "OK", header, rows, errors };
}

export function loadTemporal(root, opts = {}) {
  const file = temporalFilePath(root, opts);
  if (!fs.existsSync(file)) {
    return { ok: true, exists: false, code: "NO_TABLE", file, rows: [], errors: [] };
  }
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    return {
      ok: false,
      exists: true,
      code: "READ_ERROR",
      file,
      rows: [],
      errors: [{ line: 0, message: `读表失败：${error?.message || String(error)}` }],
    };
  }
  const parsed = parseTemporalTsv(text);
  return { ...parsed, exists: true, file };
}

/**
 * 按题查：query 以空白分词，每个词都要在行内某列出现（大小写不敏感）。
 * 返回 matched 原行 + 解释出来的 current（当前有效结论）/ old（旧结论去处）/ conflicts / inactive。
 */
export function queryTemporal(root, query, opts = {}) {
  const loaded = loadTemporal(root, opts);
  if (!loaded.ok) {
    return {
      ok: false,
      code: loaded.code,
      file: loaded.file,
      errors: loaded.errors,
      matched: [],
      current: [],
      old: [],
      conflicts: [],
      inactive: [],
      stats: { file: loaded.file, exists: loaded.exists, totalRows: loaded.rows.length, matched: 0, terms: [], query: String(query ?? "") },
    };
  }
  const q = String(query ?? "").trim();
  const terms = opts.all ? [] : q.split(/\s+/).filter(Boolean);
  const stats = {
    file: loaded.file,
    exists: loaded.exists,
    totalRows: loaded.rows.length,
    matched: 0,
    terms,
    query: q,
  };
  if (!opts.all && !terms.length) {
    return {
      ok: true,
      code: "NO_QUERY",
      file: loaded.file,
      matched: [],
      current: [],
      old: [],
      conflicts: [],
      inactive: [],
      stats,
      message: "query 为空：给一个题词（或用 --all 列出全表）",
    };
  }
  const matched = loaded.rows.filter((row) => {
    if (!terms.length) return true;
    const hay = [row.id, row.date, row.source, row.relation, row.target, row.evidence, row.judge, row.status]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => hay.includes(term.toLowerCase()));
  });
  const currentMap = new Map();
  const oldMap = new Map();
  const conflicts = [];
  const inactive = [];
  const addCurrent = (row, conclusion, rule) => {
    if (!currentMap.has(conclusion)) {
      currentMap.set(conclusion, {
        conclusion,
        date: row.date,
        judge: row.judge,
        evidence: row.evidence,
        relation: row.relation,
        rule,
        rowId: row.id,
      });
    }
  };
  const addOld = (row, conclusion, whereabouts) => {
    if (!oldMap.has(conclusion)) {
      oldMap.set(conclusion, {
        conclusion,
        whereabouts,
        date: row.date,
        judge: row.judge,
        evidence: row.evidence,
        relation: row.relation,
        rowId: row.id,
      });
    }
  };
  for (const row of matched) {
    if (row.status !== "生效") {
      inactive.push(row);
      continue;
    }
    if (row.relation === "改口") {
      addCurrent(row, row.source, "改口：源是新说法，当前有效");
      addOld(
        row,
        row.target,
        `已被「${row.source}」改口；旧说留档，不再当当前结论（${row.date}，${row.judge}）`
      );
    } else if (row.relation === "被取代") {
      addCurrent(row, row.target, "被取代：目标是新条目，当前有效");
      addOld(
        row,
        row.source,
        `已被「${row.target}」取代；旧说留档，不再当当前结论（${row.date}，${row.judge}）`
      );
    } else if (row.relation === "矛盾") {
      conflicts.push({
        a: row.source,
        b: row.target,
        date: row.date,
        judge: row.judge,
        evidence: row.evidence,
        rowId: row.id,
      });
    } else if (row.relation === "有效") {
      addCurrent(row, row.source, "有效：源即当前有效结论");
    }
  }
  return {
    ok: true,
    code: "OK",
    file: loaded.file,
    matched,
    current: Array.from(currentMap.values()),
    old: Array.from(oldMap.values()),
    conflicts,
    inactive,
    stats: { ...stats, matched: matched.length },
  };
}
