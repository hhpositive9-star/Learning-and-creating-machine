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
