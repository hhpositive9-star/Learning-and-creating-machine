// dsh-xcj · doctor —— 学创机体检（只读）
// 流水线第 7 段（06-维护）的机器版：门类 00- 数、入口唯一、四层 md 数、样本账「文件」列对得上、历史留底数。
// 门类＝入口/骨/卡格式（三样），账、运行状态、边表（00-边表.tsv）不算门，单列 info。
// 设计缘由：入口页「12 个超过 3 个（门口堵）」说的是门，账不是门。
// 不写、不删、不改任何文件。

import fs from "node:fs";
import path from "node:path";

export const MAX_ZERO_PREFIXED = 3;

function readDirSafe(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function countMd(dir, depth) {
  const d = depth || 0;
  if (d > 8) return 0;
  let n = 0;
  for (const e of readDirSafe(dir)) {
    if (e.isDirectory()) {
      // 0.7.2：待验区不是卡包正式层，不计入成长/层计数。
      if (e.name === "00-待验区") continue;
      n += countMd(path.join(dir, e.name), d + 1);
    }
    else if (e.isFile() && e.name.toLowerCase().endsWith(".md")) n += 1;
  }
  return n;
}

function pendingReport(root) {
  const dir = path.join(root, "15-卡包", "00-待验区");
  const entries = readDirSafe(dir);
  const files = entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".md"))
    .map((e) => e.name)
    .sort();
  const reasons = new Map();
  const ledger = path.join(dir, "00-待验账.tsv");
  if (fs.existsSync(ledger)) {
    const lines = fs.readFileSync(ledger, "utf8").split(/\r?\n/).filter((l) => l.trim());
    if (lines.length) {
      const head = lines[0].split("\t").map((x) => x.trim());
      const fcol = head.indexOf("文件");
      const mcol = head.indexOf("缺门");
      for (let i = 1; i < lines.length; i += 1) {
        const cells = lines[i].split("\t");
        const f = String(cells[fcol] || "").trim();
        const m = String(cells[mcol] || "").trim();
        if (f) reasons.set(path.basename(f.replace(/\\/g, "/")), m || "（未记缺门）");
      }
    }
  }
  const details = files.map((f) => `${f}：${reasons.get(f) || "（未记缺门）"}`);
  return { count: files.length, details };
}

function checkTsv(root, rel, label) {
  const f = path.join(root, rel);
  if (!fs.existsSync(f)) return { id: rel, title: label, level: "info", value: "无账", detail: "" };
  const lines = fs.readFileSync(f, "utf8").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return { id: rel, title: label, level: "info", value: "空账", detail: "" };
  const head = lines[0].split("\t");
  const col = head.indexOf("文件");
  if (col < 0) return { id: rel, title: label, level: "red", value: "表头没有「文件」列", detail: head.join(" | ") };
  const missing = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = lines[i].split("\t");
    const p = String(cells[col] || "").trim();
    if (!p) continue;
    const abs = path.isAbsolute(p) ? p : path.join(root, p);
    if (!fs.existsSync(abs)) missing.push(`第${i + 1}行 ${p}`);
  }
  return {
    id: rel,
    title: label,
    level: missing.length === 0 ? "green" : "red",
    value: `${lines.length - 1} 行 · 缺 ${missing.length} 行`,
    detail: missing.slice(0, 5).join("；") + (missing.length > 5 ? ` …共 ${missing.length} 行` : ""),
  };
}

function useReport(root) {
  const rel = "00-造-台账-取用.tsv";
  const expected = ["日期", "谁取", "取哪件", "用在哪", "结果"];
  const caliber =
    "口径：取用账数据行（不含表头）为分母；按「取哪件」精确字符串计数、可重复计；只列非空前五（并列按名字码点升序），空值单列「（空）」不计作取件。";
  const base = { id: "use-ledger", title: "取用账（只读）", level: "info" };
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    return {
      ...base,
      value: "0 行取用（无账）",
      detail: `未找到 ${rel}，未计数。${caliber}`,
    };
  }
  const raw = fs.readFileSync(file, "utf8");
  const lines = raw.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) {
    return {
      ...base,
      value: "0 行取用（空文件）",
      detail: `文件为空、无表头，未计数。${caliber}`,
    };
  }
  const head = lines[0].split("\t").map((x) => x.trim());
  if (head.join("\u0001") !== expected.join("\u0001")) {
    return {
      ...base,
      value: "表头不符，未计数",
      detail: `实际表头：${head.join(" | ")}；预期：${expected.join(" | ")}。只读诊断，不修不改。${caliber}`,
    };
  }
  const rows = lines.slice(1);
  if (rows.length === 0) {
    return {
      ...base,
      value: "0 行取用（只有表头）",
      detail: `只有表头、无数据行。${caliber}`,
    };
  }
  const col = head.indexOf("取哪件");
  const counts = new Map();
  let blank = 0;
  for (const line of rows) {
    const cells = line.split("\t");
    const item = String(cells[col] ?? "").trim();
    if (!item) {
      blank += 1;
      continue;
    }
    counts.set(item, (counts.get(item) || 0) + 1);
  }
  const top = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, 5);
  const topText = top.length ? top.map(([name, n]) => `${name} ×${n}`).join("；") : "无（取哪件全为空）";
  return {
    ...base,
    value: `${rows.length} 行取用 · ${counts.size} 件`,
    detail: `${caliber} 前五：${topText}${blank ? `；空值「（空）」${blank} 行（未计入取件）` : ""}`,
  };
}

