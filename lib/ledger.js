// dsh-xcj · 记账（第二刀）
//
// 只做一件事：往学创机的三本账里追加一行，格式照现有账，不新造列。
// 边界（写死）：
//  - 三本：00-造-样本账.tsv / 00-造-台账-取用.tsv / 00-产出账.md（md 表）
//  - 只追加，不删不改旧行；写前把原文件复制到 90-底\历史\ 留底
//  - 表头对不上就拒绝，不猜、不修
//  - 字段里不许有制表符/换行（md 表还不许有竖线）——拒绝，不悄悄替换
// 产出账：靠人从交接条抄写容易断账，改为由工具追加记账。
// 让收窗用 xcj_ledger 直接记，不靠人另抄。
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export const BOOKS = {
  样本账: {
    file: "00-造-样本账.tsv",
    columns: ["编号", "日期", "源A", "源B", "拼出的第三句", "验1能被判错", "验2失效条件", "验3没参与的人用一次", "状态", "文件"],
    required: ["源A", "源B", "拼出的第三句"],
    defaults: { 状态: "推演过，验3 未做" },
    autoSeq: true,
    dateFormat: "date",
  },
  取用账: {
    file: "00-造-台账-取用.tsv",
    columns: ["日期", "谁取", "取哪件", "用在哪", "结果"],
    required: ["谁取", "取哪件", "用在哪", "结果"],
    defaults: {},
    autoSeq: false,
    dateFormat: "datetime",
  },
  产出账: {
    file: "00-产出账.md",
    format: "md",
    columns: ["日期", "哪一件", "用在哪（具体到动作）", "结果", "坑"],
    required: ["哪一件", "用在哪（具体到动作）", "结果"],
    defaults: { 坑: "" },
    autoSeq: false,
    dateFormat: "date",
  },
};

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function nowStamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

