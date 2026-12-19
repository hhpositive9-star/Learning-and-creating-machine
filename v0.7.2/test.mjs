// dsh-xcj 纯逻辑自测（不碰 @deepseek-ai/dsh-tools，所以不需要宿主也能跑）。
// 跑法：node test.mjs（任意目录、任意系统；不依赖真实库）
// 临时目录可用 XCJ_TEST_TMP 指定；受限沙箱里系统 temp 不可写时自动退回当前目录/插件目录。

import { listFiles, resolveRoots, searchFiles } from "./lib/scan.js";
import {
  parseRss,
  buildSearchUrl,
  parseSo,
  parseHn,
  parseStack,
  parseCrossref,
  parseGithub,
  searchMulti,
  DEFAULT_SOURCES,
} from "./lib/net.js";
import {
  createGuardState,
  evaluateGuard,
  isCardTool,
  isNetTool,
  isLinkTool,
} from "./lib/guard.js";
import { findOrphans, findDecay, writeDecay } from "./lib/maint.js";
import {
  DEFAULT_SETTINGS,
  composePrompt,
  readXcjConfig,
  usageRules,
  validateSettingPatch,
} from "./lib/settings.js";
import {
  AUTHOR,
  IDENTITY_DATE,
  IDENTITY_SCHEMA,
  buildIdentity,
  identityLine,
  verifyIdentity,
} from "./lib/identity.js";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  appendFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, isAbsolute, dirname } from "node:path";
import { fileURLToPath } from "node:url";

let pass = 0;
let fail = 0;
const tmpDirs = [];

