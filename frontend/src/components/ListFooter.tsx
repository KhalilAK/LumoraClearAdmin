import { useEffect, useRef } from "react";
import type { InfiniteList } from "../utils/useInfiniteList";

// The end of a growing list. Scrolling near it loads the next batch.
export function ListFooter({ list }: { list: InfiniteList<unknown> }) {
  const ref = useRef<HTMLDivElement>(null);
  const loadMore = useRef(list.loadMore);
  loadMore.current = list.loadMore;
  const count = list.rows?.length ?? 0;
  const ready = list.hasMore && !list.loading && !list.error;

  // Re-armed after every batch, in case the footer is still in view.
  useEffect(() => {
    if (!ready || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore.current();
      },
      { rootMargin: "400px" }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ready, count]);

  if (count === 0) return null;

  return (
    <div className="list-footer" ref={ref}>
      {list.error ? (
        <>
          <span>Couldn't load more: {list.error}</span>
          <button className="btn-secondary" onClick={list.hasMore ? list.loadMore : list.refresh}>
            Try again
          </button>
        </>
      ) : list.hasMore ? (
        <span>
          {count.toLocaleString()}
          {list.total !== undefined && ` of ${list.total.toLocaleString()}`} shown. Loading more as you scroll.
        </span>
      ) : (
        <span>{count === 1 ? "1 result" : `All ${count.toLocaleString()} shown`}</span>
      )}
    </div>
  );
}
