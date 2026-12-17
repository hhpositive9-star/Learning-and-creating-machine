// dsh-xcj · 长大（grow）——只读报告，不合卡
// 2026-12-13 用户 m01399 更正：3 是当初拍的数，不是规矩；要的是「一堆东西分类规整」，阈值按用途定。
// 分档：零散(<3) / 单组(3~min-1) / 该规整(>=min)。机器只报，怎么切由控卡位定。
// 2026-12-13 修：首版只扫 15-卡包 第一层，漏了 10-各书/<书>/<层> 的深层卡；改递归，按「含 md 的目录」分组。
import fs from "node:fs";
import path from "node:path";
import { isCardFile } from "./kinds.js";

export const SMALL = 3;
export const DEFAULT_MIN = 10;

export function growReport(root, opts = {}) {
  const min = Number(opts.min) > 0 ? Number(opts.min) : DEFAULT_MIN;
  const pack = path.join(root, "15-卡包");
  const groups = [];
  if (fs.existsSync(pack)) {
    const walk = (dir, rel) => {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      const cards = entries
        .filter((e) => e.isFile() && isCardFile(e.name))
        .map((e) => e.name)
        .sort();
      if (cards.length > 0) {
        groups.push({
          group: rel || "（卡包根）",
          count: cards.length,
          cards,
          status: cards.length < SMALL ? "零散" : cards.length < min ? "单组" : "该规整",
        });
      }
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith("_") || ent.name.startsWith(".")) continue;
        walk(path.join(dir, ent.name), rel ? `${rel}/${ent.name}` : ent.name);
      }
    };
    walk(pack, "");
  }
  const rank = { 该规整: 0, 单组: 1, 零散: 2 };
  groups.sort((a, b) => rank[a.status] - rank[b.status] || b.count - a.count || a.group.localeCompare(b.group));
  const tidy = groups.filter((g) => g.status === "该规整").length;
  const single = groups.filter((g) => g.status === "单组").length;
  const loose = groups.filter((g) => g.status === "零散").length;
  return {
    root,
    min,
    groups,
    summary: { groups: groups.length, tidy, single, loose },
    note: "只报不改：超过规模线的组要控卡位判「怎么切、切几条」；机器不分。3 不是规矩，是零散的界。注意：按卡种前缀认卡（00-/README/_ 不算），数的是卡不是 md 文件——卡才是体系最小单位（00-图 :16-24）。",
  };
}
