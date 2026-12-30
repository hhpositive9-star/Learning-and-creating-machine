// dsh-xcj 0.8.0 · 图书馆只读总览（现场从文件派生，不写任何文件）
// 边界：只读目录、统计与列表；不写、不改、不删；不改卡、不碰 3D/图谱。
// 口径：
//  - 卡片 = 15-卡包 下按 lib/kinds.js isCardFile 认得的 .md；跳过 _/. 目录。
//  - 文科/理科 = 30-文科 / 31-理科 下除 00- 页与 README 之外的 .md；跳过 _/. 目录。
//  - 日记 = 库根往上找 20-日记（记忆包目录），只数 YYYY-MM-DD.md。
//  - 借书 = 00-借书账.tsv 表头后的数据行（跳过空行/# 注释）。
//  - 最近动过 = 库根下 .md/.tsv 按 mtime 倒序前 8（跳过 90-底、_/.、node_modules）。

import fs from "node:fs";
import path from "node:path";
import { isCardFile, kindOf } from "./kinds.js";

const SKIP_DIRS = new Set(["node_modules", "90-底", ".git", "__pycache__"]);
const AREA_ROOTS = { cards: "15-卡包", wenke: "30-文科", like: "31-理科" };
const PREVIEW_MAX_BYTES = 65536;

function skipDir(name) {
  return !name || name.startsWith(".") || name.startsWith("_") || SKIP_DIRS.has(name);
}

function toIso(mtime) {
  try {
    return new Date(mtime).toISOString();
  } catch {
    return "";
  }
}

function isNoteFile(name) {
  if (!/\.md$/i.test(name)) return false;
  if (/^00-/.test(name) || /^README/i.test(name) || /^_/.test(name)) return false;
  return true;
}

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
}

export function resolveDiaryDir(root) {
  const abs = path.resolve(String(root || "."));
  const candidates = [
    path.resolve(abs, "../../../记忆包/20-日记"),
    path.resolve(abs, "../../记忆包/20-日记"),
    path.resolve(abs, "记忆包/20-日记"),
    path.resolve(abs, "../20-日记"),
    path.resolve(abs, "20-日记"),
  ];
  for (const dir of candidates) {
    try {
      if (fs.statSync(dir).isDirectory()) return dir;
    } catch {
      /* 试下一个候选 */
    }
  }
  return "";
}

export function countBorrowRows(root) {
  const file = path.join(path.resolve(String(root || ".")), "00-借书账.tsv");
  const text = readText(file);
  if (!text) return 0;
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return 0;
  let rows = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#")) continue;
    if (i === 0 && /借书|来源|题名|书名|档/.test(line) && line.includes("\t")) continue;
    rows++;
  }
  return rows;
}

function countCardTree(cardRoot) {
  const cards = { count: 0, groups: [], kinds: {} };
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    let inThisGroup = 0;
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (skipDir(entry.name)) continue;
        walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name);
      } else if (entry.isFile() && isCardFile(entry.name)) {
        inThisGroup++;
        cards.count++;
        const k = kindOf(entry.name);
        cards.kinds[k] = (cards.kinds[k] || 0) + 1;
      }
    }
    if (inThisGroup > 0) {
      cards.groups.push({ path: rel || ".", count: inThisGroup });
    }
  };
  walk(cardRoot, "");
  cards.groups.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path, "zh-CN"));
  return cards;
}

function countNotes(areaRoot, area) {
  const notes = [];
  let count = 0;
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (skipDir(entry.name)) continue;
        walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name);
      } else if (entry.isFile() && isNoteFile(entry.name)) {
        count++;
        let mtime = "";
        let bytes = 0;
        try {
          const st = fs.statSync(path.join(dir, entry.name));
          mtime = toIso(st.mtimeMs);
          bytes = st.size;
        } catch {
          /* 只读，不因单文件失败中断 */
        }
        notes.push({
          rel: (rel ? `${rel}/` : "") + entry.name,
          title: entry.name.replace(/\.md$/i, ""),
          area,
          mtime,
          bytes,
        });
      }
    }
  };
  walk(areaRoot, "");
  return { area, count, notes };
}

