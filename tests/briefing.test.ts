import { describe, it, expect } from "vitest";
import { BRIEFING_MODULES, chicagoDate, centralMidnight, periodRange, validRange, dateFilter, briefingFields, taskFocus, savedBriefing, type BriefingSnapshot } from "@/lib/data/briefing";

describe("briefing", () => {
  it("starts with executive overview and includes each of 24 sections once", () => {
    expect(BRIEFING_MODULES[0].code).toBe("LD-21");
    expect(new Set(BRIEFING_MODULES.map(m=>m.code)).size).toBe(24);
    expect(BRIEFING_MODULES[0].tables).toContain("tasks");
  });
  it("uses Chicago date at UTC rollover and DST-sensitive boundaries", () => {
    expect(chicagoDate(new Date("2026-12-21T01:00:00Z"))).toBe("2026-12-20");
    expect(centralMidnight("2026-12-20")).toBe("2026-12-20T06:00:00.000Z");
    expect(centralMidnight("2026-07-20")).toBe("2026-07-20T05:00:00.000Z");
    expect(dateFilter("calendar_events",{start:"2026-03-08",end:"2026-03-08"})).toEqual({field:"starts_at",start:"2026-03-08T06:00:00.000Z",end:"2026-03-09T05:00:00.000Z"});
  });
  it("includes dates, rejects invalid ranges and does not filter ongoing inventories", () => {
    const custom={start:"2026-01-01",end:"2026-01-03"};
    expect(periodRange("week","2026-12-20",custom)).toEqual({start:"2026-12-14",end:"2026-12-20"});
    expect(periodRange("month","2026-12-20",custom)).toEqual({start:"2026-11-21",end:"2026-12-20"});
    expect(validRange({start:"2026-02-30",end:"2026-03-01"})).toBe(false);
    expect(validRange({start:"2026-03-02",end:"2026-03-01"})).toBe(false);
    expect(dateFilter("daily_journal",custom)).toEqual({field:"entry_date",start:"2026-01-01",end:"2026-01-04"});
    expect(dateFilter("tasks",custom)).toBeNull();
  });
  it("does not fetch secrets, vault records, contact phones or raw journals", () => {
    expect(briefingFields("dashboard_settings")).toEqual(["id"]);
    expect(briefingFields("vault_documents")).toEqual(["id"]);
    expect(briefingFields("emergency_contacts")).toEqual(["id"]);
    expect(briefingFields("daily_journal")).not.toContain("entry_text");
    expect(briefingFields("contacts")).not.toContain("phone");
  });
  it("counts only open and due tasks and puts earlier due dates first", () => {
    const result=taskFocus([{title:"Overdue",status:"Pending",due_date:"2026-12-19"},{title:"Today",status:"Waiting",due_date:"2026-12-20"},{title:"Done",status:"Completed",due_date:"2026-12-19"},{title:"No due date",status:"Pending"}],"2026-12-20");
    expect(result.metrics.map(m=>m.value)).toEqual([3,1,1]);
    expect(result.items.map(m=>m.title)).toEqual(["Overdue","Today","No due date"]);
  });
  it("creates owner-scoped snapshots with accurate unreadable-source text", () => {
    const snapshot:BriefingSnapshot={generatedAt:"2026-12-21T01:00:00Z",range:null,tables:{tasks:{table:"tasks",count:null,scope:"Saved inventory / history",items:[]}}};
    const data=savedBriefing("owner",snapshot,BRIEFING_MODULES.slice(0,1),"same-key");
    expect(data.owner_id).toBe("owner"); expect(data.briefing_date).toBe("2026-12-20");
    expect(data.summary_text).toContain("Tasks: unavailable");
    expect(data.sections.type).toBe("record_based_slideshow");
  });
});
