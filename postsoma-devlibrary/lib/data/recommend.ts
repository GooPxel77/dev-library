import type { Resource, Difficulty } from "../types/resource";
import { getSearchAliases, normalizeLearningQuery } from "./search-aliases";

export type RecommendationResource = Pick<Resource,
  "id" | "title" | "url" | "language" | "type" | "category" | "subcategory" |
  "tags" | "collection" | "difficulty" | "summary" | "cardSummary" | "detailSummary" |
  "editorNote" | "source" | "quality"
>;

export interface RecommendOptions {
  goal: string;
  difficulty: "all" | Difficulty;
  language: "all" | "zh" | "en";
  format: "all" | "book" | "course" | "tutorial" | "documentation" | "interactive";
  apiKey?: string;
}

interface PickExplanation {
  whyMatch: string;
  relativeAdvantage: string;
  knownLimitations: string;
  suitableFor: string;
  notSuitableFor: string;
  alternative: string;
  evidenceStatus: "high" | "medium" | "low";
}

export interface RecommendationPick {
  resourceId: string;
  title: string;
  url: string;
  type: string;
  language: string;
  category: string;
  difficulty?: Difficulty;
  subcategory?: string;
  summary?: string;
  matchEvidence: string;
  take: "Quick Start" | "Comprehensive" | "Project-oriented" | "Featured Match";
  explanation: PickExplanation;
}

export interface RecommendationResult {
  generator: "local-rules";
  funnel: {
    totalRelated: number;
    matched: number;
    compared: number;
    returned: number;
  };
  picks: RecommendationPick[];
  relaxedReason?: string;
}

// Calculate evidence status based on Catalog Contract rules
function getEvidenceStatus(res: RecommendationResource): "high" | "medium" | "low" {
  const hasDesc = Boolean(res.summary || res.cardSummary || res.detailSummary);
  const hasDiffOrNote = Boolean(res.difficulty || res.editorNote);
  const isCuratedSource = res.quality === "featured" || res.source === "GitHub";

  if (hasDesc && hasDiffOrNote && isCuratedSource) {
    return "high";
  }
  if (hasDesc || hasDiffOrNote) {
    return "medium";
  }
  return "low";
}

// Heuristic rule generator for pick explanation text
function generateHeuristicExplanation(
  res: RecommendationResource,
  alternativeRes: RecommendationResource | null,
  langPref: "zh" | "en" | "all"
): PickExplanation {
  const isZh = langPref === "zh" || res.language === "zh";
  const altTitle = alternativeRes ? alternativeRes.title : (isZh ? "浏览分类下的其他项目" : "Browse other catalog items");
  const evStatus = getEvidenceStatus(res);

  const typeNames: Record<string, string> = {
    book: "书籍", course: "课程", tutorial: "教程", article: "文章",
    interactive: "交互式资源", documentation: "文档",
  };
  const typeName = typeNames[res.type] || "资源";
  if (isZh) {
    return {
      whyMatch: "根据目录中的标题、分类和标签等信息匹配。",
      relativeAdvantage: `目录将此项归为${typeName}。`,
      knownLimitations: "推荐基于目录信息，内容质量和更新状态请到原站核实。",
      suitableFor: res.difficulty ? `目录标注难度：${res.difficulty}。` : "目录未标注难度。",
      notSuitableFor: "目录信息不足以判断是否适合每位学习者。",
      alternative: `其他候选：${altTitle}`,
      evidenceStatus: evStatus,
    };
  }
  return {
    whyMatch: "Matched using catalog information such as title, category, and tags.",
    relativeAdvantage: `Catalog format: ${res.type}.`,
    knownLimitations: "Recommendations use catalog data; check the source for quality and currency.",
    suitableFor: res.difficulty ? `Catalog difficulty: ${res.difficulty}.` : "Difficulty is not specified in the catalog.",
    notSuitableFor: "The catalog does not contain enough information to assess every learner's needs.",
    alternative: `Another candidate: ${altTitle}`,
    evidenceStatus: evStatus,
  };
}

