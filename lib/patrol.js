// dsh-xcj · 图书馆·管理员巡查（落点巡查，只读）—— 0.8.6
// 扫近 N 天动过的 .md/.tsv，
// 看它在不在 目录页／产出账／词表／账／边表 里；不在＝角落新件；没挂目录页的目录也列出来。
// 0.8.6 起分层：已归日索引的自动卡/自省卡、已归提案档案的自改提案文件、日索引页本身不再算孤件；
// 自改提案的子目录不要求各自再挂目录页；只有真无主的角落件、真没挂目录页的目录才报。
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
  const readText = (p) => {
    try {
      return fs.readFileSync(p, "utf8");
    } catch {
      return "";
    }
  };
  const indexCache = new Map();
  const readIndex = (p) => {
    if (!indexCache.has(p)) indexCache.set(p, readText(p));
    return indexCache.get(p);
  };
  const isIndexPage = (rel) => /^00-(?:互动卡|自省卡)-\d{8}-索引\.md$/.test(rel);
  const cardInfo = (rel) => {
    if (isIndexPage(rel)) return null;
    const m = rel.match(/^00-(互动卡|自省卡)-(\d{8})-.+\.md$/);
    if (!m) return null;
    return { kind: m[1], date: m[2], indexRel: `00-${m[1]}-${m[2]}-索引.md` };
  };
  const proposalDir = (rel) => {
    if (!rel.startsWith("00-自改提案/")) return null;
    const parts = rel.split("/");
    if (parts.length < 2 || !parts[1] || parts[1].startsWith("00-")) return null;
    return path.join(K, "00-自改提案", parts[1]);
  };
  const isProposalArchive = (rel) => {
    const dir = proposalDir(rel);
    if (!dir) return false;
    return fs.existsSync(path.join(dir, "proposal.json")) || fs.existsSync(path.join(dir, "manifest.json"));
  };
  const exempt = { indexedCards: 0, proposalArchives: 0, indexPages: 0 };
  const orphans = [];
  for (const p of recent) {
    if (regSet.has(p)) continue;
    const rel = path.relative(K, p).replace(/\\/g, "/");
    const base = path.basename(p);
    const stem = base.replace(/\.(md|tsv)$/i, "");
    if (isIndexPage(rel)) {
      exempt.indexPages += 1;
      continue;
    }
    const ci = cardInfo(rel);
    if (ci) {
      const idxPath = path.join(K, ci.indexRel);
      const idxText = readIndex(idxPath);
      if (idxText.includes(base) || idxText.includes(stem)) {
        exempt.indexedCards += 1;
        continue;
      }
    }
    if (isProposalArchive(rel)) {
      exempt.proposalArchives += 1;
      continue;
    }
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
    const rel = path.relative(K, dir).replace(/\\/g, "/");
    const pd = proposalDir(rel + "/x");
    if (pd && (fs.existsSync(path.join(pd, "proposal.json")) || fs.existsSync(path.join(pd, "manifest.json")))) continue;
    if (pageIn(dir).length > 0 || linkedByParent(dir)) continue;
    noDirPage.push(rel);
  }

  return {
    root: K,
    days: d,
    scanned: all.length,
    recent: recent.length,
    poolFiles: poolFiles.length,
    exemptCount: exempt.indexedCards + exempt.proposalArchives + exempt.indexPages,
    exemptIndexedCards: exempt.indexedCards,
    exemptProposalArchives: exempt.proposalArchives,
    exemptIndexPages: exempt.indexPages,
    orphanCount: orphans.length,
    orphans: orphans.slice(0, limit),
    noDirPageCount: noDirPage.length,
    noDirPage: noDirPage.slice(0, limit),
  };
}
