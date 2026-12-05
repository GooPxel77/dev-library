import MiniSearch from "minisearch";
import type { Resource } from "@/lib/types/resource";
import { getSearchAliases, normalizeLearningQuery } from "./search-aliases";

export interface SearchResourcesInput {
  query: string;
  language?: "zh" | "en" | "all";
  collection?: string;
  category?: string;
  tocPath?: string[];
  limit?: number;
}

let _index: MiniSearch<Resource> | null = null;
let _indexedResources: Resource[] = [];

function buildIndex(resources: Resource[]): MiniSearch<Resource> {
  const index = new MiniSearch<Resource>({
    fields: [
      "title",
      "category",
      "subcategory",
      "canonicalTopic",
      "canonicalSubcategory",
      "tags",
      "type",
    ],
    searchOptions: {
      boost: { title: 3, category: 2, subcategory: 1.5 },
      fuzzy: 0.2,
      prefix: true,
    },
    // join array tags for indexing
    extractField: (document: Resource, fieldName: string) => {
      const doc = document as unknown as Record<string, unknown>;
      if (fieldName === "canonicalTopic") {
        return document.facet?.canonicalTopic ?? "";
      }
      if (fieldName === "canonicalSubcategory") {
        return document.facet?.subcategory?.id ?? "";
      }
      const value = doc[fieldName];
      if (fieldName === "tags" && Array.isArray(value)) {
        return value.join(" ");
      }
      return value as string;
    },
  });

  index.addAll(resources);
  return index;
}

function getOrBuildIndex(resources: Resource[]): MiniSearch<Resource> {
  if (_index && _indexedResources === resources) return _index;
  _index = buildIndex(resources);
  _indexedResources = resources;
  return _index;
}

function filterSearchCandidates(
  resources: Resource[],
  input: Omit<SearchResourcesInput, "query" | "limit">,
): Resource[] {
  const { language = "all", collection, category, tocPath } = input;
  let filtered = resources;

  if (language !== "all") {
    filtered = filtered.filter((r) => r.language === language);
  }
  if (collection && collection !== "all") {
    filtered = filtered.filter((r) => r.collection === collection);
  }
  if (category && category !== "all") {
    filtered = filtered.filter((r) => r.category === category);
  }
  if (tocPath && tocPath.length > 0) {
    filtered = filtered.filter(
      (r) => Boolean(r.tocPath) && tocPath.every((segment, i) => r.tocPath![i] === segment),
    );
  }

  return filtered;
}

function collectUniqueResources(
  matches: Array<{ id: string }>,
  filteredById: Map<string, Resource>,
  limit: number,
): Resource[] {
  const seen = new Set<string>();
  const results: Resource[] = [];
  for (const match of matches) {
    if (seen.has(match.id)) continue;
    const resource = filteredById.get(match.id);
    if (!resource) continue;
    seen.add(match.id);
    results.push(resource);
    if (results.length >= limit) break;
  }
  return results;
}

export function searchResources(
  resources: Resource[],
  input: SearchResourcesInput,
): Resource[] {
  const { query, limit = 200 } = input;
  if (limit <= 0) return [];

  const filtered = filterSearchCandidates(resources, input);
  if (!query.trim()) {
    return filtered.slice(0, limit);
  }

  const index = getOrBuildIndex(resources);
  const filteredById = new Map(filtered.map((resource) => [resource.id, resource]));
  const searchOptions = { filter: (result: { id: string }) => filteredById.has(result.id) };
  const directMatches = index.search(normalizeLearningQuery(query), searchOptions);
  const aliasMatches = getSearchAliases(query).flatMap((alias) =>
    index.search(alias, { ...searchOptions, combineWith: "AND" }),
  );

  return collectUniqueResources([...directMatches, ...aliasMatches], filteredById, limit);
}