function check(name, ok, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS ${name}${detail ? " · " + detail : ""}`);
  } else {
    fail += 1;
    console.log(`FAIL ${name}${detail ? " · " + detail : ""}`);
  }
}

// 临时目录：XCJ_TEST_TMP → 系统临时目录 → 当前目录 → 插件目录（有的沙箱会拒绝系统 temp）
function makeTmp(prefix) {
  const tries = [];
  if (process.env.XCJ_TEST_TMP) tries.push(process.env.XCJ_TEST_TMP);
  tries.push(tmpdir(), process.cwd(), dirname(fileURLToPath(import.meta.url)));
  let last;
  for (const base of tries) {
    try {
      const dir = mkdtempSync(join(base, prefix));
      tmpDirs.push(dir);
      return dir;
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`test: 找不到可写的临时目录（试过 ${tries.join(" / ")}）: ${last?.message || last}`);
}

// ── 扫描（scan.js）：自造一棵小树，换机器/换路径照样能测 ──
const KIT_ROOT = makeTmp("dsn-xcj-scan-");
mkdirSync(join(KIT_ROOT, "00-动作层"), { recursive: true });
writeFileSync(join(KIT_ROOT, "00-动作层", "页一.md"), "第一行\n先立网是第一步\n看到什么算成\n00-动作层\n", "utf8");
mkdirSync(join(KIT_ROOT, "15-卡包"), { recursive: true });
writeFileSync(join(KIT_ROOT, "15-卡包", "页二.md"), "甲\n乙\n", "utf8");
for (let i = 3; i < 13; i++) writeFileSync(join(KIT_ROOT, "15-卡包", `页${i}.md`), "填充\n", "utf8");

const all = listFiles([KIT_ROOT], { maxFiles: 100000 });
check("目录 walk 到全部文件", all.files.length === 12, `files=${all.files.length} dirs=${all.dirs.length}`);
check("默认上限不截断小树", all.truncated === false);

const capped = listFiles([KIT_ROOT], { maxFiles: 5 });
check("上限保护生效（强制 5）", capped.truncated === true && capped.files.length === 5);

const full = listFiles([KIT_ROOT]);
check("默认上限 4000 够装小树", full.truncated === false && full.files.length === all.files.length, `files=${full.files.length}`);

const { files, dirs } = all;

const hit = searchFiles(files, KIT_ROOT, ["先立网"], 8);
check("确定的词命中", hit.results[0].count > 0, `count=${hit.results[0].count} ms=${hit.ms}`);
check(
  "命中带行号",
  hit.results[0].hits.length > 0 && hit.results[0].hits.every((h) => Number.isInteger(h.line) && h.line > 0)
);
check("命中路径是相对路径", hit.results[0].hits.every((h) => !isAbsolute(h.file)));

const zero = searchFiles(files, KIT_ROOT, ["zzz-not-exist-42"], 8);
check("不存在的词报零", zero.results[0].count === 0);

const subFiles = listFiles(resolveRoots(KIT_ROOT, ["00-动作层"])).files;
check("子目录限定生效", subFiles.length > 0 && subFiles.length < files.length, `sub=${subFiles.length} / all=${files.length}`);

const escaped = resolveRoots(KIT_ROOT, [join("..", "..")]);
check("子目录不许逃逸", escaped.length === 1 && escaped[0] === KIT_ROOT);

const subHit = searchFiles(subFiles, KIT_ROOT, ["看到什么算成"], 5);
check("子目录查得中", subHit.results[0].count > 0, `count=${subHit.results[0].count}`);

const act = searchFiles(files, KIT_ROOT, ["00-动作层"], 5);
check("动作层被引到", act.results[0].count > 0, `count=${act.results[0].count}`);

// ── 记账（ledger.js）：不碰真账，在临时目录里造两本假账 ──
import { appendRow, nextSeq } from "./lib/ledger.js";
import { doctor } from "./lib/doctor.js";
import { createTree } from "./lib/init.js";
import { formatHand, writeTake, writeLink } from "./lib/card.js";
import { checkIntake, describeIntake } from "./lib/intake.js";
import { growReport } from "./lib/grow.js";
import { runStep, readState } from "./lib/run.js";
import { gateCheck } from "./lib/gate.js";
import { checkMethod, METHOD_MODES, WORTH_OPTIONS } from "./lib/method.js";
import { moveCheck } from "./lib/move.js";
import { levelCheck } from "./lib/level.js";
import { upCheck } from "./lib/up.js";
import { twoCheck } from "./lib/two.js";
import { isCardFile, kindGroup, kindOf, normalizeKind } from "./lib/kinds.js";
import { writeBorrow } from "./lib/borrow.js";
import { patrol } from "./lib/patrol.js";

const fakeRoot = makeTmp("dsn-xcj-");
const sampleFile = join(fakeRoot, "00-造-样本账.tsv");
const useFile = join(fakeRoot, "00-造-台账-取用.tsv");
const SAMPLE_HEAD = "编号\t日期\t源A\t源B\t拼出的第三句\t验1能被判错\t验2失效条件\t验3没参与的人用一次\t状态\t文件\n";
writeFileSync(sampleFile, SAMPLE_HEAD + "001\t2026-12-09\t甲\t乙\t丙\td\t有\td\t有\t推演过\tf.md\n", "utf8");
const USE_HEAD = "日期\t谁取\t取哪件\t用在哪\t结果\n";
writeFileSync(useFile, USE_HEAD + "2026-12-09 15:5x\t智能体\t一件\t回判\t用了一次\n", "utf8");

const before = readFileSync(sampleFile, "utf8");
const added = appendRow(fakeRoot, "样本账", {
  源A: "测试源A",
  源B: "测试源B",
  拼出的第三句: "测试句",
  验1能被判错: "有",
});
check("样本账追加成功", added.rowNo === 3 && added.bytes > Buffer.byteLength(before, "utf8"), added.row);
check("编号自动递增到 002", added.text.startsWith("002\t"), added.text.slice(0, 24));
check("日期自动补今天", /^\d{4}-\d{2}-\d{2}/.test(added.text.split("\t")[1]), added.text.split("\t")[1]);
check("写前留底存在", existsSync(added.backup), added.backup);

let headerErr = "";
writeFileSync(join(fakeRoot, "00-造-样本账.tsv"), "错的表头\n", "utf8");
try {
  appendRow(fakeRoot, "样本账", { 源A: "x", 源B: "y", 拼出的第三句: "z" });
} catch (e) {
  headerErr = e.message;
}
check("表头不符拒绝", /表头不符/.test(headerErr), headerErr.split("\n")[0]);
check("表头不符时没写坏文件", readFileSync(join(fakeRoot, "00-造-样本账.tsv"), "utf8") === "错的表头\n");
writeFileSync(sampleFile, SAMPLE_HEAD + "001\t2026-12-09\t甲\t乙\t丙\td\t有\td\t有\t推演过\tf.md\n", "utf8");

let tabErr = "";
try {
  appendRow(fakeRoot, "样本账", { 源A: "带\t制表符", 源B: "y", 拼出的第三句: "z" });
} catch (e) {
  tabErr = e.message;
}
check("字段含制表符拒绝", /制表符/.test(tabErr), tabErr.split("\n")[0]);

let missErr = "";
try {
  appendRow(fakeRoot, "样本账", { 源A: "只有源A" });
} catch (e) {
  missErr = e.message;
}
check("必填缺失拒绝", /必填/.test(missErr), missErr.split("\n")[0]);

const useAdded = appendRow(fakeRoot, "取用账", { 谁取: "智能体", 取哪件: "002 先问事", 用在哪: "回判", 结果: "用一次" });
check("取用账追加成功", useAdded.rowNo === 3 && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(useAdded.text.split("\t")[0]), `rowNo=${useAdded.rowNo} text=${useAdded.text}`);

check("nextSeq 从 001 数出 002", nextSeq(["001\ta", "002\tb"]) === "003");

// ── 体检（doctor.js）：临时小树，验红与绿 ──
{
  const droot = makeTmp("dsn-xcj-doc-");
  mkdirSync(join(droot, "15-卡包"), { recursive: true });
  writeFileSync(join(droot, "15-卡包", "a.md"), "x", "utf8");
  for (const n of ["00-骨-a.md", "00-卡格式-a.md"]) writeFileSync(join(droot, n), "x", "utf8");
  writeFileSync(join(droot, "00-边表.tsv"), "源\t目标\t为什么连\t哪次走过\n", "utf8");
  writeFileSync(join(droot, "00-造-样本账.tsv"), "编号\t日期\t文件\n", "utf8");
  writeFileSync(join(droot, "00-流水线状态.tsv"), "阶段\t时间\t谁\t备注\n", "utf8");

  const d1 = doctor(droot);
  check("体检：门类 2 个不红", d1.checks.find((c) => c.id === "root-zero-prefixed")?.level === "green");
  check("体检：账/状态/边表不计门", d1.checks.find((c) => c.id === "root-zero-non-gate")?.value === "3 个");
  check("体检：入口缺失报红", d1.checks.find((c) => c.id === "entry-unique")?.level === "red");

  writeFileSync(join(droot, "00-入口-x.md"), "x", "utf8");
  const d1b = doctor(droot);
  check("体检：入口一个变绿", d1b.checks.find((c) => c.id === "entry-unique")?.level === "green");
  check("体检：门类 3 个仍绿", d1b.checks.find((c) => c.id === "root-zero-prefixed")?.level === "green");
  writeFileSync(join(droot, "00-骨-b.md"), "x", "utf8");
  check("体检：门类 4 个报红", doctor(droot).checks.find((c) => c.id === "root-zero-prefixed")?.level === "red");

  writeFileSync(
    join(droot, "00-造-样本账.tsv"),
    ["编号\t日期\t文件", "001\t2026-12-11\t不存在.md", "002\t2026-12-11\t15-卡包\\a.md"].join("\n"),
    "utf8",
  );
  const d2 = doctor(droot).checks.find((c) => c.id === "00-造-样本账.tsv");
  check("体检：账指缺文件报红", d2?.level === "red", d2?.value);

  const d3 = doctor(droot);
  check("体检：层计数", d3.checks.find((c) => c.id === "layer-15-卡包")?.value === "1 个 md");
  check("体检：汇总有红", d3.summary.red > 0, `red=${d3.summary.red}`);
}

// ── 整机：骨（init）／递（hand）／收（take）──
{
  const iroot = makeTmp("dsn-xcj-init-");
  const t1 = createTree(iroot);
  check(
    "init：建出入口与两本账",
    ["00-入口.md", "00-造-样本账.tsv", "00-造-台账-取用.tsv"].every((f) => existsSync(join(iroot, f))),
    `created=${t1.created.length}`
  );
  check(
    "init：空账表头对",
    readFileSync(join(iroot, "00-造-样本账.tsv"), "utf8").startsWith("编号\t日期\t源A\t源B\t"),
    "header ok"
  );
  check(
    "init：产出账 md 表头在",
    existsSync(join(iroot, "00-产出账.md")) &&
      readFileSync(join(iroot, "00-产出账.md"), "utf8").includes("| 日期 | 哪一件 | 用在哪（具体到动作） | 结果 | 坑 |"),
    "产出账种子"
  );
  check(
    "init：动作层六页尺子在",
    ["01-提取.md", "02-储存.md", "03-学习.md", "04-创造.md", "05-联想.md", "06-维护.md"].every((f) =>
      existsSync(join(iroot, "00-动作层", f))
    ) &&
      readFileSync(join(iroot, "00-动作层", "01-提取.md"), "utf8").includes("看到什么算成") &&
      readFileSync(join(iroot, "00-动作层", "04-创造.md"), "utf8").includes("被一个没参与造的人用一次"),
    "六页"
  );
  check(
    "init：种子带用向（05-联想/00-图书馆/00-研究员）",
    readFileSync(join(iroot, "00-动作层", "05-联想.md"), "utf8").includes("## 用向") &&
      readFileSync(join(iroot, "00-图书馆.md"), "utf8").includes("每次互动必联网") &&
      readFileSync(join(iroot, "00-研究员.md"), "utf8").includes("**用向"),
    "用向种子"
  );
  check(
    "init：入口页带定义",
    readFileSync(join(iroot, "00-入口.md"), "utf8").includes("一套让库自己长大的方法"),
    "定义在"
  );
  check(
    "init：骨/卡格式/状态表种子在",
    ["00-骨-类目表.md", "00-卡格式.md", "00-流水线状态.tsv"].every((f) => existsSync(join(iroot, f))) &&
      readFileSync(join(iroot, "00-入口.md"), "utf8").includes("xcj_move") &&
      readFileSync(join(iroot, "00-入口.md"), "utf8").includes("xcj_gate"),
    "种子齐"
  );
  const t2 = createTree(iroot);
  check("init：再跑幂等（跳过已有）", t2.created.length === 0 && t2.skipped.length > 0, `skipped=${t2.skipped.length}`);
  check(
    "init：边表与吸收台账表头在",
    ["00-边表.tsv", "15-卡包/吸收台账.tsv"].every((f) => existsSync(join(iroot, f)))
  );

  const hand = formatHand({ sentence: "测试判据一句", source: "a.md:3", branch: "09-语法卡", v1: "有反例" });
  check("hand：递出候选卡", hand.includes("测试判据一句") && hand.includes("a.md:3") && hand.includes("未判"));

  const take = writeTake(iroot, {
    verdict: "放",
    judge: "智能体",
    sentence: "测试判据一句",
    source: "a.md:3",
    sourceB: "b.md:5",
  });
  check("take：放→写卡+样本账", take.written === true && existsSync(take.file) && /15-卡包/.test(take.rel), take.rel);
  check(
    "take：样本账到第 2 行",
    readFileSync(join(iroot, "00-造-样本账.tsv"), "utf8").trim().split("\n").length === 2,
    "rows=2"
  );

  const drop = writeTake(iroot, { verdict: "弃", judge: "智能体", sentence: "该弃的一句", reason: "重复" });
  check(
    "take：弃→不写卡，只记取用账",
    drop.written === false && readFileSync(join(iroot, "00-造-台账-取用.tsv"), "utf8").includes("该弃的一句"),
    "弃已记"
  );
  check(
    "take：verdict 非法拒绝",
    (() => {
      try {
        writeTake(iroot, { verdict: "留", judge: "x", sentence: "y" });
        return false;
      } catch (e) {
        return /放／改／弃/.test(e.message);
      }
    })()
  );

  const dg = doctor(iroot).checks.find((c) => c.id === "grow");
  check("体检：长大计数有行", !!dg && /张 md/.test(dg.value), dg?.value);

  check(
    "take：吸收台账记一行",
    readFileSync(join(iroot, "15-卡包", "吸收台账.tsv"), "utf8").trim().split("\n").length === 2,
    "rows=2"
  );

  const link = writeLink(iroot, {
    from: take.rel,
    to: "15-卡包/01-跨书卡/旧卡.md",
    why: "同一句判据的另一个出处",
    when: "20261211-测试",
  });
  check(
    "link：写边表一行",
    link.rowNo === 2 && readFileSync(join(iroot, "00-边表.tsv"), "utf8").includes("同一句判据的另一个出处"),
    `rowNo=${link.rowNo}`
  );
  let linkErr = "";
  try {
    writeLink(iroot, { from: "a", to: "b" });
  } catch (e) {
    linkErr = e.message;
  }
  check("link：缺 why 拒绝", /why 为空/.test(linkErr), linkErr.split("\n")[0]);

  // ── 0.7.2 入库双门（intake.js / card.js / run.js / doctor.js）──
  {
    const dedupOK = () => ({
      query: "入库双门测试词",
      inside: { files: 20, hits: 0 },
      outside: { ok: 6, total: 6, hits: 0 },
      relation: "新",
    });
    const realOK = () => ({
      type: "real",
      who: "测试控卡位",
      when: "2026-12-19 第2批",
      result: "真实任务用了一次，按预期成立",
    });
    const expOK = () => ({
      type: "experiment",
      command: "node -e 1+1",
      script: "跑一次取输出",
      readings: "2",
    });
    const base = () => ({
      verdict: "放",
      judge: "测试控卡位",
      sentence: "入库双门测试判据",
      source: "a.md:1",
      sourceB: "b.md:2",
      branch: "15-卡包/01-跨书卡",
      kind: "形卡",
      v1: "反例",
      v2: "失效条件",
      v3: "没参与的人用过",
    });

    const emptyGate = checkIntake({});
    check(
      "intake：空证据两门都缺",
      !emptyGate.ok && emptyGate.missing.some((x) => x.includes("门一")) && emptyGate.missing.some((x) => x.includes("门二")),
      JSON.stringify(emptyGate.missing)
    );
    check("intake：双门齐（零命中带统计）", checkIntake({ dedup: dedupOK(), practice: realOK() }).ok);
    const negInside = checkIntake({ dedup: { ...dedupOK(), inside: { hits: 0 } }, practice: realOK() });
    check(
      "intake：负例·库内零命中没统计",
      !negInside.ok && negInside.missing.some((x) => x.includes("库内")),
      JSON.stringify(negInside.missing)
    );
    const negOutside = checkIntake({ dedup: { ...dedupOK(), outside: { ok: 0, total: 6, hits: 0 } }, practice: realOK() });
    check(
      "intake：负例·库外零命中 0 成功源",
      !negOutside.ok && negOutside.missing.some((x) => x.includes("库外零命中统计")),
      JSON.stringify(negOutside.missing)
    );
    const negTotal = checkIntake({ dedup: { ...dedupOK(), outside: { ok: 7, total: 6, hits: 0 } }, practice: realOK() });
    check(
      "intake：负例·库外成功源多于总数",
      !negTotal.ok && negTotal.missing.some((x) => x.includes("ok≤total")),
      JSON.stringify(negTotal.missing)
    );
    const negRelation = checkIntake({ dedup: { ...dedupOK(), relation: "差不多" }, practice: realOK() });
    check(
      "intake：负例·关系不在三档",
      !negRelation.ok && negRelation.missing.some((x) => x.includes("与旧卡关系")),
      JSON.stringify(negRelation.missing)
    );
    const negQuery = checkIntake({ dedup: { ...dedupOK(), query: "" }, practice: realOK() });
    check(
      "intake：负例·没写查询词",
      !negQuery.ok && negQuery.missing.some((x) => x.includes("dedup.query")),
      JSON.stringify(negQuery.missing)
    );
    const negOpinion = checkIntake({
      dedup: dedupOK(),
      practice: { type: "opinion", who: "别的模型", result: "说好" },
    });
    check(
      "intake：负例·别的模型说好不算实践",
      !negOpinion.ok && negOpinion.missing.some((x) => x.includes("实践类型")),
      JSON.stringify(negOpinion.missing)
    );
    const negRealWhen = checkIntake({
      dedup: dedupOK(),
      practice: { type: "real", who: "甲", result: "成立" },
    });
    check(
      "intake：负例·真实任务缺哪次",
      !negRealWhen.ok && negRealWhen.missing.some((x) => x.includes("practice.when")),
      JSON.stringify(negRealWhen.missing)
    );
    const negExpRead = checkIntake({
      dedup: dedupOK(),
      practice: { type: "experiment", command: "node -e 1+1", script: "跑一次" },
    });
    check(
      "intake：负例·实验缺读数",
      !negExpRead.ok && negExpRead.missing.some((x) => x.includes("practice.readings")),
      JSON.stringify(negExpRead.missing)
    );
    const desc = describeIntake({ dedup: dedupOK(), practice: realOK() }).join("\n");
    check(
      "intake：describe 写出两门细节",
      desc.includes("入库双门：齐") && desc.includes("门一·查重：查询词=入库双门测试词") && desc.includes("门二·实践：真实任务"),
      desc
    );
    const handWithGate = formatHand({ ...base(), dedup: dedupOK(), practice: realOK() });
    check(
      "hand：候选卡带入库双门证据",
      handWithGate.includes("入库双门：齐") && handWithGate.includes("库内 files=20 hits=0") && handWithGate.includes("门二·实践：真实任务"),
      handWithGate.split("\n").filter((x) => x.includes("入库双门")).join(" | ")
    );

    const iroot2 = makeTmp("dsn-xcj-intake-");
    createTree(iroot2);
    const sample2 = join(iroot2, "00-造-样本账.tsv");
    const sampleRows = () => readFileSync(sample2, "utf8").split(/\r?\n/).filter((l) => l.trim()).length - 1;
    const absorb2 = join(iroot2, "15-卡包", "吸收台账.tsv");
    const absorbRows = () =>
      existsSync(absorb2) ? readFileSync(absorb2, "utf8").split(/\r?\n/).filter((l) => l.trim()).length : 0;
    const absorbBefore = absorbRows();
    const pendingDir = join(iroot2, "15-卡包", "00-待验区");
    const pendingLedger = join(pendingDir, "00-待验账.tsv");

    const p1 = writeTake(iroot2, { ...base(), file: "待验-一缺两门.md" }, { intakeGate: true });
    check(
      "take：缺双门→待验不写正式卡",
      p1.pending === true && p1.written === false && p1.rel === "15-卡包/00-待验区/待验-一缺两门.md" && existsSync(p1.file),
      `pending=${p1.pending} rel=${p1.rel}`
    );
    check(
      "take：待验卡正文写待验原因",
      readFileSync(p1.file, "utf8").includes("待验原因：") &&
        readFileSync(p1.file, "utf8").includes("门一·查重") &&
        readFileSync(p1.file, "utf8").includes("门二·实践"),
      "待验原因在"
    );
    check(
      "take：待验账落一行",
      existsSync(pendingLedger) && readFileSync(pendingLedger, "utf8").includes("待验-一缺两门.md") && p1.pendingRow.includes("门一"),
      p1.pendingRow
    );

    const p2 = writeTake(
      iroot2,
      { ...base(), file: "待验-二缺实践.md", dedup: dedupOK() },
      { intakeGate: true }
    );
    check(
      "take：只缺门二→待验并列门二",
      p2.pending === true && p2.missing.some((x) => x.includes("门二")) && !p2.missing.some((x) => x.includes("门一·查重")),
      JSON.stringify(p2.missing)
    );
    const p3 = writeTake(
      iroot2,
      {
        ...base(),
        file: "待验-三模型说好.md",
        dedup: dedupOK(),
        practice: { type: "opinion", who: "别的模型", result: "说好" },
      },
      { intakeGate: true }
    );
    check(
      "take：别的模型说好只进待验",
      p3.pending === true && p3.missing.some((x) => x.includes("实践类型")),
      JSON.stringify(p3.missing)
    );
    const p4 = writeTake(
      iroot2,
      { ...base(), file: "待验-四缺when.md", dedup: dedupOK(), practice: { type: "real", who: "甲", result: "成立" } },
      { intakeGate: true }
    );
    check(
      "take：真实任务缺字段→待验",
      p4.pending === true && p4.missing.some((x) => x.includes("practice.when")),
      JSON.stringify(p4.missing)
    );
    const p5 = writeTake(
      iroot2,
      {
        ...base(),
        file: "待验-五缺读数.md",
        dedup: dedupOK(),
        practice: { type: "experiment", command: "node -e 1+1", script: "跑一次" },
      },
      { intakeGate: true }
    );
    check(
      "take：实验缺读数→待验",
      p5.pending === true && p5.missing.some((x) => x.includes("practice.readings")),
      JSON.stringify(p5.missing)
    );

    const pendingMds = readdirSync(pendingDir).filter((n) => n.endsWith(".md"));
    const pendingRows = readFileSync(pendingLedger, "utf8").split(/\r?\n/).filter((l) => l.trim()).length - 1;
    check("take：五件待验各自成卡不覆盖", pendingMds.length === 5, `pending=${pendingMds.length}`);
    check("take：待验账五行", pendingRows === 5, `rows=${pendingRows}`);
    check("take：待验不进样本账", sampleRows() === 0, `sampleRows=${sampleRows()}`);
    check("take：待验不进吸收台账", absorbRows() === absorbBefore, `absorb=${absorbRows()}/${absorbBefore}`);

    const offTake = writeTake(iroot2, { ...base(), file: "关不拦-写卡.md" }, { intakeGate: false });
    check(
      "take：开关关＝旧行为照写正式卡",
      offTake.written === true && offTake.pending === false && offTake.rel.startsWith("15-卡包/01-跨书卡/") && existsSync(offTake.file),
      `rel=${offTake.rel}`
    );
    check("take：开关关记样本账", sampleRows() === 1, `sampleRows=${sampleRows()}`);

    const goodTake = writeTake(
      iroot2,
      { ...base(), file: "双门-齐-real.md", dedup: dedupOK(), practice: realOK() },
      { intakeGate: true }
    );
    check(
      "take：双门齐→写正式卡",
      goodTake.written === true && goodTake.pending === false && goodTake.rel === "15-卡包/01-跨书卡/双门-齐-real.md",
      `rel=${goodTake.rel}`
    );
    check(
      "take：正式卡写入双门证据",
      readFileSync(goodTake.file, "utf8").includes("入库双门：齐") &&
        readFileSync(goodTake.file, "utf8").includes("库内 files=20 hits=0") &&
        readFileSync(goodTake.file, "utf8").includes("门二·实践：真实任务"),
      "证据在正文"
    );
    check("take：双门齐记样本账", sampleRows() === 2, `sampleRows=${sampleRows()}`);

    const expTake = writeTake(
      iroot2,
      { ...base(), file: "双门-齐-experiment.md", dedup: { ...dedupOK(), relation: "部分重叠" }, practice: expOK() },
      { intakeGate: true }
    );
    check(
      "take：可复现实验可入库",
      expTake.written === true && readFileSync(expTake.file, "utf8").includes("可复现实验；命令=node -e 1+1；脚本=跑一次取输出；读数=2"),
      `rel=${expTake.rel}`
    );
    const resub = writeTake(
      iroot2,
      { ...base(), file: "双门-补齐重递.md", dedup: dedupOK(), practice: realOK() },
      { intakeGate: true }
    );
    check(
      "take：补齐后可重递写正式卡",
      resub.written === true && !resub.pending && existsSync(resub.file) && sampleRows() === 4,
      `sampleRows=${sampleRows()}`
    );

    const docI = doctor(iroot2);
    const pc = docI.checks.find((c) => c.id === "pending-intake");
    check("doctor：报待验件数", !!pc && pc.value.includes("5 件待验"), pc ? pc.value : "无 pending-intake");
    check(
      "doctor：报缺门原因",
      !!pc && pc.detail.includes("门一·查重") && pc.detail.includes("门二·实践"),
      pc ? pc.detail.slice(0, 120) : ""
    );
    const layerPack = docI.checks.find((c) => c.id === "layer-15-卡包");
    const growCheck = docI.checks.find((c) => c.id === "grow");
    check(
      "doctor：待验区不计入正式计数",
      !!layerPack && !String(layerPack.detail).includes("00-待验区") &&
        !!growCheck && !String(growCheck.detail).includes("00-待验区"),
      layerPack ? layerPack.detail : "无层计数"
    );

    const rroot = makeTmp("dsn-xcj-run-intake-");
    createTree(rroot);
    const cardBase = {
      source: "a.md:1",
      branch: "15-卡包/01-跨书卡",
      canJudge: "能",
      judged: true,
      fourLayer: { 库: "库内空在哪", 别人: "别人空在哪", 人类: "人类空在哪", 世界: "世界空在哪" },
      falsifiable: true,
      failureCondition: "失效条件",
      usedByOutsider: true,
    };
    const rBlocked = runStep(rroot, { stage: "创造", who: "test", card: cardBase, intakeGate: true });
    check(
      "run：创造闸开双门缺证据→blocked",
      rBlocked.blocked === true && rBlocked.gate.why.includes("入库双门") && rBlocked.gate.why.includes("门一·查重") && rBlocked.gate.why.includes("门二·实践"),
      rBlocked.gate.why
    );
    const rHalf = runStep(rroot, {
      stage: "创造",
      who: "test",
      card: { ...cardBase, dedup: dedupOK() },
      intakeGate: true,
    });
    check(
      "run：有查重缺实践也 blocked",
      rHalf.blocked === true && rHalf.gate.why.includes("门二·实践"),
      rHalf.gate.why
    );
    const rPass = runStep(rroot, {
      stage: "创造",
      who: "test",
      card: { ...cardBase, dedup: dedupOK(), practice: realOK() },
      intakeGate: true,
    });
    check("run：创造闸双门齐→过闸", rPass.blocked === false && rPass.gate.ok === true, rPass.gate.why);
    const rOff = runStep(rroot, { stage: "创造", who: "test", card: cardBase, intakeGate: false });
    check("run：开关关→旧行为照过", rOff.blocked === false && rOff.gate.ok === true, rOff.gate.why);

    check(
      "settings：intakeGate 默认关",
      DEFAULT_SETTINGS.intakeGate === false && readXcjConfig({}).intakeGate === false &&
        readXcjConfig({ intakeGate: "yes" }).intakeGate === false,
      JSON.stringify(readXcjConfig({}))
    );
    check(
      "settings：intakeGate 可解包可补丁",
      readXcjConfig({ intakeGate: { get: () => true } }).intakeGate === true &&
        validateSettingPatch({ intakeGate: true }).ok &&
        !validateSettingPatch({ intakeGate: "true" }).ok,
      "intakeGate 开关"
    );
    const intakeText = usageRules({ netEachTurn: true, linkEachTurn: true, intakeGate: true });
    check(
      "settings：开双门写进提示词",
      intakeText.includes("入库双门") && intakeText.includes("dedup") && intakeText.includes("practice") && intakeText.includes("00-待验区"),
      intakeText.slice(0, 120)
    );
    check(
      "settings：关双门不写双门规则",
      !usageRules({}).includes("④入库双门") && usageRules({}).includes("不按轮强制"),
      "关不写规则"
    );
    const indexSrc2 = readFileSync(new URL("./lib/index.js", import.meta.url), "utf8");
    const clientSrc2 = readFileSync(new URL("./lib/client.js", import.meta.url), "utf8");
    check(
      "index：Config 与工具接 intakeGate",
      indexSrc2.includes("intakeGate: z.boolean()") &&
        indexSrc2.includes("readConfiguredSettings") &&
        indexSrc2.includes("writeTake(pickRoot(args), args || {}, { intakeGate") &&
        indexSrc2.includes("intakeGate: readConfiguredSettings().intakeGate === true"),
      "index 接线"
    );
    check(
      "client：面板第三开关入库双门",
      clientSrc2.includes('key: "intakeGate"') && clientSrc2.includes("入库双门") && clientSrc2.includes("intakeGate: value.intakeGate === true"),
      "client 第三开关"
    );
    check(
      "settings：methodGate 默认关、可解包可补丁",
      DEFAULT_SETTINGS.methodGate === false &&
        readXcjConfig({}).methodGate === false &&
        readXcjConfig({ methodGate: { get: () => true } }).methodGate === true &&
        readXcjConfig({ methodGate: "yes" }).methodGate === false &&
        validateSettingPatch({ methodGate: true }).ok &&
        !validateSettingPatch({ methodGate: "true" }).ok,
      "methodGate 开关"
    );
    const methodText = usageRules({ methodGate: true });
    check(
      "settings：开方法闸写进提示词（含盲点与四选一）",
      methodText.includes("⑤方法闸") &&
        methodText.includes("blindspot") &&
        methodText.includes("硬闯/拆小/绕开/不做") &&
        methodText.includes("small 只要 main＋worth"),
      methodText.slice(0, 120)
    );
    check(
      "settings：关方法闸不写方法闸规则",
      !usageRules({}).includes("⑤方法闸") &&
        usageRules({ netEachTurn: true }).includes("「方法闸」开关关闭") &&
        usageRules({}).includes("四个开关均关闭"),
      "关不写方法规则"
    );
    check(
      "index/client：接线 methodGate（Config/execute/第四开关）",
      indexSrc2.includes("methodGate: z.boolean()") &&
        indexSrc2.includes("methodGate: readConfiguredSettings().methodGate === true") &&
        indexSrc2.includes("args.method") &&
        clientSrc2.includes('key: "methodGate"') &&
        clientSrc2.includes("方法闸") &&
        clientSrc2.includes("methodGate: value.methodGate === true"),
      "methodGate 接线"
    );
  }

  const groot = makeTmp("dsn-xcj-grow-");
  const mk = (dir, names) => {
    const d = join(groot, "15-卡包", dir);
    mkdirSync(d, { recursive: true });
    for (const n of names) writeFileSync(join(d, n), "x", "utf8");
  };
  mkdirSync(join(groot, "15-卡包"), { recursive: true });
  writeFileSync(join(groot, "15-卡包", "00-卡种表.md"), "x", "utf8");
  writeFileSync(join(groot, "15-卡包", "README.md"), "x", "utf8");
  mk("01-跨书卡", ["场-01.md", "场-02.md", "场-03.md"]);
  mk("02-层次", ["人物-04.md"]);
  mk("03-大组", Array.from({ length: 12 }, (_, i) => `场-${String(i + 10).padStart(2, "0")}.md`));
  const g = growReport(groot);
  check("grow：3 张算单组", g.groups.find((x) => x.group === "01-跨书卡")?.status === "单组", `single=${g.summary.single}`);
  check("grow：1 张算零散", g.groups.find((x) => x.group === "02-层次")?.status === "零散");
  check("grow：12 张该规整", g.groups.find((x) => x.group === "03-大组")?.status === "该规整", `tidy=${g.summary.tidy}`);
  check(
    "grow：汇总三档",
    g.summary.groups === 3 && g.summary.tidy === 1 && g.summary.single === 1 && g.summary.loose === 1,
    `groups=${g.summary.groups}`
  );
  check("grow：00-卡种表不算卡", g.groups.every((x) => !x.cards.includes("00-卡种表.md")));
  check(
    "grow：min 可调（20 时 12 张→单组）",
    growReport(groot, { min: 20 }).groups.find((x) => x.group === "03-大组")?.status === "单组"
  );
}

// ── 流水线引擎（run）：八步推进、维护回立网成环 ──
{
  const rroot = makeTmp("dsn-xcj-run-");
  createTree(rroot);

  const a = runStep(rroot, {});
  check("run：空状态从立网起步", a.id === "立网" && a.index === 1, `${a.id}/${a.index}/${a.total}`);

  const b = runStep(rroot, { note: "控卡位说骨架够用" });
  check("run：自动推进到抓取", b.id === "抓取" && b.index === 2, `${b.id}/${b.index}`);

  const c = runStep(rroot, { stage: "创造" });
  check("run：可指定跳到创造", c.id === "创造" && c.index === 7, `${c.id}/${c.index}`);

  const d = runStep(rroot, {});
  check("run：创造之后是维护", d.id === "维护" && d.index === 8, `${d.id}/${d.index}`);

  const e = runStep(rroot, {});
  check("run：维护之后回立网成环", e.id === "立网" && e.index === 1, `${e.id}/${e.index}`);

  check("run：状态文件有 5 行数据", readState(rroot).rows.length === 5, `rows=${readState(rroot).rows.length}`);

  const g1 = runStep(rroot, { stage: "校验", card: { source: "a.md:3" } });
  check("gate：校验缺枝位和能否判 → blocked", g1.blocked === true && /枝位/.test(g1.gate.why), g1.gate.why);
  const g2 = runStep(rroot, { stage: "创造", card: { falsifiable: true } });
  check("gate：创造缺两条验收 → blocked", g2.blocked === true && /失效条件/.test(g2.gate.why), g2.gate.why);
  const g3 = runStep(rroot, {
    stage: "创造",
    card: {
      fourLayer: { 库: "空（没有这条）", 别人: "空", 人类: "空", 世界: "空" },
      falsifiable: true,
      failureCondition: "一次性数据不必问量者",
      usedByOutsider: true,
    },
  });
  check("gate：四层齐 + 三条齐 → 放行", g3.blocked === false && g3.gate.ok === true, g3.gate.why);
  const g4 = runStep(rroot, {
    stage: "创造",
    card: { fourLayer: { 库: "空", 别人: "空", 人类: "空" }, falsifiable: true, failureCondition: "x", usedByOutsider: true },
  });
  check("gate：四层缺一层 → blocked", g4.blocked === true && /四层·世界/.test(g4.gate.why), g4.gate.why);
  const g5 = runStep(rroot, {
    stage: "创造",
    card: {
      fourLayer: { 库: "空", 别人: "空", 人类: "空", 世界: "空" },
      falsifiable: true,
      failureCondition: "x",
      selfTested: true,
    },
  });
  check("gate：v3 自己实验验证 → 放行（不靠没参与的人）", g5.blocked === false && g5.gate.ok === true, g5.gate.why);

  let bad = "";
  try {
    runStep(rroot, { stage: "乱写" });
  } catch (err) {
    bad = err.message;
  }
  check("run：未知阶段拒绝", /不认识的阶段/.test(bad));
}

// ── 七问闸（gate）：三档 + 机器只查答没答 ──
{
  const g1 = gateCheck({}, { mode: "full" });
  check("闸：全缺 → 不过，缺七项", g1.ok === false && g1.missing.length === 7, `missing=${g1.missing.length}`);
  const ans = {
    先想: "直接做",
    归页: "00-入口:10",
    定性: "细则级",
    对表: "四层都问过",
    判据: "看到什么算成",
    落点: "00-产出账",
    复述: "用户的原话",
  };
  const g2 = gateCheck(ans, { mode: "full" });
  check("闸：七问齐 → 过，输出一行「闸：」", g2.ok === true && g2.line.startsWith("闸：①先想："), g2.line.slice(0, 40));
  const g3 = gateCheck({ 先想: "直接做", 归页: "00-入口:10" }, { mode: "small" });
  check("闸：小事只要①②⑥ → 缺⑥落点", g3.ok === false && g3.missing.join("、") === "落点", g3.missing.join("、"));
  const g4 = gateCheck({ 先想: "直接做", 落点: "00-产出账" }, { mode: "urgent" });
  check("闸：紧急只过①⑥ → 过", g4.ok === true);
  const g5 = gateCheck({ ...ans, 记账: "已进产出账一行" }, { mode: "full" });
  check("闸：⑧记账可加", g5.line.includes("⑧记账："), g5.line.slice(-24));
}

// ── 方法论闸（method）：八项、worth 四选一、三档与 methodGate 接线 ──
{
  const method = {
    divide: "机器算数记账，人定目标与价值取舍",
    main: "先把方法块做成可测的纯逻辑",
    secondary: "截图与发布先放",
    obstacles: ["测试写得太松", "用户嫌字段长"],
    blindspot: "可能漏了模型直接文字收尾、不再调工具这条漏网路",
    worth: "拆小：先落纯逻辑与负例，再接进 xcj_gate",
    forecast: "测试全绿、xcj_gate 输出带方法行；失败标准：旧 225 条红",
    rollback: "备份在 0.7.2-第2.5批-方法论闸-20261219-2333，git 本地提交可退",
  };
  const m0 = checkMethod("full", {});
  check("方法闸：空 → 不过，缺八项", m0.ok === false && m0.missing.length === 8 && m0.invalid.length === 0, m0.missing.join("、"));
  check("方法闸：八项齐 → 过，输出「方法：」", checkMethod("full", method).ok === true && checkMethod("full", method).line.startsWith("方法：分工="), checkMethod("full", method).line.slice(0, 40));
  const mNoDivide = { ...method };
  delete mNoDivide.divide;
  check("方法闸负例：缺分工 → 不过", checkMethod("full", mNoDivide).ok === false && checkMethod("full", mNoDivide).missing.join("、") === "divide");
  const mNoBlind = { ...method };
  delete mNoBlind.blindspot;
  check("方法闸负例：缺盲点 → 不过", checkMethod("full", mNoBlind).ok === false && checkMethod("full", mNoBlind).missing.includes("blindspot"));
  const mEmptyObstacle = { ...method, obstacles: ["  ", ""] };
  check("方法闸负例：障碍全空 → 不过", checkMethod("full", mEmptyObstacle).ok === false && checkMethod("full", mEmptyObstacle).missing.includes("obstacles"));
  const mBadWorth = { ...method, worth: "值得做，先干起来" };
  check("方法闸负例：worth 不用四选一 → 不过", checkMethod("full", mBadWorth).ok === false && checkMethod("full", mBadWorth).missing.includes("worth") && checkMethod("full", mBadWorth).invalid.includes("worth"));
  check("方法闸负例：worth 以「不做硬闯」糊弄 → 不算四选一开头", checkMethod("full", { ...method, worth: "不做硬闯，先看看" }).ok === false);
  check("方法闸：不做＋理由 → 可过", checkMethod("full", { ...method, worth: "不做：先把它放进待验，等有证据再说" }).ok === true);
  check("方法闸：small 只要 main＋worth", checkMethod("small", { main: "先抓主要矛盾", worth: "拆小：先写纯逻辑" }).ok === true && METHOD_MODES.small.join(",") === "main,worth");
  check("方法闸负例：small 缺 worth → 不过且只缺它", checkMethod("small", { main: "先抓主要矛盾" }).missing.join("、") === "worth");
  check("方法闸：urgent 只要 worth＋rollback", checkMethod("urgent", { worth: "硬闯：只改一行配置", rollback: "备份在改前目录" }).ok === true && METHOD_MODES.urgent.join(",") === "worth,rollback");
  check("方法闸负例：urgent 缺退路 → 不过", checkMethod("urgent", { worth: "绕开：先不动" }).ok === false && checkMethod("urgent", { worth: "绕开：先不动" }).missing.includes("rollback"));
  check("方法闸负例：未知 mode 回退 full", checkMethod("wild", { main: "a", worth: "不做：b" }).mode === "full" && checkMethod("wild", { main: "a", worth: "不做：b" }).ok === false);
  check("方法闸负例：method 不是对象 → 当空", checkMethod("small", null).ok === false && checkMethod("small", ["main"]).ok === false);
  check("方法闸：WORTH_OPTIONS 四项", WORTH_OPTIONS.join("/") === "硬闯/拆小/绕开/不做");

  const ans = { 先想: "直接做", 归页: "00-入口:10", 定性: "细则级", 对表: "四层都问过", 判据: "看到什么算成", 落点: "00-产出账", 复述: "用户的原话" };
  const mOff = gateCheck(ans, { mode: "full", method, methodGate: false });
  check("方法闸：开关关 → 旧行为不变（不查方法块）", mOff.ok === true && !mOff.line.includes("方法："));
  const mOnNo = gateCheck(ans, { mode: "full", methodGate: true });
  check("方法闸负例：开关开、method 未给 → 不过且线里带方法行", mOnNo.ok === false && mOnNo.missing.includes("divide") && mOnNo.line.includes("\n方法："));
  const mOnGood = gateCheck(ans, { mode: "full", method, methodGate: true });
  check("方法闸：开关开、七问＋方法八项齐 → 过", mOnGood.ok === true && mOnGood.line.startsWith("闸：") && mOnGood.line.includes("\n方法：分工="), mOnGood.line.slice(-30));
  const mSmallBad = gateCheck({ 先想: "r", 归页: "r", 落点: "r" }, { mode: "small", method: { main: "m", worth: "随便干" }, methodGate: true });
  check("方法闸负例：small 的 worth 不合规 → 不过", mSmallBad.ok === false && mSmallBad.missing.includes("worth"));
}

// ── 成法（move）：剥→验→移→连 ──
{
  const m1 = moveCheck({});
  check("成法：空 → 未造，缺剥验移连", m1.ok === false && m1.stage === "未造" && m1.missing.length > 0, `missing=${m1.missing.length}`);
  const m2 = moveCheck({ sentence: "测试句" });
  check("成法：只有句 → 点子", m2.stage === "点子", m2.line);
  const m3 = moveCheck({ sentence: "测试句", peel: "剥完句", otherDomain: "换域用", cantUse: "某人身上不能用" });
  check("成法：剥+验 → 候选", m3.stage === "候选", m3.line);
  const full = {
    sentence: "测试句",
    peel: "剥完句",
    otherDomain: "换域用",
    cantUse: "某人身上不能用",
    move: { 新家写全: "a", 旧家留针: "b", 单向改: "c", 补入口: "d" },
    faces: { 上属: "a", 下属: "b", 左邻: "c", 右邻: "d", 前身: "e", 后身: "f" },
  };
  const m4 = moveCheck(full);
  check("成法：五步齐 → 法", m4.ok === true && m4.stage === "法", m4.line);
  const m5 = moveCheck({ ...full, faces: { 上属: "a", 下属: "b", 左邻: "c", 右邻: "d", 前身: "e" } });
  check("成法：缺一面 → missing 连·后身", m5.missing.includes("连·后身") && /^成法：剥✓ 验✓ 移✓ 连✗/.test(m5.line), m5.line);
  const m6 = moveCheck({ ...full, move: { 新家写全: "a", 旧家留针: "b", 单向改: "c" } });
  check("成法：缺搬一步 → missing 移·补入口", m6.missing.includes("移·补入口"), m6.missing.join("、"));
}

// ── 五级登记（level）：形→件→卡→节→枝 ──
{
  const l0 = levelCheck({});
  check("五级：空 → 未级", l0.ok === false && l0.level === "未级" && l0.missing.length >= 2, l0.line);

  const l1 = levelCheck({ shape: "反馈修正", n: 2 });
  check("五级：形句＋n≥2 → 形", l1.level === "形" && l1.missing.includes("件·一句"), l1.line);

  const l2 = levelCheck({ sentence: "一句", source: "书:1" });
  check("五级：一句＋出处 → 件", l2.level === "件" && l2.ok === false && l2.missing.includes("格3 五格（形有字＋填够 3 格）"), l2.line);

  const card = {
    sentence: "一句",
    source: "书:1",
    shape: "反馈修正",
    gridCount: 3,
    namedAnswer: "教材答案 B",
    branch: "T 工业技术",
    faces: { 上属: "a", 下属: "b", 左邻: "c", 右邻: "d", 前身: "e", 后身: "f" },
    edge: "连 恒温器",
    verify: "三条验收",
    who: "编者按",
  };
  const l3 = levelCheck(card);
  check("五级：八格齐＋升格线 → 卡", l3.level === "卡" && l3.ok === true, l3.line);

  const l4 = levelCheck({ ...card, namedAnswer: "待定" });
  check("五级：具名答案写待定 → 退回件", l4.level === "件" && l4.missing.some((x) => x.includes("具名答案")), l4.line);

  const l5 = levelCheck({ ...card, cards: 3 });
  check("五级：同类卡满 3 → 节", l5.level === "节", l5.line);

  const l6 = levelCheck({ ...card, cards: 3, sections: 3 });
  check("五级：节满 3 → 枝", l6.level === "枝", l6.line);

  const l7 = levelCheck({ ...card, cards: 3 });
  check("五级：节升枝缺节数", l7.level === "节" && l7.missing.some((x) => x.startsWith("枝·满 3 节")), l7.line);
}

// ── 往上走令＋标签三档（up） ──
{
  const u0 = upCheck({});
  check("往上走：空 → 缺回答", u0.ok === false && u0.missing.includes("回答（可上移／留原处）"), u0.missing.join("、"));

  const u1 = upCheck({ answer: "留原处", reason: "只在小说域成立" });
  check("往上走：留原处＋因 → 过", u1.ok === true && u1.line.includes("留原处，因"), u1.line);

  const u2 = upCheck({ answer: "可上移" });
  check(
    "往上走：说可上移但没填目标与三关 → 缺 5 项",
    u2.ok === false && u2.missing.length === 5 && u2.missing.includes("可上移至 X"),
    u2.missing.join("、")
  );

  const u3 = upCheck({ answer: "可上移", target: "15-卡包/00-可搬", peel: "剥完句", cross: "换域句", counter: "某情景不成立", label: "桌面跨域" });
  check("往上走：可上移＋三关＋三档 → 过", u3.ok === true && u3.line.includes("可上移至") && u3.line.includes("剥✓ 换✓ 反例✓"), u3.line);

  const u4 = upCheck({ answer: "可上移", target: "X", peel: "a", cross: "b", counter: "c", label: "通用" });
  check("往上走：标签写「通用」 → 拒", u4.ok === false && u4.missing.some((x) => x.includes("不许写「通用」")), u4.missing.join("、"));

  const u5 = upCheck({ answer: "可上移", target: "X", peel: "a", cross: "b", counter: "c", label: "格式" });
  check("往上走：格式类不判三档 → 过", u5.ok === true, u5.line);
}

// ── 判两问（two） ──
{
  const t0 = twoCheck({});
  check("判两问：空 → 未验证", t0.ok === false && t0.line.includes("未验证"), t0.line);

  const t1 = twoCheck({ criterion: "看到 x 就算成立", negative: "写大段背景", positive: "写一句动作" });
  check("判两问：两问齐 → 过", t1.ok === true && t1.line.includes("不写 写大段背景，写 写一句动作"), t1.line);

  const t2 = twoCheck({ criterion: "看到 x 就算成立", where: "界内·人", negative: "只写形容词", positive: "写读者停没停" });
  check("判两问：界内·人 → 过", t2.ok === true && t2.line.includes("界内·人"), t2.line);

  const t3 = twoCheck({ criterion: "看到 x 就算成立" });
  check("判两问：缺落笔 → 答不全", t3.ok === false && t3.missing.length === 2 && t3.line.includes("落笔未答全"), t3.missing.join("、"));

  const t4 = twoCheck({ criterion: "看到 x 就算成立", where: "别处", negative: "a", positive: "b" });
  check("判两问：验在哪写错 → 缺项", t4.ok === false && t4.missing.some((x) => x.includes("界内·人")), t4.missing.join("、"));
}

// ── 查四层·联网（net）的离线部分：RSS 解析 ──
{
  const xml = `<rss><channel><item><title>反馈修正 &amp; 控制论</title><link>https://example.com/a</link><description>&lt;b&gt;摘要&lt;/b&gt;</description></item><item><title>二</title><link>https://example.com/b</link><description>desc</description></item></channel></rss>`;
  const r = parseRss(xml, 5);
  check("net：RSS 解析出 2 条", r.length === 2 && r[0].title === "反馈修正 & 控制论", r[0] && r[0].title);
  check("net：RSS 去标签", r[0].desc === "摘要", r[0] && r[0].desc);
  check("net：RSS 尊重上限", parseRss(xml, 1).length === 1);
  check(
    "net：默认走 Bing RSS",
    buildSearchUrl("甲 乙", "").startsWith("https://www.bing.com/search?q=%E7%94%B2%20%E4%B9%99")
  );
  check(
    "net：XCJ_SEARCH_URL 模板换 {q}",
    buildSearchUrl("甲", "https://my.search/rss?q={q}&n=3") === "https://my.search/rss?q=%E7%94%B2&n=3"
  );
}

