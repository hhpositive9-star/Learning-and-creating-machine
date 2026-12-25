#!/usr/bin/env node
// dsh-xcj 0.7.8 步 2：时序关系（00-关系-时序.tsv + lib/temporal.js + scripts/temporal.mjs）独立回归。
// 不改 test.mjs（受保护基线文件）；跑：node test-temporal.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  TEMPORAL_FILE_NAME,
  parseTemporalTsv,
  loadTemporal,
  queryTemporal,
} from "./lib/temporal.js";

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS ${name}`);
  } else {
    fail += 1;
    console.log(`FAIL ${name}${detail ? ` · ${detail}` : ""}`);
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "xcj-temporal-"));
const tsvPath = path.join(tmp, TEMPORAL_FILE_NAME);
const header = "关系号\t日期\t源卡/条目\t关系\t目标\t证据\t谁判\t状态";
const rows = [
  "S1\t2026-12-01\t新甲结论\t改口\t旧甲说法\t00-a.md:10\t用户\t生效",
  "S2\t2026-12-02\t旧乙条目\t被取代\t新乙条目\t00-b.md:2-4；00-c.md:1\t用户\t生效",
  "S3\t2026-12-03\t结论丙\t有效\t—\t00-d.md:1\t用户\t生效",
  "S4\t2026-12-04\t说法丁\t矛盾\t说法戊\t00-e.md:1\t用户\t生效",
  "S5\t2026-12-05\t已撤结论\t有效\t—\t00-f.md:1\t用户\t已撤",
  "S6\t2026-12-06\t待核结论\t有效\t—\t00-g.md:1\t用户\t待复核",
];
fs.writeFileSync(tsvPath, `${header}\n${rows.join("\n")}\n`, "utf8");

try {
  // 解析与校验
  const parsed = parseTemporalTsv(`${header}\n${rows.join("\n")}\n`);
  check("temporal：六行合法表解析通过", parsed.ok && parsed.rows.length === 6, JSON.stringify(parsed.errors));

  const badHeader = parseTemporalTsv(`a\tb\tc\n1\t2\t3\n`);
  check("temporal：表头错 fail-closed 报 BAD_HEADER", badHeader.ok === false && badHeader.code === "BAD_HEADER");

  const badDate = parseTemporalTsv(`${header}\nS9\t2026/12/01\t甲\t有效\t—\t00-x.md:1\t用户\t生效\n`);
  check("temporal：日期格式错报行号", badDate.ok === false && badDate.errors.some((e) => e.line === 2 && e.message.includes("日期")));

  const badRel = parseTemporalTsv(`${header}\nS9\t2026-12-01\t甲\t乱写\t—\t00-x.md:1\t用户\t生效\n`);
  check("temporal：未知关系拒收", badRel.ok === false && badRel.errors.some((e) => e.message.includes("关系须为")));

  const badEvidence = parseTemporalTsv(`${header}\nS9\t2026-12-01\t甲\t有效\t—\t没有行号\t用户\t生效\n`);
  check("temporal：证据不是 文件:行 拒收", badEvidence.ok === false && badEvidence.errors.some((e) => e.message.includes("证据须为")));

  const badStatus = parseTemporalTsv(`${header}\nS9\t2026-12-01\t甲\t有效\t—\t00-x.md:1\t用户\t乱写\n`);
  check("temporal：未知状态拒收", badStatus.ok === false && badStatus.errors.some((e) => e.message.includes("状态须为")));

  const dup = parseTemporalTsv(`${header}\nS1\t2026-12-01\t甲\t有效\t—\t00-x.md:1\t用户\t生效\nS1\t2026-12-02\t乙\t有效\t—\t00-y.md:1\t用户\t生效\n`);
  check("temporal：关系号重复拒收", dup.ok === false && dup.errors.some((e) => e.message.includes("重复")));

  // 改口：源新→目标旧
  const q1 = queryTemporal(tmp, "新甲结论");
  check("temporal：改口查当前有效=源", q1.ok && q1.matched.length === 1 && q1.current.length === 1 && q1.current[0].conclusion === "新甲结论");
  check("temporal：改口旧结论去处=目标且写清改口", q1.old.length === 1 && q1.old[0].conclusion === "旧甲说法" && q1.old[0].whereabouts.includes("改口") && q1.old[0].whereabouts.includes("留档"));

  // 被取代：源旧→目标新
  const q2 = queryTemporal(tmp, "旧乙条目");
  check("temporal：被取代查当前有效=目标", q2.ok && q2.current.length === 1 && q2.current[0].conclusion === "新乙条目");
  check("temporal：被取代旧结论去处=源且写清取代", q2.old.length === 1 && q2.old[0].conclusion === "旧乙条目" && q2.old[0].whereabouts.includes("取代") && q2.old[0].whereabouts.includes("留档"));

  // 有效 / 矛盾 / 非生效
  const q3 = queryTemporal(tmp, "结论丙");
  check("temporal：有效关系列为当前有效", q3.ok && q3.current.length === 1 && q3.current[0].conclusion === "结论丙" && q3.old.length === 0);
  const q4 = queryTemporal(tmp, "说法丁");
  check("temporal：矛盾关系只列冲突不选边", q4.ok && q4.conflicts.length === 1 && q4.current.length === 0 && q4.old.length === 0);
  const q5 = queryTemporal(tmp, "已撤结论");
  check("temporal：已撤行不计入当前有效", q5.ok && q5.matched.length === 1 && q5.current.length === 0 && q5.inactive.length === 1);
  const q6 = queryTemporal(tmp, "待核结论");
  check("temporal：待复核行不计入当前有效", q6.ok && q6.matched.length === 1 && q6.current.length === 0 && q6.inactive.length === 1);

  // 多词全部命中、零命中带统计、空题词、--all
  const q7 = queryTemporal(tmp, "旧乙条目 取代");
  check("temporal：多个题词须全部命中（含关系词）", q7.ok && q7.matched.length === 1);
  const q8 = queryTemporal(tmp, "不存在的题");
  check("temporal：零命中返回空并带扫描统计", q8.ok && q8.matched.length === 0 && q8.stats.totalRows === 6 && q8.stats.matched === 0);
  const q9 = queryTemporal(tmp, "");
  check("temporal：空题词不硬查（NO_QUERY）", q9.ok && q9.code === "NO_QUERY" && q9.matched.length === 0);
  const q10 = queryTemporal(tmp, "", { all: true });
  check("temporal：--all 列出全部 6 行", q10.ok && q10.matched.length === 6);

  // 缺表与坏表
  const missingRoot = path.join(tmp, "empty-root");
  fs.mkdirSync(missingRoot);
  const qMissing = queryTemporal(missingRoot, "随便");
  check("temporal：缺表=0 行未登记，不报错", qMissing.ok && qMissing.stats.exists === false && qMissing.stats.matched === 0);
  const badRoot = path.join(tmp, "bad-root");
  fs.mkdirSync(badRoot);
  fs.writeFileSync(path.join(badRoot, TEMPORAL_FILE_NAME), "bad\theader\n", "utf8");
  const qBad = queryTemporal(badRoot, "随便");
  check("temporal：坏表查询 fail-closed 不动结论", qBad.ok === false && qBad.code === "BAD_HEADER");

  // CLI：--verify / 查询 / --json / 用法错 / 坏表 exit 1
  const script = path.join(here, "scripts", "temporal.mjs");
  const run = (argv) => spawnSync(process.execPath, [script, ...argv], { encoding: "utf8", cwd: here });
  const c1 = run(["--root", tmp, "--verify"]);
  check("temporal CLI：--verify 合法表 exit0", c1.status === 0 && c1.stdout.includes("6 行"), c1.stdout + c1.stderr);
  const c2 = run(["--root", tmp, "旧乙条目"]);
  check("temporal CLI：查询打印当前有效与旧结论去处", c2.status === 0 && c2.stdout.includes("当前有效：") && c2.stdout.includes("旧结论去处：") && c2.stdout.includes("新乙条目"));
  const c3 = run(["--root", tmp, "--json", "旧乙条目"]);
  let cj = null;
  try { cj = JSON.parse(c3.stdout); } catch { /* 由断言报错 */ }
  check("temporal CLI：--json 输出可解析且结构齐", c3.status === 0 && cj && cj.ok && Array.isArray(cj.current) && Array.isArray(cj.old) && cj.stats.matched === 1);
  const c4 = run([]);
  check("temporal CLI：缺题词 exit2", c4.status === 2);
  const c5 = run(["--root", badRoot, "--verify"]);
  check("temporal CLI：坏表 --verify exit1 带行号", c5.status === 1 && c5.stdout.includes("第 1 行"), c5.stdout + c5.stderr);
  const c6 = run(["--root", missingRoot, "--verify"]);
  check("temporal CLI：缺表 --verify exit0（可选表）", c6.status === 0 && c6.stdout.includes("缺表"), c6.stdout + c6.stderr);

  // 三件真事回放（在本机本库存在时跑；不存在则跳过，不假绿）
  const realRoot = path.resolve(here, "..", "..", "新夹", "作品", "学习与创造机");
  const realFile = path.join(realRoot, TEMPORAL_FILE_NAME);
  if (fs.existsSync(realFile)) {
    const rv = loadTemporal(realRoot);
    check("回放：真库时序表校验通过（4 行）", rv.ok && rv.rows.length === 4, JSON.stringify(rv.errors));

    const r1 = queryTemporal(realRoot, "撤旧 2B");
    const r1cur = r1.current.map((x) => x.conclusion).join("|");
    const r1old = r1.old.map((x) => `${x.conclusion}→${x.whereabouts}`).join("|");
    check(
      "回放一：撤旧 2B 查出当前有效=张良/韩信重卡＋旧结论去处=两张 1B 半卡留档",
      r1.ok && r1.matched.length === 2 && r1.current.length === 2 && r1cur.includes("张良") && r1cur.includes("韩信") && r1.old.length === 2 && r1old.includes("12-05") && r1old.includes("12-06") && r1old.includes("改口") && r1old.includes("留档"),
      JSON.stringify({ cur: r1cur, old: r1old })
    );
    const r2 = queryTemporal(realRoot, "版权人改写");
    check(
      "回放二：版权人改写查出当前有效=B 站身份戳＋旧值 contributors 去处",
      r2.ok && r2.matched.length === 1 && r2.current.some((x) => x.conclusion.includes("2111268152") && x.conclusion.includes("想出的昵称全存在")) && r2.old.some((x) => x.conclusion.includes("contributors") && x.whereabouts.includes("取代")),
      JSON.stringify({ cur: r2.current.map((x) => x.conclusion), old: r2.old.map((x) => x.conclusion) })
    );
    const r3 = queryTemporal(realRoot, "methodGate worth=不做停");
    check(
      "回放三：methodGate worth=不做停 查出当前有效=判停＋旧行为仍可放行去处",
      r3.ok && r3.matched.length === 1 && r3.current.some((x) => x.conclusion.includes("判停") && x.conclusion.includes("stop:true")) && r3.old.some((x) => x.conclusion.includes("仍可放行") && x.whereabouts.includes("取代")),
      JSON.stringify({ cur: r3.current.map((x) => x.conclusion), old: r3.old.map((x) => x.conclusion) })
    );
  } else {
    console.log(`SKIP 真库回放（未找到 ${realFile}）`);
  }
} finally {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* 清不掉就留着，不影响结果 */
  }
}

console.log(`\n结果：${pass} 过 / ${fail} 败`);
process.exit(fail === 0 ? 0 : 1);
