// 0.7.10 语义联想原型独立回归（临时库，跑完清理）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSemanticIndex, searchSemantic, semanticIndexPath } from "./lib/semantic.js";

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) {
    pass += 1;
    console.log("  ok  " + name);
  } else {
    fail += 1;
    console.log("  FAIL " + name + (detail ? " :: " + detail : ""));
  }
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xcj-sem-"));
try {
  fs.mkdirSync(path.join(root, "15-卡包"), { recursive: true });
  fs.mkdirSync(path.join(root, "30-文科"), { recursive: true });
  fs.mkdirSync(path.join(root, "90-底", "历史"), { recursive: true });
  fs.writeFileSync(path.join(root, "00-口径-判者.md"), "判者分离：造卡的人与判卡的人必须不同名。\n", "utf8");
  fs.writeFileSync(path.join(root, "30-文科", "笔记.md"), "自己造的东西自己批行不行？放改要作者与判者不同名。\n", "utf8");
  fs.writeFileSync(path.join(root, "00-检索别名.tsv"), "自己批\t判者分离|不同名\n", "utf8");
  fs.writeFileSync(path.join(root, "00-评测-记忆检索-test.md"), "判者分离测试卷不进索引。\n", "utf8");
  fs.writeFileSync(path.join(root, "90-底", "历史", "旧.md"), "判者分离历史副本不进索引。\n", "utf8");
  const b = await buildSemanticIndex({ root });
  check("建索引：生成 semantic.json", fs.existsSync(semanticIndexPath(root)) && b.docs >= 2 && b.indexedFiles >= 2, JSON.stringify(b));
  fs.writeFileSync(path.join(root, "语义坏索引.json"), "not json", "utf8");
  const bad = await searchSemantic({ root, terms: ["判者"], indexFile: path.join(root, "语义坏索引.json") });
  check("坏索引：返回 ok:false 可回退", bad.ok === false && String(bad.reason).includes("损坏"), JSON.stringify(bad));
  const miss = await searchSemantic({ root, terms: ["判者"], indexFile: path.join(root, "不存在.json") });
  check("缺索引：返回 ok:false 可回退", miss.ok === false && String(miss.reason).includes("不存在"));
  const hit = await searchSemantic({ root, terms: ["判者分离"], limit: 5 });
  check("查询命中且规范页在前", hit.ok && hit.results[0].hits.length >= 2 && hit.results[0].hits[0].file === "00-口径-判者.md", JSON.stringify(hit.results));
  check("历史/评测/别名表不进索引", hit.ok && !hit.results[0].hits.some((h) => h.file.includes("历史") || h.file.includes("评测") || h.file.endsWith(".tsv")));
  const alias = await searchSemantic({ root, terms: ["自己批"], limit: 5 });
  check("别名扩展能命中（换说法）", alias.ok && alias.results[0].hits.some((h) => h.file === "00-口径-判者.md"), JSON.stringify(alias.results));
  const zero = await searchSemantic({ root, terms: ["量子色动力学重离子对撞"], limit: 5 });
  check("零命中：返回空并带统计", zero.ok && zero.results[0].count === 0 && zero.results[0].hits.length === 0);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(`\n结果：${pass} 过 / ${fail} 败`);
process.exit(fail === 0 ? 0 : 1);
