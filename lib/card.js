// dsh-xcj · 递与收
// 递（hand）：把一条判断候选格式化成「候选卡」，不写盘，交给控卡位判。
// 收（take）：控件位判完（放/改/弃），机器把判断原样收下——放或改写卡+样本账，弃记取用账。
// 机器不判好坏，只记账。
import fs from "node:fs";
import path from "node:path";
import { appendRow, nowStamp, sanitizeField, todayDate } from "./ledger.js";
import { checkIntake, describeIntake } from "./intake.js";
import { hasIncrement, resolveIncrement } from "./creation.js";

const MAX_SENTENCE = 300;

// 通用 tsv 追加：表头不符拒、字段带制表符拒、写前留底；文件缺失时自动建表头（只建不覆盖）。
function appendTsv(root, rel, columns, fields, { required = [] } = {}) {
  const abs = path.join(root, rel);
  const raw = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : "";
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  let lines;
  if (!raw) {
    lines = [columns.join("\t")];
  } else {
    const arr = raw.split(/\r?\n/);
    const trailing = arr.length > 0 && arr[arr.length - 1] === "";
    lines = trailing ? arr.slice(0, -1) : arr;
    const header = lines[0].split("\t").map((x) => x.trim());
    if (header.join("\u0001") !== columns.join("\u0001")) {
      throw new Error(
        `表头不符，未写：${rel}\n实际：${header.join(" | ")}\n预期：${columns.join(" | ")}`
      );
    }
  }
  const row = {};
  for (const col of columns) {
    row[col] = fields[col] !== undefined ? sanitizeField(col, fields[col]) : "";
  }
  const missing = required.filter((c) => !row[c]);
  if (missing.length) throw new Error(`必填为空：${missing.join("、")}——没写。`);

  const rowText = columns.map((c) => row[c]).join("\t");
  const ts = nowStamp();
  const backupDir = path.join(root, "90-底", "历史");
  fs.mkdirSync(backupDir, { recursive: true });
  let backup = "";
  if (raw) {
    const base = path.basename(rel).replace(/\.tsv$/i, "");
    backup = path.join(backupDir, `_账前-${base}-${ts}.tsv`);
    fs.copyFileSync(abs, backup);
  }
  lines.push(rowText);
  const tmp = `${abs}.tmp-${ts}`;
  fs.writeFileSync(tmp, lines.join(eol) + eol, "utf8");
  fs.renameSync(tmp, abs);
  return { rel, abs, rowNo: lines.length, bytes: fs.statSync(abs).size, backup, row: rowText };
}

/** 连边：写 00-边表.tsv 一行（源｜目标｜为什么连｜哪次走过）。只追加，不判这条边该不该连。 */
export function writeLink(root, fields = {}) {
  const from = String(fields.from || "").trim();
  const to = String(fields.to || "").trim();
  const why = String(fields.why || "").trim();
  if (!from) throw new Error("xcj_link: from 为空——边的这头是哪张卡。");
  if (!to) throw new Error("xcj_link: to 为空——边的那头连谁。");
  if (!why) throw new Error("xcj_link: why 为空——写清为什么连；不写理由的边，下一窗会当它不存在。");
  return appendTsv(
    root,
    "00-边表.tsv",
    ["源", "目标", "为什么连", "哪次走过"],
    { 源: from, 目标: to, 为什么连: why, 哪次走过: fields.when || "" },
    { required: ["源", "目标", "为什么连"] }
  );
}

