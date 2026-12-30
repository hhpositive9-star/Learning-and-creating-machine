// dsh-xcj 0.8.1 图书馆只读总览＋钻取自测（不依赖真实库；不写库文件）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summarizeLibrary, resolveDiaryDir, countBorrowRows, listLibraryDir, readLibraryItem } from "./lib/library.js";

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) pass++;
  else {
    fail++;
    console.log("FAIL " + name + (detail ? " :: " + detail : ""));
  }
}
function mkdir(p) {
  fs.mkdirSync(p, { recursive: true });
}
function write(p, text) {
  mkdir(path.dirname(p));
  fs.writeFileSync(p, text, "utf8");
}
function snapshot(dir) {
  const out = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else {
        const st = fs.statSync(path.join(d, e.name));
        out.push(r + "|" + st.size + "|" + st.mtimeMs);
      }
    }
  };
  walk(dir, "");
  return out.join("\n");
}

const base = fs.mkdtempSync(path.join(os.tmpdir(), "xcj-library-"));
const root = path.join(base, "新夹", "作品", "学习与创造机");
try {
  write(path.join(root, "15-卡包", "10-各书", "书A", "06-场卡", "场-01.md"), "卡一\n");
  write(path.join(root, "15-卡包", "10-各书", "书A", "06-场卡", "场-02.md"), "卡二\n");
  write(path.join(root, "15-卡包", "10-各书", "书A", "06-场卡", "00-目录.md"), "不是卡\n");
  write(path.join(root, "15-卡包", "10-各书", "书A", "06-场卡", "README.md"), "不是卡\n");
  write(path.join(root, "15-卡包", "10-各书", "书A", "_草稿", "场-03.md"), "跳过 _ 目录\n");
  write(path.join(root, "15-卡包", "00-可搬", "01-跨书卡", "人物-甲.md"), "人物卡\n");
  write(path.join(root, "15-卡包", "30-证据", "证据-01.md"), "前缀不是卡种\n");
  write(path.join(root, "30-文科", "笔记-一.md"), "文科\n");
  write(path.join(root, "30-文科", "00-口径.md"), "不是篇\n");
  write(path.join(root, "30-文科", "_旧", "笔记-旧.md"), "跳过\n");
  write(path.join(root, "31-理科", "论文-一.md"), "理科\n");
  write(path.join(root, "00-借书账.tsv"), "\uFEFF来源\t题名\t日期\n甲\t书一\t2026-12-20\n# 注释\n乙\t书二\t2026-12-21\n\n");
  write(path.join(base, "记忆包", "20-日记", "2026-12-22.md"), "日记二\n");
  write(path.join(base, "记忆包", "20-日记", "2026-12-21.md"), "日记一\n");
  write(path.join(base, "记忆包", "20-日记", "README.md"), "不算日记\n");
  write(path.join(root, "00-口径-甲.md"), "最近\n");
  write(path.join(root, "90-底", "历史", "旧.md"), "跳过 90-底\n");

  const before = snapshot(base);
  const s = summarizeLibrary(root);
  const after = snapshot(base);
  check("真实树：卡 3 张", s.cardCount === 3, JSON.stringify(s.cardCount));
  check("真实树：卡片分组只算有卡的组（2 组）", s.groupCount === 2 && s.groups.length === 2, JSON.stringify(s.groups));
  check("真实树：书架区数只算有卡的顶层（2 区）", s.shelfCount === 2, String(s.shelfCount));
  check("真实树：卡种分对（场卡2/人物卡1）", s.kindCounts.some((k) => k.kind === "场卡" && k.count === 2) && s.kindCounts.some((k) => k.kind === "人物卡" && k.count === 1), JSON.stringify(s.kindCounts));
  check("真实树：文科 1 / 理科 1", s.wenkeCount === 1 && s.likeCount === 1 && s.noteCount === 2, JSON.stringify([s.wenkeCount, s.likeCount]));
  check("真实树：找到记忆包日记目录并数 2 篇", s.diaryDir.includes("记忆包") && s.diaryDir.endsWith("20-日记") && s.diaryCount === 2 && s.diaries[0].date === "2026-12-22", JSON.stringify([s.diaryDir, s.diaryCount]));
  check("真实树：借书数据行 2 条", s.borrowCount === 2, String(s.borrowCount));
  check("真实树：最近动过跳过 90-底 与旧", !s.recent.some((r) => r.rel.includes("90-底")) && s.recent.length > 0 && s.recent.length <= 8, JSON.stringify(s.recent));
  check("真实树：只读（调用前后目录快照一致）", before === after);
  check("真实树：返回库根", s.exists === true && s.root === path.resolve(root));
  check("真实树：笔记最多 60、日记最多 20、含总数", s.noteCount >= s.notes.length && s.notes.length <= 60 && s.diaryCount >= s.diaries.length && s.diaries.length <= 20);

  const missing = summarizeLibrary(path.join(base, "不存在"));
  check("缺库：exists false 且全零不抛", missing.exists === false && missing.cardCount === 0 && missing.diaryDir === "" && missing.borrowCount === 0, JSON.stringify(missing));
  check("缺库：resolveDiaryDir 返回空", resolveDiaryDir(path.join(base, "不存在", "a", "b", "c")) === "");
  check("借书：缺文件=0", countBorrowRows(path.join(base, "不存在")) === 0);
  check("日记：目录没找到返回空", summarizeLibrary(root).diaryDir === resolveDiaryDir(root));

  const here = path.dirname(fileURLToPath(import.meta.url));
  const indexSrc = fs.readFileSync(path.join(here, "lib", "index.js"), "utf8");
  const clientSrc = fs.readFileSync(path.join(here, "lib", "client.js"), "utf8");
  const libSrc = fs.readFileSync(path.join(here, "lib", "library.js"), "utf8");
  check("服务端：路由只 GET / 非 GET 405", indexSrc.includes('"/dsh-xcj/library/overview"') && indexSrc.includes("只接受 GET（只读）") && indexSrc.includes("405"));
  check("服务端：调 summarizeLibrary(pickRoot({}))", indexSrc.includes("summarizeLibrary(pickRoot({}))"));
  check("客户端：四个切换按钮齐全", ["总览", "卡片书架", "笔记", "日记"].every((x) => clientSrc.includes('label: "' + x + '"')) && clientSrc.includes('"data-xcj-library": "1"'));
  check("客户端：LibraryPanel 只走 GET /overview，不调 mutate", /async function callLibraryOverview\(\)[\s\S]*?method: "GET"/.test(clientSrc) && !clientSrc.slice(clientSrc.indexOf("function LibraryPanel"), clientSrc.indexOf("function Panel")).includes("mutate"));
  check("lib/library.js：只读（无写盘 API）", !/\b(writeFileSync|writeFile|appendFileSync|appendFile|mkdirSync|rmSync|renameSync|unlinkSync|copyFileSync)\b/.test(libSrc));

  // 0.8.1：只读钻取与原文预览
  write(path.join(root, "30-文科", "大-篇.md"), "x".repeat(70000));
  const drillBefore = snapshot(base);
  const cRoot = listLibraryDir(root, "cards", "");
  check("钻取·卡区根：列出书架区并计数", cRoot.ok === true && cRoot.isRoot === true && cRoot.dirs.some((d) => d.name === "10-各书" && d.count === 2) && cRoot.dirs.some((d) => d.name === "00-可搬" && d.count === 1), JSON.stringify(cRoot.dirs));
  const cDeep = listLibraryDir(root, "cards", "10-各书/书A/06-场卡");
  check("钻取·卡目录：只列真卡并带 kind", cDeep.ok === true && cDeep.items.length === 2 && cDeep.items.every((i) => i.kind === "场卡") && cDeep.items.some((i) => i.rel.endsWith("场-01.md")), JSON.stringify(cDeep.items));
  check("钻取·卡目录：不列 00-目录 / README / _草稿", !cDeep.items.some((i) => /00-目录|README/.test(i.name)) && !cRoot.dirs.some((d) => d.name === "_草稿"));
  const wRoot = listLibraryDir(root, "wenke", "");
  check("钻取·文科根：只列笔记不列 00-/README/_ 目录", wRoot.ok === true && wRoot.items.some((i) => i.name === "笔记-一.md") && !wRoot.items.some((i) => i.name === "00-口径.md") && !wRoot.dirs.some((d) => d.name === "_旧"), JSON.stringify(wRoot));
  const lRoot = listLibraryDir(root, "like", "");
  check("钻取·理科根：列论文", lRoot.ok === true && lRoot.items.length === 1 && lRoot.items[0].name === "论文-一.md");
  const dRoot = listLibraryDir(root, "diary", "");
  check("钻取·日记根：只列 YYYY-MM-DD.md", dRoot.ok === true && dRoot.items.length === 2 && dRoot.items.every((i) => /^\d{4}-\d{2}-\d{2}\.md$/.test(i.name)));

  const pvCard = readLibraryItem(root, "cards", "10-各书/书A/06-场卡/场-01.md");
  check("原文·卡：返回只读原文与元信息", pvCard.ok === true && pvCard.content === "卡一\n" && pvCard.title === "场-01" && pvCard.truncated === false && pvCard.path.startsWith(path.resolve(root)), JSON.stringify({ ok: pvCard.ok, title: pvCard.title }));
  const pvNote = readLibraryItem(root, "wenke", "笔记-一.md");
  check("原文·笔记：返回只读原文", pvNote.ok === true && pvNote.content === "文科\n");
  const pvDiary = readLibraryItem(root, "diary", "2026-12-21.md");
  check("原文·日记：返回只读原文", pvDiary.ok === true && pvDiary.content === "日记一\n");
  const pvBig = readLibraryItem(root, "wenke", "大-篇.md");
  check("原文·截断：大文件只回前 64 KiB 并标 truncated", pvBig.ok === true && pvBig.truncated === true && pvBig.bytes === 70000 && pvBig.content.length === 65536 && pvBig.maxBytes === 65536, JSON.stringify({ len: pvBig.content && pvBig.content.length, truncated: pvBig.truncated }));

  check("钻取·防穿越：列表 ../ 拒绝", listLibraryDir(root, "cards", "../30-文科").ok === false && listLibraryDir(root, "cards", "../30-文科").error.includes("越界"));
  check("钻取·防穿越：原文 ../ 拒绝", readLibraryItem(root, "cards", "../30-文科/笔记-一.md").ok === false);
  check("钻取·防穿越：原文绝对路径拒绝", readLibraryItem(root, "cards", path.join(root, "30-文科", "笔记-一.md")).ok === false);
  check("钻取·防穿越：反斜杠 ../ 归一后拒绝", listLibraryDir(root, "like", "..\\..\\15-卡包").ok === false);
  check("钻取·错误：未知分区 / 不存在 / 目录当条目 / 非合法文件均 ok:false", listLibraryDir(root, "nope", "").ok === false && readLibraryItem(root, "wenke", "不存在.md").ok === false && readLibraryItem(root, "cards", "10-各书").ok === false && readLibraryItem(root, "wenke", "00-口径.md").ok === false && readLibraryItem(root, "cards", "10-各书/书A/06-场卡/00-目录.md").ok === false);
  const drillAfter = snapshot(base);
  check("钻取·只读：目录列表与读原文后文件快照一致", drillBefore === drillAfter);
  check("服务端 0.8.1：GET /list /item 路由与 405 守卫", indexSrc.includes('"/dsh-xcj/library/list"') && indexSrc.includes('"/dsh-xcj/library/item"') && indexSrc.includes("listLibraryDir(pickRoot({})") && indexSrc.includes("readLibraryItem(pickRoot({})"));
  check("客户端 0.8.1：钻取入口/面包屑/返回/分类筛选/只读预览齐全", ["callLibraryList", "callLibraryItem", '"data-lib-crumb"', '"data-lib-up"', '"data-lib-dir"', '"data-lib-item"', '"data-lib-preview"', '"data-lib-back"', '"data-lib-kind"', '"data-lib-area"', '"data-lib-diary"', '"data-lib-content"'].every((x) => clientSrc.includes(x)));
  check("客户端 0.8.1：LibraryPanel 无写请求、无 mutate", !clientSrc.slice(clientSrc.indexOf("function LibraryPanel"), clientSrc.indexOf("function Panel")).includes("mutate") && !/method: "(POST|PUT|DELETE|PATCH)"/.test(clientSrc.slice(clientSrc.indexOf("async function callLibraryRead"), clientSrc.indexOf("const ROWS = ["))));
  check("lib/library.js 0.8.1：只读钻取无写盘 API", !/\b(writeFileSync|writeFile|appendFileSync|appendFile|mkdirSync|rmSync|renameSync|unlinkSync|copyFileSync|createWriteStream)\b/.test(libSrc));
  // 2026-12-30：全馆/子树卡片分类递归筛选（只读）
  const kField = listLibraryDir(root, "cards", "", { cardKind: "场卡" });
  check("分类·全馆：场卡跨目录筛出 2 张且不带目录", kField.ok === true && kField.filtered === true && kField.kind === "场卡" && kField.items.length === 2 && kField.items.every((i) => i.kind === "场卡" && i.rel.includes("/06-场卡/")) && kField.dirs.length === 0 && kField.total === 2, JSON.stringify(kField));
  const kPeople = listLibraryDir(root, "cards", "", { cardKind: "人物卡" });
  check("分类·全馆：人物卡筛出 1 张", kPeople.ok === true && kPeople.items.length === 1 && kPeople.items[0].name === "人物-甲.md");
  const kNone = listLibraryDir(root, "cards", "", { cardKind: "不存在的卡种" });
  check("分类·全馆：无此卡种返回 0 张不报错", kNone.ok === true && kNone.items.length === 0 && kNone.total === 0);
  const kSub = listLibraryDir(root, "cards", "10-各书", { cardKind: "场卡" });
  check("分类·子目录：只在子目录内递归筛", kSub.ok === true && kSub.items.length === 2 && kSub.items.every((i) => i.rel.startsWith("10-各书/")));
  const kNotes = listLibraryDir(root, "wenke", "", { cardKind: "场卡" });
  check("分类·非卡片区：忽略 cardKind 正常列目录", kNotes.ok === true && kNotes.items.length === 2 && kNotes.filtered === false && kNotes.items.some((i) => i.name === "笔记-一.md"));
  const kindMap = new Map(s.kindCounts.map((k) => [k.kind, k.count]));
  check("分类·对账：全馆各卡种筛选数与总览 kindCounts 一致", [...kindMap.keys()].every((k) => listLibraryDir(root, "cards", "", { cardKind: k }).total === kindMap.get(k)));
  check("分类·只读：全馆筛选前后快照一致", snapshot(base) === drillAfter);
  check("服务端 0.8.4 整理：/list 透传 kind 且仅卡片区", indexSrc.includes("kind: (u.searchParams.get(\"kind\") || \"\").trim()") && indexSrc.includes("cardKind: q.area === \"cards\" ? q.kind : \"\""));
  check("客户端 0.8.4 整理：cardKind 进依赖与服务端查询、无局部过滤", clientSrc.includes("state.notesArea, state.cardKind, state.tick") && clientSrc.includes("callLibraryList(area, state.path, state.tab === \"cards\" ? state.cardKind : \"\")") && !clientSrc.includes("items = items.filter((it) => it.kind === state.cardKind)") && clientSrc.includes('"data-lib-filter"'));
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}

console.log(`library 结果：${pass} 过 / ${fail} 败`);
process.exit(fail === 0 ? 0 : 1);
