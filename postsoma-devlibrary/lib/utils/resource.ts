import type { Resource } from "@/lib/types/resource";

export const TYPE_LABELS: Record<Resource["type"], string> = {
  book: "书籍", course: "课程", tutorial: "教程", documentation: "文档",
  interactive: "互动练习", article: "文章", app: "应用", library: "代码库",
  framework: "框架", cli: "命令行工具", collection: "资源合集", extension: "扩展", unknown: "其他资源",
};

export function getResourceDomain(url?: string): string {
  if (!url) return "";
  try {
    const cleanUrl = url.trim();
    if (!cleanUrl || cleanUrl.startsWith("/") || !cleanUrl.includes("://")) {
      return "";
    }
    const parsed = new URL(cleanUrl);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
