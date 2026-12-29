import Link from "next/link";
import { ArrowRight, MessageSquareQuote, Quote, ShieldAlert } from "lucide-react";
import { getQuotesWithStatus, getSpeechEventsWithStatus } from "@/lib/rewind";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quotes — REWIND Evidence Atlas",
  description: "Attributable speeches, statements, and transcripts linked to documented events.",
};

export default async function QuotesPage() {
  const [quotesResult, speechEventsResult] = await Promise.all([
    getQuotesWithStatus(),
    getSpeechEventsWithStatus(),
  ]);

  const quotes = quotesResult.data;
  const quotesError = quotesResult.error;
  const speechEventsError = speechEventsResult.error;
  const bothFailed = Boolean(quotesError && speechEventsError);
  const speechEvents = speechEventsResult.data;

  return (
    <div className="page-shell">
      <header className="page-hero">
        <span className="eyebrow">VERBATIM STATEMENTS</span>
        <h1>Quotes</h1>
        <p>
          Attributable speeches, statements, and transcripts linked to documented historical events.
        </p>
      </header>

      <div className="quote-notice">
        <Quote />
        <div>
          <b>Quotation integrity gate</b>
          <p>
            These records contain attributable audiovisual or transcript evidence. Exact quotation entities
            will appear only after speaker, wording, language and timestamp review.
          </p>
        </div>
      </div>

      {bothFailed ? (
        <div
          className="zero-state"
          role="alert"
          style={{
            padding: "4rem 2rem",
            textAlign: "center",
            border: "1px dashed var(--border-subtle, #333)",
            borderRadius: "8px",
            margin: "2rem auto",
            maxWidth: "600px",
          }}
        >
          <ShieldAlert size={36} style={{ margin: "0 auto 1rem", opacity: 0.6, color: "var(--accent-warning, #eab308)" }} />
          <h2>Speech Register Unavailable</h2>
          <p style={{ color: "var(--text-muted, #888)", marginTop: "0.5rem" }}>
            The speech and quotation database is currently unreachable. Please verify database connectivity or try again later.
          </p>
        </div>
      ) : quotes.length === 0 && speechEvents.length === 0 && !quotesError && !speechEventsError ? (
        <div
          className="zero-state"
          style={{
            padding: "4rem 2rem",
            textAlign: "center",
            border: "1px dashed var(--border-subtle, #333)",
            borderRadius: "8px",
            margin: "2rem auto",
            maxWidth: "600px",
          }}
        >
          <MessageSquareQuote size={36} style={{ margin: "0 auto 1rem", opacity: 0.5 }} />
          <h2>No speech records registered yet</h2>
          <p style={{ color: "var(--text-muted, #888)", marginTop: "0.5rem" }}>
            The canonical Supabase database is connected. Verbatim quotes and timestamped audio records
            will appear here as research records are added in Milestone B.
          </p>
        </div>
      ) : (
        <div className="quote-event-list">
          {(quotesError || speechEventsError) && (
            <div role="alert" style={{ padding: "0.85rem 1rem", marginBottom: "1rem", borderRadius: "8px", border: "1px solid rgba(234, 179, 8, 0.35)", background: "rgba(234, 179, 8, 0.08)", color: "#fef08a", fontSize: "0.85rem" }}>
              {quotesError ? "Verbatim quotations are temporarily unavailable. " : ""}
              {speechEventsError ? "Speech events are temporarily unavailable." : ""}
            </div>
          )}
          {quotes.length > 0 && (
            <section aria-label="Verbatim Quotations" style={{ marginBottom: speechEvents.length > 0 ? "2rem" : "0" }}>
              <h2 style={{ fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted, #94a3b8)", marginBottom: "1rem" }}>
                Verbatim Quotations
              </h2>
              {quotes.map((q) => (
                <article key={q.id} className="quote-item-card" style={{ padding: "1.5rem", border: "1px solid var(--border-subtle, #333)", borderRadius: "8px", marginBottom: "1rem" }}>
                  <blockquote style={{ fontSize: "1.1rem", fontStyle: "italic", margin: "0 0 0.75rem" }}>“{q.quote}”</blockquote>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.85rem", color: "var(--text-muted, #888)" }}>
                    <span>
                      <b>{q.speakerName || "Documented Speaker"}</b>
                      {q.language ? ` · ${q.language.toUpperCase()}` : ""}
                    </span>
                    {q.eventSlug && <Link href={`/event/${q.eventSlug}`}>View Event <ArrowRight size={12} /></Link>}
                  </div>
                </article>
              ))}
            </section>
          )}
          {speechEvents.length > 0 && (
            <section aria-label="Speech and Address Events">
              <h2 style={{ fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted, #94a3b8)", marginBottom: "1rem" }}>
                Speech & Address Events
              </h2>
              {speechEvents.map((e) => (
                <Link href={`/event/${e.slug}`} key={e.id}>
                  <time>{e.startDate}</time>
                  <div>
                    <b>{e.eventName}</b>
                    <small>
                      {e.city} · {(e.eventTypes?.length ? e.eventTypes : (e.categories ?? [])).join(", ")}
                    </small>
                  </div>
                  <ArrowRight />
                </Link>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
