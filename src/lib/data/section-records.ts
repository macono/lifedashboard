import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLES, type TableSpec } from "@/lib/modules";

export type StoredRecord = Record<string, unknown>;
export const RECORD_LIMIT = 5000;
const PAGE_SIZE = 500;

export function fieldLabel(field: string) {
  return field.replaceAll("_", " ").replace(/^[a-z]/, (x) => x.toUpperCase());
}
export function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0);
}
function sensitiveKey(key: string) {
  return /password|passphrase|secret|credential|(?:access|refresh|auth|api)[_-]?token|api[_-]?key|service[_-]?role|private[_-]?key|authenticator/i.test(key);
}
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, sensitiveKey(key) ? "[hidden]" : redact(v)]));
  return value;
}
export function visibleValue(record: StoredRecord, field: string, table: string): unknown {
  if (table === "dashboard_settings" && field === "setting_value") {
    if (sensitiveKey(String(record.setting_key ?? ""))) return "[hidden]";
    // Treat arbitrary settings as sensitive until a reviewed settings editor exists.
    return "[stored; not displayed]";
  }
  return redact(record[field]);
}
export function formatRecordValue(value: unknown): string {
  if (!hasValue(value)) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString(undefined, { maximumFractionDigits: 12 });
  if (typeof value === "string") {
    if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value)) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date.toLocaleString();
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(formatRecordValue).join("\n");
  return JSON.stringify(value, null, 2);
}
export function safeExternalUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : undefined;
  } catch { return undefined; }
}
export function recordMatches(row: StoredRecord, spec: TableSpec, search: string) {
  const query = search.trim().toLocaleLowerCase();
  return !query || spec.fields.some(field => formatRecordValue(visibleValue(row, field, spec.table)).toLocaleLowerCase().includes(query));
}

export function sectionSelect(spec: TableSpec) {
  // Only code-owned table/column allowlists are used; never let URL/search input become a table or column.
  if (TABLES[spec.table] !== spec) throw new Error("Unknown dashboard table");
  const identity = spec.table === "dashboard_sections" ? "section_code" : "id";
  return [...new Set([identity, ...spec.fields])].join(",");
}

export interface SectionLoad { records: StoredRecord[]; truncated: boolean }
export async function collectPages(fetchPage: (offset: number, size: number) => Promise<StoredRecord[]>, limit = RECORD_LIMIT): Promise<SectionLoad> {
  const records: StoredRecord[] = [];
  while (records.length < limit) {
    const size = Math.min(PAGE_SIZE, limit - records.length);
    const page = await fetchPage(records.length, size);
    records.push(...page);
    if (page.length < size) return { records, truncated: false };
  }
  const more = await fetchPage(records.length, 1);
  return { records, truncated: more.length > 0 };
}
export async function loadSectionRecords(client: SupabaseClient, owner: string, spec: TableSpec, signal: AbortSignal): Promise<SectionLoad> {
  const selection = sectionSelect(spec);
  if (!owner) throw new Error("A signed-in owner is required");
  return collectPages(async (offset, size) => {
    let query = client.from(spec.table).select(selection);
    if (spec.table !== "dashboard_sections") query = query.eq("owner_id", owner);
    const { data, error } = await query.order(spec.order, { ascending: spec.table === "dashboard_sections" }).range(offset, offset + size - 1).abortSignal(signal);
    if (error || !data) throw new Error("Could not read records");
    return data as unknown as StoredRecord[];
  });
}
