import { describe, expect, it } from "vitest";
import { mapJournal, mapTask, journalPatch, taskPatch, type JournalRow, type TaskRow } from "@/lib/data/cloud-repository";
import { LifeStore } from "@/lib/data/store";
import { createLocalRepository } from "@/lib/data/local-repository";
import { MemoryStorage } from "./memory-storage";

const time = "2026-12-01T12:00:00Z";
const newer = "2026-12-02T12:00:00Z";
const task: TaskRow = {
  id: 7, source_key: "original", created_at: time, updated_at: time,
  metadata: { original: "preserve" }, title: "Example test item", description: null,
  status: "Needs verification", priority: null, due_date: null, completed_date: null,
  project_name: "Example project", due_text: "After review", recurrence: null,
};
const journal: JournalRow = {
  id: 8, source_key: "original-journal", created_at: time, updated_at: time,
  metadata: {}, entry_date: "2026-12-01", entry_text: "Original test entry",
  sections: { "Where I Went": "A park", exercise: ["Walk", "Cycle"], other: "Keep this too", random_thoughts_ideas: "A thought" },
};

describe("imported data adapter", () => {
  it("preserves original status while grouping verification tasks under Waiting", () => {
    expect(mapTask(task)).toMatchObject({ id: "db-task-7", sourceStatus: "Needs verification", status: "waiting", priority: "medium", isExample: false });
  });
  it("does not overwrite imported status or metadata on title-only edits", () => {
    const before = mapTask(task);
    expect(taskPatch(before, { ...before, title: "Edited", updatedAt: newer }, task)).toEqual({ title: "Edited", updated_at: newer });
  });
  it("merges notes into metadata without replacing original fields", () => {
    const before = mapTask(task);
    expect(taskPatch(before, { ...before, notes: [{ id: "n", text: "Test", createdAt: time }], updatedAt: newer }, task)).toMatchObject({
      metadata: { original: "preserve", life_dashboard: { notes: [{ id: "n", text: "Test" }] } },
    });
  });
  it("maps historical journal key aliases and keeps original full text", () => {
    expect(mapJournal(journal)).toMatchObject({ sourceText: "Original test entry", sections: { where_i_went: "A park", exercises: "Walk\nCycle", random_thoughts: "A thought" } });
  });
  it("writes only changed journal sections while preserving unknown keys and source text", () => {
    const before = mapJournal(journal);
    expect(journalPatch(before, { ...before, updatedAt: newer, sections: { ...before.sections, where_i_went: "A lake" } }, journal)).toEqual({
      sections: { "Where I Went": "A lake", exercise: ["Walk", "Cycle"], other: "Keep this too", random_thoughts_ideas: "A thought" },
      updated_at: newer,
    });
  });
  it("never seeds demo data when cloud loading fails and disables demo reset", async () => {
    const local = new MemoryStorage();
    const store = new LifeStore(createLocalRepository(() => local), undefined, {
      async load() { throw new Error("offline"); }, async save() { throw new Error("unexpected"); },
    });
    await store.reloadCloud();
    expect(store.getState().status).toBe("unavailable");
    expect((await store.resetDemoData()).ok).toBe(false);
    expect(local.length).toBe(0);
  });
  it("leaves current state unchanged when a cloud write fails", async () => {
    const t = mapTask(task);
    const store = new LifeStore(createLocalRepository(() => new MemoryStorage()), undefined, {
      async load() { return { schemaVersion: 1, seededAt: time, tasks: [t], journalEntries: [] }; },
      async save() { throw new Error("conflict"); },
    });
    await store.reloadCloud();
    expect((await store.completeTask(t.id)).ok).toBe(false);
    expect(store.getState()).toMatchObject({ status: "ready", data: { tasks: [{ status: "waiting" }] } });
  });
});