export function todayDate(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function nowDateTime(d = new Date()) {
  return `${todayDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 校验一个字段：不允许制表符/回车/换行，长度有限。返回清洗后的字符串或抛错。 */
export function sanitizeField(name, value, maxLen = 600) {
  if (value === undefined || value === null) return "";
  const s = String(value);
  if (/[\t\r\n]/.test(s)) {
    throw new Error(`字段「${name}」含制表符或换行——账是 tsv，不替用户把字改掉，请换写法再记。`);
  }
  if (s.length > maxLen) {
    throw new Error(`字段「${name}」超长（${s.length} 字 > ${maxLen}）——长文写进正文，账里只留一句。`);
  }
  return s.trim();
}

function splitHeader(line) {
  return line.split("\t").map((x) => x.trim());
}

function expectedColumns(bookName) {
  const book = BOOKS[bookName];
  if (!book) throw new Error(`不认识的账「${bookName}」——只有：${Object.keys(BOOKS).join("、")}`);
  return book;
}

/** 从已有行里取最大编号，+1，3 位补零。 */
export function nextSeq(lines) {
  let max = 0;
  for (const line of lines) {
    const first = line.split("\t")[0];
    if (/^\d{1,3}$/.test(first)) max = Math.max(max, Number(first));
  }
  return String(max + 1).padStart(3, "0");
}

/**
 * 取用留痕（0.8.4）：只往现有取用账写调用者给的四样事实字段。
 * 日期自动补、表头不符/缺必填/含制表符或换行即拒、写前留底，全走 appendRow。
 * 不入参日期，也不接受其他账本；机器不判该不该用、不证明效果、不自动去重。
 */
export function recordUse(root, fields = {}) {
  const picked = {};
  for (const col of ["谁取", "取哪件", "用在哪", "结果"]) {
    const v = fields && Object.prototype.hasOwnProperty.call(fields, col) ? fields[col] : undefined;
    picked[col] = v === undefined || v === null ? "" : String(v);
  }
  return appendRow(root, "取用账", picked);
}

/**
 * 追加一行。
 * @param {string} root 学创机根目录
 * @param {string} bookName 「样本账」「取用账」或「产出账」
 * @param {Record<string,string>} fields  列名 → 值；缺的必填列报错
 * @param {{date?: Date}} opts
 */
export function appendRow(root, bookName, fields = {}, opts = {}) {
  const book = expectedColumns(bookName);
  const file = join(root, book.file);
  if (!existsSync(file)) {
    throw new Error(`账不存在：${file}——记账不负责造船，先确认这三本账在。`);
  }

  const isMd = book.format === "md";
  const raw = readFileSync(file, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  const trailing = lines.length > 0 && lines[lines.length - 1] === "";
  const contentLines = trailing ? lines.slice(0, -1) : lines;
  if (contentLines.length === 0) throw new Error(`账是空的：${file}——没有表头，不能追加。`);

  // tsv：第 1 行就是表头。md：前面有说明文字，找「| 日期 | 哪一件 | … |」那一行。
  const splitRow = (line) =>
    isMd
      ? line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim())
      : splitHeader(line);

  let headerIdx = 0;
  if (isMd) {
    headerIdx = contentLines.findIndex(
      (ln) => ln.trim().startsWith("|") && splitRow(ln).join("\u0001") === book.columns.join("\u0001")
    );
    if (headerIdx < 0) {
      const firstPipe = contentLines.findIndex((ln) => ln.trim().startsWith("|"));
      const actual = firstPipe >= 0 ? splitRow(contentLines[firstPipe]).join(" | ") : "（没有 md 表头）";
      throw new Error(`表头不符，未写。\n实际：${actual}\n预期：${book.columns.join(" | ")}`);
    }
  } else {
    const header = splitHeader(contentLines[0]);
    if (header.join("\u0001") !== book.columns.join("\u0001")) {
      throw new Error(
        `表头不符，未写。\n实际：${header.join(" | ")}\n预期：${book.columns.join(" | ")}`
      );
    }
  }

  const d = opts.date || new Date();
  const row = {};
  for (const col of book.columns) {
    if (col === "编号" && book.autoSeq) {
      row[col] = fields[col] ? sanitizeField(col, fields[col], 8) : nextSeq(contentLines);
      continue;
    }
    if (col === "日期") {
      row[col] = fields[col]
        ? sanitizeField(col, fields[col], 32)
        : book.dateFormat === "datetime"
          ? nowDateTime(d)
          : todayDate(d);
      continue;
    }
    const val = fields[col] !== undefined ? sanitizeField(col, fields[col]) : book.defaults[col] || "";
    if (isMd && val.includes("|")) {
      throw new Error(`字段「${col}」含竖线「|」——产出账是 md 表，竖线会把列切开，请换写法再记。`);
    }
    row[col] = val;
  }

  const missing = book.required.filter((col) => !row[col]);
  if (missing.length > 0) {
    throw new Error(`必填列为空：${missing.join("、")}——四个必填空着，等于没记。`);
  }

  const rowText = isMd
    ? "| " + book.columns.map((c) => row[c]).join(" | ") + " |"
    : book.columns.map((c) => row[c]).join("\t");
  const ts = nowStamp(d);

  // 写前留底：动账即留凭证
  const backupDir = join(root, "90-底", "历史");
  mkdirSync(backupDir, { recursive: true });
  const ext = book.file.toLowerCase().endsWith(".md") ? ".md" : ".tsv";
  const backup = join(backupDir, `_账前-${book.file.replace(/\.(tsv|md)$/i, "")}-${ts}${ext}`);
  copyFileSync(file, backup);

  const outLines = contentLines.slice();
  if (isMd) {
    // 插在表格最后一行的后面（标头之后连续以 | 开头的行）
    let last = headerIdx;
    for (let i = headerIdx + 1; i < outLines.length; i++) {
      const t = outLines[i].trim();
      if (t.startsWith("|")) last = i;
      else if (t === "") continue;
      else break;
    }
    outLines.splice(last + 1, 0, rowText);
  } else {
    outLines.push(rowText);
  }
  const nextRaw = outLines.join(eol) + eol;
  const tmp = `${file}.tmp-${ts}`;
  writeFileSync(tmp, nextRaw, "utf8");
  renameSync(tmp, file);

  return {
    book: bookName,
    file,
    rowNo: outLines.length,
    bytes: statSync(file).size,
    backup,
    row: book.columns.map((c) => `${c}=${row[c]}`).join(" | "),
    text: rowText,
  };
}