export function formatHand(fields = {}) {
  const sentence = String(fields.sentence || "").trim();
  if (!sentence) throw new Error("xcj_hand: sentence 为空——递上来要有一句判据。");
  if (sentence.length > MAX_SENTENCE) {
    throw new Error(`xcj_hand: sentence 超长（${sentence.length} > ${MAX_SENTENCE}）——长文进正文，卡里只留一句。`);
  }
  const lines = [
    `# 候选卡（未判）· ${nowStamp()}`,
    "",
    `- 判据：${sentence}`,
    `- 卡种：${fields.kind || "（未标）"}`,
    `- 出处：${fields.source || "（未给）"}`,
    `- 候选枝位：${fields.branch || "（未给）"}`,
    `- 三问：能被判错＝${fields.v1 || "（未答）"}；失效条件＝${fields.v2 || "（未答）"}；没参与的人用一次＝${fields.v3 || "（未答）"}`,
  ];
    if (fields.creationLevel) lines.push(`- 创造级别：${fields.creationLevel}`);
    const inc = resolveIncrement(fields);
    if (inc) lines.push(`- 增量：${inc}`);
  if (fields.author) lines.push(`- 生成者：${fields.author}`);
  if (fields.usedByOutsider === true) {
    const u = fields.outsiderUse && typeof fields.outsiderUse === "object" ? fields.outsiderUse : {};
    lines.push(`- 社会使用级证据：谁=${u.who || "（未给）"}；哪次=${u.when || "（未给）"}；结果=${u.result || "（未给）"}`);
  }
  if (fields.selfTested === true) {
    const st = fields.selfTests && typeof fields.selfTests === "object" ? fields.selfTests : {};
    lines.push(
      `- 实验级证据：runs=${st.runs ?? "（未给）"}；conditions=${st.conditions || "（未给）"}；readings=${st.readings || "（未给）"}；failures=${st.failures || "（未给）"}`
    );
  }
  lines.push(...describeIntake(fields));
  if (fields.notes) lines.push(`- 备注：${fields.notes}`);
  lines.push("", "> 这不是卡，是递给控卡位的料。放/改/弃由控卡位定，机器不判。");
  return lines.join("\n");
}

function cardName() {
  return `卡-${nowStamp()}.md`;
}

function pendingName() {
  return `待验-${nowStamp()}.md`;
}

function uniqueName(dirAbs, wanted) {
  let name = wanted;
  if (!fs.existsSync(path.join(dirAbs, name))) return name;
  const ext = path.extname(wanted);
  const stem = ext ? wanted.slice(0, -ext.length) : wanted;
  let i = 2;
  while (fs.existsSync(path.join(dirAbs, `${stem}-${i}${ext}`))) i += 1;
  return `${stem}-${i}${ext}`;
}