function scanDiaries(diaryDir) {
  if (!diaryDir) return { count: 0, diaries: [] };
  let entries = [];
  try {
    entries = fs.readdirSync(diaryDir, { withFileTypes: true });
  } catch {
    return { count: 0, diaries: [] };
  }
  const diaries = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/^\d{4}-\d{2}-\d{2}\.md$/.test(entry.name)) continue;
    let mtime = "";
    let bytes = 0;
    try {
      const st = fs.statSync(path.join(diaryDir, entry.name));
      mtime = toIso(st.mtimeMs);
      bytes = st.size;
    } catch {
      /* 忽略不可读 */
    }
    diaries.push({ name: entry.name, date: entry.name.slice(0, 10), mtime, bytes });
  }
  diaries.sort((a, b) => b.date.localeCompare(a.date) || b.name.localeCompare(a.name));
  return { count: diaries.length, diaries };
}

function scanRecent(root) {
  const recent = [];
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (skipDir(entry.name)) continue;
        walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name);
      } else if (entry.isFile() && /\.(md|tsv)$/i.test(entry.name)) {
        let st;
        try {
          st = fs.statSync(path.join(dir, entry.name));
        } catch {
          continue;
        }
        recent.push({
          rel: (rel ? `${rel}/` : "") + entry.name,
          mtime: toIso(st.mtimeMs),
          bytes: st.size,
          _ms: st.mtimeMs,
        });
      }
    }
  };
  walk(root, "");
  recent.sort((a, b) => b._ms - a._ms || a.rel.localeCompare(b.rel, "zh-CN"));
  return recent.slice(0, 8).map(({ rel, mtime, bytes }) => ({ rel, mtime, bytes }));
}

/** 主入口：给库根目录，返回图书馆只读总览（不写盘）。 */
export function summarizeLibrary(root) {
  const abs = path.resolve(String(root || "."));
  let exists = false;
  try {
    exists = fs.statSync(abs).isDirectory();
  } catch {
    exists = false;
  }
  const base = {
    root: abs,
    exists,
    generatedAt: new Date().toISOString(),
    cardCount: 0,
    groupCount: 0,
    shelfCount: 0,
    groups: [],
    kindCounts: [],
    wenkeCount: 0,
    likeCount: 0,
    noteCount: 0,
    notes: [],
    diaryDir: "",
    diaryCount: 0,
    diaries: [],
    borrowCount: 0,
    recent: [],
  };
  if (!exists) return base;

  const cards = countCardTree(path.join(abs, "15-卡包"));
  const wenke = countNotes(path.join(abs, "30-文科"), "文科");
  const like = countNotes(path.join(abs, "31-理科"), "理科");
  const diaryDir = resolveDiaryDir(abs);
  const diary = scanDiaries(diaryDir);
  const allNotes = [...wenke.notes, ...like.notes].sort(
    (a, b) => String(b.mtime).localeCompare(String(a.mtime)) || a.rel.localeCompare(b.rel, "zh-CN")
  );
  const shelves = new Set(cards.groups.map((g) => String(g.path).split("/")[0]));

  return {
    ...base,
    cardCount: cards.count,
    groupCount: cards.groups.length,
    shelfCount: shelves.size,
    groups: cards.groups,
    kindCounts: Object.entries(cards.kinds)
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind, "zh-CN")),
    wenkeCount: wenke.count,
    likeCount: like.count,
    noteCount: allNotes.length,
    notes: allNotes.slice(0, 60),
    diaryDir,
    diaryCount: diary.count,
    diaries: diary.diaries.slice(0, 20),
    borrowCount: countBorrowRows(abs),
    recent: scanRecent(abs),
  };
}

// 0.8.1 · 只读钻取：分区 → 书架/目录 → 条目；条目 → 原文只读预览。
// 边界：只读、不可写；只认三个分区和日记；路径规范化后必须仍在分区根目录内。