// ── 维护：孤卡清点（xcj_orphan）／过期降档（xcj_decay）──
{
  const mroot = makeTmp("dsn-xcj-maint-");
  createTree(mroot);
  const cardDir = join(mroot, "15-卡包", "01-跨书卡");
  mkdirSync(cardDir, { recursive: true });
  writeFileSync(
    join(cardDir, "卡-20261214-000001.md"),
    "# 卡\n- 判据：甲\n- 三问：能被判错＝有；失效条件＝无；没参与的人用一次＝未做\n",
    "utf8",
  );
  writeFileSync(
    join(cardDir, "卡-20261214-000002.md"),
    "# 卡\n- 判据：乙\n- 备注：这条的年份未核\n",
    "utf8",
  );
  writeFileSync(
    join(mroot, "00-边表.tsv"),
    "源\t目标\t为什么连\t哪次走过\n15-卡包/01-跨书卡/卡-20261214-000001.md\t某处\t测试\t2026-12-14\n",
    "utf8",
  );

  const o = findOrphans(mroot);
  check("orphan：数出 2 张卡、1 张孤卡", o.totalCards === 2 && o.orphanCount === 1, `${o.totalCards}/${o.orphanCount}`);
  check("orphan：孤卡是第二张", o.orphans[0] && o.orphans[0].file.includes("卡-20261214-000002.md"), o.orphans[0] && o.orphans[0].file);

  const d = findDecay(mroot, { today: new Date("2026-12-14") });
  check("decay：扫出未核年份候选", d.candidateCount >= 1 && d.candidates[0].signal.includes("未核年份"), d.candidates[0] && d.candidates[0].signal);

  const w = writeDecay(mroot, {
    file: "卡-20261214-000002.md",
    from: "域内已用",
    to: "打折 5 成",
    reason: "这条的年份未核",
    grains: "只留定性一句",
    judge: "智能体",
  });
  const cardText = readFileSync(join(mroot, "15-卡包", "01-跨书卡", "卡-20261214-000002.md"), "utf8");
  check("decay：卡尾追加降档一行", cardText.includes("降档（") && cardText.includes("打折 5 成") && cardText.includes("谁判：智能体"), w.line);
  check("decay：写了留底", existsSync(w.backup), w.backup);
  const ledger = readFileSync(join(mroot, "00-降档账.tsv"), "utf8");
  check("decay：降档账记一行", ledger.startsWith("日期\t") && ledger.includes("打折 5 成"), "ok");

  let missReason = "";
  try {
    writeDecay(mroot, { file: "卡-20261214-000001.md", to: "x", judge: "智能体" });
  } catch (e) {
    missReason = e.message;
  }
  check("decay：缺理由拒绝", /缺 reason/.test(missReason), missReason.slice(0, 40));
}