export function writeTake(root, fields = {}, options = {}) {
  const verdict = String(fields.verdict || "").trim();
  if (!["放", "改", "弃"].includes(verdict)) throw new Error("xcj_take: verdict 只能是 放／改／弃。");
  const sentence = String(fields.sentence || "").trim();
  if (!sentence) throw new Error("xcj_take: sentence 为空。");
  if (sentence.length > MAX_SENTENCE) {
    throw new Error(`xcj_take: sentence 超长（${sentence.length} > ${MAX_SENTENCE}）——长文进正文。`);
  }
  const judge = String(fields.judge || "").trim();
  if (!judge) throw new Error("xcj_take: judge 为空——记下是谁判的。");

  if (verdict === "弃") {
    const row = appendRow(root, "取用账", {
      谁取: judge,
      取哪件: sentence.slice(0, 120),
      用在哪: String(fields.source || "").slice(0, 200) || "（未给）",
      结果: `弃${fields.reason ? `（${fields.reason}）` : ""}`,
    });
    return {
      verdict,
      written: false,
      pending: false,
      duplicate: false,
      file: "",
      rel: "",
      bytes: 0,
      row: row.row,
      backup: row.backup,
    };
  }

  // 0.7.3 第 2 批 · 判者分离：放／改 要记生成者（author）与判者（judge），两人都非空且不能同名。
  const author = String(fields.author || "").trim();
  if (!author) {
    throw new Error("xcj_take: author 为空——记下生成者；author 与 judge 都必填且不同名（判者分离）。");
  }
  if (author === judge) {
    throw new Error(`xcj_take: 判者分离失败——author 与 judge 都是「${judge}」，同一名/同窗自判不算独立第二处。`);
  }

  const intakeGate =
    options === true ? true : Boolean(options && typeof options === "object" && options.intakeGate === true);

  // 0.8.2.1 · 增量读法统一：只给了 dedup.increment 的，落回顶层再判、再写进卡。
  const incResolved = resolveIncrement(fields);
  if (incResolved && !hasIncrement(fields.increment)) fields = { ...fields, increment: incResolved };

  // 0.7.3 第 2 批 · 重复且无增量不建新卡，转「取用旧卡／复现验证」。
  const dedupObj =
    fields.dedup && typeof fields.dedup === "object" && !Array.isArray(fields.dedup) ? fields.dedup : null;
  const relation = dedupObj ? String(dedupObj.relation || "").trim() : "";
  if (relation && relation !== "新" && !incResolved) {
    return {
      verdict,
      written: false,
      pending: false,
      duplicate: true,
      reason: "重复且无增量：不建新卡，转取用旧卡／复现验证",
      file: "",
      rel: "",
      bytes: 0,
      missing: ["increment（重复或部分重叠须写增量，或转取用旧卡／复现验证）"],
      row: "",
      backup: "",
      absorb: "",
      absorbFile: "",
      pendingRow: "",
      pendingFile: "",
    };
  }
  const intake = checkIntake(fields);

  // 0.7.2 · RSI 入库双门（0.7.1a）：放／改 缺门或证据不全 → 只进待验区，不进 15-卡包 正式层。
  if (intakeGate && !intake.ok) {
    const pendingRel = "15-卡包/00-待验区";
    const pendingAbs = path.join(root, pendingRel);
    fs.mkdirSync(pendingAbs, { recursive: true });
    const wanted = String(fields.file || "").trim() || pendingName();
    const fileName = fields.file ? String(fields.file).trim() : uniqueName(pendingAbs, wanted);
    const abs = path.join(pendingAbs, fileName);
    const body =
      formatHand(fields).replace(/^# 候选卡（未判）/, "# 待验卡（未入库）") +
      `\n- 判：${verdict}（谁：${judge}${fields.reason ? `；理由：${fields.reason}` : ""}）\n` +
      `- 待验原因：${intake.missing.join("、")}\n` +
      `- 状态：待验（未进 15-卡包 正式层；补齐入库双门后重新递、收）\n`;
    fs.writeFileSync(abs, body, "utf8");
    const rel = path.relative(root, abs).replace(/\\/g, "/");
    const pendingRow = appendTsv(
      root,
      "15-卡包/00-待验区/00-待验账.tsv",
      ["日期", "谁判", "判", "判据", "枝位", "缺门", "文件"],
      {
        日期: todayDate(),
        谁判: judge,
        判: verdict,
        判据: sentence.slice(0, 200),
        枝位: String(fields.branch || "").slice(0, 200) || "（未给）",
        缺门: intake.missing.join("、"),
        文件: rel,
      },
      { required: ["谁判", "判据", "缺门", "文件"] }
    );
    return {
      verdict,
      written: false,
      pending: true,
      file: abs,
      rel,
      bytes: fs.statSync(abs).size,
      missing: intake.missing,
      pendingRow: pendingRow.row,
      pendingFile: pendingRow.rel,
      backup: pendingRow.backup,
    };
  }

  const dirRel = String(fields.dir || "15-卡包/01-跨书卡").replace(/\\/g, "/");
  const dirAbs = path.join(root, dirRel);
  fs.mkdirSync(dirAbs, { recursive: true });
  const fileName = String(fields.file || "").trim() || uniqueName(dirAbs, cardName());
  const abs = path.join(dirAbs, fileName);
  const body =
    formatHand(fields).replace(/^# 候选卡（未判）/, "# 卡") +
    `\n- 判：${verdict}（谁：${judge}${fields.reason ? `；理由：${fields.reason}` : ""}）\n`;
  fs.writeFileSync(abs, body, "utf8");
  const rel = path.relative(root, abs).replace(/\\/g, "/");

  const sampleRow = appendRow(root, "样本账", {
    源A: String(fields.source || "").slice(0, 200) || "（未给）",
    源B: String(fields.sourceB || "").slice(0, 200) || "（单源）",
    拼出的第三句: sentence,
    验1能被判错: String(fields.v1 || "").slice(0, 200),
    验2失效条件: String(fields.v2 || "").slice(0, 200),
    验3没参与的人用一次: String(fields.v3 || "").slice(0, 200),
    状态: verdict,
    文件: rel,
  });

  const absorb = appendTsv(
    root,
    "15-卡包/吸收台账.tsv",
    ["日期", "源", "枝位", "边数", "卡文件"],
    {
      日期: todayDate(),
      源: String(fields.source || "").slice(0, 200) || "（未给）",
      枝位: String(fields.branch || "").slice(0, 200) || "（未给）",
      边数: String(fields.edges === undefined ? 0 : fields.edges),
      卡文件: rel,
    },
    { required: ["源", "卡文件"] }
  );

  return {
    verdict,
    written: true,
    pending: false,
    duplicate: false,
    file: abs,
    rel,
    bytes: fs.statSync(abs).size,
    row: sampleRow.row,
    backup: sampleRow.backup,
    absorb: absorb.row,
    absorbFile: absorb.rel,
    missing: [],
  };
}
