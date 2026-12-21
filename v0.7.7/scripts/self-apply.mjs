#!/usr/bin/env node
// dsh-xcj 0.7.4 · 自改闸 B 方案脚本
// 用法（由用户本人执行，用户明确批准后才运行）：
//   node scripts/self-apply.mjs <提案目录> --approver <你的名字>
//   node scripts/self-apply.mjs <提案目录> --approver <你的名字> --revert
//
// 提案目录需有：
//   proposal.json  { target, reason, files, tests, rollback }
//   change.patch   相对本插件仓库根目录的 git diff
// 脚本做的事：校验字段齐全且 approver 非空 → 检查 patch → 备份受影响文件 →
//   git apply → 写 manifest.json 与 00-自改提案账.tsv。--revert 按备份还原。
// 边界：只处理本插件仓库（lib/package.json/README 等）内的文件；profile、
// schedule.json、AGENTS.md 等仓库外受保护文件仍由用户本人改，不由本脚本越权代劳。

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateProposal, parsePatchFiles } from "../lib/selfguard.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultRepo = path.resolve(here, "..");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function parseArgs(argv) {
  const out = { proposalDir: "", approver: "", repo: defaultRepo, revert: false };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--approver") out.approver = String(argv[++i] || "");
    else if (a === "--repo") out.repo = path.resolve(String(argv[++i] || defaultRepo));
    else if (a === "--revert") out.revert = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else rest.push(a);
  }
  out.proposalDir = rest[0] || "";
  return out;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function appendLedger(proposalDir, line) {
  const parent = path.dirname(proposalDir);
  const ledger = path.basename(parent) === "00-自改提案" ? path.join(parent, "00-自改提案账.tsv") : path.join(proposalDir, "apply-log.tsv");
  if (!fs.existsSync(ledger)) {
    fs.writeFileSync(ledger, "时间\t提案\t批准人\t动作\t文件\t备注\n", "utf8");
  }
  fs.appendFileSync(ledger, line + "\n", "utf8");
}

function safeJoin(repo, rel) {
  const abs = path.resolve(repo, rel);
  const r = path.resolve(repo);
  if (!(abs === r || abs.startsWith(r + path.sep))) throw new Error(`patch 目标跑出仓库：${rel}`);
  return abs;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.proposalDir) {
    console.log("用法：node scripts/self-apply.mjs <提案目录> --approver <你的名字> [--revert] [--repo <插件仓库根>]");
    process.exit(args.help ? 0 : 2);
  }
  if (!args.approver.trim()) {
    console.error("缺 --approver：自改闸要求用户明确批准，脚本不替任何人自动批准。");
    process.exit(2);
  }
  const proposalDir = path.resolve(args.proposalDir);
  const manifestPath = path.join(proposalDir, "manifest.json");
  const stamp = new Date().toISOString();
  const ledgerProposal = path.basename(proposalDir);

  if (args.revert) {
    if (!fs.existsSync(manifestPath)) {
      console.error("没有 manifest.json，无法回退（先应用一次才有备份清单）。");
      process.exit(1);
    }
    const manifest = readJson(manifestPath);
    for (const f of manifest.files || []) {
      const dst = safeJoin(manifest.repo || args.repo, f.path);
      if (f.existed) {
        const src = path.join(proposalDir, "backup", f.path);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
      } else if (fs.existsSync(dst)) {
        fs.rmSync(dst, { force: true });
      }
    }
    manifest.revertedAt = stamp;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
    appendLedger(proposalDir, `${stamp}\t${ledgerProposal}\t${args.approver}\t回退\t${(manifest.files || []).map((x) => x.path).join(",")}\t` + "");
    console.log(`已按备份回退：${(manifest.files || []).map((x) => x.path).join(", ")}`);
    return;
  }

  const proposal = readJson(path.join(proposalDir, "proposal.json"));
  const checked = validateProposal(proposal);
  if (!checked.ok) {
    console.error(checked.error);
    process.exit(1);
  }
  const patchPath = path.join(proposalDir, "change.patch");
  if (!fs.existsSync(patchPath)) {
    console.error("缺 change.patch");
    process.exit(1);
  }
  if (fs.existsSync(manifestPath)) {
    try {
      const old = readJson(manifestPath);
      if (!old.revertedAt) {
        console.error("这份提案已有应用记录；先 --revert 或另建一份提案。");
        process.exit(1);
      }
    } catch {
      /* 忽略坏 manifest，继续 */
    }
  }
  const patch = fs.readFileSync(patchPath, "utf8");
  const files = parsePatchFiles(patch);
  if (files.length === 0) {
    console.error("change.patch 里读不出目标文件（需要 git diff 的 +++ 行）。");
    process.exit(1);
  }
  const repo = path.resolve(args.repo);
  for (const rel of files) safeJoin(repo, rel);

  const check = spawnSync("git", ["-C", repo, "apply", "--check", "-"], { input: patch, encoding: "utf8" });
  if (check.status !== 0) {
    console.error("git apply --check 没过：\n" + (check.stderr || check.stdout || "（无输出）"));
    process.exit(1);
  }
  const backupDir = path.join(proposalDir, "backup");
  const entries = [];
  for (const rel of files) {
    const abs = safeJoin(repo, rel);
    const existed = fs.existsSync(abs);
    const entry = { path: rel, existed, before: null };
    if (existed) {
      const bytes = fs.readFileSync(abs);
      entry.before = sha256(bytes);
      const bak = path.join(backupDir, rel);
      fs.mkdirSync(path.dirname(bak), { recursive: true });
      fs.copyFileSync(abs, bak);
    }
    entries.push(entry);
  }
  const apply = spawnSync("git", ["-C", repo, "apply", "-"], { input: patch, encoding: "utf8" });
  if (apply.status !== 0) {
    console.error("git apply 失败：\n" + (apply.stderr || apply.stdout || "（无输出）"));
    process.exit(1);
  }
  const manifest = { repo, proposal: ledgerProposal, target: proposal.target, files: entries, appliedAt: stamp, approver: args.approver };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  appendLedger(proposalDir, `${stamp}\t${ledgerProposal}\t${args.approver}\t应用\t${files.join(",")}\t${proposal.tests}`);
  console.log(`已应用：${files.join(", ")}；备份与 manifest 在 ${proposalDir}`);
}

main();