export function doctor(root) {
  const checks = [];
  const entries = readDirSafe(root);

  const files = entries.filter((e) => e.isFile());
  const dirs = entries.filter((e) => e.isDirectory());
  const zero = files.filter((e) => e.name.startsWith("00-"));
  const GATE_RE = /^00-(入口|骨|卡格式)/;
  const gate = zero.filter((e) => GATE_RE.test(e.name));
  const nonGate = zero.filter((e) => !GATE_RE.test(e.name));
  const entryFiles = files.filter((e) => /^00-入口.*\.md$/i.test(e.name));

  checks.push({
    id: "root-zero-prefixed",
    title: "门类 00- 文件（入口/骨/卡格式）",
    level: gate.length <= MAX_ZERO_PREFIXED ? "green" : "red",
    value: `${gate.length}/${MAX_ZERO_PREFIXED}`,
    detail: gate.length <= MAX_ZERO_PREFIXED ? "" : "超了：" + gate.map((e) => e.name).join("、"),
  });

  checks.push({
    id: "root-zero-non-gate",
    title: "非门类 00-（账/状态）",
    level: "info",
    value: `${nonGate.length} 个`,
    detail: nonGate.map((e) => e.name).join("、"),
  });

  checks.push({
    id: "entry-unique",
    title: "入口唯一",
    level: entryFiles.length === 1 ? "green" : "red",
    value: `${entryFiles.length} 个`,
    detail: entryFiles.length === 1 ? entryFiles[0].name : entryFiles.map((e) => e.name).join("、") || "找不到 00-入口*.md",
  });

  for (const [dir, title] of [
    ["00-动作层", "动作层"],
    ["15-卡包", "卡包"],
    ["30-文科", "文科"],
    ["31-理科", "理科"],
  ]) {
    checks.push({
      id: "layer-" + dir,
      title,
      level: "info",
      value: `${countMd(path.join(root, dir))} 个 md`,
      detail: "",
    });
  }

  checks.push(checkTsv(root, "00-造-样本账.tsv", "样本账（造）"));
  checks.push(useReport(root));

  const pending = pendingReport(root);
  checks.push({
    id: "pending-intake",
    title: "待验区（入库双门未过）",
    level: pending.count > 0 ? "info" : "green",
    value: `${pending.count} 件待验`,
    detail: pending.details.slice(0, 20).join("；") + (pending.details.length > 20 ? ` …共 ${pending.details.length} 件` : ""),
  });

  const packDir = path.join(root, "15-卡包");
  const layers = [];
  let layerTotal = 0;
  for (const e of readDirSafe(packDir)) {
    if (!e.isDirectory()) continue;
    // 0.7.2：待验区单独报，不算卡包的一层。
    if (e.name === "00-待验区") continue;
    const n = countMd(path.join(packDir, e.name), 0);
    layers.push({ name: e.name, n });
    layerTotal += n;
  }
  checks.push({
    id: "grow",
    title: "长大计数（卡包各层）",
    level: "info",
    value: `${layers.length} 层 · 共 ${layerTotal} 张 md`,
    detail: layers.map((l) => `${l.name}:${l.n}`).join("；") || "15-卡包 下还没有层目录",
  });

  const hist = readDirSafe(path.join(root, "90-底", "历史")).filter((e) => e.isFile());
  checks.push({
    id: "history-backups",
    title: "历史留底",
    level: "info",
    value: `${hist.length} 份`,
    detail: "",
  });

  const green = checks.filter((c) => c.level === "green").length;
  const red = checks.filter((c) => c.level === "red").length;
  const info = checks.filter((c) => c.level === "info").length;

  return {
    root,
    checks,
    summary: {
      green,
      red,
      info,
      verdict: red > 0 ? `红 ${red} 项，先修再动` : "绿（无红项）",
    },
  };
}
