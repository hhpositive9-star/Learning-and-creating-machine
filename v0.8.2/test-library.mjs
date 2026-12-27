// dsh-xcj 0.8.0 图书馆只读总览自测（不依赖真实库；不写库文件）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summarizeLibrary, resolveDiaryDir, countBorrowRows } from "./lib/library.js";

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
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}

console.log(`library 结果：${pass} 过 / ${fail} 败`);
process.exit(fail === 0 ? 0 : 1);
