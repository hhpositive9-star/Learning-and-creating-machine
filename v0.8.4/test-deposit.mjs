// 0.7.9 自动沉淀独立回归（常驻后；不碰受保护的 test.mjs；临时库，跑完清理）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEPOSIT_LIMITS, evaluateDepositTrial, readDepositLedger, runDeposit, validateCandidate } from "./lib/deposit.js";
let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) {
    pass += 1;
    console.log("  ok  " + name);
  } else {
    fail += 1;
    console.log("  FAIL " + name + (detail ? " :: " + detail : ""));
  }
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xcj-deposit-"));
const base = {
  sentence: "候选判据一句",
  source: "00-入口-学习与创造机.md:12",
  falsifiable: "反例：看到 X 仍成立",
  failureCondition: "当 Y 出现时失效",
  confidence: 0.7,
};
try {
  const cases = [
    ["缺 sentence 拒", { ...base, sentence: "" }, false],
    ["坏出处拒", { ...base, source: "没有行号" }, false],
    ["行号0拒", { ...base, source: "a.md:0" }, false],
    ["缺失效条件拒", { ...base, failureCondition: "" }, false],
    ["置信度>1拒", { ...base, confidence: 1.2 }, false],
    ["好候选过", base, true],
  ];
  for (const [name, c, want] of cases) {
    const r = validateCandidate(c);
    check("校验：" + name, r.ok === want, JSON.stringify(r.errors));
  }
  const tooMany = Array.from({ length: 6 }, () => base);
  const r0 = runDeposit({ root, window: "日记22:30", candidates: tooMany, costCny: 0.1 });
  check("预算/上限：6条拒", r0.ok === false && r0.code === "BAD_CANDIDATES");
  const r1 = runDeposit({ root, window: "日记22:30", candidates: [base], costCny: 0.51 });
  check("预算：单次>0.5拒", r1.ok === false && r1.code === "SINGLE_BUDGET");
  const r2 = runDeposit({ root, window: "日记22:30", candidates: [base], costCny: 0.2, date: "2026-12-22" });
  check("正常：写草案+账", r2.ok === true && fs.existsSync(r2.draftFile) && r2.rel.startsWith("15-卡包/00-待验区/") && r2.trialDay === 1);
  const draft = fs.readFileSync(r2.draftFile, "utf8");
  check("草案含必需字段且不是正式卡", draft.includes("出处") && draft.includes("失效条件") && draft.includes("置信度") && draft.includes("待判"));
  const r3 = runDeposit({ root, window: "日记22:30", candidates: [base], costCny: 0.2, date: "2026-12-22" });
  check("同日第二跑：序号递增", r3.ok === true && r3.rel.endsWith("沉淀-2026-12-22-2.md") && r3.dayTotal === 0.4);
  const budgetRoot = fs.mkdtempSync(path.join(os.tmpdir(), "xcj-deposit-budget-"));
  try {
    for (let i = 0; i < 6; i += 1) {
      const okRun = runDeposit({ root: budgetRoot, window: "日记22:30", candidates: [base], costCny: 0.5, date: "2026-12-22" });
      if (!okRun.ok) throw new Error("预算测试准备失败：" + okRun.code);
    }
    const over = runDeposit({ root: budgetRoot, window: "日记22:30", candidates: [base], costCny: 0.01, date: "2026-12-22" });
    check("预算：当日累计>3拒", over.ok === false && over.code === "DAILY_BUDGET", JSON.stringify(over));
  } finally {
    fs.rmSync(budgetRoot, { recursive: true, force: true });
  }
  const r5 = runDeposit({ root, window: "日记22:30", candidates: [base], costCny: 0.1, date: "2026-12-23" });
  const r6 = runDeposit({ root, window: "日记22:30", candidates: [base], costCny: 0.1, date: "2026-12-24" });
  const r7 = runDeposit({ root, window: "日记22:30", candidates: [base], costCny: 0.1, date: "2026-12-25" });
  const r8 = runDeposit({ root, window: "日记22:30", candidates: [base], costCny: 0.1, date: "2026-12-26" });
  check("常驻：第2/3/4/5天照常，不再有3天封顶", r5.ok && r6.ok && r6.trialDay === 3 && r7.ok && r7.trialDay === 4 && r8.ok && r8.trialDay === 5, JSON.stringify([r5.code, r6.code, r6.trialDay, r7, r8.code, r8.trialDay]));
  const led = readDepositLedger(root);
  check("试跑账：列数与表头一致", led.rows.length === 6 && led.days.length === 5, JSON.stringify({ rows: led.rows.length, days: led.days.length }));
  const ev = evaluateDepositTrial(root);
  check("评估：天数/费用/无 withinTrial 旧字段", ev.days === 5 && ev.candidates === 6 && Math.abs(ev.totalCost - 0.8) < 1e-9 && !("withinTrial" in ev), JSON.stringify(ev));
  check("上限常量：只留三条硬上限", DEPOSIT_LIMITS.maxCandidates === 5 && DEPOSIT_LIMITS.maxRunCny === 0.5 && DEPOSIT_LIMITS.maxDayCny === 3 && !("trialDays" in DEPOSIT_LIMITS));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(`\n结果：${pass} 过 / ${fail} 败`);
process.exit(fail === 0 ? 0 : 1);