// ── 卡种（kinds）：卡有种类，格子按种 ──
{
  check(
    "kinds：前缀认卡种",
    kindOf("场-52-智子控制中心.md") === "场卡" &&
      kindOf("人物-03-道理与狼狈并排.md") === "人物卡" &&
      kindOf("事件-134-威慑控制权交接.md") === "事件卡" &&
      kindOf("概念-名分账与生死账.md") === "概念卡" &&
      kindOf("卡-20261214-180546.md") === "判据卡"
  );
  check(
    "kinds：过程稿/笔记不算卡",
    !isCardFile("01-三体-背对那一段.md") && isCardFile("场-52-x.md") && isCardFile("对话-01-谈价四拍.md")
  );
  const base = {
    kind: "场卡",
    sentence: "一句",
    source: "x:1",
    namedAnswer: "某人",
    branch: "场卡",
    faces: { 上属: 1, 下属: 1, 左邻: 1, 右邻: 1, 前身: 1, 后身: 1 },
    edge: "y",
    verify: "z",
    who: "w",
  };
  const a = levelCheck({ ...base, grid: { 谁在场: "a", 他要什么: "b", 哪一下变了: "c" } });
  const b = levelCheck({ ...base, grid: { 谁在场: "a", 他要什么: "b" } });
  check("kinds：场卡按场卡格表判格3", a.level === "卡" && a.ok === true && b.ok === false && b.level === "件");
  check(
    "kinds：样卡不升格",
    levelCheck({ ...base, kind: "样卡", grid: { 只存一例: "a" } }).ok === false
  );
  const handCard = formatHand({ sentence: "一句", source: "a:1", kind: "场卡" });
  check("kinds：候选卡带卡种行", handCard.includes("卡种：场卡"));
  check(
    "kinds：三组归类与书卡章卡复合",
    kindGroup("形卡") === "单一内容卡" &&
      kindGroup("场卡") === "复合内容卡" &&
      kindGroup("样卡") === "用途卡" &&
      normalizeKind("书卡") === "书卡" &&
      kindGroup("书卡") === "复合内容卡" &&
      kindGroup("章卡") === "复合内容卡" &&
      kindOf("书-01-x.md") === "书卡" &&
      kindOf("章-01-x.md") === "章卡"
  );
  check(
    "kinds：书卡章卡按各自格表判格3",
    levelCheck({ ...base, kind: "书卡", grid: { 书名: "x", 一句话: "y", 这本书要什么: "z" } }).ok === true &&
      levelCheck({ ...base, kind: "章卡", grid: { 章号: "x", 这一章是什么: "y", 场卡清单: "z" } }).ok === true
  );
  check(
    "kinds：未立卡种不拿形卡格乱套",
    levelCheck({ ...base, kind: "观点卡", grid: { 一句观点: "a", 反例: "b", 失效: "c" } }).missing.some((x) =>
      x.includes("格表未立")
    )
  );
}

