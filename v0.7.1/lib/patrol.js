// dsh-xcj · 图书馆·管理员巡查（落点巡查，只读）—— 0.5.0
// 从外部脚本 查-落点巡查.mjs 收进插件：扫近 N 天动过的 .md/.tsv，
// 看它在不在 目录页／产出账／词表／账／边表 里；不在＝角落新件；没挂目录页的目录也列出来。
// 只报不改。
import fs from "node:fs";
import path from "node:path";

const REGISTRY = [
  "00-产出账.md",
  "00-借书账.tsv",
  "00-词表-学创体系-20261214.md",
  "00-边表.tsv",
  "00-降档账.tsv",
  "00-流水线状态.tsv",
  "00-造-样本账.tsv",
  "00-造-台账-取用.tsv",
  "15-卡包/吸收台账.tsv",
];

export function patrol(root, { days = 3, limit = 200 } = {}) {
  const K = path.resolve(root);
  const d = Math.max(1, Math.min(365, Number(days) || 3));
  const since = Date.now() - d * 86400000;
  const all = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name.startsWith("_") || e.name === "90-底" || e.name === "10-各书") continue;
        walk(p);
      } else if (/\.(md|tsv)$/i.test(e.name)) all.push(p);
    }
  };
  walk(K);

  const recent = [];
  for (const p of all) {
    try {
      if (fs.statSync(p).mtimeMs >= since) recent.push(p);
    } catch {
      /* 读不到跳过 */
    }
  }

  const dirPages = all.filter((p) => /(^|[\\/])00-[^\\/]*目录[^\\/]*\.md$/i.test(p));
  const registryPaths = REGISTRY.map((r) => path.join(K, r)).filter((p) => fs.existsSync(p));
  const poolFiles = [...registryPaths, ...dirPages];
  let pool = "";
  for (const p of poolFiles) {
    try {
      pool += fs.readFileSync(p, "utf8") + "\n";
    } catch {
      /* 读不到跳过 */
    }
  }
  const regSet = new Set(poolFiles);
  const orphans = [];
  for (const p of recent) {
    if (regSet.has(p)) continue;
    const rel = path.relative(K, p).replace(/\\/g, "/");
    const base = path.basename(p);
    const stem = base.replace(/\.(md|tsv)$/i, "");
    if (pool.includes(base) || pool.includes(rel) || pool.includes(stem)) continue;
    orphans.push(rel);
  }

  const dirs = new Set();
  for (const p of all) {
    try {
      if (fs.statSync(p).mtimeMs >= since) dirs.add(path.dirname(p));
    } catch {
      /* 读不到跳过 */
    }
  }
  const pageIn = (dir) => {
    try {
      return fs
        .readdirSync(dir)
        .filter((n) => /^00-[^\\/]*目录[^\\/]*\.md$/i.test(n))
        .map((n) => path.join(dir, n));
    } catch {
      return [];
    }
  };
  const linkedByParent = (dir) => {
    const parent = path.dirname(dir);
    if (parent === dir || !parent.startsWith(K)) return false;
    const name = path.basename(dir);
    return pageIn(parent).some((p) => {
      try {
        return fs.readFileSync(p, "utf8").includes(name);
      } catch {
        return false;
      }
    });
  };
  const noDirPage = [];
  for (const dir of dirs) {
    if (dir === K) continue;
    if (pageIn(dir).length > 0 || linkedByParent(dir)) continue;
    noDirPage.push(path.relative(K, dir).replace(/\\/g, "/"));
  }

  return {
    root: K,
    days: d,
    scanned: all.length,
    recent: recent.length,
    poolFiles: poolFiles.length,
    orphanCount: orphans.length,
    orphans: orphans.slice(0, limit),
    noDirPageCount: noDirPage.length,
    noDirPage: noDirPage.slice(0, limit),
  };
}
