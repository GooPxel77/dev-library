"use client";

import { useState } from "react";
import Link from "next/link";
import Icon from "@/components/ui/Icon";
import { TYPE_LABELS } from "@/lib/utils/resource";
import type { Resource } from "@/lib/types/resource";
import {
  drawCuratedCards,
  formatIntentCategory,
  type CuratedResourceItem,
} from "@/lib/utils/curated-cards";

interface RandomCurationsProps {
  resources: CuratedResourceItem[];
}

export default function RandomCurations({ resources }: RandomCurationsProps) {
  // Identical initial selection on server and browser, with links in static HTML.
  const [cards, setCards] = useState(() => drawCuratedCards(resources, () => 0));
  const [rotate, setRotate] = useState(false);
  const shuffle = () => {
    setCards(drawCuratedCards(resources, Math.random));
    setRotate((prev) => !prev);
  };

  if (cards.length === 0) return null;

  return (
    <section className="border-t border-archive-border pt-10 pb-14">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h2 className="font-display text-2xl text-archive-text mb-2">从这里开始探索</h2>
          <p className="text-sm text-archive-subtle">读一本书、动手练习，或随便发现一点新东西。</p>
        </div>
        <button onClick={shuffle} className="btn-outline min-h-10 text-sm flex items-center gap-2">
          <Icon name="shuffle" size={15} className={`transition-transform duration-300 ${rotate ? "rotate-180" : ""}`} />
          换一批
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-0">
        {cards.map(({ meta, data: resource, curatorNote }) => (
          <article key={meta.key} className="border-t border-archive-border py-5 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-archive-accent">{meta.name}</h3>
              {resource && <span className="text-xs text-archive-subtle">{resource.language === "zh" ? "中文" : "EN"}</span>}
            </div>
            {resource ? (
              <>
                <Link prefetch={false} href={`/resource/${resource.id}`} className="font-display text-base leading-snug text-archive-text hover:text-archive-accent underline-offset-4 hover:underline break-words">
                  {resource.title}
                </Link>
                <p className="mt-2 text-xs text-archive-subtle leading-relaxed break-words">
                  {formatIntentCategory(resource)} · {TYPE_LABELS[resource.type as Resource["type"]] || resource.type}{resource.sourceDomain && ` · ${resource.sourceDomain}`}
                </p>
                {curatorNote && <p className="mt-3 text-xs text-archive-subtle leading-relaxed">{curatorNote}</p>}
              </>
            ) : <Link href={meta.exploreHref} className="text-sm text-archive-subtle hover:text-archive-accent">浏览相关资源 →</Link>}
          </article>
        ))}
      </div>
    </section>
  );
}
