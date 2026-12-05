export type IntentKey = "read" | "build" | "practice" | "reference" | "surprise";

export interface IntentMeta {
  key: IntentKey;
  order: string;
  name: string;
  label: string;
  problemSolved: string;
  carrierLabel: string;
  icon: "read" | "build" | "practice" | "reference" | "surprise";
  actionLabel: string;
  exploreHref: string;
}

export const INTENT_DEFINITIONS: Record<IntentKey, IntentMeta> = {
  read: {
    key: "read",
    order: "01",
    name: "阅读",
    label: "READ",
    problemSolved: "体系化教材与深度教程，适合从零构筑底层心智模型与知识体系。",
    carrierLabel: "书籍 / 教程 / 课程",
    icon: "read",
    actionLabel: "研读此资源",
    exploreHref: "/resources?type=book",
  },
  build: {
    key: "build",
    order: "02",
    name: "做项目",
    label: "BUILD",
    problemSolved: "真实生产级开源项目与开发者工具，通过阅读源码与调试掌握工程落地。",
    carrierLabel: "开源项目 / 生产工具 / 插件",
    icon: "build",
    actionLabel: "查看代码",
    exploreHref: "/resources?collection=github",
  },
  practice: {
    key: "practice",
    order: "03",
    name: "练习",
    label: "PRACTICE",
    problemSolved: "免配置的浏览器在线沙箱与关卡挑战，快速获得代码运行反馈。",
    carrierLabel: "在线沙箱 / 交互实验 / 练习题",
    icon: "practice",
    actionLabel: "即刻动手",
    exploreHref: "/resources?collection=interactive",
  },
  reference: {
    key: "reference",
    order: "04",
    name: "查文档",
    label: "REFERENCE",
    problemSolved: "官方标准规范、API 文档与常用速查备忘单，日常编码时高频精准查阅。",
    carrierLabel: "官方文档 / 速查备忘单",
    icon: "reference",
    actionLabel: "查阅文档",
    exploreHref: "/resources?collection=cheat_sheets",
  },
  surprise: {
    key: "surprise",
    order: "05",
    name: "随便看看",
    label: "SURPRISE",
    problemSolved: "打破预设技术栈边界，在全库精选中随机偶遇可能启发你的优质开源节点。",
    carrierLabel: "跨分类随机采样 / 灵感漫游",
    icon: "surprise",
    actionLabel: "探索此节点",
    exploreHref: "/recommend",
  },
};

type ResourceIntentBucket = "read" | "build" | "practice" | "reference";

const TYPE_INTENT_MAP: Record<string, ResourceIntentBucket> = {
  book: "read",
  tutorial: "read",
  course: "read",
  article: "read",
  interactive: "practice",
  documentation: "reference",
  cheat_sheet: "reference",
  collection: "reference",
  app: "build",
  library: "build",
  framework: "build",
  cli: "build",
  extension: "build",
};

const COLLECTION_INTENT_MAP: Record<string, ResourceIntentBucket> = {
  books: "read",
  courses: "read",
  podcasts: "read",
  cheat_sheets: "reference",
  github: "build",
};

const HANDS_ON_TAG_KEYWORDS = ["playground", "sandbox", "exercise", "practice", "compiler"];

function hasHandsOnTag(tags?: string[]): boolean {
  if (!tags?.length) return false;
  return tags.some((tag) => {
    const lower = tag.toLowerCase();
    return HANDS_ON_TAG_KEYWORDS.some((kw) => lower.includes(kw));
  });
}

/**
 * 意图轴映射规则 (Phase 2):
 * 1. 优先级：type 精确匹配优先，URL / collection 启发式兜底，避免同一资源落入两个意图。
 * 2. Fallback:
 *    - extension -> BUILD
 *    - collection -> REFERENCE
 * 3. 无法映射的返回 null，仅保留搜索可达，不进入意图导览。
 */
export function getResourceIntent(r: {
  type: string;
  collection?: string;
  tags?: string[];
  url?: string;
}): ResourceIntentBucket | null {
  const byType = TYPE_INTENT_MAP[r.type];
  if (byType) return byType;

  if (
    r.collection === "interactive" ||
    r.collection === "problem_sets" ||
    hasHandsOnTag(r.tags)
  ) {
    return "practice";
  }

  if (r.collection && COLLECTION_INTENT_MAP[r.collection]) {
    return COLLECTION_INTENT_MAP[r.collection];
  }

  if (r.url && (r.url.includes("github.com/") || r.url.includes("chrome.google.com/webstore"))) {
    return "build";
  }

  return r.collection ? "reference" : null;
}