// ── 产出账（md 表）：第三本账 ──
{
  const proot = makeTmp("dsn-xcj-prod-");
  const pfile = join(proot, "00-产出账.md");
  writeFileSync(
    pfile,
    "# 产出账\n\n> 说明\n\n| 日期 | 哪一件 | 用在哪（具体到动作） | 结果 | 坑 |\n|---|---|---|---|---|\n| 2026-12-09 | 旧件 | 旧处 | 成立 | 无 |\n",
    "utf8"
  );
  const pr = appendRow(proot, "产出账", { 哪一件: "测试件", "用在哪（具体到动作）": "测试处", 结果: "成立" });
  const pt = readFileSync(pfile, "utf8");
  check("产出账：md 表追加成功", pr.rowNo === 8 && pt.includes("| 2026-12-09 | 旧件 |") && pt.includes("| 测试件 | 测试处 | 成立 |"), pr.text);
  check("产出账：写前留底 .md", existsSync(pr.backup) && pr.backup.endsWith(".md"), pr.backup);
  check(
    "产出账：缺必填拒绝",
    (() => {
      try {
        appendRow(proot, "产出账", { 哪一件: "x" });
        return false;
      } catch (e) {
        return /必填/.test(e.message);
      }
    })()
  );
  check(
    "产出账：字段含竖线拒绝",
    (() => {
      try {
        appendRow(proot, "产出账", { 哪一件: "a|b", "用在哪（具体到动作）": "c", 结果: "d" });
        return false;
      } catch (e) {
        return /竖线/.test(e.message);
      }
    })()
  );
  let hdrErr = "";
  writeFileSync(pfile, "# 错头\n\n| 日期 | 哪一件 |\n|---|---|\n", "utf8");
  try {
    appendRow(proot, "产出账", { 哪一件: "a", "用在哪（具体到动作）": "b", 结果: "c" });
  } catch (e) {
    hdrErr = e.message;
  }
  check("产出账：表头不符拒绝", /表头不符/.test(hdrErr), hdrErr.split("\n")[0]);
}

