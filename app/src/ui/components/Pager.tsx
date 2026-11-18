import { useEffect, useState } from "react";

/** Splits a list into pages of `size` items; the page resets when the list shrinks below it. */
export function usePaged<T>(items: readonly T[], size = 10) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (page > pages - 1) setPage(pages - 1);
  }, [page, pages]);
  const current = Math.min(page, pages - 1);
  return {
    page: current,
    pages,
    setPage,
    visible: items.slice(current * size, current * size + size),
    first: items.length === 0 ? 0 : current * size + 1,
    last: Math.min(items.length, current * size + size),
    total: items.length,
  };
}

export interface PagerLabels {
  previous: string;
  next: string;
  /** e.g. "Showing 1–10 of 32" */
  range: (first: number, last: number, total: number) => string;
  page: (n: number) => string;
  nav: string;
}

/** Previous / numbered pages / next. Renders nothing for a single page. */
export function Pager({ page, pages, setPage, first, last, total, labels }: ReturnType<typeof usePaged> & { labels: PagerLabels }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label={labels.nav}>
      <span className="small muted" aria-live="polite">{labels.range(first, last, total)}</span>
      <div className="pager-buttons">
        <button type="button" className="btn btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>
          {labels.previous}
        </button>
        {Array.from({ length: pages }, (_, i) => (
          <button
            type="button"
            key={i}
            className={`btn btn-ghost pager-num${i === page ? " is-current" : ""}`}
            aria-current={i === page ? "page" : undefined}
            aria-label={labels.page(i + 1)}
            onClick={() => setPage(i)}
          >
            {i + 1}
          </button>
        ))}
        <button type="button" className="btn btn-ghost" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>
          {labels.next}
        </button>
      </div>
    </nav>
  );
}