/** Avoid treating words such as "algorithm" or "google" as the Go language. */
function matchesToken(text: string, token: string): boolean {
  if (token === "go") {
    return /(?:^|[^a-z0-9])(?:go|golang)(?=$|[^a-z0-9])/i.test(text);
  }
  return text.includes(token);
}

function explainMatch(resource: RecommendationResource, tokens: string[]): string {
  const fields: [string, string][] = [
    ["标题", resource.title],
    ...resource.tags.map((tag): [string, string] => ["标签", tag]),
    ["分类", resource.subcategory || ""],
    ["分类", resource.category],
    ["简介", resource.summary || resource.cardSummary || ""],
  ];
  for (const [label, value] of fields) {
    const normalized = value.toLowerCase();
    const hits = tokens.filter((token) => matchesToken(normalized, token));
    if (hits.length) {
      return `${label}匹配 · ${hits.map((token) => {
        const start = normalized.indexOf(token);
        return value.slice(start, start + token.length);
      }).join("、")}`;
    }
  }
  return resource.subcategory || resource.category;
}

interface ScoredResource {
  resource: RecommendationResource;
  score: number;
}

function buildQueryTokens(rawGoal: string): string[] {
  const goal = normalizeLearningQuery(rawGoal).toLowerCase();
  const aliases = getSearchAliases(goal);
  if (aliases.length) {
    return [goal, ...aliases];
  }
  const words = goal.split(/[\s,，。/、]+/).filter(Boolean);
  return Array.from(new Set(words.flatMap((word) => [word, ...getSearchAliases(word)])));
}

function matchesFormat(
  resource: RecommendationResource,
  format: RecommendOptions["format"],
): boolean {
  if (format === "all") return true;
  if (format === "interactive") {
    return resource.type === "interactive" || resource.collection === "interactive";
  }
  return resource.type === format;
}

function matchesDifficulty(
  resource: RecommendationResource,
  difficulty: RecommendOptions["difficulty"],
  allowUnspecified: boolean,
): boolean {
  if (difficulty === "all") return true;
  return resource.difficulty === difficulty || (allowUnspecified && resource.difficulty === undefined);
}

function normalizeResourceFields(res: RecommendationResource) {
  return {
    title: res.title.toLowerCase(),
    cat: res.category.toLowerCase(),
    subcat: (res.subcategory || "").toLowerCase(),
    tags: res.tags.map((t) => t.toLowerCase()),
    summary: (res.summary || res.cardSummary || "").toLowerCase(),
  };
}

function resourceMatchesTokens(res: RecommendationResource, tokens: string[]): boolean {
  const { title, cat, subcat, tags, summary } = normalizeResourceFields(res);
  return tokens.some(
    (token) =>
      matchesToken(cat, token) ||
      matchesToken(subcat, token) ||
      matchesToken(title, token) ||
      tags.some((t) => matchesToken(t, token)) ||
      matchesToken(summary, token),
  );
}

function countScoredMatches(list: RecommendationResource[], tokens: string[]): number {
  let count = 0;
  for (const res of list) {
    if (resourceMatchesTokens(res, tokens)) count++;
  }
  return count;
}

function filterAndRelaxCandidates(
  all: RecommendationResource[],
  options: RecommendOptions,
  queryTokens: string[],
): { candidates: RecommendationResource[]; relaxedReason: string } {
  const byLang = options.language === "all"
    ? all
    : all.filter((r) => r.language === options.language);
  const byFormat = byLang.filter((r) => matchesFormat(r, options.format));
  let candidates = byFormat.filter((r) => matchesDifficulty(r, options.difficulty, false));
  const reasons: string[] = [];

  if (options.difficulty !== "all" && countScoredMatches(candidates, queryTokens) < 3) {
    candidates = byFormat.filter((r) => matchesDifficulty(r, options.difficulty, true));
    reasons.push("符合指定难度的匹配项不足 3 项，已放宽条件，允许未标记难度的资源参与。");
  }

  if (options.format !== "all" && countScoredMatches(candidates, queryTokens) < 3) {
    candidates = byLang.filter((r) => matchesDifficulty(r, options.difficulty, true));
    reasons.push("符合指定类型的匹配项不足 3 项，已放宽类型条件。");
  }

  return { candidates, relaxedReason: reasons.join(" ") };
}