function normRel(rel) {
  return String(rel || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
}

function safeResolve(base, rel) {
  const r = normRel(rel);
  if (r.includes("\0")) return null;
  const absBase = path.resolve(base);
  const abs = path.resolve(absBase, r);
  const inside = path.relative(absBase, abs);
  if (inside === "") return abs;
  if (inside.startsWith("..") || path.isAbsolute(inside)) return null;
  return abs;
}

/** 分区根：cards/wenke/like 固定三个根，diary 沿用 resolveDiaryDir。 */
export function resolveAreaBase(root, area) {
  const abs = path.resolve(String(root || "."));
  if (area === "cards" || area === "wenke" || area === "like") {
    return { area, base: path.join(abs, AREA_ROOTS[area]), baseRel: AREA_ROOTS[area] };
  }
  if (area === "diary") {
    const diaryDir = resolveDiaryDir(abs);
    return { area, base: diaryDir, baseRel: "20-日记" };
  }
  return null;
}

function isAreaFile(area, name) {
  if (area === "cards") return isCardFile(name);
  if (area === "wenke" || area === "like") return isNoteFile(name);
  if (area === "diary") return /^\d{4}-\d{2}-\d{2}\.md$/.test(name);
  return false;
}

function countAreaFiles(dir, area) {
  let count = 0;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (skipDir(entry.name)) continue;
      count += countAreaFiles(path.join(dir, entry.name), area);
    } else if (entry.isFile() && isAreaFile(area, entry.name)) {
      count++;
    }
  }
  return count;
}

/**
 * 列出一个只读目录：返回子目录（带递归条目数）与当前层文件条目。
 * 只读；越界/不存在的路径返回 ok:false，不抛异常。
 */