// ── 图书馆·借书（borrow.js）：借／抄／复印 ──
{
  const broot = makeTmp("dsn-xcj-borrow-");
  createTree(broot);
  const b1 = writeBorrow(broot, { mode: "借", source: "https://example.org/a", title: "例书", quote: "一页指针", who: "智能体" });
  check("borrow：借→只记借书账", b1.rowNo === 2 && existsSync(join(broot, "00-借书账.tsv")) && !b1.file, b1.rel);
  const b2 = writeBorrow(broot, { mode: "抄", source: "https://example.org/a", title: "例书", quote: "摘句一", area: "30-文科", who: "智能体" });
  check(
    "borrow：抄→落抄件并记账",
    b2.rel.startsWith("30-文科/抄-") && existsSync(b2.file) && readFileSync(b2.file, "utf8").includes("摘句一"),
    b2.rel
  );
  const srcTmp = join(broot, "原文.txt");
  writeFileSync(srcTmp, "原文一段", "utf8");
  const b3 = writeBorrow(broot, { mode: "复印", source: "https://example.org/a", file: srcTmp, area: "31-理科", who: "智能体" });
  check("borrow：复印→原文搬进库", b3.rel.startsWith("31-理科/_原文/") && existsSync(b3.file), b3.rel);
  check(
    "borrow：三档都写同一本借书账",
    readFileSync(join(broot, "00-借书账.tsv"), "utf8").trim().split(/\r?\n/).length === 4,
    "rows=4"
  );
  check(
    "borrow：mode 非法拒绝",
    (() => {
      try {
        writeBorrow(broot, { mode: "偷", source: "x" });
        return false;
      } catch (e) {
        return /借／抄／复印/.test(e.message);
      }
    })()
  );
  check(
    "borrow：area 不许跑出 root",
    (() => {
      try {
        writeBorrow(broot, { mode: "抄", source: "x", quote: "y", area: "..\\.." });
        return false;
      } catch (e) {
        return /跑出/.test(e.message);
      }
    })()
  );
}

