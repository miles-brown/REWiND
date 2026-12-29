"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Filter, Search, X } from "lucide-react";
import type { EventRecord } from "@/lib/rewind";
import { EventCard } from "./EventCard";

export interface EventExplorerServerPagination {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  initialQuery?: string;
  initialType?: string;
  initialStatus?: string;
  initialSort?: "asc" | "desc";
  availableTypes?: string[];
}

export function EventExplorer({
  initialEvents = [],
  year,
  serverPagination,
}: {
  initialEvents?: EventRecord[];
  year?: string;
  serverPagination?: EventExplorerServerPagination;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [query, setQuery] = useState(serverPagination?.initialQuery ?? "");
  const [type, setType] = useState(serverPagination?.initialType ?? "All");
  const [status, setStatus] = useState(serverPagination?.initialStatus ?? "all");
  const [sort, setSort] = useState<"asc" | "desc">(
    serverPagination?.initialSort ?? (serverPagination ? "desc" : "asc")
  );

  const serverSyncKey = serverPagination
    ? `${serverPagination.initialQuery ?? ""}\0${serverPagination.initialType ?? "All"}\0${serverPagination.initialStatus ?? "all"}\0${serverPagination.initialSort ?? "desc"}`
    : null;
  const [prevServerSyncKey, setPrevServerSyncKey] = useState<string | null>(serverSyncKey);
  if (serverPagination && serverSyncKey !== prevServerSyncKey) {
    setPrevServerSyncKey(serverSyncKey);
    setQuery(serverPagination.initialQuery ?? "");
    setType(serverPagination.initialType ?? "All");
    setStatus(serverPagination.initialStatus ?? "all");
    setSort(serverPagination.initialSort ?? "desc");
  }

  const navigateServerEvents = useCallback(
    (overrides: {
      q?: string;
      type?: string;
      status?: string;
      sort?: "asc" | "desc";
      page?: number;
    }) => {
      if (!serverPagination) return;
      const nextQuery = (overrides.q !== undefined ? overrides.q : query).trim();
      const nextType = overrides.type !== undefined ? overrides.type : type;
      const nextStatus = overrides.status !== undefined ? overrides.status : status;
      const nextSort = overrides.sort !== undefined ? overrides.sort : sort;
      const nextPage = overrides.page !== undefined ? overrides.page : 1;

      const params = new URLSearchParams();
      if (nextQuery) params.set("q", nextQuery);
      if (nextType && nextType !== "All") params.set("type", nextType);
      if (nextStatus && nextStatus !== "all") params.set("status", nextStatus);
      if (nextSort !== "desc") params.set("sort", nextSort);
      if (year && /^\d{4}$/.test(year)) params.set("year", year);
      if (nextPage > 1) params.set("page", String(nextPage));

      const qs = params.toString();
      startTransition(() => {
        router.push(qs ? `/events?${qs}` : "/events");
      });
    },
    [serverPagination, query, type, status, sort, year, router]
  );

  const handleQueryChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
  }, []);

  const handleQueryKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && serverPagination) {
        e.preventDefault();
        navigateServerEvents({ q: query, page: 1 });
      }
    },
    [serverPagination, navigateServerEvents, query]
  );

  const handleClearQuery = useCallback(() => {
    setQuery("");
    if (serverPagination) {
      navigateServerEvents({ q: "", page: 1 });
    }
  }, [serverPagination, navigateServerEvents]);

  const handleTypeChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const nextType = e.target.value;
      setType(nextType);
      if (serverPagination) {
        navigateServerEvents({ type: nextType, page: 1 });
      }
    },
    [serverPagination, navigateServerEvents]
  );

  const handleStatusChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const nextStatus = e.target.value;
      setStatus(nextStatus);
      if (serverPagination) {
        navigateServerEvents({ status: nextStatus, page: 1 });
      }
    },
    [serverPagination, navigateServerEvents]
  );

  const handleSortChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const nextSort = e.target.value as "asc" | "desc";
      setSort(nextSort);
      if (serverPagination) {
        navigateServerEvents({ sort: nextSort, page: 1 });
      }
    },
    [serverPagination, navigateServerEvents]
  );

  const types = useMemo(() => {
    const set = new Set<string>(serverPagination?.availableTypes ?? []);
    if (type && type !== "All") {
      set.add(type);
    }
    initialEvents.forEach((e) => {
      const tags = e.eventTypes?.length ? e.eventTypes : (e.categories ?? []);
      tags.forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [initialEvents, serverPagination?.availableTypes, type]);

  const result = useMemo(() => {
    if (serverPagination) {
      return initialEvents;
    }
    return initialEvents
      .filter((e) => {
        if (year && !e.startDate.startsWith(year)) return false;
        if (status !== "all" && e.verificationStatus !== status) return false;
        const allTypes = e.eventTypes?.length ? e.eventTypes : (e.categories ?? []);
        if (type !== "All") {
          if (!allTypes.includes(type)) return false;
        }
        if (query.trim()) {
          const target = `${e.eventName} ${e.city} ${e.country} ${allTypes.join(" ")}`.toLowerCase();
          if (!target.includes(query.trim().toLowerCase())) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sort === "asc"
          ? a.startDate.localeCompare(b.startDate)
          : b.startDate.localeCompare(a.startDate)
      );
  }, [initialEvents, serverPagination, year, status, type, query, sort]);

  const totalMatchingCount = serverPagination ? serverPagination.totalCount : result.length;
  const currentPage = serverPagination?.page ?? 1;
  const totalPages = Math.max(1, serverPagination?.totalPages ?? 1);
  const isPageOutOfRange = Boolean(serverPagination && totalMatchingCount > 0 && currentPage > totalPages);
  const rangeStart =
    serverPagination && totalMatchingCount > 0 && !isPageOutOfRange && result.length > 0
      ? (currentPage - 1) * serverPagination.pageSize + 1
      : 0;
  const rangeEnd =
    serverPagination && totalMatchingCount > 0 && !isPageOutOfRange && result.length > 0
      ? Math.min(totalMatchingCount, rangeStart + result.length - 1)
      : 0;
  const committedQuery = serverPagination?.initialQuery ?? query;

  return (
    <div className="event-explorer" aria-busy={isPending}>
      <div className="filter-bar">
        <label className="query-box">
          <Search />
          <span className="sr-only">Search events</span>
          <input
            value={query}
            onChange={handleQueryChange}
            onKeyDown={handleQueryKeyDown}
            placeholder="Search title, place or type"
            aria-label="Search events by title, place or type"
          />
          {query && (
            <button type="button" onClick={handleClearQuery} aria-label="Clear search">
              <X />
            </button>
          )}
          {serverPagination && query.trim() !== (serverPagination.initialQuery ?? "") && (
            <button
              type="button"
              onClick={() => navigateServerEvents({ q: query, page: 1 })}
              aria-label="Go: run event search"
              className="px-2 py-0.5 text-xs font-medium rounded border border-slate-600/60 text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              Go
            </button>
          )}
        </label>
        <label>
          <Filter />
          <span className="sr-only">Event type</span>
          <select value={type} onChange={handleTypeChange} aria-label="Filter by event type">
            <option>All</option>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Evidence status</span>
          <select value={status} onChange={handleStatusChange} aria-label="Filter by evidence verification status">
            <option value="all">All evidence</option>
            <option value="verified">Verified</option>
            <option value="provisional">Provisional</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Sort order</span>
          <select value={sort} onChange={handleSortChange} aria-label="Sort events chronologically">
            <option value="asc">Oldest first</option>
            <option value="desc">Newest first</option>
          </select>
        </label>
      </div>

      <div className="result-line" role="status" aria-live="polite" aria-atomic="true">
        <b>{totalMatchingCount}</b> matching documented records{" "}
        {year && (
          <>
            in <b>{year}</b>{" "}
          </>
        )}
        {serverPagination && totalMatchingCount > 0 && (
          <span className="text-slate-400">
            {isPageOutOfRange
              ? `(page ${currentPage} exceeds ${totalPages} available pages)`
              : `(showing ${rangeStart}–${rangeEnd}, page ${currentPage} of ${totalPages})`}
          </span>
        )}
      </div>

      {result.length ? (
        <>
          <div className="event-grid">
            {result.map((e) => (
              <EventCard event={e} key={e.id} />
            ))}
          </div>

          {serverPagination && totalPages > 1 && (
            <nav
              aria-label="Events pagination"
              className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-6"
            >
              <button
                type="button"
                disabled={currentPage <= 1 || isPending}
                onClick={() => navigateServerEvents({ q: committedQuery, page: currentPage - 1 })}
                aria-label={`Go to previous page, page ${Math.max(1, currentPage - 1)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                <ChevronLeft size={16} aria-hidden="true" />
                Previous
              </button>

              <span className="text-sm text-slate-300" aria-current="page">
                Page <b>{currentPage}</b> of <b>{totalPages}</b>
              </span>

              <button
                type="button"
                disabled={currentPage >= totalPages || isPending}
                onClick={() => navigateServerEvents({ q: committedQuery, page: currentPage + 1 })}
                aria-label={`Go to next page, page ${Math.min(totalPages, currentPage + 1)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                Next
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      ) : isPageOutOfRange && serverPagination ? (
        <div className="zero-state" style={{ padding: "3rem 1.5rem", textAlign: "center", border: "1px dashed var(--border-subtle, #333)", borderRadius: "8px" }}>
          <Search size={32} style={{ margin: "0 auto 1rem", opacity: 0.5 }} />
          <h2>Page {currentPage} is out of range</h2>
          <p style={{ color: "var(--text-muted, #888)", maxWidth: "480px", margin: "0.5rem auto 1rem" }}>
            There are {totalMatchingCount} matching records across {totalPages} {totalPages === 1 ? "page" : "pages"}.
          </p>
          <nav aria-label="Events pagination" className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateServerEvents({ q: committedQuery, page: 1 })}
              className="rounded-lg border border-slate-700/80 bg-slate-900/70 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              Return to page 1
            </button>
            <button
              type="button"
              onClick={() => navigateServerEvents({ q: committedQuery, page: totalPages })}
              className="rounded-lg border border-slate-700/80 bg-slate-900/70 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              Go to last page ({totalPages})
            </button>
          </nav>
        </div>
      ) : (
        <div className="zero-state" style={{ padding: "3rem 1.5rem", textAlign: "center", border: "1px dashed var(--border-subtle, #333)", borderRadius: "8px" }}>
          <Search size={32} style={{ margin: "0 auto 1rem", opacity: 0.5 }} />
          <h2>No events found in evidence register</h2>
          <p style={{ color: "var(--text-muted, #888)", maxWidth: "480px", margin: "0.5rem auto 0" }}>
            {totalMatchingCount === 0 && !query && type === "All" && status === "all"
              ? "The evidentiary register currently contains no records matching this scope. Verified historical records will appear here as they are published."
              : "Try clearing one or more active filters or broadening your search query to widen results."}
          </p>
        </div>
      )}
    </div>
  );
}
