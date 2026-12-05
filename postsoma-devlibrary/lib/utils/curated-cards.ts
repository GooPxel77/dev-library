import {
  IntentKey,
  INTENT_DEFINITIONS,
  getResourceIntent,
  IntentMeta,
} from "./intent";
import curatedSurpriseData from "../../data/curated-surprise.json";

export interface CuratedResourceItem {
  id: string;
  title: string;
  language: string;
  type: string;
  category: string;
  subcategory?: string;
  collection?: string;
  tags: string[];
  url: string;
  sourceDomain: string;
  isGitHubRepo: boolean;
  isPreferred: boolean;
}

export interface IntentCardState {
  key: IntentKey;
  meta: IntentMeta;
  data: CuratedResourceItem | null;
  curatorNote?: string;
}

type PrimaryIntentKey = "read" | "build" | "practice" | "reference";
type IntentPools = Record<PrimaryIntentKey, CuratedResourceItem[]>;

const INTENT_ORDER: IntentKey[] = [
  "read",
  "build",
  "practice",
  "reference",
  "surprise",
];

const GENERIC_CATEGORY_NAMES = new Set([
  "BY PROGRAMMING LANGUAGE",
  "BY SUBJECT",
  "语言相关",
  "语言无关",
]);

const CURATED_SURPRISE_MAP = new Map<string, string>(
  curatedSurpriseData.map((item) => [item.resourceId, item.curatorNote]),
);

export function formatIntentCategory(r: CuratedResourceItem): string {
  const catUpper = (r.category || "").toUpperCase().trim();
  if (!GENERIC_CATEGORY_NAMES.has(catUpper)) {
    return r.category ? r.category.replace(/^\d+\s*-\s*/, "").trim() : "综合资源";
  }

  if (r.subcategory?.trim()) {
    return r.subcategory.trim();
  }
  const secondaryTag = r.tags?.[1];
  if (secondaryTag && !secondaryTag.toUpperCase().includes("BY ")) {
    return secondaryTag.trim();
  }
  return catUpper.includes("LANGUAGE") || catUpper.includes("语言") ? "编程语言" : "计算机科学";
}

function groupByIntentPools(resources: CuratedResourceItem[]): IntentPools {
  const pools: IntentPools = {
    read: [],
    build: [],
    practice: [],
    reference: [],
  };

  for (const resource of resources) {
    const intent = getResourceIntent(resource);
    if (intent && pools[intent]) {
      pools[intent].push(resource);
    }
  }
  return pools;
}

function pickUniqueFromPool(
  pool: CuratedResourceItem[],
  selectedIds: Set<string>,
  selectedDomains: Set<string>,
  random: () => number,
): CuratedResourceItem | null {
  const candidates = pool.filter((r) => !selectedIds.has(r.id));
  if (candidates.length === 0) return null;

  const uniqueDomainCandidates = candidates.filter(
    (r) => !r.sourceDomain || !selectedDomains.has(r.sourceDomain),
  );
  const drawFrom = uniqueDomainCandidates.length > 0 ? uniqueDomainCandidates : candidates;
  const chosen = drawFrom[Math.floor(random() * drawFrom.length)];

  selectedIds.add(chosen.id);
  if (chosen.sourceDomain) {
    selectedDomains.add(chosen.sourceDomain);
  }
  return chosen;
}

function resolvePoolForSlot(
  key: IntentKey,
  pools: IntentPools,
  effectiveBuildPool: CuratedResourceItem[],
  surpriseCandidates: CuratedResourceItem[],
  resources: CuratedResourceItem[],
): CuratedResourceItem[] {
  if (key === "build") {
    return effectiveBuildPool.length > 0 ? effectiveBuildPool : pools.build;
  }
  if (key === "surprise") {
    return surpriseCandidates.length > 0 ? surpriseCandidates : resources;
  }
  return pools[key].length > 0 ? pools[key] : resources;
}

export function drawCuratedCards(
  resources: CuratedResourceItem[],
  random: () => number,
): IntentCardState[] {
  const pools = groupByIntentPools(resources);
  const preferredBuild = pools.build.filter((r) => r.isPreferred);
  const effectiveBuildPool = preferredBuild.length >= 3 ? preferredBuild : pools.build;
  const surpriseCandidates = resources.filter((r) => CURATED_SURPRISE_MAP.has(r.id));

  const selectedIds = new Set<string>();
  const selectedDomains = new Set<string>();

  return INTENT_ORDER.map((key) => {
    const pool = resolvePoolForSlot(key, pools, effectiveBuildPool, surpriseCandidates, resources);
    const item = pickUniqueFromPool(pool, selectedIds, selectedDomains, random);
    return {
      key,
      meta: INTENT_DEFINITIONS[key],
      data: item,
      curatorNote: key === "surprise" && item ? CURATED_SURPRISE_MAP.get(item.id) : undefined,
    };
  });
}