// ── 图书馆·管理员巡查（patrol.js）──
{
  const proot = makeTmp("dsn-xcj-patrol-");
  createTree(proot);
  writeFileSync(join(proot, "30-文科", "笔记一.md"), "x", "utf8");
  const p1 = patrol(proot, { days: 1 });
  check("patrol：角落新件被报出", p1.orphans.some((x) => x.includes("笔记一.md")), `orphans=${p1.orphanCount}`);
  check("patrol：没挂目录页的目录被报出", p1.noDirPage.includes("30-文科"), p1.noDirPage.join(","));
  appendFileSync(join(proot, "00-产出账.md"), "| 2026-12-15 | 笔记一.md | 测试 | 成立 |  |\n", "utf8");
  const p2 = patrol(proot, { days: 1 });
  check("patrol：登记进产出账后不再报角落件", !p2.orphans.some((x) => x.includes("笔记一.md")), `orphans=${p2.orphanCount}`);
}

// ── 面板开关纯逻辑（settings.js）──
{
  const d = readXcjConfig(undefined);
  check("settings：默认两个开关都关", d.netEachTurn === false && d.linkEachTurn === false, JSON.stringify(d));
  check("settings：默认常量两键", DEFAULT_SETTINGS.netEachTurn === false && DEFAULT_SETTINGS.linkEachTurn === false);
  const live = readXcjConfig({
    netEachTurn: { get: () => true },
    linkEachTurn: { get: () => false },
  });
  check("settings：解包 volatile 引用", live.netEachTurn === true && live.linkEachTurn === false, JSON.stringify(live));
  const bad = readXcjConfig({ netEachTurn: "yes", linkEachTurn: 1 });
  check("settings：非布尔回退默认", bad.netEachTurn === false && bad.linkEachTurn === false);

  const okPatch = validateSettingPatch({ netEachTurn: true });
  check("settings：接受合法布尔补丁", okPatch.ok && okPatch.patch.netEachTurn === true);
  check("settings：拒绝未知键", !validateSettingPatch({ foo: true }).ok);
  check("settings：拒绝非布尔值", !validateSettingPatch({ linkEachTurn: "true" }).ok);
  check("settings：拒绝空补丁", !validateSettingPatch({}).ok);
  check("settings：拒绝数组", !validateSettingPatch([]).ok);

  const offText = usageRules({});
  check("settings：全关时不写按轮硬判", !offText.includes("每个有工具调用的轮必须联网一次") && !offText.includes("就在同轮用 xcj_link 补一条边") && offText.includes("不按轮强制"), offText);
  const netText = usageRules({ netEachTurn: true });
  check("settings：只开联网只多联网一条", netText.includes("必须联网一次") && !netText.includes("就在同轮用 xcj_link 补一条边"));
  const linkText = usageRules({ linkEachTurn: true });
  check("settings：只开补边只多补边一条", !linkText.includes("必须联网一次") && linkText.includes("就在同轮用 xcj_link 补一条边"));
  const bothText = usageRules({ netEachTurn: true, linkEachTurn: true });
  check("settings：全开两条都在", bothText.includes("必须联网一次") && bothText.includes("就在同轮用 xcj_link 补一条边"));
  const composed = composePrompt("前\n{{USAGE_RULES}}\n后", { linkEachTurn: true });
  check("settings：composePrompt 替换占位", !composed.includes("{{USAGE_RULES}}") && composed.includes("就在同轮用 xcj_link 补一条边") && composed.includes("前\n") && composed.includes("\n后"));
}