export function listLibraryDir(root, area, rel = "", opts = {}) {
  const resolved = resolveAreaBase(root, area);
  const cleanRel = normRel(rel);
  const kindFilter = area === "cards" && opts && typeof opts.cardKind === "string" ? opts.cardKind.trim() : "";
  if (!resolved) return { ok: false, area: String(area || ""), rel: cleanRel, error: "未知分区" };
  if (!resolved.base) return { ok: false, area, rel: cleanRel, error: "未找到该分区目录" };
  const target = safeResolve(resolved.base, cleanRel);
  if (!target) return { ok: false, area, rel: cleanRel, error: "路径越界" };
  let st;
  try {
    st = fs.statSync(target);
  } catch {
    return { ok: false, area, rel: cleanRel, error: "目录不存在" };
  }
  if (!st.isDirectory()) return { ok: false, area, rel: cleanRel, error: "不是目录" };

  // 2026-12-30 · 全馆/子树按卡种递归筛选（只读）：不列目录，只返回该卡种真卡，路径与普通条目同形。
  if (kindFilter) {
    const found = [];
    const walkKind = (dirAbs, relPrefix) => {
      let sub = [];
      try {
        sub = fs.readdirSync(dirAbs, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of sub) {
        const childRel = relPrefix ? relPrefix + "/" + entry.name : entry.name;
        if (entry.isDirectory()) {
          if (skipDir(entry.name)) continue;
          walkKind(path.join(dirAbs, entry.name), childRel);
        } else if (entry.isFile()) {
          if (!isAreaFile(area, entry.name) || kindOf(entry.name) !== kindFilter) continue;
          let fst;
          try {
            fst = fs.statSync(path.join(dirAbs, entry.name));
          } catch {
            continue;
          }
          found.push({
            rel: childRel,
            name: entry.name,
            title: entry.name.replace(/\.md$/i, ""),
            kind: kindOf(entry.name),
            area,
            bytes: fst.size,
            mtime: toIso(fst.mtimeMs),
          });
        }
      }
    };
    walkKind(target, cleanRel);
    found.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    return {
      ok: true,
      area,
      rel: cleanRel,
      baseRel: resolved.baseRel,
      isRoot: cleanRel === "",
      filtered: true,
      kind: kindFilter,
      dirs: [],
      items: found,
      total: found.length,
    };
  }

  const dirs = [];
  const items = [];
  let entries = [];
  try {
    entries = fs.readdirSync(target, { withFileTypes: true });
  } catch {
    return { ok: false, area, rel: cleanRel, error: "目录不可读" };
  }
  for (const entry of entries) {
    const childRel = cleanRel ? cleanRel + "/" + entry.name : entry.name;
    if (entry.isDirectory()) {
      if (skipDir(entry.name)) continue;
      dirs.push({
        rel: childRel,
        name: entry.name,
        count: countAreaFiles(path.join(target, entry.name), area),
      });
    } else if (entry.isFile()) {
      if (!isAreaFile(area, entry.name)) continue;
      let fst;
      try {
        fst = fs.statSync(path.join(target, entry.name));
      } catch {
        continue;
      }
      items.push({
        rel: childRel,
        name: entry.name,
        title: entry.name.replace(/\.md$/i, ""),
        kind: area === "cards" ? kindOf(entry.name) : area === "diary" ? "日记" : area === "wenke" ? "文科笔记" : "理科笔记",
        area,
        bytes: fst.size,
        mtime: toIso(fst.mtimeMs),
      });
    }
  }
  dirs.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  items.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  return {
    ok: true,
    area,
    rel: cleanRel,
    baseRel: resolved.baseRel,
    isRoot: cleanRel === "",
    filtered: false,
    kind: "",
    dirs,
    items,
    total: items.length,
  };
}

/**
 * 只读读取一个条目的原文。路径必须落在对应分区内；只接受该分区的合法 .md 文件。
 * 超过 PREVIEW_MAX_BYTES 时只返回前 64 KiB 并标 truncated:true。
 */
export function readLibraryItem(root, area, rel = "") {
  const resolved = resolveAreaBase(root, area);
  const cleanRel = normRel(rel);
  if (!resolved) return { ok: false, area: String(area || ""), rel: cleanRel, error: "未知分区" };
  if (!resolved.base) return { ok: false, area, rel: cleanRel, error: "未找到该分区目录" };
  if (!cleanRel) return { ok: false, area, rel: cleanRel, error: "缺少文件路径" };
  const target = safeResolve(resolved.base, cleanRel);
  if (!target) return { ok: false, area, rel: cleanRel, error: "路径越界" };
  let st;
  try {
    st = fs.statSync(target);
  } catch {
    return { ok: false, area, rel: cleanRel, error: "文件不存在" };
  }
  if (!st.isFile()) return { ok: false, area, rel: cleanRel, error: "不是文件" };
  if (!isAreaFile(area, path.basename(target))) return { ok: false, area, rel: cleanRel, error: "不是该分区的条目文件" };

  let content = "";
  let truncated = false;
  try {
    if (st.size > PREVIEW_MAX_BYTES) {
      const fd = fs.openSync(target, "r");
      try {
        const buf = Buffer.alloc(PREVIEW_MAX_BYTES + 4);
        const n = fs.readSync(fd, buf, 0, PREVIEW_MAX_BYTES + 4, 0);
        content = buf.slice(0, Math.min(n, PREVIEW_MAX_BYTES)).toString("utf8").replace(/\uFFFD+$/, "");
      } finally {
        fs.closeSync(fd);
      }
      truncated = true;
    } else {
      content = readText(target);
    }
  } catch {
    return { ok: false, area, rel: cleanRel, error: "文件不可读" };
  }
  return {
    ok: true,
    area,
    rel: cleanRel,
    baseRel: resolved.baseRel,
    name: path.basename(target),
    title: path.basename(target).replace(/\.md$/i, ""),
    path: target,
    bytes: st.size,
    mtime: toIso(st.mtimeMs),
    content,
    truncated,
    maxBytes: PREVIEW_MAX_BYTES,
  };
}
