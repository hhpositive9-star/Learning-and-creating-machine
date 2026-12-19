// dsh-xcj · 判两问（判一张产出）
// 正本：00-入口-学习与创造机.md:81-86
//   1. 判据：看到什么，算这一下成立？一句能判真假。界内验在人身上（读者停没停、人物变没变）；界外验在事上（数对不对、流程走完没有）。
//   2. 落笔：不写 X，写 Y？要具体到其他用户能照做。
//   答不出「看到什么算它成立」的，末尾标「未验证」，不许拿它卡其他用户。
// 机器只查两问答没答全——答得对不对归控卡位。

export const WHERE = ["界内·人", "界外·事"];

function has(v) {
  return v !== undefined && v !== null && String(v).trim().length > 0;
}

export function twoCheck(input = {}) {
  const criterion = has(input.criterion);
  const where = String(input.where || "").trim();
  const negative = has(input.negative);
  const positive = has(input.positive);

  const missing = [];
  if (!criterion) missing.push("问1 判据：看到什么算这一下成立（一句能判真假）");
  if (where && !WHERE.includes(where)) missing.push("验在哪：界内·人 或 界外·事");
  if (!negative) missing.push("问2 落笔·不写 X");
  if (!positive) missing.push("问2 落笔·写 Y（具体到其他用户能照做）");

  const ok = missing.length === 0;
  const line = !criterion
    ? "判两问：未验证（缺判据——看到什么算它成立）"
    : ok
      ? `判两问：判据（${where || "未分界"}）·不写 ${input.negative}，写 ${input.positive}`
      : "判两问：落笔未答全（答不全不许说「完成」）";

  return { ok, missing, line };
}
