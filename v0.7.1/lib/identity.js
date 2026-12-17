// dsh-xcj · 作者身份与防伪（0.7.1 起）
//
// 身份口径（2026-12-17 用户 m04190 定）：
//   - 只公开 B 站名「想出的昵称全存在」与数字码 UID 2111268152；不出现真实姓名。
//   - 身份戳、水印、SHA-256 哈希三样一起给，任何机器可重算核验。
// 纯 Node 模块（test.mjs 可单独 import）；浏览器端由 /dsh-xcj/identity 路由或 settings/describe 下发后展示。

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const IDENTITY_SCHEMA = "xcj.identity.v1";
export const IDENTITY_DATE = "2026-12-17";

export const AUTHOR = Object.freeze({
  platform: "哔哩哔哩",
  name: "想出的昵称全存在",
  uid: "2111268152",
  url: "https://space.bilibili.com/2111268152",
});

// 十九个工具各自对应的实现模块（文件路径相对插件根）；每个工具的 SHA-256 = 该模块文件内容的 SHA-256。
export const TOOL_MODULES = Object.freeze([
  ["xcj_init", "lib/init.js"],
  ["xcj_lookup", "lib/scan.js"],
  ["xcj_hand", "lib/card.js"],
  ["xcj_take", "lib/card.js"],
  ["xcj_ledger", "lib/ledger.js"],
  ["xcj_doctor", "lib/doctor.js"],
  ["xcj_link", "lib/card.js"],
  ["xcj_borrow", "lib/borrow.js"],
  ["xcj_patrol", "lib/patrol.js"],
  ["xcj_grow", "lib/grow.js"],
  ["xcj_gate", "lib/gate.js"],
  ["xcj_run", "lib/run.js"],
  ["xcj_move", "lib/move.js"],
  ["xcj_level", "lib/level.js"],
  ["xcj_up", "lib/up.js"],
  ["xcj_two", "lib/two.js"],
  ["xcj_check4", "lib/net.js"],
  ["xcj_orphan", "lib/maint.js"],
  ["xcj_decay", "lib/maint.js"],
]);

export function buildToolHashes(libDir = path.dirname(fileURLToPath(import.meta.url))) {
  return TOOL_MODULES.map(([name, rel]) => {
    const bytes = fs.readFileSync(path.join(libDir, path.basename(rel)));
    return {
      name,
      module: rel,
      sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    };
  });
}

export function buildIdentity(version = "0.0.0", toolHashes) {
  const v = String(version || "0.0.0").trim() || "0.0.0";
  const tools = Array.isArray(toolHashes) ? toolHashes : buildToolHashes();
  const payload = {
    schema: IDENTITY_SCHEMA,
    plugin: "dsh-xcj",
    version: v,
    date: IDENTITY_DATE,
    author: {
      platform: AUTHOR.platform,
      name: AUTHOR.name,
      uid: AUTHOR.uid,
      url: AUTHOR.url,
    },
    stamp: `XCJ-AUTHOR-${IDENTITY_DATE} · 想出的昵称全存在 · 哔哩哔哩 UID 2111268152`,
    watermark: `© 2026 想出的昵称全存在 · B站 UID 2111268152 · dsh-xcj v${v}`,
    tools,
  };
  const canonical = JSON.stringify(payload);
  const value = crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
  return {
    ...payload,
    hash: { algorithm: "sha256", canonical, value },
  };
}

// 重算并比对：只认「字段 → canonical JSON → SHA-256」这条链，字段被改一位就对不上。
export function verifyIdentity(info) {
  if (!info || typeof info !== "object" || !info.hash || typeof info.hash.value !== "string") return false;
  const { hash, ...payload } = info;
  const canonical = JSON.stringify(payload);
  if (typeof hash.canonical === "string" && hash.canonical !== canonical) return false;
  const value = crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
  return value === hash.value;
}

export function identityLine(info) {
  const a = (info && info.author) || AUTHOR;
  const v = info && info.version ? info.version : "—";
  return `学创机（XCJ） v${v} · B站 · ${a.name} · UID ${a.uid}`;
}
