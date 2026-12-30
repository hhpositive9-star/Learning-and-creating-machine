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
  looksLikeToolName,
} from "./lib/guard.js";
import {
  BUILTIN_PROTECTED_RELS,
  builtinProtectedPaths,
  evaluateSelfGate,
  isSelfGateWriteTool,
  isSelfGateShellTool,
  parseProtectedTsv,
  validateProposal,
  parsePatchFiles,
} from "./lib/selfguard.js";
import { findOrphans, findDecay, writeDecay } from "./lib/maint.js";
import {
  DEFAULT_SETTINGS,
  composePrompt,
  readXcjConfig,
  usageRules,
  validateSettingPatch,
} from "./lib/settings.js";
import {
  tokenizeText,
  queryTokens,
  buildQueryString,
  parseAliases,
  expandTerm,
  pathBoost,
  buildSearchIndex,
  searchHybrid,
  searchIndexPath,
  readIndexMeta,
} from "./lib/searchindex.js";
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
import { spawnSync } from "node:child_process";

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
import { appendRow, nextSeq, recordUse } from "./lib/ledger.js";
import { doctor } from "./lib/doctor.js";
import { createTree } from "./lib/init.js";
import { formatHand, writeTake, writeLink } from "./lib/card.js";
import { checkIntake, describeIntake } from "./lib/intake.js";
import {
  CREATION_LEVELS,
  CREATION_TIERS,
  hasIncrement,
  checkSelfTests,
  checkOutsiderUse,
  checkAuthorJudge,
  checkCreation,
  describeCreation,
} from "./lib/creation.js";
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
    author: "测试生成者",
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
      author: "测试生成者",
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
      {
        ...base(),
        file: "双门-齐-experiment.md",
        dedup: { ...dedupOK(), relation: "部分重叠" },
        practice: expOK(),
        increment: "把实验读数补进本地跨书卡，跟旧卡多一条实测依据",
      },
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
      author: "测试生成者",
      judge: "另一控卡位",
      fourLayer: { 库: "库内空在哪", 别人: "别人空在哪", 人类: "人类空在哪", 世界: "世界空在哪" },
      falsifiable: true,
      failureCondition: "失效条件",
      creationLevel: "个人级",
      increment: "本地场景的新组合",
      usedByOutsider: true,
      outsiderUse: { who: "外部用户甲", when: "2026-12-19 测试", result: "用了一次，成立" },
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
        usageRules({}).includes("六个开关均关闭"),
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
    check(
      "settings：selfGate 默认关、可解包可补丁",
      DEFAULT_SETTINGS.selfGate === false &&
        readXcjConfig({}).selfGate === false &&
        readXcjConfig({ selfGate: { get: () => true } }).selfGate === true &&
        readXcjConfig({ selfGate: "yes" }).selfGate === false &&
        validateSettingPatch({ selfGate: true }).ok &&
        !validateSettingPatch({ selfGate: "true" }).ok,
      "selfGate 开关"
    );
    const selfText = usageRules({ selfGate: true });
    check(
      "settings：开自改闸写进提示词（含 PROTECTED_WRITE 与 self-apply）",
      selfText.includes("⑥自改闸") &&
        selfText.includes("PROTECTED_WRITE") &&
        selfText.includes("scripts/self-apply.mjs") &&
        selfText.includes("00-自改提案"),
      selfText.slice(-120)
    );
    check(
      "settings：关自改闸不写自改闸规则",
      !usageRules({}).includes("⑥自改闸") &&
        usageRules({ netEachTurn: true }).includes("「自改闸」开关关闭"),
      "关不写自改闸规则"
    );
    check(
      "index/client：接线 selfGate（Config/guard/第五开关）",
      indexSrc2.includes("selfGate: z.boolean()") &&
        indexSrc2.includes("evaluateSelfGate") &&
        indexSrc2.includes('code: sg.code') &&
        clientSrc2.includes('key: "selfGate"') &&
        clientSrc2.includes("自改闸") &&
        clientSrc2.includes("selfGate: value.selfGate === true"),
      "selfGate 接线"
    );
    const tripText = usageRules({ netEachTurn: true, linkEachTurn: true, selfGate: true });
    check(
      "settings 0.7.6：提示词写明熔断与自改闸不放行",
      tripText.includes("熔断") &&
        tripText.includes("第 2 次") &&
        tripText.includes("不熔断放行") &&
        tripText.includes("连续被拦到第 2 次") &&
        tripText.includes("最近硬闸熔断"),
      tripText.slice(-220)
    );
    check(
      "index/client 0.7.6：熔断报告接线（guard trip / guardTrips / 面板）",
      indexSrc2.includes("guard trip") &&
        indexSrc2.includes("guardTrips") &&
        indexSrc2.includes("action=fail-open") &&
        indexSrc2.includes("selfGateBlocks") &&
        indexSrc2.includes("自改闸不熔断放行") &&
        clientSrc2.includes("最近硬闸熔断") &&
        clientSrc2.includes("guardTrips"),
      "0.7.6 熔断接线"
    );
    const rerankText = usageRules({ rerankTop5: true });
    check(
      "settings 0.7.10：开前五重排写进提示词（提示词层，默认关）",
      DEFAULT_SETTINGS.rerankTop5 === false &&
        readXcjConfig({}).rerankTop5 === false &&
        readXcjConfig({ rerankTop5: { get: () => true } }).rerankTop5 === true &&
        readXcjConfig({ rerankTop5: "yes" }).rerankTop5 === false &&
        validateSettingPatch({ rerankTop5: true }).ok &&
        !validateSettingPatch({ rerankTop5: "true" }).ok &&
        rerankText.includes("⑦前五重排") &&
        rerankText.includes("xcj_lookup mode=hybrid limit=5") &&
        rerankText.includes("原查询 0 条") &&
        rerankText.includes("平台大模型") &&
        rerankText.includes("只改顺序") &&
        rerankText.includes("不增不减") &&
        rerankText.includes("超时、超预算或离线") &&
        rerankText.includes("回退原序") &&
        rerankText.includes("逐次记账"),
      rerankText.slice(-180)
    );
    check(
      "settings 0.7.10：关前五重排不写重排规则、仍写关闭提示",
      !usageRules({}).includes("⑦前五重排") &&
        usageRules({ netEachTurn: true }).includes("「前五重排」开关关闭"),
      "关不写前五重排规则"
    );
    check(
      "index/client 0.7.10：接线 rerankTop5（Config/第六开关；工具 20 个）",
      indexSrc2.includes("rerankTop5: z.boolean()") &&
        indexSrc2.includes("rerankTop5: false") &&
        clientSrc2.includes('key: "rerankTop5"') &&
        clientSrc2.includes("前五重排") &&
        clientSrc2.includes("rerankTop5: value.rerankTop5 === true"),
      "rerankTop5 接线"
    );
    const initSrc = readFileSync(new URL("./lib/init.js", import.meta.url), "utf8");
    check(
      "init：种子带 00-自改提案 目录与说明",
      initSrc.includes("00-自改提案") && initSrc.includes("self-apply.mjs"),
      "自改提案种子"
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
      creationLevel: "个人级",
      increment: "本地场景里的新用法",
      author: "测试生成者",
      judge: "另一控卡位",
      usedByOutsider: true,
      outsiderUse: { who: "用户乙", when: "2026-12-19", result: "用过一次" },
    },
  });
  check(
    "gate：四层齐 + 三条齐 → 放行（社会使用级）",
    g3.blocked === false && g3.gate.ok === true && g3.gate.tier === "社会使用级",
    g3.gate.why
  );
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
      creationLevel: "个人级",
      increment: "本地的新条件",
      author: "测试生成者",
      judge: "另一控卡位",
      selfTested: true,
      selfTests: {
        runs: 3,
        conditions: "同一份样例数据，同一套步骤跑了三次",
        readings: "三次读数 0.91/0.93/0.92，可复现命令 node test.mjs",
        failures: "第二次失败一次，已记反例",
      },
    },
  });
  check(
    "gate：v3 自己实验验证 → 放行（实验级，不靠没参与的人）",
    g5.blocked === false && g5.gate.ok === true && g5.gate.tier === "实验级",
    g5.gate.why
  );

  let bad = "";
  try {
    runStep(rroot, { stage: "乱写" });
  } catch (err) {
    bad = err.message;
  }
  check("run：未知阶段拒绝", /不认识的阶段/.test(bad));
}

