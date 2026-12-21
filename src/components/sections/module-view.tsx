"use client";

import Link from "next/link";
import { useEffect, useState, useMemo } from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Database, ExternalLink, LoaderCircle, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCloudClient, useCloudOwner } from "@/lib/data/provider";
import { MODULES, RECORD_MODULES, TABLES, type TableSpec } from "@/lib/modules";
import { fieldLabel, formatRecordValue, hasValue, loadSectionRecords, recordMatches, safeExternalUrl, visibleValue, type SectionLoad, type StoredRecord } from "@/lib/data/section-records";
import { cn } from "@/lib/utils";

const DISPLAY_PAGE_SIZE = 25;
type LoadState = { kind: "loading" } | { kind: "ready"; value: SectionLoad } | { kind: "error" };

export function ModuleView({ slug }: { slug: string }) {
  const section = RECORD_MODULES.find(m => m.slug === slug)!;
  const [table, setTable] = useState(section.tables[0]);
  const [attempt, setAttempt] = useState(0);
  const spec = TABLES[table];
  const Icon = section.icon;

  return <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-10">
    <Link className="text-muted-foreground hover:text-primary mb-5 inline-flex items-center gap-2 text-sm" href="/sections"><ArrowLeft className="size-4"/> All sections</Link>
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="bg-primary/10 text-primary grid size-12 shrink-0 place-items-center rounded-xl"><Icon className="size-6"/></span>
        <div><h1 className="text-2xl font-semibold tracking-tight">{section.name}</h1><p className="text-muted-foreground mt-1 text-sm">{section.description}</p></div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"><Database className="size-4"/> Saved records · read only</span>
        <Button variant="outline" size="sm" onClick={() => setAttempt(x => x + 1)}><RefreshCw/> Refresh</Button>
      </div>
    </div>
    {section.tables.length > 1 && <div aria-label="Record categories" className="mb-5 flex flex-wrap gap-2 border-b pb-3">
      {section.tables.map(key => <Button key={key} aria-pressed={key === table} variant={table === key ? "default" : "outline"} size="sm" onClick={() => setTable(key)}>{TABLES[key].label}</Button>)}
    </div>}
    <RecordList key={`${slug}:${table}:${attempt}`} spec={spec} retry={() => setAttempt(x => x + 1)}/>
    {slug === "journal-summaries" && <Link className="text-primary mt-4 inline-block text-sm" href="/journal">Return to Daily Journal</Link>}
    {slug === "task-sources" && <Link className="text-primary mt-4 inline-block text-sm" href="/tasks">Return to Tasks</Link>}
    {slug === "capture-inbox" && <p className="text-muted-foreground mt-4 text-sm">The quick Capture button currently creates tasks and journal entries directly. Inbox classification and routing are not connected.</p>}
    {slug === "settings" && <p className="text-muted-foreground mt-4 text-sm">Setting values and editing are not available in this read-only view.</p>}
    {slug === "integrations" && <p className="text-muted-foreground mt-4 text-sm">Saved reference records are not confirmation of a live connection.</p>}
    {section.group === "Finances" && <p className="text-muted-foreground mt-4 text-sm">Values reflect their stored dates and verification status. They are not real-time account balances.</p>}
    {slug === "daily-briefing" && <Link className="text-primary mt-4 inline-block text-sm" href={MODULES.find(m => m.slug === "executive-overview")!.href}>Return to Executive Overview</Link>}
  </div>;
}

