// dsh-xcj · 图书馆·借书（借／抄／复印）—— 2026-12-15 0.4.0
//
// 三种「进场」的做法，保存度不一样：
//   借　：只留指针（来源＋题名＋一句指向），不搬字
//   抄　：摘句成笔记（带出处），落 30-文科 / 31-理科
//   复印：原文整段 / 整本搬进库（area/_原文/）
// 三档都往 00-借书账.tsv 追加一行；写前留底；字段不许带制表符/换行。
import fs from "node:fs";
import path from "node:path";

export const BORROW_MODES = ["借", "抄", "复印"];
export const BORROW_HEADER = "日期\t方式\t来源\t题名\t落在哪\t摘句或文件\t谁";

function pad2(n) {
  return String(n).padStart(2, "0");
}

function nowStamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

function todayDate(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function safeName(s) {
  return String(s || "")
    .replace(/[\\/:*?"<>|\t\r\n]+/g, "_")
    .slice(0, 60)
    .trim() || "无题";
}

function cell(s, maxLen = 240) {
  return String(s === undefined || s === null ? "" : s)
    .replace(/[\t\r\n]+/g, " ")
    .slice(0, maxLen)
    .trim();
}

/**
 * 记一笔借书。
 * @param {string} root 学创机根目录
 * @param {{mode:string, source:string, title?:string, quote?:string, file?:string, area?:string, who?:string}} fields
 * @param {{date?:Date}} opts
 */
export function writeBorrow(root, fields = {}, opts = {}) {
  const d = opts.date || new Date();
  const rootAbs = path.resolve(root);
  const mode = String(fields.mode || "").trim();
  if (!BORROW_MODES.includes(mode)) {
    throw new Error("xcj_borrow: mode 只能是 借／抄／复印。");
  }
  const source = String(fields.source || "").trim();
  if (!source) throw new Error("xcj_borrow: 缺 source（来源链接或文件路径）。");
  const title = String(fields.title || "").trim() || "（无题）";
  const who = String(fields.who || "").trim();
  const areaRel = String(fields.area || "30-文科").trim() || "30-文科";
  const areaAbs = path.resolve(rootAbs, areaRel);
  if (areaAbs !== rootAbs && !areaAbs.startsWith(rootAbs + path.sep)) {
    throw new Error("xcj_borrow: area 不许跑出 root。");
  }

  let landed = path.relative(rootAbs, areaAbs).replace(/\\/g, "/") || ".";
  let extraFile = "";
  let quote = String(fields.quote || "").trim();
  const stamp = nowStamp(d);

  if (mode === "抄") {
    if (!quote) throw new Error("xcj_borrow: 抄需要 quote（摘句）。");
    fs.mkdirSync(areaAbs, { recursive: true });
    const abs = path.join(areaAbs, `抄-${stamp}-${safeName(title)}.md`);
    const body = [
      `# ${title}`,
      "",
      `> 来源：${source}`,
      `> 抄录：${todayDate(d)} · ${who || "（谁未写）"}`,
      "",
      "## 摘句",
      "",
      quote,
      "",
    ].join("\n");
    fs.writeFileSync(abs, body, "utf8");
    extraFile = abs;
    landed = path.relative(rootAbs, abs).replace(/\\/g, "/");
  } else if (mode === "复印") {
    const srcFile = String(fields.file || "").trim() || source;
    if (!fs.existsSync(srcFile) || !fs.statSync(srcFile).isFile()) {
      throw new Error("xcj_borrow: 复印要 file 指向一个存在的本地文件（整段/整本搬进库）。");
    }
    const origDir = path.join(areaAbs, "_原文");
    fs.mkdirSync(origDir, { recursive: true });
    let dest = path.join(origDir, path.basename(srcFile));
    if (fs.existsSync(dest)) dest = path.join(origDir, `${stamp}-${path.basename(srcFile)}`);
    fs.copyFileSync(srcFile, dest);
    extraFile = dest;
    landed = path.relative(rootAbs, dest).replace(/\\/g, "/");
    if (!quote) quote = `（原文 ${fs.statSync(dest).size} B）`;
  } else {
    if (!quote) quote = "（借：只留指针，不搬字）";
  }

  const ledgerFile = path.join(rootAbs, "00-借书账.tsv");
  if (!fs.existsSync(ledgerFile)) {
    fs.writeFileSync(ledgerFile, BORROW_HEADER + "\n", "utf8");
  }
  const raw = fs.readFileSync(ledgerFile, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const split = raw.split(/\r?\n/);
  if (split.length && split[split.length - 1] === "") split.pop();
  if (split.length === 0) split.push(BORROW_HEADER);
  if (split[0] !== BORROW_HEADER) {
    throw new Error(`xcj_borrow: 借书账表头不符，未写。\n实际：${split[0]}\n预期：${BORROW_HEADER}`);
  }

  const backupDir = path.join(rootAbs, "90-底", "历史");
  fs.mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, `_账前-00-借书账-${stamp}.tsv`);
  fs.copyFileSync(ledgerFile, backup);

  const row = [todayDate(d), mode, cell(source), cell(title), cell(landed), cell(quote), cell(who)].join("\t");
  split.push(row);
  const tmp = `${ledgerFile}.tmp-${stamp}`;
  fs.writeFileSync(tmp, split.join(eol) + eol, "utf8");
  fs.renameSync(tmp, ledgerFile);

  return {
    mode,
    title,
    source,
    landed,
    rel: landed,
    file: extraFile,
    rowNo: split.length,
    bytes: fs.statSync(ledgerFile).size,
    backup,
    row: mode + " | " + title + " | " + landed,
  };
}