// ── 每轮硬闸纯逻辑（guard.js）──
{
  const st = createGuardState();
  let r = evaluateGuard(st, "xcj_lookup", { netEachTurn: true });
  check("guard：先联网挡住首调", !r.allow && r.code === "NET_FIRST");
  check("guard：挡下不改传入 state", st.netDone === false);
  r = evaluateGuard(r.state, "web_search", { netEachTurn: true });
  check("guard：联网通过记 netDone", r.allow && r.state.netDone === true);
  r = evaluateGuard(r.state, "xcj_lookup", { netEachTurn: true });
  check("guard：联网后放行非联网", r.allow && r.state.netDone === true);

  let s = createGuardState();
  r = evaluateGuard(s, "xcj_lookup", { linkEachTurn: true });
  check("guard：只开补边首调放行", r.allow);
  check("guard：用卡后挂起待补边", r.state.pendingLink === true);
  const blocked = evaluateGuard(r.state, "xcj_ledger", { linkEachTurn: true });
  check("guard：未补边挡下一调", !blocked.allow && blocked.code === "LINK_FIRST");
  const linked = evaluateGuard(r.state, "xcj_link", { linkEachTurn: true });
  check("guard：xcj_link 通过清待补边", linked.allow && linked.state.pendingLink === false);
  const linkOnly = evaluateGuard(createGuardState(), "xcj_link", { linkEachTurn: true });
  check("guard：xcj_link 自身不算用卡", linkOnly.allow && linkOnly.state.pendingLink === false);

  const both = evaluateGuard(createGuardState(), "xcj_check4", { netEachTurn: true, linkEachTurn: true });
  check("guard：check4 同时算联网和用卡", both.allow && both.state.netDone === true && both.state.pendingLink === true);
  const off = evaluateGuard(createGuardState(), "xcj_ledger", {});
  check("guard：两开关关全放行", off.allow && off.state.netDone === false && off.state.pendingLink === false);
  const searchOnly = evaluateGuard(createGuardState(), "web_search", { netEachTurn: true, linkEachTurn: true });
  check("guard：web_search 算联网不算用卡", searchOnly.allow && searchOnly.state.netDone === true && searchOnly.state.pendingLink === false);
  check(
    "guard：工具分类",
    isNetTool("xcj_check4") && !isNetTool("web_fetch") && isLinkTool("kn_link") && isCardTool("xcj_take") && !isCardTool("xcj_link") && !isCardTool("web_search")
  );
  const base = createGuardState();
  evaluateGuard(base, "web_search", { netEachTurn: true });
  check("guard：不原地改传入 state", base.netDone === false);
}

// ── 多源联网解析（net.js）──
{
  const soHtml = `<ul><li><h3 class="res-title "><a href="https://www.so.com/link?m=x" data-mdurl="https://example.cn/a" target="_blank">甲 <em>标题</em></a></h3><p class="res-desc">摘要一段</p></li><li><h3 class="title"><a href="https://x">别处</a></h3></li><li><h3 class="res-title"><a href="https://example.cn/b">乙</a></h3></li></ul>`;
  const so = parseSo(soHtml, 5);
  check(
    "net：360 解析出 res-title 且跳过别的标题",
    so.length === 2 && so[0].title === "甲 标题" && so[0].link === "https://example.cn/a" && so[0].desc === "摘要一段",
    JSON.stringify(so)
  );
  check("net：360 无 data-mdurl 时退回 href", so[1] && so[1].link === "https://example.cn/b");
  const hn = parseHn(
    { hits: [{ title: "Show HN: X", url: "https://x.dev", points: 12, author: "a", created_at: "2026-01-01T00:00:00Z" }, { story_title: "S", objectID: "42", points: 1 }] },
    5
  );
  check("net：HN 解析", hn.length === 2 && hn[0].title === "Show HN: X" && hn[0].desc.includes("12 points") && hn[1].link.includes("id=42"));
  const se = parseStack(
    { items: [{ title: "Q?", link: "https://stackoverflow.com/q/1", score: 3, answer_count: 2, is_answered: true, tags: ["js"] }] },
    5
  );
  check("net：StackExchange 解析", se.length === 1 && se[0].desc.includes("score 3") && se[0].desc.includes("已采纳"));
  const cr = parseCrossref(
    { message: { items: [{ title: ["论文 A"], DOI: "10.1/x", "container-title": ["刊"], issued: { "date-parts": [[2024]] }, author: [{ family: "甲" }] }] } },
    5
  );
  check("net：Crossref 解析", cr.length === 1 && cr[0].title === "论文 A" && cr[0].link === "https://doi.org/10.1/x" && cr[0].desc.includes("2024"));
  const gh = parseGithub(
    { items: [{ full_name: "a/b", html_url: "https://github.com/a/b", stargazers_count: 9, language: "js", description: "库" }] },
    5
  );
  check("net：GitHub 解析", gh.length === 1 && gh[0].title === "a/b" && gh[0].desc.includes("★9"));
  check("net：默认源含六个", ["bing-rss", "so360", "hn", "stackexchange", "crossref", "github"].every((x) => DEFAULT_SOURCES.includes(x)));

  const rss = `<rss><channel><item><title>同一条</title><link>https://example.com/same</link><description>B 源</description></item></channel></rss>`;
  const so2 = `<h3 class="res-title"><a data-mdurl="https://example.com/same">同一条</a></h3><h3 class="res-title"><a data-mdurl="https://example.com/other">另一条</a></h3><p class="res-desc">摘要</p>`;
  const fakeFetch = async (u) => {
    if (String(u).includes("bing.com")) return { ok: true, status: 200, text: async () => rss };
    if (String(u).includes("so.com")) return { ok: true, status: 200, text: async () => so2 };
    return { ok: false, status: 500, text: async () => "" };
  };
  const m = await searchMulti("测试", { sources: ["bing-rss", "so360"], fetchImpl: fakeFetch, count: 5 });
  check(
    "net：多源合并去重且带 source",
    m.okCount === 2 && m.hits.length === 2 && m.hits.some((h) => h.link === "https://example.com/other" && h.source === "so360") && m.hits.filter((h) => h.link === "https://example.com/same").length === 1,
    JSON.stringify(m.hits)
  );
  const m2 = await searchMulti("测试", { sources: ["github"], fetchImpl: async () => ({ ok: false, status: 403, text: async () => "" }) });
  check("net：单源失败记 error 且全失败报错", m2.okCount === 0 && m2.hits.length === 0 && m2.sourceResults[0].ok === false && /HTTP 403/.test(m2.error));
}

// ── 作者身份与面板防伪（identity.js）──
{
  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  const id = buildIdentity(pkg.version);
  check(
    "identity：作者B站名与数字码",
    AUTHOR.name === "想出的昵称全存在" && AUTHOR.uid === "2111268152" && AUTHOR.url === "https://space.bilibili.com/2111268152"
  );
  check("identity：版本取 package.json 且 schema/date 固定", id.version === pkg.version && id.plugin === "dsh-xcj" && id.schema === IDENTITY_SCHEMA && id.date === IDENTITY_DATE);
  check(
    "identity：身份戳含B站名与UID",
    id.stamp.includes(AUTHOR.name) && id.stamp.includes(AUTHOR.uid) && id.stamp.includes("XCJ-AUTHOR-" + IDENTITY_DATE)
  );
  check("identity：水印含B站名、UID 与版本", id.watermark.includes(AUTHOR.name) && id.watermark.includes(AUTHOR.uid) && id.watermark.includes("v" + pkg.version));
  const recomputed = createHash("sha256")
    .update(
      JSON.stringify({
        schema: id.schema,
        plugin: id.plugin,
        version: id.version,
        date: id.date,
        author: id.author,
        stamp: id.stamp,
        watermark: id.watermark,
        tools: id.tools,
      }),
      "utf8"
    )
    .digest("hex");
  check(
    "identity：哈希是 64 位 SHA-256 且可独立重算",
    /^[0-9a-f]{64}$/.test(id.hash.value) && id.hash.value === recomputed && id.hash.canonical === JSON.stringify({
      schema: id.schema,
      plugin: id.plugin,
      version: id.version,
      date: id.date,
      author: id.author,
      stamp: id.stamp,
      watermark: id.watermark,
      tools: id.tools,
    })
  );
  check("identity：verifyIdentity 通过且能抓到篡改", verifyIdentity(id) && !verifyIdentity({ ...id, author: { ...id.author, name: "其他用户" } }));
  check(
    "identity：身份记录只含公开字段",
    Object.keys(id.author).join(",") === "platform,name,uid,url" &&
      !("realName" in id.author) &&
      Object.keys(pkg.author || {}).sort().join(",") === "name,url"
  );
  check(
    "identity：package.json author/homepage 与身份一致",
    pkg.author && pkg.author.name === AUTHOR.name && pkg.author.url === AUTHOR.url && pkg.homepage === AUTHOR.url
  );
  check("identity：identityLine 格式", identityLine(id).includes("B站 · 想出的昵称全存在 · UID 2111268152") && identityLine(id).includes("v" + pkg.version));
  const clientSrc = readFileSync(new URL("./lib/client.js", import.meta.url), "utf8");
  check(
    "identity：面板含作者区、身份戳、水印、SHA-256 与工具哈希区",
    ["作者身份验证", "身份戳", "水印", "SHA-256", "想出的昵称全存在", "2111268152", "data-xcj-identity", "工具哈希", "data-xcj-tools"].every((k) => clientSrc.includes(k))
  );
  const indexSrc = readFileSync(new URL("./lib/index.js", import.meta.url), "utf8");
  check("identity：同源路由注册且 describe/mutate 下发 identity", indexSrc.includes('"/dsh-xcj/identity"') && indexSrc.includes("identity: IDENTITY"));
  check("identity：身份记录带十九个工具的哈希", id.tools.length === 19 && id.tools.every((t) => /^xcj_[a-z0-9]+$/.test(t.name) && /^[0-9a-f]{64}$/.test(t.sha256)));
  check(
    "identity：每个工具哈希都对得上实现模块文件",
    id.tools.every((t) => {
      const bytes = readFileSync(new URL("./" + t.module, import.meta.url));
      return createHash("sha256").update(bytes).digest("hex") === t.sha256;
    })
  );
  check(
    "identity：改工具哈希能被 verifyIdentity 抓到",
    !verifyIdentity({
      ...id,
      tools: id.tools.map((t, i) => (i === 0 ? { ...t, sha256: "0".repeat(64) } : t)),
    })
  );
}

console.log(`\n结果：${pass} 过 / ${fail} 败`);
if (process.env.XCJ_TEST_KEEP !== "1") {
  for (const d of tmpDirs) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      /* 清不掉就留着，不影响结果 */
    }
  }
}
process.exit(fail === 0 ? 0 : 1);
