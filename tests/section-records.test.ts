import { describe, expect, it, vi } from "vitest";
import { MODULES, MODULE_GROUPS, RECORD_MODULES, TABLES } from "@/lib/modules";
import { collectPages, formatRecordValue, recordMatches, safeExternalUrl, sectionSelect, visibleValue } from "@/lib/data/section-records";

describe("dashboard section registry", () => {
  it("provides a unique route for each of the 24 registered sections", () => {
    expect(MODULES).toHaveLength(24);
    expect(new Set(MODULES.map(m => m.href)).size).toBe(24);
    expect(new Set(MODULES.map(m => m.code)).size).toBe(24);
    expect(RECORD_MODULES).toHaveLength(23);
    expect(new Set(RECORD_MODULES.map(m => m.slug)).size).toBe(23);
    for (const m of MODULES) {
      expect(MODULE_GROUPS).toContain(m.group);
      for (const table of m.tables) {
        const spec = TABLES[table];
        expect(spec).toBeDefined();
        expect(spec.fields).toContain(spec.title);
        expect(spec.summary.every(f => spec.fields.includes(f))).toBe(true);
        expect(sectionSelect(spec)).not.toMatch(/(^|,)(owner_id|metadata|source_key)(,|$)/);
      }
    }
  });
  it("rejects runtime/unregistered table specifications", () => {
    expect(() => sectionSelect({ ...TABLES.ideas, table: "auth.users" })).toThrow();
    expect(() => sectionSelect({ ...TABLES.ideas, fields: ["metadata"] })).toThrow();
  });
});
describe("stored-record browsing", () => {
  it("fetches all batches within the cap", async () => {
    const data = Array.from({ length: 1241 }, (_, id) => ({ id }));
    const fetch = vi.fn(async (offset: number, size: number) => data.slice(offset, offset+size));
    const result = await collectPages(fetch);
    expect(result.records).toHaveLength(1241);
    expect(result.truncated).toBe(false);
    expect(fetch.mock.calls).toEqual([[0,500],[500,500],[1000,500]]);
  });
  it("reports truncation only if another record exists", async () => {
    const data = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const fetch = async (offset: number, size: number) => data.slice(offset, offset+size);
    expect(await collectPages(fetch, 2)).toEqual({ records: data.slice(0,2), truncated: true });
    expect(await collectPages(fetch, 3)).toEqual({ records: data, truncated: false });
  });
  it("searches visible values without searching private metadata", () => {
    const row = { title: "A fictional idea", metadata: "private hidden data", status: "Pending" };
    expect(recordMatches(row, TABLES.ideas, "Fictional")).toBe(true);
    expect(recordMatches(row, TABLES.ideas, "pending")).toBe(true);
    expect(recordMatches(row, TABLES.ideas, "private hidden")).toBe(false);
  });
  it("redacts nested credentials, omits arbitrary settings, and rejects unsafe URL protocols", () => {
    expect(visibleValue({ parameters: { api_key: "sensitive", size: 100 } }, "parameters", "trading_strategies")).toEqual({ api_key: "[hidden]", size: 100 });
    expect(sectionSelect(TABLES.dashboard_settings)).not.toContain("setting_value");
    expect(visibleValue({ setting_key: "api_key", setting_value: "sensitive" }, "setting_value", "dashboard_settings")).toBe("[hidden]");
    expect(safeExternalUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeExternalUrl("https://example.com/file")).toBe("https://example.com/file");
    expect(safeExternalUrl("https://user:password@example.com")).toBeUndefined();
    expect(formatRecordValue(false)).toBe("No");
    expect(formatRecordValue(0)).toBe("0");
  });
});
