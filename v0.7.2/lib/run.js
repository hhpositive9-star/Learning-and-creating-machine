// dsh-xcj · 流水线引擎（run）——八步，维护之后回立网，成环。
//
// 两步分开：**筛**（有判据、机器自动判）和**尺**（价值判断，外挂大模型/人）。
// 每步先跑筛：不过就 blocked，不进下一步；过了才把「尺」递给控卡位。
// 判不判、放不放、弃不弃，最终由控卡位；但「有出处吗、三条齐吗」这种筛，机器自己拧。
//
// 八步对应 `00-图-全流程-20261209.md` 的流水线：
//   立网 → 抓取 → 校验 → 融入 → 入库 → 长大 → 创造 → 维护 →（回立网）
import fs from "node:fs";
import path from "node:path";
import { checkIntake } from "./intake.js";

export const STATE_FILE = "00-流水线状态.tsv";
const HEADER = "阶段\t时间\t谁\t备注";

export const STAGES = [
  {
    id: "立网",
    machine: "骨：类目表/边表/卡格式在三张模板里，账已开（xcj_init 已建）。",
    judge: "骨架够不够用；要不要先补类目或加一条边。",
    next: "xcj_lookup（有料可查）或直接「抓取」",
  },
  {
    id: "抓取",
    machine: "查料或等料；选中的一段话交给 xcj_hand 做成候选卡。",
    judge: "这段值不值得做成卡。",
    next: "xcj_hand",
  },
  {
    id: "校验",
    machine: "先跑筛：出处／枝位／能不能判真假，缺一条就打回。",
    judge: "三条够不够；缺哪条该补还是该弃。",
    next: "xcj_hand → xcj_take",
  },
  {
    id: "融入",
    machine: "先跑筛：必须有枝位；连不上就记孤卡，不许硬编边。",
    judge: "挂哪枝、连谁、为什么连。",
    next: "xcj_take",
  },
  {
    id: "入库",
    machine: "先跑筛：控卡位必须已经判过（judged=true），否则不收；0.7.2 开关打开时放／改还要过入库双门（查重＋实践），缺门只进 15-卡包/00-待验区/。",
    judge: "放／改／弃，一句话理由。",
    next: "xcj_ledger（补记）或 xcj_doctor（复核）",
  },
  {
    id: "长大",
    machine: "xcj_doctor 报每层 md 数；同类满 3 提示该合中卡。",
    judge: "该不该合中卡、该不该立大卡。",
    next: "xcj_doctor",
  },
  {
    id: "创造",
    machine: "先跑筛：查四层（库／别人／人类／世界，每层答出「空在哪」）＋三条验收（能被判错／失效条件／没参与的人用过 或 自己实验验证）＋0.7.2 开关打开时入库双门（查重＋实践），缺一条不算造完。",
    judge: "四层空在哪答不答得全；撞不撞得出第三句；三条验得实不实。",
    next: "xcj_hand → xcj_take",
  },
  {
    id: "维护",
    machine: "xcj_doctor 查根层／入口／账文件／成长计数。",
    judge: "哪处红先修、哪条过期降档。",
    next: "xcj_run（回立网，开始下一轮）",
  },
];

function has(v) {
  return v !== undefined && v !== null && String(v).trim().length > 0;
}

// 机械筛：有判据的自动判；判不了（价值问题）的返回 ok=true，交给控卡位。
export function gateCheck(stageId, card = {}, options = {}) {
  switch (stageId) {
    case "校验": {
      const missing = [];
      if (!has(card.source)) missing.push("出处（文件:行号）");
      if (!has(card.branch)) missing.push("枝位");
      if (card.canJudge === undefined) missing.push("能不能判真假");
      return missing.length ? { ok: false, why: `缺：${missing.join("、")}` } : { ok: true, why: "三问齐" };
    }
    case "融入": {
      if (!has(card.branch)) return { ok: false, why: "缺：枝位（挂哪枝）；连不上就记孤卡，不许硬编边" };
      return { ok: true, why: "有枝位" };
    }
    case "入库": {
      if (card.judged !== true) return { ok: false, why: "还没判过——先让控卡位回「放／改／弃」，judged=true 才收" };
      return { ok: true, why: "控卡位判过" };
    }
    case "创造": {
      const missing = [];
      const four = card.fourLayer && typeof card.fourLayer === "object" ? card.fourLayer : {};
      for (const layer of ["库", "别人", "人类", "世界"]) {
        if (!has(four[layer])) missing.push(`四层·${layer}`);
      }
      if (card.falsifiable !== true) missing.push("能被判错");
      if (!has(card.failureCondition)) missing.push("失效条件");
      // 第三条「没参与的人用一次」或「自己实验做验证」二选一。
      if (card.usedByOutsider !== true && card.selfTested !== true) missing.push("没参与的人用过／自己实验验证（二选一）");
      if (options && options.intakeGate === true) {
        const intake = checkIntake(card);
        if (!intake.ok) missing.push(`入库双门：${intake.missing.join("、")}`);
      }
      return missing.length
        ? { ok: false, why: `缺：${missing.join("、")}` }
        : { ok: true, why: "四层齐 + 三条齐" };
    }
    default:
      return { ok: true, why: "这步没有机械闸（由控卡位判）" };
  }
}

function nowLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function readState(root) {
  const f = path.join(root, STATE_FILE);
  if (!fs.existsSync(f)) return { file: f, hasHeader: false, rows: [] };
  const lines = fs.readFileSync(f, "utf8").split(/\r?\n/).filter((l) => l.trim().length > 0);
  const hasHeader = lines.length > 0 && lines[0].startsWith("阶段");
  return { file: f, hasHeader, rows: hasHeader ? lines.slice(1) : lines };
}

export function appendState(root, { stage, who = "", note = "" }) {
  const f = path.join(root, STATE_FILE);
  if (!fs.existsSync(f)) fs.writeFileSync(f, HEADER + "\n", "utf8");
  const line = [stage, nowLocal(), who, note].join("\t");
  fs.appendFileSync(f, line + "\n", "utf8");
  return { file: f, line };
}

export function runStep(root, { stage, note = "", who = "", card = {}, intakeGate = false } = {}) {
  const state = readState(root);
  const last = state.rows.length > 0 ? state.rows[state.rows.length - 1].split("\t")[0] : "";

  let idx;
  if (stage) {
    idx = STAGES.findIndex((s) => s.id === stage);
    if (idx < 0) throw new Error(`xcj_run: 不认识的阶段「${stage}」——只有：${STAGES.map((s) => s.id).join("、")}`);
  } else {
    const li = STAGES.findIndex((s) => s.id === last);
    idx = li < 0 ? 0 : (li + 1) % STAGES.length;
  }

  const cur = STAGES[idx];
  const gate = gateCheck(cur.id, card, { intakeGate: intakeGate === true });
  const mark = gate.ok ? note : `${note}${note ? " " : ""}[blocked] ${gate.why}`;
  const appended = appendState(root, { stage: cur.id, who, note: mark });
  return {
    id: cur.id,
    index: idx + 1,
    total: STAGES.length,
    machine: cur.machine,
    judge: cur.judge,
    next: cur.next,
    gate,
    blocked: !gate.ok,
    lastStage: last || "（空）",
    stateFile: state.file,
    line: appended.line,
  };
}
