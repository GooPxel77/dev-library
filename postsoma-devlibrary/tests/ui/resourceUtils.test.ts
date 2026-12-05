import { describe, expect, it } from "vitest";
import { getResourceIntent } from "../../lib/utils/intent";
import { getProviderLabel } from "../../lib/utils/provider";

describe("getResourceIntent", () => {
  it("prioritizes explicit resource type over collection and tags", () => {
    expect(getResourceIntent({ type: "book", collection: "github", tags: ["sandbox"] })).toBe("read");
    expect(getResourceIntent({ type: "interactive" })).toBe("practice");
    expect(getResourceIntent({ type: "documentation" })).toBe("reference");
    expect(getResourceIntent({ type: "extension" })).toBe("build");
    expect(getResourceIntent({ type: "collection" })).toBe("reference");
  });

  it("prioritizes hands-on tags over non-interactive collections and handles URL fallbacks", () => {
    expect(
      getResourceIntent({ type: "unknown", collection: "books", tags: ["Interactive Sandbox"] }),
    ).toBe("practice");
    expect(
      getResourceIntent({ type: "unknown", collection: "cheat_sheets", url: "https://github.com/a/b" }),
    ).toBe("reference");
    expect(
      getResourceIntent({ type: "unknown", collection: "other", url: "https://github.com/a/b" }),
    ).toBe("build");
    expect(getResourceIntent({ type: "unknown", collection: "other" })).toBe("reference");
    expect(getResourceIntent({ type: "unknown" })).toBeNull();
  });
});

describe("getProviderLabel", () => {
  it("matches exact hosts, subdomains, and .js.org projects", () => {
    expect(getProviderLabel("https://www.github.com/vercel/next.js")).toBe("GitHub");
    expect(getProviderLabel("https://sub.readthedocs.io/en/latest/")).toBe("Read the Docs");
    expect(getProviderLabel("https://awesome-tool.js.org/guide")).toBe("Awesome Tool");
  });

  it("preserves keyword precedence and falls back cleanly on unknown or invalid URLs", () => {
    expect(getProviderLabel("https://docs.microsoft.example.com/en-us")).toBe("Microsoft Docs");
    expect(getProviderLabel("https://portal.microsoft.example.com")).toBe("Microsoft");
    expect(getProviderLabel("https://cloud.google.example.com")).toBe("Google Cloud");
    expect(getProviderLabel("https://my-customSite.example.org/docs")).toBe("Example");
    expect(getProviderLabel("not-a-valid-url")).toBe("Outbound");
  });
});
