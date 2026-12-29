import type { Metadata } from "next";
import { EventExplorer } from "@/components/rewind/EventExplorer";
import {
  getAtlasStatistics,
  getDistinctEventTypes,
  getEvents,
  type AtlasStatistics,
} from "@/lib/rewind";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Events — REWIND Evidence Atlas",
  description: "Chronological registry of documented historical appearances, bilateral summits, and official actions.",
};

interface EventsPageSearchParams {
  page?: string;
  q?: string;
  type?: string;
  status?: string;
  sort?: string;
  year?: string;
}

const EVENTS_PAGE_SIZE = 48;

export default async function EventsPage({
  searchParams,
}: {
  searchParams?: Promise<EventsPageSearchParams>;
}) {
  const rawParams = (await searchParams) ?? {};

  const rawPage = (rawParams.page || "").trim();
  const parsedPage = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const page = Number.isSafeInteger(parsedPage) && parsedPage >= 1 ? Math.min(10000, parsedPage) : 1;

  const rawQuery = (rawParams.q || "").trim().slice(0, 200);
  const rawType = (rawParams.type || "").trim();
  const type = rawType && rawType !== "All" && /^[a-zA-Z0-9 _-]+$/.test(rawType) ? rawType : "All";

  const rawStatus = (rawParams.status || "").trim().toLowerCase();
  const status = rawStatus === "verified" || rawStatus === "provisional" ? rawStatus : "all";

  const rawSort = (rawParams.sort || "").trim().toLowerCase();
  const sort: "asc" | "desc" = rawSort === "asc" ? "asc" : "desc";

  const rawYear = (rawParams.year || "").trim();
  const year = /^\d{4}$/.test(rawYear) ? rawYear : undefined;

  const [stats, eventsResult] = await Promise.all([
    getAtlasStatistics().catch((err) => {
      console.warn("Atlas statistics unavailable:", err);
      return {
        eventCount: 0,
        verifiedCount: 0,
        provisionalCount: 0,
        disputedCount: 0,
        personCount: 0,
        placeCount: 0,
        sourceCount: 0,
        yearsCovered: 0,
      } satisfies AtlasStatistics;
    }),
    getEvents({
      page,
      limit: EVENTS_PAGE_SIZE,
      search: rawQuery || undefined,
      category: type !== "All" ? type : undefined,
      verification: status !== "all" ? status : undefined,
      year,
      sortOrder: sort,
    }),
  ]);

  if (eventsResult.error) {
    console.error("Events register load error:", eventsResult.error);
  }

  const availableTypes = getDistinctEventTypes();

  return (
    <div className="page-shell">
      <header className="page-hero">
        <span className="eyebrow">CHRONOLOGY</span>
        <h1>Events</h1>
        <p>
          Search {stats.eventCount} dated records. {stats.verifiedCount} meet the verified primary evidence threshold.
        </p>
      </header>
      {eventsResult.error ? (
        <div
          className="error-state my-8 mx-auto max-w-xl rounded-xl border border-dashed border-red-500/30 bg-red-950/20 p-12 text-center"
          role="alert"
        >
          <h2 className="text-lg font-bold text-slate-100">Events register temporarily unavailable</h2>
          <p className="mt-2 text-sm text-slate-300">
            We are unable to load the events register right now. Please try again later.
          </p>
        </div>
      ) : (
        <EventExplorer
          initialEvents={eventsResult.data}
          year={year}
          serverPagination={{
            page: eventsResult.page,
            pageSize: eventsResult.pageSize,
            totalCount: eventsResult.count,
            totalPages: eventsResult.totalPages,
            initialQuery: rawQuery,
            initialType: type,
            initialStatus: status,
            initialSort: sort,
            availableTypes,
          }}
        />
      )}
    </div>
  );
}
