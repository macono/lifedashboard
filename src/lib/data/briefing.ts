import type { SupabaseClient } from "@supabase/supabase-js";
import { MODULES, TABLES, type DashboardModule } from "@/lib/modules";
import { taskStatus } from "./cloud-repository";
import { formatRecordValue, type StoredRecord } from "./section-records";

export const BRIEFING_MODULES = MODULES.map(m => m.code === "LD-21" ? { ...m, tables: ["tasks", "calendar_events", "financial_snapshots"] } : m).sort((a, b) => Number(b.code === "LD-21") - Number(a.code === "LD-21"));
export const ZONE = "America/Chicago";
export type Period = "today" | "week" | "month" | "custom" | "all";
export interface DateRange { start: string; end: string }
export interface BriefingTable { table: string; count: number | null; scope: string; metrics?: { label: string; value: number }[]; items: { title: string; detail: string }[] }
export interface BriefingSnapshot { generatedAt: string; range: DateRange | null; tables: Record<string, BriefingTable> }
const DATE_FIELDS: Record<string, string> = {
  financial_transactions: "transaction_date", daily_journal: "entry_date", journal_summaries: "period_end",
  calendar_events: "starts_at", travel_entries: "visit_date", photo_journal: "taken_date",
  health_metrics: "measured_date", wellness_logs: "entry_date", ideas: "captured_date",
  daily_briefings: "briefing_date", automation_runs: "started_at", trades: "executed_at",
  contact_interactions: "interaction_date", email_intelligence: "received_at",
};
const TIMESTAMP_FIELDS = new Set(["starts_at", "started_at", "executed_at", "received_at"]);
const COUNT_ONLY = new Set(["task_sources", "dashboard_settings", "emergency_contacts", "vault_documents", "security_items"]);
const MAX_TEXT = 125;
const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
export function chicagoDate(now = new Date()) {
  const parts = Object.fromEntries(dateFormat.formatToParts(now).map(p => [p.type, p.value]));
  return [parts.year, parts.month, parts.day].join("-");
}
export function shiftDay(date: string, by: number) {
  const value = new Date(date + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + by);
  return value.toISOString().slice(0, 10);
}
export function validRange(range: DateRange) {
  const valid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d;
  return valid(range.start) && valid(range.end) && range.start <= range.end;
}
export function periodRange(period: Period, today: string, custom: DateRange): DateRange | null {
  if (period === "all") return null;
  if (period === "custom") return custom;
  return { start: shiftDay(today, period === "week" ? -6 : period === "month" ? -29 : 0), end: today };
}
// Resolve local midnight using the Central time offset at the desired instant, including DST.
export function centralMidnight(date: string) {
  const target = Date.parse(date + "T00:00:00Z");
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, timeZoneName: "longOffset" });
  let candidate = target;
  for (let i = 0; i < 3; i++) {
    const name = fmt.formatToParts(new Date(candidate)).find(p => p.type === "timeZoneName")?.value ?? "";
    const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name);
    if (!match) throw new Error("Central time offset unavailable");
    const minutes = (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "-" ? -1 : 1);
    candidate = target - minutes * 60000;
  }
  return new Date(candidate).toISOString();
}
export function dateFilter(table: string, range: DateRange | null) {
  const field = DATE_FIELDS[table];
  if (!range || !field) return null;
  const next = shiftDay(range.end, 1);
  return { field, start: TIMESTAMP_FIELDS.has(field) ? centralMidnight(range.start) : range.start,
    end: TIMESTAMP_FIELDS.has(field) ? centralMidnight(next) : next };
}
export function briefingFields(table: string): string[] {
  const spec = TABLES[table];
  if (!spec) throw new Error("Unknown table");
  if (COUNT_ONLY.has(table)) return ["id"];
  return [...new Set([spec.table === "dashboard_sections" ? "section_code" : "id", spec.title, ...spec.summary])];
}
function shorten(value: unknown) {
  const str = formatRecordValue(value).replace(/\s+/g, " ").trim();
  return str.length > MAX_TEXT ? str.slice(0, MAX_TEXT - 1) + "…" : str;
}
export function recordPreview(table: string, row: StoredRecord) {
  const spec = TABLES[table];
  return { title: shorten(row[spec.title]), detail: spec.summary.filter(k => row[k] !== null && row[k] !== undefined && row[k] !== "").map(k => `${k.replaceAll("_", " ")}: ${shorten(row[k])}`).join(" · ") };
}
export function scopeLabel(table: string, range: DateRange | null) {
  return DATE_FIELDS[table] ? (range ? "In selected dates" : "All saved dates") : "Saved inventory / history";
}
export function taskFocus(rows: StoredRecord[], today: string) {
  const open = rows.filter(row => taskStatus(typeof row.status === "string" ? row.status : null) !== "done");
  const due = (row: StoredRecord) => typeof row.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.due_date) ? row.due_date : null;
  const overdue = open.filter(row => due(row) && due(row)! < today);
  const dueToday = open.filter(row => due(row) === today);
  const priorities = [...open].sort((a,b) => (due(a) ?? "9999-99-99").localeCompare(due(b) ?? "9999-99-99") || Number(b.priority === "High") - Number(a.priority === "High"));
  return { metrics: [{ label: "Open", value: open.length }, { label: "Overdue", value: overdue.length }, { label: "Due today", value: dueToday.length }],
    items: priorities.slice(0,3).map(row => recordPreview("tasks",row)) };
}
export async function loadBriefing(client: SupabaseClient, owner: string, modules: DashboardModule[], range: DateRange | null, signal: AbortSignal): Promise<BriefingSnapshot> {
  if (!owner || (range && !validRange(range))) throw new Error("Invalid briefing request");
  const tables: Record<string, BriefingTable> = {};
  const names = [...new Set(modules.flatMap(module => module.tables))];
  let next = 0;
  async function worker() {
    while (next < names.length && !signal.aborted) {
      const table = names[next++];
      const spec = TABLES[table];
      const base = { table, scope: scopeLabel(table, range), count: null, items: [] } satisfies BriefingTable;
      try {
        let query = client.from(table).select(briefingFields(table).join(","), { count: "exact", head: COUNT_ONLY.has(table) });
        if (table !== "dashboard_sections") query = query.eq("owner_id", owner);
        const filter = dateFilter(table, range);
        if (filter) query = query.gte(filter.field, filter.start).lt(filter.field, filter.end);
        const result = await query.order(DATE_FIELDS[table] ?? spec.order, { ascending: table === "dashboard_sections", nullsFirst: false }).limit(3).abortSignal(signal);
        if (table === "tasks" && !result.error && result.count !== null && result.count <= 5000) {
          const rows: StoredRecord[] = [];
          for (let offset = 0; offset < result.count; offset += 500) {
            const page = await client.from("tasks").select(briefingFields("tasks").join(",")).eq("owner_id",owner).order("id").range(offset, offset + 499).abortSignal(signal);
            if (page.error || !page.data) throw new Error("Task focus unavailable");
            rows.push(...page.data as unknown as StoredRecord[]);
          }
          if (rows.length === result.count) {
            tables[table] = { ...base, count: result.count, ...taskFocus(rows, chicagoDate()) };
            continue;
          }
        }
        tables[table] = result.error || result.count === null ? base : {
          ...base, count: result.count, items: COUNT_ONLY.has(table) ? [] : (result.data ?? []).map(row => recordPreview(table, row as unknown as StoredRecord))
        };
      } catch { tables[table] = base; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, names.length) }, worker));
  if (signal.aborted) throw new Error("Briefing cancelled");
  return { generatedAt: new Date().toISOString(), range, tables };
}
export function sectionSummary(module: DashboardModule, snapshot: BriefingSnapshot) {
  return module.tables.map(table => {
    const result = snapshot.tables[table];
    return `${TABLES[table].label}: ${result?.count ?? "unavailable"}${result ? " (" + result.scope.toLowerCase() + ")" : ""}.`;
  }).join(" ");
}
export function savedBriefing(owner: string, snapshot: BriefingSnapshot, modules: DashboardModule[], key: string) {
  return {
    owner_id: owner,
    source_key: key,
    briefing_date: chicagoDate(new Date(snapshot.generatedAt)),
    generated_at: snapshot.generatedAt,
    status: "saved",
    summary_text: modules.map(m => `${m.name}: ${sectionSummary(m, snapshot)}`).join("\n"),
    sections: { range: snapshot.range, type: "record_based_slideshow", modules: modules.map(module => ({
      code: module.code, name: module.name, tables: module.tables.map(table => snapshot.tables[table])
    })) },
  };
}
