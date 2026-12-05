import { describe, expect, it } from "vitest";
import {
  drawCuratedCards,
  formatIntentCategory,
  type CuratedResourceItem,
} from "../../lib/utils/curated-cards";

function makeItem(
  overrides: Partial<CuratedResourceItem> & Pick<CuratedResourceItem, "id" | "type">,
): CuratedResourceItem {
  return {
    title: overrides.id,
    language: "en",
    category: "Software Engineering",
    tags: [],
    url: `https://example.com/${overrides.id}`,
    sourceDomain: `${overrides.id}.example.com`,
    isGitHubRepo: false,
    isPreferred: false,
    ...overrides,
  };
}

describe("formatIntentCategory", () => {
  it("falls back to subcategory, secondary tag, or default label for generic categories", () => {
    expect(
      formatIntentCategory(
        makeItem({ id: "a", type: "book", category: "By Programming Language", subcategory: "Rust" }),
      ),
    ).toBe("Rust");

    expect(
      formatIntentCategory(
        makeItem({
          id: "b",
          type: "book",
          category: "语言相关",
          tags: ["语言相关", "Python", "入门"],
        }),
      ),
    ).toBe("Python");

    expect(
      formatIntentCategory(
        makeItem({ id: "c", type: "book", category: "BY SUBJECT", tags: ["BY SUBJECT"] }),
      ),
    ).toBe("计算机科学");
  });

  it("strips numeric prefixes from standard categories", () => {
    expect(
      formatIntentCategory(makeItem({ id: "d", type: "book", category: "02 - Algorithms" })),
    ).toBe("Algorithms");
  });
});

describe("drawCuratedCards", () => {
  it("draws 5 intent slots without duplicate IDs, prefers unique domains, and attaches surprise notes", () => {
    const resources: CuratedResourceItem[] = [
      makeItem({ id: "book-1", type: "book", sourceDomain: "shared.org" }),
      makeItem({ id: "tool-1", type: "cli", collection: "github", isPreferred: true, sourceDomain: "github.com" }),
      makeItem({ id: "tool-2", type: "library", collection: "github", isPreferred: true, sourceDomain: "other.dev" }),
      makeItem({ id: "tool-3", type: "framework", collection: "github", isPreferred: true, sourceDomain: "fw.dev" }),
      makeItem({ id: "sandbox-1", type: "interactive", sourceDomain: "shared.org" }),
      makeItem({ id: "sandbox-2", type: "interactive", sourceDomain: "play.dev" }),
      makeItem({ id: "docs-1", type: "documentation", sourceDomain: "docs.dev" }),
      makeItem({ id: "5a2b846d931cdd65", type: "interactive", sourceDomain: "git.dev" }),
    ];

    const cards = drawCuratedCards(resources, () => 0);
    expect(cards.map((c) => c.key)).toEqual(["read", "build", "practice", "reference", "surprise"]);

    const pickedIds = cards.map((c) => c.data?.id);
    expect(new Set(pickedIds).size).toBe(5);
    expect(pickedIds[0]).toBe("book-1");
    expect(pickedIds[2]).toBe("sandbox-2");
    expect(pickedIds[3]).toBe("docs-1");
    expect(pickedIds[4]).toBe("5a2b846d931cdd65");
    expect(cards[4].curatorNote).toContain("Git");
  });
});
