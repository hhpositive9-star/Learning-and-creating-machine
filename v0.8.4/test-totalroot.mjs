import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { readExtraRoots, commonBase, listFiles, searchFiles, TOTAL_MAX_FILES } from "./lib/scan.js";

let pass = 0;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "xcj-totalroot-"));
try {
  const root = path.join(tmp, "kit");
  const extra = path.join(tmp, "记忆包");
  fs.mkdirSync(path.join(root, "00"), { recursive: true });
  fs.mkdirSync(extra, { recursive: true });

  // 没有根表：旧单根行为不变
  assert.deepEqual(readExtraRoots(root), []);
  pass += 1;

  fs.writeFileSync(
    path.join(root, "00-总馆-根表.tsv"),
    [
      "# 总馆根表",
      "共享记忆包\t" + extra + "\t测试外根",
      "不存在\t" + path.join(tmp, "does-not-exist") + "\t应被忽略",
      "",
    ].join("\n"),
    "utf8"
  );
  fs.writeFileSync(path.join(root, "a.md"), "戈夫曼 拟剧论 人物五层\n", "utf8");
  fs.writeFileSync(path.join(extra, "b.md"), "人物五层 戈夫曼\n", "utf8");

  const extras = readExtraRoots(root);
  assert.deepEqual(extras, [extra]);
  pass += 1;

  const base = commonBase([root, extra]);
  assert.equal(base, tmp);
  pass += 1;

  const listed = listFiles([root, ...extras], { maxFiles: TOTAL_MAX_FILES });
  assert.equal(listed.files.length, 2);
  assert.equal(listed.truncated, false);
  pass += 1;

  const found = searchFiles(listed.files, base, ["戈夫曼", "人物五层"], 5).results;
  assert.equal(found[0].count, 2);
  assert.equal(found[1].count, 2);
  assert.ok(found[0].hits.some((h) => h.file.endsWith(path.join("记忆包", "b.md"))));
  assert.ok(found[0].hits.some((h) => h.file === path.join("kit", "a.md")));
  pass += 1;

  console.log(`test-totalroot PASS ${pass} checks`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