function RecordList({ spec, retry }: { spec: TableSpec; retry: () => void }) {
  const client = useCloudClient();
  const owner = useCloudOwner();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (!client || !owner) return;
    const controller = new AbortController();
    loadSectionRecords(client, owner, spec, controller.signal).then(
      value => { if (!controller.signal.aborted) setState({ kind: "ready", value }); },
      () => { if (!controller.signal.aborted) setState({ kind: "error" }); },
    );
    return () => controller.abort();
  }, [client, owner, spec]);

  const filtered = useMemo(() => state.kind === "ready" ? state.value.records.filter(r => recordMatches(r, spec, search)) : [], [state, spec, search]);
  if (!client || !owner) return <div className="bg-card rounded-xl border p-6 text-sm">Connect to Supabase and sign in to view your records. Demo mode does not display personal data.</div>;
  if (state.kind === "loading") return <div className="text-muted-foreground flex min-h-40 items-center justify-center gap-2 rounded-xl border text-sm" role="status"><LoaderCircle className="size-4 animate-spin"/> Loading {spec.label.toLowerCase()}…</div>;
  if (state.kind === "error") return <div className="bg-card rounded-xl border p-6" role="alert"><p className="text-sm font-medium">Couldn&apos;t load this section.</p><p className="text-muted-foreground mt-1 text-sm">Check your connection and try again. No records were changed.</p><Button className="mt-3" variant="outline" onClick={retry}>Try again</Button></div>;
  const total = state.value.records.length;
  const pageCount = Math.max(1, Math.ceil(filtered.length / DISPLAY_PAGE_SIZE));
  const shown = filtered.slice(page * DISPLAY_PAGE_SIZE, (page + 1) * DISPLAY_PAGE_SIZE);

  return <section aria-label={spec.label} className="space-y-4">
    <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
      <div><h2 className="text-sm font-semibold">{spec.label}</h2><p role="status" className="text-muted-foreground mt-0.5 text-xs">{total.toLocaleString()} saved {total === 1 ? "record" : "records"}{search && ` · ${filtered.length.toLocaleString()} matching`}</p></div>
      <div className="relative w-full sm:w-64"><Search className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4"/><Input aria-label="Search records" placeholder="Search records" className="pl-9" value={search} onChange={(e) => {setSearch(e.target.value); setPage(0);}}/></div>
    </div>
    {state.value.truncated && <p className="text-muted-foreground text-sm">Showing the first {total.toLocaleString()} saved records. Older records remain in Supabase.</p>}
    {shown.length === 0 ? <div className="bg-card text-muted-foreground rounded-xl border py-12 text-center text-sm">{total ? "No matching records." : "No records have been saved in this category yet."}</div> :
      <div className="bg-card divide-y overflow-hidden rounded-xl border">{shown.map((row, i) => <RecordCard key={String(row.id ?? row.section_code ?? i)} row={row} spec={spec}/>)}</div>}
    {pageCount > 1 && <div className="flex items-center justify-between gap-2">
      <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}><ChevronLeft/> Previous</Button>
      <span className="text-muted-foreground text-xs">Page {page + 1} of {pageCount}</span>
      <Button variant="outline" size="sm" disabled={page + 1 >= pageCount} onClick={() => setPage(p => p + 1)}>Next <ChevronRight/></Button>
    </div>}
  </section>;
}

function RecordCard({ row, spec }: { row: StoredRecord; spec: TableSpec }) {
  const title = visibleValue(row, spec.title, spec.table);
  const details = spec.fields.filter(field => field !== spec.title && hasValue(visibleValue(row, field, spec.table)));
  const summary = spec.summary.filter(field => hasValue(visibleValue(row, field, spec.table)));
  return <details className="group">
    <summary className="hover:bg-accent/50 flex cursor-pointer list-none items-start gap-3 px-4 py-4 marker:hidden [&::-webkit-details-marker]:hidden">
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold">{hasValue(title) ? formatRecordValue(title) : "Untitled record"}</p>
        {summary.length > 0 && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {summary.map(field => <span key={field} className="text-muted-foreground text-xs"><span className="font-medium">{fieldLabel(field)}:</span> {formatRecordValue(visibleValue(row, field, spec.table))}</span>)}
        </div>}
      </div>
      <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180"/>
    </summary>
    <div className="bg-muted/30 border-t px-4 py-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        {details.map(field => {
          const value = visibleValue(row, field, spec.table);
          const url = /_url$/.test(field) ? safeExternalUrl(value) : undefined;
          return <div key={field} className={cn("min-w-0", (typeof value === "string" && value.length > 150 || typeof value === "object") && "sm:col-span-2")}>
            <dt className="text-muted-foreground text-xs font-medium">{fieldLabel(field)}</dt>
            <dd className="mt-1 break-words whitespace-pre-wrap text-sm">{url ? <a className="text-primary inline-flex items-center gap-1 hover:underline" href={url} target="_blank" rel="noopener noreferrer">Open reference <ExternalLink className="size-3"/></a> : formatRecordValue(value)}</dd>
          </div>;
        })}
      </dl>
      {!details.length && <p className="text-muted-foreground text-sm">No additional details were stored.</p>}
    </div>
  </details>;
}