function scoreResource(res: RecommendationResource, tokens: string[]): number {
  let score = 0;
  const { title, cat, subcat, tags, summary } = normalizeResourceFields(res);

  for (const token of tokens) {
    if (matchesToken(cat, token)) score += 15;
    if (matchesToken(subcat, token)) score += 10;
    if (matchesToken(title, token)) score += 10;
    if (tags.some((t) => matchesToken(t, token))) score += 5;
    if (matchesToken(summary, token)) score += 2;
  }

  if (score <= 0) return 0;
  if (res.quality === "featured") score += 5;
  if (res.difficulty) score += 2;
  return score;
}

function rankCandidates(candidates: RecommendationResource[], tokens: string[]): ScoredResource[] {
  const scoredList: ScoredResource[] = [];
  for (const resource of candidates) {
    const score = scoreResource(resource, tokens);
    if (score > 0) scoredList.push({ resource, score });
  }
  scoredList.sort((a, b) => b.score - a.score);
  return scoredList;
}

function selectBalancedPicks(
  comparedList: RecommendationResource[],
  matched: RecommendationResource[],
  queryTokens: string[],
  langPref: RecommendOptions["language"],
): RecommendationPick[] {
  if (comparedList.length === 0) return [];
  const picks: RecommendationPick[] = [];
  const usedIds = new Set<string>();

  const addPick = (resource: RecommendationResource | undefined, take: RecommendationPick["take"]) => {
    if (!resource || usedIds.has(resource.id)) return;
    usedIds.add(resource.id);
    const alternative = matched.find((r) => r.id !== resource.id && r.category === resource.category) ?? null;
    picks.push({
      resourceId: resource.id,
      title: resource.title,
      url: resource.url,
      type: resource.type,
      language: resource.language,
      category: resource.category,
      subcategory: resource.subcategory,
      difficulty: resource.difficulty,
      summary: resource.cardSummary || resource.summary,
      matchEvidence: explainMatch(resource, queryTokens),
      take,
      explanation: generateHeuristicExplanation(resource, alternative, langPref),
    });
  };

  addPick(comparedList.find((r) => ["tutorial", "interactive", "article"].includes(r.type)), "Quick Start");
  const inDepth = comparedList.find((r) => r.type === "book" || r.type === "course")
    ?? comparedList.find((r) => r.type === "documentation");
  addPick(inDepth, "Comprehensive");
  addPick(
    comparedList.find((r) => !usedIds.has(r.id) && (r.collection === "github" || ["app", "library", "cli"].includes(r.type))),
    "Project-oriented",
  );

  // Prefer another format among equally relevant candidates.
  for (const resource of comparedList) {
    if (picks.length === 3) break;
    if (!picks.some((pick) => pick.type === resource.type)) addPick(resource, "Featured Match");
  }
  for (const resource of comparedList) {
    if (picks.length === 3) break;
    addPick(resource, "Featured Match");
  }
  return picks;
}

// Client/Server shared matching engine
export async function matchAndRecommend(all: RecommendationResource[], options: RecommendOptions): Promise<RecommendationResult> {
  const queryTokens = buildQueryTokens(options.goal);
  const { candidates, relaxedReason } = filterAndRelaxCandidates(all, options, queryTokens);
  const scoredList = rankCandidates(candidates, queryTokens);

  const matched = scoredList.map((x) => x.resource);
  // Include ties at the cutoff so catalog file order cannot crowd out another format.
  const cutoff = scoredList[7]?.score ?? 0;
  const comparedList = scoredList.filter((entry) => entry.score >= cutoff).map((entry) => entry.resource);
  const picks = selectBalancedPicks(comparedList, matched, queryTokens, options.language);

  // Recommendation logic runs purely on client-side heuristic rules (100% offline, 0 tracking, 0 external APIs)
  return {
    generator: "local-rules",
    funnel: {
      totalRelated: candidates.length,
      matched: matched.length,
      compared: comparedList.length,
      returned: picks.length,
    },
    picks,
    relaxedReason: relaxedReason || undefined,
  };
}
