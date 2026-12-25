// dsh-xcj · 记忆体系步 3：自动沉淀提案（0.7.9）
// 机器只做「守门 + 留档 + 记账」：收一批观察候选（≤5 条），校验出处/可判错/失效条件/置信度，
// 守住预算（单次≤0.5 元、当日累计≤3 元、3 天试跑），把提案草稿写进 15-卡包/00-待验区/。
// 不写正式卡包、不连边、不改人设卡/会话摘要；控卡位仍走 xcj_hand → xcj_take 判放/改/弃。

import fs from "node:fs";
import path from "node:path";

export const DEPOSIT_LIMITS = Object.freeze({
  maxCandidates: 5,
  maxRunCny: 0.5,
  maxDayCny: 3,
  trialDays: 3,
});
export const DEPOSIT_LEDGER_REL = "00-沉淀试跑账.tsv";
export const DEPOSIT_PENDING_REL = "15-卡包/00-待验区";
export const DEPOSIT_LEDGER_HEADER = ["日期", "时间", "窗口", "候选数", "本次费用", "当日累计", "试跑第几天", "落点", "结果"];

function pad(n) {
  return String(n).padStart(2, "0");
}
function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function stamp(d = new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function nonempty(v) {
  return typeof v === "string" && v.trim().length > 0;
}
function normSource(source) {
  const s = String(source || "").trim();
  // 文件:行号（允许行号区间与相对/绝对路径；冒号后必须是正整数）
  const m = s.match(/^(.+?):(\d+)(?:-\d+)?$/);
  if (!m) return null;
  if (!/\.[A-Za-z0-9]+$/.test(m[1].trim()) && !m[1].includes("/") && !m[1].includes("\\")) return null;
  if (Number(m[2]) < 1) return null;
  return s;
}

export function validateCandidate(c, idx = 1) {
  const errors = [];
  if (!c || typeof c !== "object" || Array.isArray(c)) return { ok: false, errors: [`第${idx}条不是对象`] };
  const sentence = String(c.sentence || "").trim();
  if (!sentence) errors.push(`第${idx}条缺 sentence（判据一句）`);
  if (sentence.length > 300) errors.push(`第${idx}条 sentence 超过 300 字`);
  if (!normSource(c.source)) errors.push(`第${idx}条 source 要写成 文件:行号`);
  const falsifiable = String(c.falsifiable ?? c.v1 ?? "").trim();
  if (!falsifiable) errors.push(`第${idx}条缺 falsifiable（可判错的反例）`);
  const failureCondition = String(c.failureCondition ?? c.v2 ?? "").trim();
  if (!failureCondition) errors.push(`第${idx}条缺 failureCondition（失效条件）`);
  const confidence = Number(c.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    errors.push(`第${idx}条 confidence 要是 0–1 的数字`);
  }
  return {
    ok: errors.length === 0,
    errors,
    value: {
      sentence,
      source: String(c.source || "").trim(),
      falsifiable,
      failureCondition,
      confidence: Number.isFinite(confidence) ? confidence : 0,
      kind: nonempty(c.kind) ? String(c.kind).trim() : "",
      branch: nonempty(c.branch) ? String(c.branch).trim() : "",
      note: nonempty(c.note) ? String(c.note).trim() : "",
    },
  };
}

export function validateCandidates(candidates) {
  if (!Array.isArray(candidates)) return { ok: false, errors: ["candidates 必须是数组"], values: [] };
  if (candidates.length === 0) return { ok: false, errors: ["candidates 为空：至少给 1 条观察候选"], values: [] };
  if (candidates.length > DEPOSIT_LIMITS.maxCandidates) {
    return { ok: false, errors: [`一次最多 ${DEPOSIT_LIMITS.maxCandidates} 条候选（这次 ${candidates.length} 条）`], values: [] };
  }
  const errors = [];
  const values = [];
  candidates.forEach((c, i) => {
    const r = validateCandidate(c, i + 1);
    if (!r.ok) errors.push(...r.errors);
    else values.push(r.value);
  });
  return { ok: errors.length === 0, errors, values };
}

export function ledgerPath(root) {
  return path.join(path.resolve(root), DEPOSIT_LEDGER_REL);
}

export function readDepositLedger(root) {
  const file = ledgerPath(root);
  if (!fs.existsSync(file)) return { rows: [], days: [] };
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return { rows: [], days: [] };
  const header = lines[0].split("\t");
  if (header.join("\t") !== DEPOSIT_LEDGER_HEADER.join("\t")) throw new Error("沉淀试跑账表头不符，拒绝追加");
  const rows = [];
  for (const line of lines.slice(1)) {
    const cols = line.split("\t");
    if (cols.length !== DEPOSIT_LEDGER_HEADER.length) continue;
    rows.push({
      date: cols[0],
      time: cols[1],
      window: cols[2],
      count: Number(cols[3]) || 0,
      cost: Number(cols[4]) || 0,
      dayTotal: Number(cols[5]) || 0,
      trialDay: Number(cols[6]) || 0,
      file: cols[7],
      result: cols[8],
    });
  }
  const days = Array.from(new Set(rows.map((r) => r.date))).sort();
  return { rows, days };
}

export function dayCost(root, date) {
  const { rows } = readDepositLedger(root);
  return rows.filter((r) => r.date === date).reduce((s, r) => s + r.cost, 0);
}

export function evaluateDepositTrial(root) {
  const { rows, days } = readDepositLedger(root);
  const totalCost = rows.reduce((s, r) => s + r.cost, 0);
  return {
    days: days.length,
    dates: days,
    runs: rows.length,
    candidates: rows.reduce((s, r) => s + r.count, 0),
    totalCost: Number(totalCost.toFixed(6)),
    maxDayCost: Number(Math.max(0, ...rows.map((r) => r.dayTotal)).toFixed(6)),
    withinTrial: days.length <= DEPOSIT_LIMITS.trialDays,
  };
}

export function runDeposit({
  root,
  window: windowName,
  candidates,
  costCny = 0,
  date,
  now = new Date(),
} = {}) {
  if (!root) throw new Error("runDeposit: 缺 root");
  const kitRoot = path.resolve(root);
  if (!nonempty(windowName)) return { ok: false, code: "BAD_WINDOW", message: "缺 window（哪个定时窗跑的，如 日记22:30）" };
  const checked = validateCandidates(candidates);
  if (!checked.ok) return { ok: false, code: "BAD_CANDIDATES", message: checked.errors.join("；"), errors: checked.errors };
  const cost = Number(costCny);
  if (!Number.isFinite(cost) || cost < 0) return { ok: false, code: "BAD_COST", message: "costCny 要是 ≥0 的数字" };
  if (cost > DEPOSIT_LIMITS.maxRunCny) {
    return { ok: false, code: "SINGLE_BUDGET", message: `单次费用 ${cost} 元 > 上限 ${DEPOSIT_LIMITS.maxRunCny} 元：停，不写草案` };
  }
  const day = date || localDate(now);
  let ledger;
  try {
    ledger = readDepositLedger(kitRoot);
  } catch (err) {
    return { ok: false, code: "BAD_LEDGER", message: err?.message || String(err) };
  }
  const already = ledger.rows.filter((r) => r.date === day).reduce((s, r) => s + r.cost, 0);
  const dayTotal = Math.round((already + cost) * 1e6) / 1e6;
  if (dayTotal > DEPOSIT_LIMITS.maxDayCny) {
    return { ok: false, code: "DAILY_BUDGET", message: `当日累计 ${dayTotal} 元 > 上限 ${DEPOSIT_LIMITS.maxDayCny} 元：停，不写草案` };
  }
  const trialDay = ledger.days.includes(day) ? ledger.days.length : ledger.days.length + 1;
  if (trialDay > DEPOSIT_LIMITS.trialDays) {
    return { ok: false, code: "TRIAL_ENDED", message: `3 天试跑已满（已有 ${ledger.days.length} 天）：先评估，不再自动沉淀` };
  }
  const pendingDir = path.join(kitRoot, ...DEPOSIT_PENDING_REL.split("/"));
  fs.mkdirSync(pendingDir, { recursive: true });
  let seq = 1;
  for (;;) {
    const name = `沉淀-${day}-${seq}.md`;
    if (!fs.existsSync(path.join(pendingDir, name))) {
      const fileName = name;
      const rel = `${DEPOSIT_PENDING_REL}/${fileName}`;
      const lines = [
        `# 沉淀提案草稿（待控卡位判）· ${day} · 窗：${windowName}`,
        "",
        "> 状态：**待判**（草稿，不是卡；不进 15-卡包正式层，不连边，不动人设卡/会话摘要）",
        `> 来源窗：${windowName}｜费用：${cost} 元｜当日累计：${dayTotal} 元｜试跑第 ${trialDay}/${DEPOSIT_LIMITS.trialDays} 天`,
        `> 下一步：控卡位逐条用 \`xcj_hand\` 做成候选卡（带 dedup＋practice），再用 \`xcj_take\` 判 放/改/弃（双门照旧）。`,
        "",
      ];
      checked.values.forEach((c, i) => {
        lines.push(`## 候选 ${i + 1}`, "", `- 判据一句：${c.sentence}`, `- 出处：${c.source}`, `- 可判错（反例）：${c.falsifiable}`, `- 失效条件：${c.failureCondition}`, `- 置信度：${c.confidence}`);
        if (c.kind) lines.push(`- 卡种（候选）：${c.kind}`);
        if (c.branch) lines.push(`- 候选枝位：${c.branch}`);
        if (c.note) lines.push(`- 备注：${c.note}`);
        lines.push("- 控卡位判决：待判", "");
      });
      const draft = lines.join("\n") + "\n";
      fs.writeFileSync(path.join(pendingDir, fileName), draft, "utf8");
      const lp = ledgerPath(kitRoot);
      if (!fs.existsSync(lp)) fs.writeFileSync(lp, DEPOSIT_LEDGER_HEADER.join("\t") + "\n", "utf8");
      const row = [day, stamp(now), windowName, String(checked.values.length), String(cost), String(dayTotal), String(trialDay), rel, "草稿已写·待判"].join("\t");
      fs.appendFileSync(lp, row + "\n", "utf8");
      return {
        ok: true,
        draftFile: path.join(pendingDir, fileName),
        rel,
        bytes: Buffer.byteLength(draft, "utf8"),
        ledger: lp,
        dayTotal,
        trialDay,
        count: checked.values.length,
      };
    }
    seq += 1;
  }
}
