// dsh-xcj · 维护（maint）——孤卡清点 + 过期降档
//
// 两件都是「06-维护」缺的机器手：
//  - 孤卡清点：15-卡包 里的卡在 00-边表.tsv 里有没有边（有边=源或目标提到它）；没边就列出来。
//  - 过期降档：扫卡片文本里的过期信号（未核年份/被推翻/过期/失效条件写到往年），
//    列成候选；控卡位判「降档」后，机器把那一行记进卡尾与 00-降档账.tsv。
// 机器只报候选、只写控卡位判下的字；降不降、降到哪档归控卡位。
import fs from "node:fs";
import path from "node:path";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { nowStamp, todayDate } from "./ledger.js";
import { isCardFile, kindOf } from "./kinds.js";

const EDGE_FILE = "00-边表.tsv";
const DECAY_FILE = "00-降档账.tsv";
const DECAY_HEADER = "日期\t文件\t原档\t新档\t理由\t留哪几粒\t谁判";

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith("._")) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name.startsWith("_")) continue;
      if (/过程稿|分析笔记|试写|模板|收件|待入库|_tmp/.test(e.name)) continue;
      walk(abs, out);
    } else if (e.isFile() && isCardFile(e.name)) {
      out.push(abs);
    }
  }
  return out;
}

/** 15-卡包 里的卡（文件名以 卡- 开头，跳过 _ 开头目录）。 */
export function listCards(root) {
  const base = path.join(root, "15-卡包");
  return walk(base).map((abs) => path.relative(root, abs).replace(/\\/g, "/"));
}

/** 按卡种数卡（2026-12-14 补：卡有种类，不只 卡-*.md）。 */
export function countKinds(root) {
  const counts = {};
  for (const rel of listCards(root)) {
    const k = kindOf(rel);
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

function normalize(s) {
  return String(s || "").replace(/\\/g, "/");
}

/** 孤卡清点：没在边表里出现过的卡（源/目标任一列提到文件名或相对路径就算连过）。 */
export function findOrphans(root, { limit = 30 } = {}) {
  const cards = listCards(root);
  const edgeAbs = path.join(root, EDGE_FILE);
  const edgeText = existsSync(edgeAbs) ? readFileSync(edgeAbs, "utf8") : "";
  const edgeLines = edgeText.split(/\r?\n/).filter((l) => l.trim());
  const edgeRows = edgeLines.filter((l, i) => !(i === 0 && l.startsWith("源")));
  const edgeCells = edgeRows.map((l) => normalize(l.split("\t").slice(0, 2).join(" ")));
  const orphans = [];
  for (const rel of cards) {
    const base = path.basename(rel);
    const hit = edgeCells.some((c) => c.includes(base) || c.includes(rel));
    if (!hit) orphans.push({ file: rel });
  }
  return {
    edgeFile: EDGE_FILE,
    edgeRows: edgeRows.length,
    totalCards: cards.length,
    orphanCount: orphans.length,
    orphans: orphans.slice(0, limit),
  };
}

/**
 * 过期降档候选扫描（只读）：扫 15-卡包 的卡，找这几类信号——
 *  未核年份／年份未核；被推翻／已推翻／过期；「年份|时效|有效期：YYYY」早于今年；
 *  「失效条件」里写到的年份早于今年。全报候选，降不降归控卡位。
 */
export function findDecay(root, { limit = 30, today = new Date() } = {}) {
  const cards = listCards(root);
  const nowYear = today.getFullYear();
  const candidates = [];
  for (const rel of cards) {
    const abs = path.join(root, rel);
    const lines = readFileSync(abs, "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      const s = line.trim();
      if (!s) return;
      const sigs = [];
      if (/未核年份|年份未核/.test(s)) sigs.push("未核年份");
      if (/被推翻|已推翻|过期/.test(s)) sigs.push("被推翻/过期");
      const ym = s.match(/(?:年份|时效|有效期)[：:]\s*(\d{4})/);
      if (ym && Number(ym[1]) < nowYear) sigs.push(`时效年份 ${ym[1]} 早于 ${nowYear}`);
      if (/失效条件/.test(s)) {
        const dm = s.match(/(\d{4})\s*[年\-./]/);
        if (dm && Number(dm[1]) < nowYear) sigs.push(`失效条件写到 ${dm[1]} 年`);
      }
      if (sigs.length) {
        candidates.push({ file: rel, line: idx + 1, signal: [...new Set(sigs)].join(" / "), text: s.slice(0, 140) });
      }
    });
  }
  return {
    totalCards: cards.length,
    today: todayDate(today),
    candidateCount: candidates.length,
    candidates: candidates.slice(0, limit),
  };
}

function findCardAbs(root, file) {
  const raw = String(file || "").trim();
  if (!raw) throw new Error("xcj_decay: 缺 file——要降档哪张卡。");
  const cards = listCards(root);
  const norm = raw.replace(/\\/g, "/");
  const hit = cards.find((rel) => rel === norm || rel.endsWith("/" + norm) || path.basename(rel) === path.basename(norm));
  if (!hit) throw new Error(`xcj_decay: 找不到卡「${raw}」——只在 15-卡包 里找卡（*.md，跳过 00-/README/_）。`);
  return { rel: hit, abs: path.join(root, hit) };
}

/**
 * 控卡位判「降档」后，机器做事实动作：写前留底 → 卡尾追加一行「降档」→ 00-降档账.tsv 记一行。
 */
export function writeDecay(root, { file, from = "", to = "", reason = "", grains = "", judge = "" } = {}) {
  if (!String(reason).trim()) throw new Error("xcj_decay: 缺 reason——降档要由控卡位给理由。");
  if (!String(judge).trim()) throw new Error("xcj_decay: 缺 judge——要记下谁判的。");
  if (!String(to).trim()) throw new Error("xcj_decay: 缺 to——降到哪一档（域内已用／打折几分）。");
  const { rel, abs } = findCardAbs(root, file);
  const ts = nowStamp();
  const backupDir = path.join(root, "90-底", "历史");
  mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, `_降档前-${path.basename(rel, ".md")}-${ts}.md`);
  copyFileSync(abs, backup);

  const line = `- 降档（${todayDate()}）：${from ? from + "→" : ""}${to}；理由：${reason}；留哪几粒：${grains || "（没写）"}；谁判：${judge}`;
  let text = readFileSync(abs, "utf8");
  if (!text.endsWith("\n")) text += "\n";
  writeFileSync(abs, text + line + "\n", "utf8");

  // 记 00-降档账.tsv（不存在就建表头；存在先留底）
  const ledgerFile = path.join(root, DECAY_FILE);
  let backupLedger = "";
  if (existsSync(ledgerFile)) {
    const old = readFileSync(ledgerFile, "utf8");
    if (!old.startsWith("日期\t")) throw new Error(`xcj_decay: ${DECAY_FILE} 表头不符，未记。`);
    backupLedger = path.join(backupDir, `_降档账前-${ts}.tsv`);
    copyFileSync(ledgerFile, backupLedger);
    writeFileSync(ledgerFile, old + [todayDate(), rel, from || "（未写）", to, reason, grains || "", judge].join("\t") + "\n", "utf8");
  } else {
    writeFileSync(
      ledgerFile,
      DECAY_HEADER + "\n" + [todayDate(), rel, from || "（未写）", to, reason, grains || "", judge].join("\t") + "\n",
      "utf8",
    );
  }

  return {
    file: rel,
    bytes: statSync(abs).size,
    backup,
    line,
    ledgerFile: DECAY_FILE,
    ledgerBackup: backupLedger,
  };
}