// ── 0.7.3 第 2 批：分级放行（实验级/社会使用级）＋个人级/人类级创造＋判者分离 ──
{
  const baseCard = () => ({
    fourLayer: { 库: "库内空在哪", 别人: "别人空在哪", 人类: "人类空在哪", 世界: "世界空在哪" },
    falsifiable: true,
    failureCondition: "换一个场景就失效",
    creationLevel: "个人级",
    increment: "本地场景的新组合，外部已有同类但没这条落地步骤",
    author: "生成者甲",
    judge: "判者乙",
    selfTested: true,
    selfTests: {
      runs: 2,
      conditions: "本机同一份样例连跑两次",
      readings: "读数 1.0 与 1.0；命令 node test.mjs",
      failures: "第一次漏了边界，记反例一条",
    },
  });
  check("creation：常量", CREATION_LEVELS.join("/") === "个人级/人类级" && CREATION_TIERS.join("/") === "实验级/社会使用级");
  check("creation：hasIncrement 拒空话", hasIncrement("无") === false && hasIncrement("无增量") === false && hasIncrement("  ") === false && hasIncrement("本地新场景") === true);

  const c0 = checkCreation({});
  check(
    "creation：空 → 缺四层/creationLevel/increment/验收/author/judge",
    c0.ok === false &&
      c0.missing.some((x) => x.includes("四层·库")) &&
      c0.missing.some((x) => x.includes("creationLevel")) &&
      c0.missing.some((x) => x.includes("increment")) &&
      c0.missing.some((x) => x.includes("第三条验收")) &&
      c0.missing.some((x) => x.includes("author")) &&
      c0.missing.some((x) => x.includes("judge")),
    JSON.stringify(c0.missing)
  );
  const c1 = checkCreation(baseCard());
  check("creation：个人级＋实验级证据齐 → 过（实验级）", c1.ok === true && c1.tier === "实验级" && c1.creationLevel === "个人级", JSON.stringify(c1));

  const cNoSelf = { ...baseCard(), selfTested: true };
  delete cNoSelf.selfTests;
  const c2 = checkCreation(cNoSelf);
  check(
    "creation 负例：selfTested 无 selfTests → blocked 且点出 runs/conditions 等",
    c2.ok === false && c2.missing.some((x) => x.includes("selfTests.runs")) && c2.missing.some((x) => x.includes("selfTests.conditions")) && c2.missing.some((x) => x.includes("selfTests.readings")) && c2.missing.some((x) => x.includes("selfTests.failures")),
    JSON.stringify(c2.missing)
  );
  const c3 = checkCreation({ ...baseCard(), selfTested: true, selfTests: { runs: 0, conditions: "", readings: "2", failures: "无" } });
  check("creation 负例：selfTests.runs=0 与空条件 → blocked", c3.ok === false && c3.missing.some((x) => x.includes("selfTests.runs")) && c3.missing.some((x) => x.includes("selfTests.conditions")));
  check("creation：checkSelfTests 全齐 → ok", checkSelfTests({ runs: 1, conditions: "a", readings: "b", failures: "c" }).ok === true);

  const social = { ...baseCard(), selfTested: false, usedByOutsider: true, outsiderUse: { who: "外部用户丙", when: "2026-12-20 上午", result: "用了一次，通过" } };
  const c4 = checkCreation(social);
  check("creation：usedByOutsider + outsiderUse → 社会使用级", c4.ok === true && c4.tier === "社会使用级", JSON.stringify(c4));
  const c5 = checkCreation({ ...social, outsiderUse: { who: "外部用户丙" } });
  check(
    "creation 负例：社会使用级缺 when/result → blocked",
    c5.ok === false && c5.missing.some((x) => x.includes("outsiderUse.when")) && c5.missing.some((x) => x.includes("outsiderUse.result")),
    JSON.stringify(c5.missing)
  );
  const c6 = checkCreation({ ...baseCard(), usedByOutsider: true, outsiderUse: { who: "甲", when: "乙", result: "丙" } });
  check("creation：两档证据都齐 → 按社会使用级记", c6.ok === true && c6.tier === "社会使用级");
  const c7 = checkCreation({ ...baseCard(), selfTested: false });
  check("creation 负例：两档都无 → blocked", c7.ok === false && c7.missing.some((x) => x.includes("第三条验收")), JSON.stringify(c7.missing));

  const c8 = checkCreation({ ...baseCard(), creationLevel: "团队级" });
  check("creation 负例：creationLevel 只有两档", c8.ok === false && c8.missing.some((x) => x.includes("creationLevel")), JSON.stringify(c8.missing));
  const c9 = { ...baseCard() };
  delete c9.increment;
  check("creation 负例：increment 必填", checkCreation(c9).ok === false && checkCreation(c9).missing.some((x) => x.includes("increment")));

  const rep = { ...baseCard(), selfTested: false, usedByOutsider: false, dedup: { query: "重复测试", inside: { files: 10, hits: 1 }, outside: { ok: 2, total: 2, hits: 1 }, relation: "重复" }, increment: "" };
  const c10 = checkCreation(rep);
  check("creation：重复且无增量 → duplicate、不建新卡转取用旧卡/复现验证", c10.ok === false && c10.duplicate === true && c10.reason.includes("不建新卡，转取用旧卡／复现验证"), JSON.stringify(c10));
  const repInc = { ...rep, increment: "把旧卡接到新场景的输入上，多了一条本地适配步骤" };
  check("creation：重复但有增量 → 可进后续闸（不再 duplicate）", checkCreation(repInc).duplicate === false && !checkCreation(repInc).missing.some((x) => x.includes("重复且无增量")));

  const human0 = { ...baseCard(), creationLevel: "人类级", usedByOutsider: false, dedup: { query: "前人研究", inside: { files: 5, hits: 0 }, outside: { ok: 6, total: 6, hits: 3 }, relation: "部分重叠" }, increment: "与外部前人相比，多出本地的接口实现", outsiderUse: undefined };
  const c11 = checkCreation(human0);
  check("creation：人类级有 outside.ok≥1 与增量 → 其余齐时过", c11.ok === true, JSON.stringify(c11.missing));
  const human1 = { ...human0, dedup: { query: "前人研究", inside: { files: 5, hits: 0 }, outside: { ok: 0, total: 6, hits: 0 }, relation: "新" } };
  const c12 = checkCreation(human1);
  check("creation 负例：人类级缺外部查重统计（outside.ok=0）→ blocked", c12.ok === false && c12.missing.some((x) => x.includes("人类级·外部查重统计")), JSON.stringify(c12.missing));
  const personalOutside0 = { ...baseCard(), creationLevel: "个人级", dedup: { query: "随手查", inside: { files: 5, hits: 0 }, outside: { ok: 0, total: 6, hits: 0 }, relation: "新" }, selfTested: true, increment: "我自己的本地实现" };
  check("creation：个人级允许外界已有、只要写清个人增量", checkCreation(personalOutside0).ok === true);

  const same = checkCreation({ ...baseCard(), author: "同一人", judge: "同一人" });
  check("creation 负例：author===judge → blocked（判者分离）", same.ok === false && same.missing.some((x) => x.includes("判者分离")), JSON.stringify(same.missing));
  const noAuthor = { ...baseCard() };
  delete noAuthor.author;
  check("creation 负例：缺 author → blocked", checkCreation(noAuthor).ok === false && checkCreation(noAuthor).missing.some((x) => x.includes("author")));
  const aj = checkAuthorJudge({ author: "甲", judge: "乙" });
  check("creation：checkAuthorJudge 不同名 → ok", aj.ok === true && aj.author === "甲" && aj.judge === "乙");

  const d = describeCreation(baseCard()).join("\n");
  check("creation：describe 写出实验级与判者分离", d.includes("分级创造：过（实验级）") && d.includes("生成者／判者：生成者甲 / 判者乙") && d.includes("实验级证据"), d.slice(0, 160));

  const wroot = makeTmp("dsn-xcj-creation-");
  createTree(wroot);
  const wSample = join(wroot, "00-造-样本账.tsv");
  const wUse = join(wroot, "00-造-台账-取用.tsv");
  const beforeSample = readFileSync(wSample, "utf8");
  const beforeUse = readFileSync(wUse, "utf8");
  const wFields = () => ({
    verdict: "放",
    judge: "判者乙",
    author: "生成者甲",
    sentence: "重复且无增量测试句",
    source: "a.md:1",
    file: "重复无增量测试卡.md",
  });
  let authorErr = "";
  try {
    writeTake(wroot, { ...wFields(), author: "" });
  } catch (e) {
    authorErr = e.message;
  }
  check("take 负例：放行缺 author → 拒绝", /author 为空/.test(authorErr), authorErr);
  let sameErr = "";
  try {
    writeTake(wroot, { ...wFields(), author: "判者乙" });
  } catch (e) {
    sameErr = e.message;
  }
  check("take 负例：author 与 judge 同名 → 拒绝（判者分离）", /判者分离失败/.test(sameErr), sameErr);

  const dupTake = writeTake(wroot, {
    ...wFields(),
    dedup: { query: "重复测试", inside: { files: 10, hits: 1 }, outside: { ok: 2, total: 2, hits: 1 }, relation: "重复" },
    increment: "无",
  });
  check(
    "take：重复且无增量 → 不建新卡（duplicate=true，written=false）",
    dupTake.duplicate === true && dupTake.written === false && dupTake.pending === false && !existsSync(join(wroot, "15-卡包", "01-跨书卡", "重复无增量测试卡.md")),
    JSON.stringify(dupTake)
  );
  check("take：重复不建新卡不写样本账/取用账", readFileSync(wSample, "utf8") === beforeSample && readFileSync(wUse, "utf8") === beforeUse);
  const incTake = writeTake(wroot, {
    ...wFields(),
    dedup: { query: "重复测试", inside: { files: 10, hits: 1 }, outside: { ok: 2, total: 2, hits: 1 }, relation: "重复" },
    increment: "把旧卡接到了新场景的入口上，多了一条本地适配",
    practice: { type: "real", who: "测试者", when: "2026-12-20", result: "用了一次通过" },
  }, { intakeGate: true });
  check("take：重复但有增量＋双门齐 → 写新卡", incTake.written === true && incTake.duplicate === false && existsSync(incTake.file), JSON.stringify(incTake));

  // 0.8.2.1 · 增量读法统一：dedup.increment 与顶层 increment 等价（控卡位 m00562 批）。
  const dupNestedOnly = writeTake(wroot, {
    ...wFields(),
    file: "嵌套增量无顶层卡.md",
    dedup: { query: "重复测试", inside: { files: 10, hits: 1 }, outside: { ok: 2, total: 2, hits: 1 }, relation: "部分重叠", increment: "无" },
  });
  check("take：只给 dedup.increment 且是空话 → 仍判重复无增量、不建新卡", dupNestedOnly.duplicate === true && dupNestedOnly.written === false && !existsSync(join(wroot, "15-卡包", "01-跨书卡", "嵌套增量无顶层卡.md")), JSON.stringify(dupNestedOnly));
  const incNested = writeTake(wroot, {
    ...wFields(),
    file: "嵌套增量有字卡.md",
    dedup: { query: "重复测试", inside: { files: 10, hits: 1 }, outside: { ok: 2, total: 2, hits: 1 }, relation: "部分重叠", increment: "把旧卡接到新场景的输入上，多了一条本地适配步骤" },
    practice: { type: "real", who: "测试者", when: "2026-12-28", result: "按新适配步骤用了一次" },
  }, { intakeGate: true });
  check(
    "take：只给 dedup.increment 有字 → 不判重复、建新卡，且增量写进卡面",
    incNested.written === true && incNested.duplicate === false && existsSync(incNested.file) && readFileSync(incNested.file, "utf8").includes("- 增量：把旧卡接到新场景的输入上，多了一条本地适配步骤"),
    JSON.stringify(incNested)
  );
  const cNested = checkCreation({ ...baseCard(), increment: undefined, dedup: { query: "重复测试", inside: { files: 10, hits: 1 }, outside: { ok: 2, total: 2, hits: 1 }, relation: "重复", increment: "本地新条件" } });
  check("creation：只给 dedup.increment 有字 → 不再判 duplicate、缺项不报 increment", cNested.duplicate === false && !cNested.missing.some((x) => x.includes("increment")), JSON.stringify(cNested));
  const cNestedEmpty = checkCreation({ ...baseCard(), increment: undefined, dedup: { query: "重复测试", inside: { files: 10, hits: 1 }, outside: { ok: 2, total: 2, hits: 1 }, relation: "重复", increment: "无" } });
  check("creation：dedup.increment 是空话 → 仍 duplicate 且缺 increment", cNestedEmpty.duplicate === true && cNestedEmpty.missing.some((x) => x.includes("increment")), JSON.stringify(cNestedEmpty));

  const rroot2 = makeTmp("dsn-xcj-run-creation-");
  createTree(rroot2);
  const rr1 = runStep(rroot2, { stage: "入库", card: { judged: true, judge: "判者乙" } });
  check("run：入库缺 author → blocked", rr1.blocked === true && rr1.gate.why.includes("author"), rr1.gate.why);
  const rr2 = runStep(rroot2, { stage: "入库", card: { judged: true, author: "同一人", judge: "同一人" } });
  check("run：入库 author===judge → blocked", rr2.blocked === true && rr2.gate.why.includes("判者分离"), rr2.gate.why);
  const rr3 = runStep(rroot2, { stage: "入库", card: { judged: true, author: "生成者甲", judge: "判者乙" } });
  check("run：入库 judged=true 且判者分离 → 过", rr3.blocked === false && rr3.gate.ok === true, rr3.gate.why);
  const rr4 = runStep(rroot2, { stage: "创造", card: baseCard() });
  check("run：创造个人级实验级 → 过并报 tier=实验级", rr4.blocked === false && rr4.gate.ok === true && rr4.gate.tier === "实验级" && rr4.gate.creationLevel === "个人级", JSON.stringify(rr4.gate));
  const rr5 = runStep(rroot2, { stage: "创造", card: { ...baseCard(), author: "同一人", judge: "同一人" } });
  check("run：创造 author===judge → blocked", rr5.blocked === true && rr5.gate.why.includes("判者分离"), rr5.gate.why);
  const rr6 = runStep(rroot2, { stage: "创造", card: { ...baseCard(), creationLevel: "人类级" } });
  check("run：创造人类级缺外部查重 → blocked", rr6.blocked === true && rr6.gate.why.includes("人类级·外部查重统计"), rr6.gate.why);
  const rr7 = runStep(rroot2, { stage: "创造", card: rep });
  check("run：创造重复且无增量 → blocked 且 gate.duplicate=true", rr7.blocked === true && rr7.gate.duplicate === true && rr7.gate.why.includes("不建新卡"), rr7.gate.why);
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

// ── 方法论闸（method）：十项、paths≥2、tradeoff、worth 四选一且不做=判停、三档与 methodGate 接线 ──
{
  const method = {
    divide: "机器算数记账，人定目标与价值取舍",
    main: "先把方法块做成可测的纯逻辑",
    secondary: "截图与发布先放",
    obstacles: ["测试写得太松", "用户嫌字段长"],
    blindspot: "可能漏了模型直接文字收尾、不再调工具这条漏网路",
    worth: "拆小：先落纯逻辑与负例，再接进 xcj_gate",
    forecast: "先落纯逻辑→再接闸→再改文档；测试全绿、xcj_gate 输出带方法行；失败标准：旧 225 条红",
    paths: ["先落纯逻辑与负例，再接进 xcj_gate", "一步到位直接改所有工具，再补测试"],
    tradeoff: "取：小步可验证可退；舍：多跑一轮；代价由助手多花时间，用户多等一会儿",
    rollback: "备份在 0.7.2-第2.5批-方法论闸-20261219-2333，git 本地提交可退",
  };
  const m0 = checkMethod("full", {});
  check("方法闸：空 → 不过，缺十项", m0.ok === false && m0.stop === false && m0.missing.length === 10 && m0.invalid.length === 0, m0.missing.join("、"));
  const mFull = checkMethod("full", method);
  check("方法闸：十项齐 → 过，输出「方法：」", mFull.ok === true && mFull.stop === false && mFull.worthChoice === "拆小" && mFull.line.startsWith("方法：分工="), mFull.line.slice(0, 40));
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
  const mStop = checkMethod("full", { ...method, worth: "不做：先把它放进待验，等有证据再说" });
  check("方法闸：不做＋理由 → 判停（ok=false、stop=true，不算缺项）", mStop.ok === false && mStop.stop === true && mStop.worthChoice === "不做" && mStop.missing.length === 0 && mStop.line.includes("停（worth=不做"), mStop.line.slice(-46));
  const mNoPaths = { ...method };
  delete mNoPaths.paths;
  check("方法闸负例：缺 paths → 不过", checkMethod("full", mNoPaths).ok === false && checkMethod("full", mNoPaths).missing.join("、") === "paths");
  check("方法闸负例：paths 只有一条 → 不过且记 invalid", checkMethod("full", { ...method, paths: ["只有一条路"] }).ok === false && checkMethod("full", { ...method, paths: ["只有一条路"] }).invalid.includes("paths"));
  check("方法闸负例：paths 单行文本无分号 → 只算一条", checkMethod("full", { ...method, paths: "一条路走到黑" }).ok === false && checkMethod("full", { ...method, paths: "一条路走到黑" }).missing.includes("paths"));
  check("方法闸：paths 两条（数组/分号/换行）→ 过", checkMethod("full", { ...method, paths: "路径一：先纯逻辑；路径二：先改文档" }).ok === true && checkMethod("full", { ...method, paths: ["第一条", "第二条"] }).ok === true && checkMethod("full", { ...method, paths: "第一条\n第二条" }).ok === true, "两条路径三种写法");
  const mNoTradeoff = { ...method };
  delete mNoTradeoff.tradeoff;
  check("方法闸负例：缺 tradeoff → 不过", checkMethod("full", mNoTradeoff).ok === false && checkMethod("full", mNoTradeoff).missing.join("、") === "tradeoff");
  check("方法闸：tradeoff 全空 → 不过", checkMethod("full", { ...method, tradeoff: "   " }).ok === false && checkMethod("full", { ...method, tradeoff: "   " }).missing.includes("tradeoff"));
  check("方法闸：small 只要 main＋worth", checkMethod("small", { main: "先抓主要矛盾", worth: "拆小：先写纯逻辑" }).ok === true && METHOD_MODES.small.join(",") === "main,worth");
  check("方法闸：small 的 worth=不做 → 同样判停", checkMethod("small", { main: "先抓主要矛盾", worth: "不做：等证据" }).ok === false && checkMethod("small", { main: "先抓主要矛盾", worth: "不做：等证据" }).stop === true && checkMethod("small", { main: "先抓主要矛盾", worth: "不做：等证据" }).missing.length === 0);
  check("方法闸负例：small 缺 worth → 不过且只缺它", checkMethod("small", { main: "先抓主要矛盾" }).missing.join("、") === "worth");
  check("方法闸：urgent 只要 worth＋rollback", checkMethod("urgent", { worth: "硬闯：只改一行配置", rollback: "备份在改前目录" }).ok === true && METHOD_MODES.urgent.join(",") === "worth,rollback" && checkMethod("urgent", { worth: "硬闯：只改一行配置", rollback: "备份在改前目录" }).stop === false);
  check("方法闸：urgent 的 worth=不做 → 同样判停", checkMethod("urgent", { worth: "不做：先不动", rollback: "备份在改前目录" }).ok === false && checkMethod("urgent", { worth: "不做：先不动", rollback: "备份在改前目录" }).stop === true && checkMethod("urgent", { worth: "不做：先不动", rollback: "备份在改前目录" }).missing.length === 0);
  check("方法闸负例：urgent 缺退路 → 不过", checkMethod("urgent", { worth: "绕开：先不动" }).ok === false && checkMethod("urgent", { worth: "绕开：先不动" }).missing.includes("rollback"));
  check("方法闸负例：未知 mode 回退 full", checkMethod("wild", { main: "a", worth: "不做：b" }).mode === "full" && checkMethod("wild", { main: "a", worth: "不做：b" }).ok === false);
  check("方法闸负例：method 不是对象 → 当空", checkMethod("small", null).ok === false && checkMethod("small", ["main"]).ok === false);
  check("方法闸：WORTH_OPTIONS 四项", WORTH_OPTIONS.join("/") === "硬闯/拆小/绕开/不做");

  const ans = { 先想: "直接做", 归页: "00-入口:10", 定性: "细则级", 对表: "四层都问过", 判据: "看到什么算成", 落点: "00-产出账", 复述: "用户的原话" };
  const mOff = gateCheck(ans, { mode: "full", method, methodGate: false });
  check("方法闸：开关关 → 旧行为不变（不查方法块）", mOff.ok === true && mOff.stop === false && mOff.verdict === "可动" && !mOff.line.includes("方法："));
  const mOnNo = gateCheck(ans, { mode: "full", methodGate: true });
  check("方法闸负例：开关开、method 未给 → 不过且线里带方法行", mOnNo.ok === false && mOnNo.missing.includes("divide") && mOnNo.line.includes("\n方法："));
  const mOnGood = gateCheck(ans, { mode: "full", method, methodGate: true });
  check("方法闸：开关开、七问＋方法十项齐 → 过", mOnGood.ok === true && mOnGood.stop === false && mOnGood.verdict === "可动" && mOnGood.line.startsWith("闸：") && mOnGood.line.includes("\n方法：分工="), mOnGood.line.slice(-30));
  const mSmallBad = gateCheck({ 先想: "r", 归页: "r", 落点: "r" }, { mode: "small", method: { main: "m", worth: "随便干" }, methodGate: true });
  check("方法闸负例：small 的 worth 不合规 → 不过", mSmallBad.ok === false && mSmallBad.missing.includes("worth"));
  const mGateStop = gateCheck(ans, { mode: "full", method: { ...method, worth: "不做：先放下，等证据" }, methodGate: true });
  check("方法闸：full 十项齐但 worth=不做 → 闸判停（ok=false、stop=true、verdict=停、missing 空）", mGateStop.ok === false && mGateStop.stop === true && mGateStop.verdict === "停" && mGateStop.missing.length === 0 && mGateStop.line.includes("闸判：停") && mGateStop.line.includes("不能靠补齐放行"), mGateStop.line.split("\n").slice(-2).join(" / "));
  const mGateStopOff = gateCheck(ans, { mode: "full", method: { ...method, worth: "不做：先放下" }, methodGate: false });
  check("方法闸：开关关时 worth=不做 仍按旧行为放行（不拦）", mGateStopOff.ok === true && mGateStopOff.stop === false && mGateStopOff.verdict === "可动");
  const mGateStopSmall = gateCheck({ 先想: "r", 归页: "r", 落点: "r" }, { mode: "small", method: { main: "m", worth: "不做：先不做" }, methodGate: true });
  check("方法闸：small 的 worth=不做 → 闸判停", mGateStopSmall.ok === false && mGateStopSmall.stop === true && mGateStopSmall.verdict === "停" && mGateStopSmall.missing.length === 0);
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
  const conflict = readFileSync(join(mroot, "00-矛盾账.tsv"), "utf8");
  check(
    "decay：矛盾账记一行（表头八列＋留/弃/谁判）",
    conflict.startsWith("日期\t卡\t旧档→新档\t理由\t留哪几粒\t弃哪半\t矛盾点\t谁判\n") &&
      conflict.includes("只留定性一句") &&
      conflict.includes("域内已用→打折 5 成") &&
      conflict.includes("智能体"),
    conflict.split(/\r?\n/)[1] || "",
  );
  check("decay：返回矛盾账字段", w.conflictFile === "00-矛盾账.tsv" && w.conflictBackup === "", `${w.conflictFile}/${w.conflictBackup}`);

  let missReason = "";
  try {
    writeDecay(mroot, { file: "卡-20261214-000001.md", to: "x", judge: "智能体" });
  } catch (e) {
    missReason = e.message;
  }
  check("decay：缺理由拒绝", /缺 reason/.test(missReason), missReason.slice(0, 40));

  // 负例：缺 grains → 抛错且卡、两本账零改动
  const c1 = join(mroot, "15-卡包", "01-跨书卡", "卡-20261214-000001.md");
  const c2 = join(mroot, "15-卡包", "01-跨书卡", "卡-20261214-000002.md");
  const beforeC1 = readFileSync(c1, "utf8");
  const beforeC2 = readFileSync(c2, "utf8");
  const beforeDecay = readFileSync(join(mroot, "00-降档账.tsv"), "utf8");
  const beforeConflict = readFileSync(join(mroot, "00-矛盾账.tsv"), "utf8");
  let missGrains = "";
  try {
    writeDecay(mroot, {
      file: "卡-20261214-000001.md",
      from: "域内已用",
      to: "打折 5 成",
      reason: "缺 grains 测试",
      judge: "智能体",
    });
  } catch (e) {
    missGrains = e.message;
  }
  check("decay负例：缺 grains 拒绝", /缺 grains/.test(missGrains), missGrains.slice(0, 50));
  check(
    "decay负例：缺 grains 卡与两本账零改动",
    readFileSync(c1, "utf8") === beforeC1 &&
      readFileSync(c2, "utf8") === beforeC2 &&
      readFileSync(join(mroot, "00-降档账.tsv"), "utf8") === beforeDecay &&
      readFileSync(join(mroot, "00-矛盾账.tsv"), "utf8") === beforeConflict,
    "unchanged",
  );

  // 负例：空白树里缺 grains 连账文件都不建
  const mroot2 = makeTmp("dsn-xcj-maint-nograins-");
  createTree(mroot2);
  const cardDir2 = join(mroot2, "15-卡包", "01-跨书卡");
  mkdirSync(cardDir2, { recursive: true });
  const card2 = join(cardDir2, "卡-20261214-000002.md");
  writeFileSync(card2, "# 卡\n- 判据：乙\n- 备注：这条的年份未核\n", "utf8");
  let missGrains2 = "";
  try {
    writeDecay(mroot2, { file: "卡-20261214-000002.md", from: "域内已用", to: "打折 5 成", reason: "缺 grains 测试", judge: "智能体" });
  } catch (e) {
    missGrains2 = e.message;
  }
  check("decay负例：缺 grains 不在空白树建两本账", /缺 grains/.test(missGrains2) && !existsSync(join(mroot2, "00-降档账.tsv")) && !existsSync(join(mroot2, "00-矛盾账.tsv")), missGrains2.slice(0, 50));
  check("decay负例：缺 grains 空白树卡不改", readFileSync(card2, "utf8") === "# 卡\n- 判据：乙\n- 备注：这条的年份未核\n", "unchanged");

  // 负例：矛盾账表头不符 → 抛错且卡与降档账不改
  writeFileSync(join(mroot2, "00-矛盾账.tsv"), "坏表头\n", "utf8");
  const before2 = readFileSync(card2, "utf8");
  let badHead = "";
  try {
    writeDecay(mroot2, {
      file: "卡-20261214-000002.md",
      from: "域内已用",
      to: "打折 5 成",
      reason: "表头测试",
      grains: "只留定性一句",
      judge: "智能体",
    });
  } catch (e) {
    badHead = e.message;
  }
  check("decay负例：矛盾账表头不符拒绝且零改动", /矛盾账.tsv 表头不符/.test(badHead) && readFileSync(card2, "utf8") === before2 && !existsSync(join(mroot2, "00-降档账.tsv")), badHead.slice(0, 50));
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

  // 0.8.6 分层：日索引卡、日索引页、自改提案档案都不再误报；未入索引卡仍是真孤件
  const autoCard = "00-互动卡-20261230-0010-auto-1234-t1-测试-月月.md";
  const selfCard = "00-自省卡-20261230-0011-auto-1234-t2-测试-未载.md";
  const unindexedCard = "00-互动卡-20261230-9999-auto-1234-t3-未入索引-未载.md";
  writeFileSync(join(proot, autoCard), "x", "utf8");
  writeFileSync(join(proot, selfCard), "x", "utf8");
  writeFileSync(join(proot, unindexedCard), "x", "utf8");
  writeFileSync(join(proot, "00-互动卡-20261230-索引.md"), `# 索引\n- [${autoCard}](${autoCard})\n`, "utf8");
  writeFileSync(join(proot, "00-自省卡-20261230-索引.md"), `# 索引\n- ${selfCard}\n`, "utf8");
  mkdirSync(join(proot, "00-自改提案", "提案-x"), { recursive: true });
  writeFileSync(join(proot, "00-自改提案", "提案-x", "proposal.json"), '{"target":"x"}', "utf8");
  writeFileSync(join(proot, "00-自改提案", "提案-x", "change.patch"), "x", "utf8");
  mkdirSync(join(proot, "00-自改提案", "提案-x", "backup"), { recursive: true });
  writeFileSync(join(proot, "00-自改提案", "提案-x", "backup", "old.md"), "x", "utf8");
  const p3 = patrol(proot, { days: 1 });
  check("patrol：已入日索引的自动卡/自省卡不再报孤件", !p3.orphans.some((x) => x.includes(autoCard) || x.includes(selfCard)), `orphans=${p3.orphans.join(",")}`);
  check("patrol：未入索引的自动卡仍报孤件", p3.orphans.some((x) => x.includes(unindexedCard)), `orphans=${p3.orphans.join(",")}`);
  check("patrol：日索引页与提案档案归口计数", p3.exemptIndexPages >= 2 && p3.exemptProposalArchives >= 1 && p3.exemptCount >= 5, JSON.stringify({ i: p3.exemptIndexPages, p: p3.exemptProposalArchives, c: p3.exemptCount }));
  check("patrol：提案档案子目录不要求各自挂目录页", !p3.noDirPage.some((x) => x.startsWith("00-自改提案/")), p3.noDirPage.join(","));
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
  check("settings：补边规则写明 check4 只算联网、不挂补边", bothText.includes("xcj_check4 这类联网查询只算联网、不算用卡、不挂补边"));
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
  check("guard 0.8.7：check4 只算联网、不挂补边", both.allow && both.state.netDone === true && both.state.pendingLink === false);
  const afterCheck4 = evaluateGuard(both.state, "xcj_lookup", { netEachTurn: true, linkEachTurn: true });
  check("guard 0.8.7：check4 后可调下一个工具，不必凑边", afterCheck4.allow && afterCheck4.code === "" && afterCheck4.state.pendingLink === true);
  const check4LinkOnly = evaluateGuard(createGuardState(), "xcj_check4", { linkEachTurn: true });
  check("guard 0.8.7：只开补边时 check4 也不挂补边", check4LinkOnly.allow && check4LinkOnly.state.pendingLink === false);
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

  // 0.7.6 · 连续被拦 2 次熔断放行本轮，畸形工具名不进闸
  const g1 = evaluateGuard(createGuardState(), "xcj_lookup", { netEachTurn: true });
  check(
    "guard 0.7.6：第一次被拦仍拒绝、累计 1、未熔断",
    !g1.allow && g1.code === "NET_FIRST" && g1.state.blockStreak === 1 && g1.state.tripped === false && g1.trip === null
  );
  const g2 = evaluateGuard(g1.state, "xcj_lookup", { netEachTurn: true });
  check(
    "guard 0.7.6：第二次被拦仍拒绝并同时拉闸",
    !g2.allow && g2.code === "NET_FIRST" && g2.state.blockStreak === 2 && g2.state.tripped === true &&
      g2.trip && g2.trip.switchKey === "netEachTurn" && g2.trip.count === 2
  );
  const g3 = evaluateGuard(g2.state, "xcj_lookup", { netEachTurn: true });
  check("guard 0.7.6：熔断后本轮余下非联网调用直接放行", g3.allow && g3.code === "" && g3.state.tripped === true && g3.trip === null);
  const g4 = evaluateGuard(g3.state, "pwsh", { netEachTurn: true });
  check("guard 0.7.6：熔断后本轮别的工具也放行", g4.allow && g4.state.tripped === true);
  const gc1 = evaluateGuard(createGuardState(), "pwsh", { netEachTurn: true });
  const gc2 = evaluateGuard(gc1.state, "web_search", { netEachTurn: true });
  check(
    "guard 0.7.6：被拦一次后联网成功会清零连续计数",
    gc1.state.blockStreak === 1 && gc2.allow && gc2.state.blockStreak === 0 && gc2.state.tripped === false
  );
  const gl1 = evaluateGuard(createGuardState(), "xcj_lookup", { linkEachTurn: true });
  const gl2 = evaluateGuard(gl1.state, "xcj_ledger", { linkEachTurn: true });
  const gl3 = evaluateGuard(gl2.state, "xcj_ledger", { linkEachTurn: true });
  check(
    "guard 0.7.6：补边闸第一次拒绝、第二次拒绝并熔断",
    gl1.allow && gl1.state.pendingLink === true && !gl2.allow && gl2.code === "LINK_FIRST" &&
      gl2.state.blockStreak === 1 && gl2.state.tripped === false &&
      !gl3.allow && gl3.state.blockStreak === 2 && gl3.state.tripped === true && gl3.trip.switchKey === "linkEachTurn"
  );
  const gl4 = evaluateGuard(gl3.state, "xcj_ledger", { linkEachTurn: true });
  check("guard 0.7.6：补边闸熔断后余下调用放行", gl4.allow && gl4.state.tripped === true);
  const gm = evaluateGuard(createGuardState(), "acp tokens=", { netEachTurn: true });
  check(
    "guard 0.7.6：畸形工具名不进闸、不累计、不触发熔断",
    gm.allow && gm.code === "" && gm.state.blockStreak === 0 && gm.state.tripped === false &&
      looksLikeToolName("pwsh") && looksLikeToolName("xcj_check4") && looksLikeToolName("mcp__a.b-c") &&
      !looksLikeToolName("acp tokens=") && !looksLikeToolName("") && !looksLikeToolName("工具")
  );
  const gfresh = createGuardState();
  check("guard 0.7.6：新一轮状态清空连续计数与熔断", gfresh.blockStreak === 0 && gfresh.tripped === false && gfresh.tripCode === "");
}

// ── 自改闸纯逻辑（selfguard.js）──
{
  const protectedPaths = [
    "D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js",
    "D:\\DshData\\插件\\dsh-xcj\\lib\\settings.js",
    "D:\\DshData\\插件\\dsh-xcj\\test.mjs",
    "D:\\DshData\\插件\\dsh-xcj\\README.md",
    "D:\\DshData\\插件\\dsh-xcj\\package.json",
  ];
  const cwd = "D:\\DshData\\插件\\dsh-xcj";
  const sg = (over) =>
    evaluateSelfGate({
      toolName: "write",
      args: { file_path: "D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js", content: "x" },
      protectedPaths,
      cwd,
      selfGate: true,
      ...over,
    });

  check(
    "selfguard：parseProtectedTsv 取第二列并跳表头与注释",
    (() => {
      const ps = parseProtectedTsv("# 注释\n类别\t路径\n甲\tD:\\a\\b.js\n\n无效行\n乙\tC:\\x\\y.tsv\n");
      return ps.length === 2 && ps[0] === "D:\\a\\b.js" && ps[1] === "C:\\x\\y.tsv";
    })()
  );
  check(
    "selfguard：写工具分类",
    isSelfGateWriteTool("write") &&
      isSelfGateWriteTool("edit") &&
      isSelfGateWriteTool("apply_patch") &&
      isSelfGateWriteTool("pwsh") &&
      !isSelfGateWriteTool("read") &&
      !isSelfGateWriteTool("grep") &&
      !isSelfGateWriteTool("xcj_link") &&
      !isSelfGateWriteTool("xcj_doctor") &&
      isSelfGateShellTool("pwsh") &&
      isSelfGateShellTool("run_code") &&
      !isSelfGateShellTool("write")
  );
  check("selfguard 负例：开关关不拦受保护写入", sg({ selfGate: false }).allow === true);
  check("selfguard：绝对路径写受保护文件被拦（PROTECTED_WRITE）", sg({}).allow === false && sg({}).code === "PROTECTED_WRITE" && sg({}).hits.includes(protectedPaths[0]));
  check("selfguard：大小写与斜杠变体也拦", sg({ args: { file_path: "d:/dshdata/插件/dsh-xcj/LIB/GUARD.JS" } }).allow === false);
  check("selfguard：相对路径写受保护文件被拦", sg({ args: { file_path: "lib\\settings.js" } }).allow === false);
  check("selfguard：非受保护文件放行", sg({ args: { file_path: "D:\\DshData\\插件\\dsh-xcj\\lib\\creation.js" } }).allow === true);
  check("selfguard：读工具读受保护文件放行", sg({ toolName: "read", args: { file_path: protectedPaths[0] } }).allow === true);
  check("selfguard：apply_patch 参数含受保护路径被拦", sg({ toolName: "apply_patch", args: { input: "*** Update File: lib/guard.js\n" } }).allow === false);
  check("selfguard：shell 只读检测脚本（无写入信号）放行", sg({ toolName: "pwsh", args: { command: "Get-Content D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js | Select-Object -First 5" } }).allow === true);
  check("selfguard：shell 写受保护文件被拦", sg({ toolName: "pwsh", args: { command: "Set-Content D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js 'x'" } }).allow === false);
  check("selfguard：shell 相对路径写受保护文件被拦", sg({ toolName: "pwsh", args: { command: "Set-Content README.md 'x'" } }).allow === false);
  check("selfguard：shell 无写入信号跑测试放行", sg({ toolName: "pwsh", args: { command: "node test.mjs" } }).allow === true);
  check("selfguard：shell 写非受保护文件放行", sg({ toolName: "pwsh", args: { command: "Set-Content temp-note.txt 'x'" } }).allow === true);
  check(
    "selfguard 0.7.6：here-string 正文提到受保护文件名不误拦",
    sg({
      toolName: "pwsh",
      args: { command: "Set-Content -LiteralPath 'D:\\temp\\notes.md' -Value @'\n不要动 README.md 或 lib\\guard.js\n'@" },
    }).allow === true
  );
  check(
    "selfguard 0.7.6：备注文字里提到受保护文件名不误拦",
    sg({ toolName: "pwsh", args: { command: "Set-Content notes.txt '参考 README.md 的说明'" } }).allow === true &&
      sg({ toolName: "pwsh", args: { command: "echo 'see README.md' > tmp-note.txt" } }).allow === true
  );
  check(
    "selfguard 0.7.6：带引号或参数名的受保护目标仍被拦",
    sg({ toolName: "pwsh", args: { command: "Set-Content -LiteralPath 'README.md' -Value 'x'" } }).allow === false &&
      sg({ toolName: "pwsh", args: { command: "Set-Content -Path lib\\guard.js -Value 'x'" } }).allow === false &&
      sg({ toolName: "pwsh", args: { command: "echo hi > README.md" } }).allow === false &&
      sg({ toolName: "pwsh", args: { command: "node -e \"require('fs').writeFileSync('README.md','x')\"" } }).allow === false
  );
  check(
    "selfguard 0.7.7：非 shell 写正文提到受保护完整路径不误拦",
    sg({
      toolName: "write",
      args: { file_path: "D:\\temp\\notes.md", content: "参考 D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js 的写法" },
    }).allow === true
  );
  check(
    "selfguard 0.7.7：apply_patch 正文提保护路径放行，真改保护文件仍拦",
    sg({
      toolName: "apply_patch",
      args: { input: "*** Begin Patch\n*** Update File: notes.md\n@@\n-旧\n+参考 D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js\n*** End Patch" },
    }).allow === true &&
      sg({
        toolName: "apply_patch",
        args: { input: "*** Begin Patch\n*** Update File: lib/guard.js\n@@\n-x\n+y\n*** End Patch" },
      }).allow === false
  );
  check(
    "selfguard 0.7.7：shell -Value 数据提保护路径放行，写保护目标仍拦",
    sg({
      toolName: "pwsh",
      args: { command: "Add-Content -Path notes.txt -Value '参考 D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js'" },
    }).allow === true &&
      sg({
        toolName: "pwsh",
        args: { command: "Add-Content -Path D:\\DshData\\插件\\dsh-xcj\\lib\\guard.js -Value 'x'" },
      }).allow === false
  );
  check(
    "selfguard 0.7.7：git apply 后接无关命令不误拦，补丁改受保护文件仍拦",
    sg({
      toolName: "pwsh",
      args: { command: "git apply --check draft.patch; node test.mjs" },
    }).allow === true &&
      sg({
        toolName: "pwsh",
        args: { command: "git apply - <<'PATCH'\n+++ b/lib/guard.js\nPATCH" },
      }).allow === false
  );
  check(
    "selfguard 0.7.7.1：流合并 2>&1/1>&2 不算写信号，不再误拦命令行里的 test.mjs",
    sg({ toolName: "pwsh", args: { command: "node test.mjs 2>&1" } }).allow === true &&
      sg({ toolName: "pwsh", args: { command: "& $node test.mjs 2>&1" } }).allow === true &&
      sg({ toolName: "pwsh", args: { command: "cmd /c echo ok 1>&2" } }).allow === true
  );
  check(
    "selfguard 0.7.7.1：剥掉流合并后真有重定向/写目标仍拦受保护文件",
    sg({ toolName: "pwsh", args: { command: "node test.mjs 2>&1 > README.md" } }).allow === false &&
      sg({ toolName: "pwsh", args: { command: "Set-Content README.md 'x' 2>&1" } }).allow === false
  );
  check(
    "selfguard 0.7.7.1：内置保护名单含 selfguard.js/test.mjs/README.md，与哈希基线同源",
    BUILTIN_PROTECTED_RELS.length === 10 &&
      BUILTIN_PROTECTED_RELS.includes("lib/selfguard.js") &&
      BUILTIN_PROTECTED_RELS.includes("test.mjs") &&
      BUILTIN_PROTECTED_RELS.includes("README.md") &&
      builtinProtectedPaths("C:\\plugin-root").length === 10
  );
  check(
    "selfguard：validateProposal 缺字段报错",
    validateProposal({ target: "改", reason: "因为" }).ok === false &&
      validateProposal({ target: "改", reason: "因为" }).missing.includes("files") &&
      validateProposal({ target: "改", reason: "因为", files: ["a"], tests: "t", rollback: "r" }).ok === true &&
      validateProposal({ target: "改", reason: "因为", files: [], tests: "t", rollback: "r" }).ok === false &&
      validateProposal(null).ok === false
  );
  check(
    "selfguard：parsePatchFiles 取 +++ 路径、去重、跳 /dev/null",
    (() => {
      const fs = parsePatchFiles("diff --git a/lib/guard.js b/lib/guard.js\n--- a/lib/guard.js\n+++ b/lib/guard.js\n+++ b/lib/guard.js\n--- /dev/null\n+++ /dev/null\n");
      return fs.length === 1 && fs[0] === "lib/guard.js";
    })()
  );
  check(
    "selfguard：parsePatchFiles 解码 git C 引号的中文路径",
    (() => {
      const fs = parsePatchFiles("+++ \"b/15-\\345\\215\\241\\345\\214\\205/00-\\347\\252\\227\\350\\247\\204.md\"\n");
      return fs.length === 1 && fs[0] === "15-卡包/00-窗规.md";
    })()
  );
  check(
    "selfguard：parsePatchFiles 解码引号/反斜杠并保留普通空格路径",
    (() => {
      const quoted = "+++ \"b/a \\\"quoted\\\" \\\\back.md\"\n";
      const plain = "+++ b/plain file.md\n";
      const fs = parsePatchFiles(quoted + plain);
      return fs.length === 2 && fs[0] === 'a "quoted" \\back.md' && fs[1] === "plain file.md";
    })()
  );
  check(
    "selfguard：README/package 改动同样受保护",
    sg({ args: { file_path: "D:\\DshData\\插件\\dsh-xcj\\README.md" } }).allow === false &&
      sg({ args: { file_path: "D:\\DshData\\插件\\dsh-xcj\\package.json" } }).allow === false
  );
}

// ── 受保护文件哈希对账脚本（scripts/protected-hash.mjs）──
{
  const phScript = join(dirname(fileURLToPath(import.meta.url)), "scripts", "protected-hash.mjs");
  const phDir = makeTmp("ph-");
  const a = join(phDir, "a.txt");
  const b = join(phDir, "b.txt");
  writeFileSync(a, "alpha", "utf8");
  writeFileSync(b, "beta", "utf8");
  const list = join(phDir, "list.tsv");
  writeFileSync(list, "类别\t路径\n检测\t" + a + "\n检测\t" + b + "\n", "utf8");
  const baseline = join(phDir, "baseline.tsv");
  const run = (args) => spawnSync(process.execPath, [phScript, ...args], { encoding: "utf8" });
  const init = run(["--list", list, "--baseline", baseline, "--init"]);
  check("protected-hash：--init 生成基线 exit 0", init.status === 0 && existsSync(baseline));
  const baselineText = readFileSync(baseline, "utf8");
  check(
    "protected-hash 0.7.7.1：基线并入插件内置名单（selfguard.js/test.mjs/README.md）",
    /selfguard\.js/.test(baselineText) && /test\.mjs/.test(baselineText) && /README\.md/.test(baselineText) && /lib\\guard\.js/.test(baselineText)
  );
  const green = run(["--list", list, "--baseline", baseline, "--check"]);
  check("protected-hash：--check 未改时 exit 0", green.status === 0);
  writeFileSync(b, "BETA2", "utf8");
  const red = run(["--list", list, "--baseline", baseline, "--check"]);
  check("protected-hash：--check 改一个文件 exit 1 并报 changed", red.status === 1 && /changed/i.test(red.stdout + red.stderr));
  const missingBase = run(["--list", list, "--baseline", baseline + ".none", "--check"]);
  check("protected-hash：基线不存在 exit 2", missingBase.status === 2);

  // 0.7.7.1/0.7.7.3：schedule.json 只哈希任务配置字段（record 排除运行态 scheduledAt），运行状态变化不误红，改 prompt 仍红
  const schedDir = makeTmp("ph-sched-");
  const schedFile = join(schedDir, "schedule.json");
  const schedList = join(schedDir, "list.tsv");
  const schedBase = join(schedDir, "baseline.tsv");
  writeFileSync(schedList, "类别\t路径\n宿主\t" + schedFile + "\n", "utf8");
  const schedObj = {
    unit: { name: "test" },
    tables: {
      tasks: {
        t1: {
          record: { id: "t1", kind: "rrule", title: "T", prompt: "原始提示词", rrule: "RRULE:FREQ=DAILY", scheduledAt: "2026-12-01T00:00:00.000Z" },
          target: { kind: "new" },
          status: "active",
          lastDelivery: { deliveredAt: "2026-12-21T12:00:00Z" },
          updatedAt: "2026-12-21T12:00:00Z",
        },
      },
    },
  };
  writeFileSync(schedFile, JSON.stringify(schedObj), "utf8");
  const sInit = run(["--list", schedList, "--baseline", schedBase, "--init"]);
  const schedBaseText = readFileSync(schedBase, "utf8");
  check("protected-hash 0.7.7.1：schedule.json 基线标为 stable:record,target", sInit.status === 0 && /stable:record,target/.test(schedBaseText));
  schedObj.tables.tasks.t1.lastDelivery.deliveredAt = "2026-12-21T22:00:00Z";
  schedObj.tables.tasks.t1.status = "paused";
  schedObj.tables.tasks.t1.updatedAt = "2026-12-21T22:00:00Z";
  schedObj.tables.tasks.t1.deliveryHistory = [{ n: 1 }];
  schedObj.tables.tasks.t1.record.scheduledAt = "2026-12-21T22:00:00.000Z";
  writeFileSync(schedFile, JSON.stringify(schedObj), "utf8");
  const sVolatile = run(["--list", schedList, "--baseline", schedBase, "--check"]);
  check("protected-hash 0.7.7.3：schedule.json 宿主运行态与 record.scheduledAt 推进不误红（exit 0）", sVolatile.status === 0);
  schedObj.tables.tasks.t1.record.prompt = "被暗改的提示词";
  writeFileSync(schedFile, JSON.stringify(schedObj), "utf8");
  const sPrompt = run(["--list", schedList, "--baseline", schedBase, "--check"]);
  check("protected-hash 0.7.7.1：schedule.json 改 prompt 仍抓到 changed（exit 1）", sPrompt.status === 1 && /changed/i.test(sPrompt.stdout + sPrompt.stderr));

  // 0.7.7.2：基线文件本身列进受保护清单时不报 NEW（脚本剔除基线自身，不自哈希）
  const selfDir = makeTmp("ph-self-");
  const selfA = join(selfDir, "a.txt");
  const selfList = join(selfDir, "list.tsv");
  const selfBase = join(selfDir, "00-RSI-受保护文件基线.tsv");
  writeFileSync(selfA, "alpha", "utf8");
  writeFileSync(selfList, "类别\t路径\n检测\t" + selfA + "\nRSI 基线\t" + selfBase + "\n", "utf8");
  const selfInit = run(["--list", selfList, "--baseline", selfBase, "--init"]);
  const selfCheck = run(["--list", selfList, "--baseline", selfBase, "--check"]);
  check(
    "protected-hash 0.7.7.2：基线文件列进清单不报 NEW（剔除基线自身）",
    selfInit.status === 0 && selfCheck.status === 0 && /new 0/.test(selfCheck.stdout)
  );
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
  check("identity：身份记录带二十一个工具的哈希", id.tools.length === 21 && id.tools.every((t) => /^xcj_[a-z0-9]+$/.test(t.name) && /^[0-9a-f]{64}$/.test(t.sha256)));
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

// ── 记忆检索试验层（searchindex.js）──
{
  check("searchindex：tokenizeText 中文 bigram + 英文词", tokenizeText("学创机 XCJ").includes("学创") && tokenizeText("学创机 XCJ").includes("xcj"));
  const q1 = queryTokens("学创机");
  check("searchindex：中文≥2字拆 bigram 不拆单字", q1.includes("学创") && q1.includes("创机") && !q1.includes("学"));
  check("searchindex：单字查询保留", queryTokens("书").includes("书"));
  const qs = buildQueryString("学创机");
  check("searchindex：FTS 查询词加引号并 AND", qs.includes('"学创"') && qs.includes(" AND "));
  const amap = parseAliases("# c\n口语\t书面|别名\n黑名单\t公开页\n");
  check("searchindex：别名表跳注释取映射", amap.get("黑名单")?.includes("公开页"));
  const ex = expandTerm("黑名单", amap);
  check("searchindex：expandTerm 展开口语词", ex.includes("黑名单") && ex.includes("公开页"));
  check("searchindex：pathBoost 规范页高于普通页", pathBoost("00-口径-x.md") > pathBoost("30-文科/笔记.md"));

  const sroot = makeTmp("xcj-searchidx-");
  createTree(sroot);
  writeFileSync(join(sroot, "00-口径-B站抓取.md"), "统一口径：B站抓取只抓公开页，不抓登录后内容。\n", "utf8");
  writeFileSync(join(sroot, "30-文科", "笔记-x.md"), "正文提到 B站抓取，只说公开页。\n统一口径重复一行\n", "utf8");
  writeFileSync(join(sroot, "90-底", "历史", "旧交接.md"), "统一口径：B站抓取只抓公开页。\n", "utf8");
  writeFileSync(join(sroot, "00-评测-记忆检索-test.md"), "统一口径：B站抓取只抓公开页。\n", "utf8");
  writeFileSync(join(sroot, "00-检索别名.tsv"), "黑名单\t公开页|登录\n", "utf8");
  const bidx = await buildSearchIndex({ root: sroot });
  check("searchindex：建索引生成 sqlite 与 meta", bidx.indexedFiles >= 2 && bidx.docs >= 3 && readIndexMeta(sroot)?.path === searchIndexPath(sroot));
  check(
    "searchindex：跳过历史/评测/别名表",
    bidx.skippedHistory >= 1 && bidx.skippedEval >= 1 && bidx.skippedMeta >= 1,
    JSON.stringify({ h: bidx.skippedHistory, e: bidx.skippedEval, m: bidx.skippedMeta })
  );
  const h1 = await searchHybrid({ root: sroot, terms: ["统一口径"], limit: 5 });
  check(
    "searchindex：检索命中并排规范页在前",
    h1.ok && h1.results[0].hits.length >= 2 && h1.results[0].hits[0].file === "00-口径-B站抓取.md",
    JSON.stringify(h1.results[0].hits)
  );
  check(
    "searchindex：历史副本与评测卷不进命中",
    h1.ok && !h1.results[0].hits.some((h) => h.file.includes("90-底/历史") || h.file.startsWith("00-评测"))
  );
  const h2 = await searchHybrid({ root: sroot, terms: ["黑名单"], limit: 5 });
  check(
    "searchindex：别名换说法能命中",
    h2.ok && h2.results[0].hits.length >= 1 && h2.results[0].hits.some((h) => h.file === "00-口径-B站抓取.md"),
    JSON.stringify(h2.results)
  );
  const h3 = await searchHybrid({ root: sroot, terms: ["量子色动力学重离子对撞"], limit: 5 });
  check("searchindex：零命中如实返回空", h3.ok && h3.results[0].hits.length === 0 && h3.results[0].count === 0);
  const h4 = await searchHybrid({ root: sroot, terms: ["学创机"], limit: 5, indexFile: join(sroot, "missing.sqlite") });
  check("searchindex：缺索引返回 ok:false 可回退", h4.ok === false && typeof h4.reason === "string" && h4.reason.includes("不存在"));
  writeFileSync(join(sroot, ".xcj-index", "broken.sqlite"), "not sqlite", "utf8");
  const h5 = await searchHybrid({ root: sroot, terms: ["统一口径"], limit: 5, indexFile: join(sroot, ".xcj-index", "broken.sqlite") });
  check("searchindex：坏索引返回 ok:false 可回退", h5.ok === false && typeof h5.reason === "string");
}

// ── 0.8.4 取用留痕：xcj_use / lookup 尾注 / doctor 只读计数 ──
{
  const uroot = makeTmp("dsn-xcj-use-");
  const uUse = join(uroot, "00-造-台账-取用.tsv");
  const uSample = join(uroot, "00-造-样本账.tsv");
  const uOut = join(uroot, "00-产出账.md");
  const uEdge = join(uroot, "00-边表.tsv");
  const U_HEAD = "日期\t谁取\t取哪件\t用在哪\t结果\n";
  writeFileSync(uUse, U_HEAD, "utf8");
  writeFileSync(uSample, "编号\t日期\t文件\n", "utf8");
  writeFileSync(uOut, "# 产出账\n\n| 日期 | 哪一件 | 用在哪（具体到动作） | 结果 | 坑 |\n|---|---|---|---|---|\n", "utf8");
  writeFileSync(uEdge, "源\t目标\t为什么连\t哪次走过\n", "utf8");
  const beforeOthers = [uSample, uOut, uEdge].map((f) => readFileSync(f));
  const addedUse = recordUse(uroot, { 谁取: "月月", 取哪件: "15-卡包/01-跨书卡/卡-测试.md", 用在哪: "0.8.4 测试：用例一", 结果: "记上一行" });
  const useRows = readFileSync(uUse, "utf8").trim().split(/\r?\n/);
  const cols = useRows[useRows.length - 1].split("\t");
  check("use：合法调用追加一行且五列齐全", addedUse.rowNo === 2 && cols.length === 5 && cols[1] === "月月" && cols[2] === "15-卡包/01-跨书卡/卡-测试.md" && cols[3] === "0.8.4 测试：用例一" && cols[4] === "记上一行", cols.join(" | "));
  check("use：日期自动 YYYY-MM-DD HH:MM", /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(cols[0]), cols[0]);
  check("use：写前留底存在且是改前内容", existsSync(addedUse.backup) && readFileSync(addedUse.backup, "utf8") === U_HEAD, addedUse.backup);
  check("use：只写取用账，样本账/产出账/边表字节不变", [uSample, uOut, uEdge].every((f, i) => readFileSync(f).equals(beforeOthers[i])));

  const snapshot = readFileSync(uUse);
  const tryUse = (fields) => {
    try {
      recordUse(uroot, fields);
      return "";
    } catch (e) {
      return e.message;
    }
  };
  const missMsg = tryUse({ 谁取: "月月", 取哪件: "卡", 用在哪: "测试", 结果: "" });
  check("use：缺必填拒写且账字节不变", /必填/.test(missMsg) && readFileSync(uUse).equals(snapshot), missMsg.split("\n")[0]);
  const tabMsg = tryUse({ 谁取: "月月", 取哪件: "卡\t件", 用在哪: "测试", 结果: "x" });
  check("use：含制表符拒写且账字节不变", /制表符|换行/.test(tabMsg) && readFileSync(uUse).equals(snapshot), tabMsg.split("\n")[0]);
  const nlMsg = tryUse({ 谁取: "月月", 取哪件: "卡", 用在哪: "测\n试", 结果: "x" });
  check("use：含换行拒写且账字节不变", /制表符|换行/.test(nlMsg) && readFileSync(uUse).equals(snapshot), nlMsg.split("\n")[0]);
  const longMsg = tryUse({ 谁取: "月月", 取哪件: "卡", 用在哪: "测试", 结果: "x".repeat(601) });
  check("use：超 600 字拒写且账字节不变", /超长/.test(longMsg) && readFileSync(uUse).equals(snapshot), longMsg.split("\n")[0]);

  writeFileSync(uUse, "日期\t谁取\t取哪件\t用在哪\n", "utf8");
  const hdrBefore = readFileSync(uUse);
  const hdrMsg = tryUse({ 谁取: "月月", 取哪件: "卡", 用在哪: "测试", 结果: "x" });
  check("use：表头不符拒写且账字节不变", /表头不符/.test(hdrMsg) && readFileSync(uUse).equals(hdrBefore), hdrMsg.split("\n")[0]);

  const missingRoot = makeTmp("dsn-xcj-use-miss-");
  let noLedger = "";
  try {
    recordUse(missingRoot, { 谁取: "a", 取哪件: "b", 用在哪: "c", 结果: "d" });
  } catch (e) {
    noLedger = e.message;
  }
  check("use：账不存在拒写并报原因", /账不存在/.test(noLedger), noLedger.split("\n")[0]);

  writeFileSync(uUse, U_HEAD, "utf8");
  recordUse(uroot, { 谁取: "月月", 取哪件: "卡A", 用在哪: "一处", 结果: "好" });
  recordUse(uroot, { 谁取: "月月", 取哪件: "卡A", 用在哪: "一处", 结果: "好" });
  check("use：不自动去重（同一事两次=两行）", readFileSync(uUse, "utf8").trim().split(/\r?\n/).length === 3);

  writeFileSync(
    uUse,
    [
      U_HEAD.trim(),
      "2026-12-29 10:00\t月月\t卡A\t处1\t好",
      "2026-12-29 10:01\t月月\t卡B\t处2\t好",
      "2026-12-29 10:02\t月月\t卡A\t处3\t好",
      "2026-12-29 10:03\t月月\t\t处4\t好",
      "2026-12-29 10:04\t月月\t卡C\t处5\t好",
      "2026-12-29 10:05\t月月\t卡D\t处6\t好",
      "2026-12-29 10:06\t月月\t卡E\t处7\t好",
      "2026-12-29 10:07\t月月\t卡F\t处8\t好",
    ].join("\n") + "\n",
    "utf8",
  );
  const useHashBefore = createHash("sha256").update(readFileSync(uUse)).digest("hex");
  const du = doctor(uroot).checks.find((c) => c.id === "use-ledger");
  check("doctor：取用账行数带分母且文件哈希不变", du?.value === "8 行取用 · 6 件" && createHash("sha256").update(readFileSync(uUse)).digest("hex") === useHashBefore, du?.value);
  check(
    "doctor：按取哪件计数并列按名字升序取前五且空值单列",
    du?.detail.includes("卡A ×2") &&
      du?.detail.includes("空值「（空）」1 行（未计入取件）") &&
      /前五：卡A ×2；卡B ×1；卡C ×1；卡D ×1；卡E ×1/.test(du?.detail || ""),
    du?.detail,
  );

  writeFileSync(uUse, "", "utf8");
  const dEmpty = doctor(uroot).checks.find((c) => c.id === "use-ledger");
  check("doctor：空取用账报 0 行带原因", /^0 行/.test(dEmpty?.value || "") && dEmpty?.level === "info" && dEmpty?.detail.includes("文件为空"), dEmpty?.value);
  writeFileSync(uUse, U_HEAD, "utf8");
  const dHeadOnly = doctor(uroot).checks.find((c) => c.id === "use-ledger");
  check("doctor：只有表头报 0 行", dHeadOnly?.value === "0 行取用（只有表头）" && dHeadOnly?.detail.includes("只有表头"), dHeadOnly?.value);
  writeFileSync(uUse, "错表头\n", "utf8");
  const dBad = doctor(uroot).checks.find((c) => c.id === "use-ledger");
  check("doctor：表头不符只读诊断不进红项、不改账", dBad?.level === "info" && dBad?.value === "表头不符，未计数" && readFileSync(uUse, "utf8") === "错表头\n", dBad?.value);
  const missingDoc = doctor(missingRoot).checks.find((c) => c.id === "use-ledger");
  check("doctor：无取用账报 0 行带原因", missingDoc?.value === "0 行取用（无账）" && missingDoc?.level === "info");

  const repoDir = dirname(fileURLToPath(import.meta.url));
  const idxSrc = readFileSync(join(repoDir, "lib", "index.js"), "utf8");
  const lookupBlock = idxSrc.slice(idxSrc.indexOf("function buildTool()"), idxSrc.indexOf("function buildHandTool()"));
  check("lookup：尾注固定一句、只读路径无写账调用", lookupBlock.includes("只读不算取用。真用到了卡／件，调 `xcj_use` 记取用账一行；没用到就不记。") && !/appendRow|recordUse|writeFile/.test(lookupBlock));
  const useBlock = idxSrc.slice(idxSrc.indexOf("function buildUseTool()"), idxSrc.indexOf("function buildLedgerTool()"));
  check(
    "use：注册进工具表、只走 recordUse 且 PROMPT/工具表写明",
    /name:\s*"xcj_use"/.test(useBlock) &&
      /recordUse\(pickRoot\(args\)/.test(useBlock) &&
      !/appendRow\(/.test(useBlock) &&
      /builds\s*=\s*\[[\s\S]*buildUseTool/.test(idxSrc) &&
      idxSrc.includes("二十一个工具") &&
      idxSrc.includes("- 用 `xcj_use`") &&
      idxSrc.includes("只读查过不算取用")
  );
}

// 0.7.5 热修回归：宿主 schemastery 没有 z.enum，真实加载报过 “z.enum is not a function”
{
  const rootDir = dirname(fileURLToPath(import.meta.url));
  const indexSrc = readFileSync(join(rootDir, "lib", "index.js"), "utf8");
  check("Config：lib/index.js 不调用 schemastery 没有的 z.enum", !/\bz\.enum\s*\(/.test(indexSrc));
  check(
    "Config：lookupMode 用 z.union([z.const(literal), z.const(hybrid)]) 且默认 literal",
    /lookupMode:\s*z\.union\(\[z\.const\("literal"\),\s*z\.const\("hybrid"\)\]\)\.default\("literal"\)/.test(indexSrc)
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
