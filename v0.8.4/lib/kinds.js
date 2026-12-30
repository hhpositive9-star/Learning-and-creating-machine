// dsh-xcj · 卡种（规／矩／轴三样分开）
// 正本：15-卡包\00-卡种表.md（规＝内容形状：单一内容卡／复合内容卡／用途卡）
//       15-卡包\00-卡-是什么.md:110-…（格子不同才是新种）
//       15-卡包\00-入库单-七格-20261209.md:26（大门与小门）
// 机器只按卡种分格子、按文件名前缀认卡；内容好不好归控卡位。
// 矩＝完成度（形→件→卡→节→枝）在 level.js；轴＝位置（枝位/边/六面）不在本文件。

/** 规：三种卡。书卡/章卡=复合（书→章→卡）；未立：观点卡（单一）。 */
export const KIND_GROUPS = {
  单一内容卡: ["形卡", "概念卡", "法卡", "判据卡"],
  复合内容卡: [
    "书卡",
    "章卡",
    "场卡",
    "事件卡",
    "人物卡",
    "世界规则卡",
    "规则卡",
    "语法卡",
    "动作卡",
    "对话卡",
    "地图卡",
    "主线卡",
    "骨架卡",
    "主题卡",
    "线索卡",
    "章节卡",
    "基本认知卡",
    "人设卡",
    "世界卡",
  ],
  用途卡: ["样卡"],
};

export const KIND_GRIDS = {
  // 单一内容卡
  形卡: ["形", "同形", "异形", "根形", "塌点"],
  概念卡: ["形", "沿革", "反例", "谁信它", "失效"],
  法卡: ["什么时候用", "看到什么算成", "哪里不能用"],
  判据卡: ["一句判据", "剥", "换", "验"],
  // 复合内容卡
  书卡: ["书名", "一句话", "这本书要什么", "章卡清单", "主线卡", "骨架卡", "主题卡", "哪里不能用"],
  章卡: ["章号", "这一章是什么", "场卡清单", "这一章推了什么", "章末钩子", "哪里不能用"],
  场卡: ["谁在场", "他要什么", "哪一下变了", "代价", "信息", "认知位移", "拆出的规矩", "连到谁"],
  事件卡: ["这件事是什么", "起头→收口", "改变谁", "代价", "连到谁"],
  人物卡: ["一句话", "此刻", "他怎么做决定", "他身上能用的写法", "连到谁"],
  世界规则卡: ["规则是什么", "怎么用", "边界", "连到谁"],
  规则卡: ["规则一句", "书里的证据", "它能推出什么现象", "判据：写一场书里没有的戏", "哪里会破", "用在哪"],
  语法卡: ["原句", "为什么成立", "什么时候不成立", "连到谁"],
  动作卡: ["这一场怎么动的", "写法", "什么时候不成立", "在书里的用法", "连到谁"],
  对话卡: ["别让旁白开口", "说话的人带着偏见", "让信息被人捂着说", "四种「谁来说」", "界线"],
  地图卡: ["三个世界", "地点", "距离与时间", "写法", "连到谁", "学到什么"],
  主线卡: ["一句话", "三根轴", "谁挡", "赌注三级", "和线索卡怎么对上", "学到什么", "哪里不能用"],
  骨架卡: ["节拍表", "抽 20 张场卡核对", "哪里不能用"],
  主题卡: ["一句话", "拆开", "三部各落一次", "它不是什么", "能用的一条", "哪里不能用"],
  线索卡: ["这条线是什么", "埋→收", "哪里不能用"],
  章节卡: ["一章＝一场＋一推＋一钩", "章末钩子的五型", "装法四步", "反面"],
  基本认知卡: ["三层认知", "九科硬红线", "动笔前三十秒"],
  人设卡: ["红线", "身份", "样子", "干什么", "谁干", "语气", "用字", "情绪", "怎么写", "花费"],
  世界卡: ["这是什么", "机制", "怎么用它"],
  // 用途卡
  样卡: [],
};

const KIND_ALIAS = {};

export function normalizeKind(kind) {
  const k = String(kind || "").trim();
  if (!k) return "形卡";
  return KIND_ALIAS[k] || k;
}

export function kindGroup(kind) {
  const k = normalizeKind(kind);
  for (const [group, kinds] of Object.entries(KIND_GROUPS)) {
    if (kinds.includes(k)) return group;
  }
  return "未标";
}

export function gridOf(kind) {
  return KIND_GRIDS[normalizeKind(kind)] || null;
}

const PREFIX_KIND = {
  书: "书卡",
  场: "场卡",
  人物: "人物卡",
  事件: "事件卡",
  世界规则: "世界规则卡",
  规则: "规则卡",
  语法: "语法卡",
  动作: "动作卡",
  对话: "对话卡",
  概念: "概念卡",
  主线: "主线卡",
  骨架: "骨架卡",
  主题: "主题卡",
  线索: "线索卡",
  地图: "地图卡",
  章节: "章节卡",
  章: "章卡",
  卡: "判据卡",
  基本认知: "基本认知卡",
  人设卡: "人设卡",
  世界: "世界卡",
};

const CARD_PREFIX = new Set(Object.keys(PREFIX_KIND));

/** 15-卡包 里的卡文件：*.md，且文件名前缀是认识的卡种；跳过 00- 页、README、_ 开头、笔记/过程稿。 */
export function isCardFile(name) {
  if (!/\.md$/i.test(name)) return false;
  if (/^00-/.test(name) || /^README/i.test(name) || /^_/.test(name)) return false;
  const stem = String(name).replace(/\.md$/i, "");
  const cut = stem.indexOf("-");
  const prefix = cut >= 0 ? stem.slice(0, cut) : stem;
  return CARD_PREFIX.has(prefix);
}

/** 按文件名前缀认卡种；认不出写「未标」。 */
export function kindOf(name) {
  const base = String(name || "").split(/[\\/]/).pop() || "";
  const stem = base.replace(/\.md$/i, "");
  const cut = stem.indexOf("-");
  const prefix = cut >= 0 ? stem.slice(0, cut) : stem;
  return PREFIX_KIND[prefix] || "未标";
}

/** 是否在某个卡种的正本格表里。 */
export function isKnownKind(kind) {
  return Object.prototype.hasOwnProperty.call(KIND_GRIDS, normalizeKind(kind));
}
