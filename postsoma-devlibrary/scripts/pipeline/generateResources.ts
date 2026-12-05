import fs from "node:fs/promises";
import path from "node:path";
import { PIPELINE_CONFIG } from "./config";
import { parseMarkdownResources } from "./parseMarkdown";
import { filterTargetLanguages } from "./filterLanguages";
import { dedupeResources } from "./dedupeResources";
import { validateResources } from "./validateResources";
import { buildResourceToc } from "./buildToc";
import type { Resource, Difficulty } from "../../lib/types/resource";
import type { LearningPath, WeeklyPick } from "../../lib/types/learning-path";
import type { GitHubFavoritesCollection } from "../../lib/types/github-favorite";
import {
  githubFavoriteToResource,
  loadGitHubFavoritesCollection,
} from "../../lib/data/github-favorites";
import { buildLlmsFiles } from "../../lib/seo/llms";

// Resolve paths relative to the postsoma-devlibrary app directory
const APP_DIR = path.resolve(__dirname, "../../");

async function readSourceFile(filePath: string): Promise<string> {
  const fullPath = path.join(PIPELINE_CONFIG.sourceDir, filePath);
  return fs.readFile(fullPath, "utf8");
}

async function writeJson(relPath: string, data: unknown): Promise<void> {
  const fullPath = path.join(APP_DIR, relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function writeText(relPath: string, content: string): Promise<void> {
  const fullPath = path.join(APP_DIR, relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, content, "utf8");
}

function buildCategories(resources: Resource[]) {
  return [...new Set(resources.map((r) => r.category))]
    .sort((a, b) => a.localeCompare(b))
    .map((category) => ({
      name: category,
      count: resources.filter((r) => r.category === category).length,
    }));
}

async function loadMarkdownResources(updatedAt: string): Promise<Resource[]> {
  const perFileResults = await Promise.all(
    PIPELINE_CONFIG.inputFiles.map(async (fileConfig) => {
      console.log(`📖 Reading ${fileConfig.path} (${fileConfig.collection} - ${fileConfig.language})...`);
      try {
        const markdown = await readSourceFile(fileConfig.path);
        const resources = parseMarkdownResources({
          markdown,
          language: fileConfig.language,
          collection: fileConfig.collection,
          sourcePath: fileConfig.path,
          updatedAt,
        });
        console.log(`   → ${resources.length} resources parsed`);
        return resources;
      } catch (err) {
        console.error(`   ✗ Failed to read ${fileConfig.path}:`, err);
        return [] as Resource[];
      }
    }),
  );
  return perFileResults.flat();
}

async function loadGithubFavoritesResources(): Promise<{
  githubFavorites: GitHubFavoritesCollection;
  githubResources: Resource[];
}> {
  console.log(`\n📂 Loading independent GitHub favorites collection...`);
  try {
    const collectionPath = path.join(APP_DIR, PIPELINE_CONFIG.githubFavoritesFile);
    const githubFavorites = await loadGitHubFavoritesCollection(collectionPath);
    const githubResources = githubFavorites.records.map((favorite) =>
      githubFavoriteToResource(favorite, githubFavorites.migratedAt),
    );
    console.log(`   → ${githubResources.length} GitHub favorites loaded`);
    return { githubFavorites, githubResources };
  } catch (err) {
    console.error("❌ Failed to load GitHub favorites collection:", err);
    throw err;
  }
}

async function applyDifficultyOverlay(valid: Resource[]) {
  const difficultyOverlayPath = path.join(PIPELINE_CONFIG.sourceDir, "data/overlays/difficulty.json");
  const difficultyCount = { beginner: 0, intermediate: 0, advanced: 0, unrated: 0 };

  try {
    const overlayRaw = await fs.readFile(difficultyOverlayPath, "utf8");
    const overlayData = JSON.parse(overlayRaw);
    if (!overlayData?.resources) return difficultyCount;

    console.log(`\n🏷️ Applying difficulty overlay from ${difficultyOverlayPath}...`);
    for (const resource of valid) {
      const diff = overlayData.resources[resource.id] as Difficulty | undefined;
      if (diff === "beginner" || diff === "intermediate" || diff === "advanced") {
        resource.difficulty = diff;
        difficultyCount[diff]++;
      } else {
        if (diff) resource.difficulty = diff;
        difficultyCount.unrated++;
      }
    }
    console.log(
      `   ✓ Mapped difficulty: beginner=${difficultyCount.beginner}, intermediate=${difficultyCount.intermediate}, advanced=${difficultyCount.advanced}, unrated=${difficultyCount.unrated}`,
    );
    return difficultyCount;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`⚠️ Warning: Failed to load difficulty overlay (it might not exist yet):`, message);
    difficultyCount.unrated = valid.length;
    return difficultyCount;
  }
}

function validatePathReferences(pathObj: LearningPath, resourceIdsSet: Set<string>) {
  for (const step of pathObj.steps || []) {
    for (const rid of step.resourceIds || []) {
      if (!resourceIdsSet.has(rid)) {
        const errorMsg = `❌ Reference Integrity Error: Learning path '${pathObj.id}' references resource '${rid}' in step '${step.id}' but it does not exist in the compiled resources!`;
        console.error(errorMsg);
        throw new Error(errorMsg);
      }
    }
  }
}

async function compileLearningPaths(resourceIdsSet: Set<string>): Promise<LearningPath[]> {
  console.log(`\n🛣️ Compiling learning paths...`);
  const pathsDir = path.join(PIPELINE_CONFIG.sourceDir, "data/paths");

  try {
    const files = (await fs.readdir(pathsDir)).filter((file) => file.endsWith(".json"));
    const compiledPaths = await Promise.all(
      files.map(async (file) => {
        const content = await fs.readFile(path.join(pathsDir, file), "utf8");
        const pathObj = JSON.parse(content) as LearningPath;
        validatePathReferences(pathObj, resourceIdsSet);
        console.log(`   ✓ Path '${pathObj.id}' compiled successfully with ${pathObj.steps?.length || 0} steps.`);
        return pathObj;
      }),
    );
    return compiledPaths;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("❌ Failed compiling learning paths:", message);
    throw err;
  }
}

async function compileWeeklyPicks(
  resourceIdsSet: Set<string>,
  compiledPaths: LearningPath[],
): Promise<WeeklyPick> {
  console.log(`\n📅 Compiling weekly picks...`);
  const weeklyPickPath = path.join(PIPELINE_CONFIG.sourceDir, "data/picks/weekly.json");

  try {
    const content = await fs.readFile(weeklyPickPath, "utf8");
    const weeklyPickObj = JSON.parse(content) as WeeklyPick;
    for (const item of weeklyPickObj.items || []) {
      if (item.resourceId && !resourceIdsSet.has(item.resourceId)) {
        const errorMsg = `❌ Reference Integrity Error: Weekly pick references resource '${item.resourceId}' but it does not exist in the compiled resources!`;
        console.error(errorMsg);
        throw new Error(errorMsg);
      }
      if (item.pathId && !compiledPaths.some((p) => p.id === item.pathId)) {
        const errorMsg = `❌ Reference Integrity Error: Weekly pick references path '${item.pathId}' but it was not compiled!`;
        console.error(errorMsg);
        throw new Error(errorMsg);
      }
    }
    console.log(`   ✓ Weekly picks for '${weeklyPickObj.weekOf}' compiled successfully.`);
    return weeklyPickObj;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("❌ Failed compiling weekly picks:", message);
    throw err;
  }
}

async function main() {
  console.log("🔄 PostSoma DevLibrary — Content Pipeline");
  console.log("━".repeat(50));

  const updatedAt = new Date().toISOString();
  const markdownResources = await loadMarkdownResources(updatedAt);
  const { githubFavorites, githubResources } = await loadGithubFavoritesResources();
  const parsed = [...markdownResources, ...githubResources];
  const totalRead = parsed.length;

  console.log(`\n📊 Pipeline stages:`);
  console.log(`   Raw parsed:     ${totalRead}`);

  const filtered = filterTargetLanguages(parsed);
  console.log(`   After filter:   ${filtered.length}`);

  const beforeDedupe = filtered.length;
  const deduped = dedupeResources(filtered);
  console.log(
    `   After dedupe:   ${deduped.length} (removed ${beforeDedupe - deduped.length} duplicates)`,
  );

  const { valid, invalid } = validateResources(deduped);
  console.log(
    `   After validate: ${valid.length} valid, ${invalid.length} invalid`,
  );

  const difficultyCount = await applyDifficultyOverlay(valid);
  const resourceIdsSet = new Set(valid.map((r) => r.id));
  const compiledPaths = await compileLearningPaths(resourceIdsSet);
  const weeklyPickObj = await compileWeeklyPicks(resourceIdsSet, compiledPaths);

  const zh = valid.filter((r) => r.language === "zh");
  const en = valid.filter((r) => r.language === "en");
  const categories = buildCategories(valid);
  const topCategories = [...categories].sort((a, b) => b.count - a.count).slice(0, 10);
  const collectionsData = [...new Set(valid.map((r) => r.collection))].map((c) => ({
    id: c,
    label: c.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
    count: valid.filter((r) => r.collection === c).length,
  }));
  const toc = buildResourceToc(valid);

  const manifest = {
    generatedAt: updatedAt,
    sourceRepo: PIPELINE_CONFIG.sourceRepo,
    total: valid.length,
    valid: valid.length,
    invalid: invalid.length,
    duplicatesRemoved: beforeDedupe - deduped.length,
    languages: { zh: zh.length, en: en.length },
    collections: Object.fromEntries(collectionsData.map((c) => [c.id, c.count])),
    categories: Object.fromEntries(categories.map((c) => [c.name, c.count])),
    topCategories,
    difficulty: difficultyCount,
    paths: compiledPaths.length,
    weeklyPick: weeklyPickObj ? { weekOf: weeklyPickObj.weekOf } : null,
  };
  const llms = buildLlmsFiles(manifest, collectionsData);

  console.log(`\n💾 Writing output files...`);
  await Promise.all([
    writeJson(PIPELINE_CONFIG.outputFiles.all, valid),
    writeJson(PIPELINE_CONFIG.outputFiles.zh, zh),
    writeJson(PIPELINE_CONFIG.outputFiles.en, en),
    writeJson(PIPELINE_CONFIG.outputFiles.categories, categories),
    writeJson(PIPELINE_CONFIG.outputFiles.collections, collectionsData),
    writeJson(PIPELINE_CONFIG.outputFiles.toc, toc),
    writeJson(PIPELINE_CONFIG.outputFiles.paths, compiledPaths),
    writeJson(PIPELINE_CONFIG.outputFiles.weekly, weeklyPickObj),
    writeJson(PIPELINE_CONFIG.outputFiles.githubFavorites, githubFavorites),
    writeJson(PIPELINE_CONFIG.outputFiles.manifest, manifest),
    writeText("public/llms.txt", llms.summary),
    writeText("public/llms-full.txt", llms.full),
  ]);

  console.log(`   ✓ resources.json (${valid.length} total)`);
  console.log(`   ✓ resources.zh.json (${zh.length} Chinese)`);
  console.log(`   ✓ resources.en.json (${en.length} English)`);
  console.log(`   ✓ categories.json (${categories.length} categories)`);
  console.log(`   ✓ collections.json (${collectionsData.length} collections)`);
  console.log(`   ✓ toc.json (${Object.keys(toc).length} collections in TOC)`);
  console.log(`   ✓ paths.json (${compiledPaths.length} paths)`);
  console.log(`   ✓ weekly.json (weekly picks)`);
  console.log(`   ✓ github-favorites.json (${githubFavorites.records.length} favorites)`);
  console.log(`   ✓ manifest.json`);
  console.log(`   ✓ llms.txt and llms-full.txt (derived from manifest)`);

  console.log(`\n✅ Pipeline complete!`);
  console.log(`   Total resources: ${valid.length}`);
  console.log(`   Chinese: ${zh.length} | English: ${en.length}`);
  console.log(`   Invalid skipped: ${invalid.length}`);
  console.log(`\nTop categories:`);
  for (const cat of topCategories.slice(0, 5)) {
    console.log(`   ${cat.name}: ${cat.count}`);
  }
}

main().catch((error) => {
  console.error("Pipeline failed:", error);
  process.exit(1);
});
