/** Supabase-backed data adapter. The logged-in user's RLS policies are the security boundary. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptySections } from "./journal";
import { isValidDateKey, todayKey } from "@/lib/dates";
import type { AppData, JournalEntry, JournalSectionId, ProgressNote, Task, TaskStatus, TaskPriority } from "./types";

type JsonObject = Record<string, unknown>;
type BaseRow = { id: number; source_key: string | null; created_at: string; updated_at: string; metadata: JsonObject | null };
export type TaskRow = BaseRow & { title: string; description: string | null; status: string | null; priority: string | null; due_date: string | null; completed_date: string | null; project_name: string | null; due_text: string | null; recurrence: string | null };
export type JournalRow = BaseRow & { entry_date: string; entry_text: string | null; sections: JsonObject | null };

const TASK_PREFIX = "life-dashboard:task:";
const JOURNAL_PREFIX = "life-dashboard:journal:";
const statusToDb: Record<TaskStatus, string> = { todo: "Pending", in_progress: "In progress", waiting: "Waiting", done: "Completed" };
const priorityToDb: Record<TaskPriority, string> = { low: "Low", medium: "Normal", high: "High" };
const aliases: Record<JournalSectionId, string[]> = {
  completed: ["completed", "Completed"],
  where_i_went: ["where_i_went", "Where I Went"],
  what_i_learned: ["what_i_learned", "What I Learned"],
  what_i_ate: ["what_i_ate", "What I Ate"],
  exercises: ["exercises", "exercise", "Exercises"],
  new_action_items: ["new_action_items", "New Action Items"],
  flock_plan: ["flock_plan", "Flock Plan"],
  random_thoughts: ["random_thoughts", "random_thoughts_ideas", "Random Thoughts & Ideas"],
};
function object(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}

export function taskStatus(value: string | null): TaskStatus {
  const s = (value ?? "").trim().toLowerCase();
  if (["completed", "done"].includes(s)) return "done";
  if (["in progress", "in_progress"].includes(s)) return "in_progress";
  if (["waiting", "needs verification", "pending scheduling"].includes(s)) return "waiting";
  return "todo";
}
function taskPriority(value: string | null): TaskPriority {
  const s = (value ?? "").toLowerCase();
  return s === "high" ? "high" : s === "low" ? "low" : "medium";
}
function noteList(value: unknown): ProgressNote[] {
  return Array.isArray(value) ? value.filter((n): n is ProgressNote =>
    !!n && typeof n.id === "string" && typeof n.text === "string" && typeof n.createdAt === "string") : [];
}
function textValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textValue).join("\n");
  return JSON.stringify(value, null, 2);
}
function taskId(row: TaskRow) {
  return row.source_key?.startsWith(TASK_PREFIX) ? row.source_key.slice(TASK_PREFIX.length) : `db-task-${row.id}`;
}

export function mapTask(row: TaskRow): Task {
  const status = taskStatus(row.status);
  const ui = object(object(row.metadata).life_dashboard);
  return {
    id: taskId(row), title: row.title, description: row.description ?? "",
    status, priority: taskPriority(row.priority), dueDate: isValidDateKey(row.due_date) ? row.due_date : null,
    waitingOn: typeof ui.waitingOn === "string" ? ui.waitingOn : "",
    notes: noteList(ui.notes), isExample: false, createdAt: row.created_at, updatedAt: row.updated_at,
    completedAt: status === "done" && row.completed_date ? `${row.completed_date}T12:00:00Z` : null,
    sourceStatus: row.status ?? undefined, sourcePriority: row.priority ?? undefined,
    projectName: row.project_name ?? undefined, dueText: row.due_text ?? undefined, recurrence: row.recurrence ?? undefined,
  };
}

export function mapJournal(row: JournalRow): JournalEntry {
  const sections = emptySections();
  const source = object(row.sections);
  for (const section of Object.keys(aliases) as JournalSectionId[]) {
    const key = aliases[section].find((k) => Object.hasOwn(source, k));
    if (key) sections[section] = textValue(source[key]);
  }
  return { id: `db-journal-${row.id}`, date: row.entry_date, sections,
    createdAt: row.created_at, updatedAt: row.updated_at, sourceText: row.entry_text ?? undefined };
}

/** Only send fields actually changed. Imported statuses, dates, metadata and source links survive other edits. */
export function taskPatch(before: Task, after: Task, row: TaskRow): JsonObject {
  const patch: JsonObject = {};
  if (before.title !== after.title) patch.title = after.title;
  if (before.description !== after.description) patch.description = after.description;
  if (before.status !== after.status) {
    patch.status = statusToDb[after.status];
    patch.completed_date = after.status === "done" ? todayKey(new Date(after.completedAt ?? after.updatedAt)) : null;
  }
  if (before.priority !== after.priority) patch.priority = priorityToDb[after.priority];
  if (before.dueDate !== after.dueDate) patch.due_date = after.dueDate;
  if (before.waitingOn !== after.waitingOn || before.notes !== after.notes) {
    const metadata = object(row.metadata);
    patch.metadata = { ...metadata, life_dashboard: { ...object(metadata.life_dashboard), waitingOn: after.waitingOn, notes: after.notes } };
  }
  if (Object.keys(patch).length) patch.updated_at = after.updatedAt;
  return patch;
}
export function journalPatch(before: JournalEntry, after: JournalEntry, row: JournalRow): JsonObject {
  const sections = { ...object(row.sections) };
  for (const section of Object.keys(aliases) as JournalSectionId[]) {
    if (before.sections[section] !== after.sections[section]) {
      const key = aliases[section].find((k) => Object.hasOwn(sections, k)) ?? section;
      sections[key] = after.sections[section];
    }
  }
  return { sections, updated_at: after.updatedAt };
}

export interface CloudRepository {
  load(): Promise<AppData>;
  save(before: AppData, after: AppData): Promise<AppData>;
}

/** Paginate so the API's row limit never silently truncates the dashboard. */
async function allRows<T>(client: SupabaseClient, table: string, owner: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from(table).select("*").eq("owner_id", owner).order("id").range(offset, offset + 499);
    if (error) throw error;
    rows.push(...(data as T[]));
    if (data.length < 500) return rows;
  }
}
function changed<T extends { id: string }>(before: T[], after: T[]) {
  const old = new Map(before.map((r) => [r.id, r]));
  const next = new Map(after.map((r) => [r.id, r]));
  return [...after.filter((v) => old.get(v.id) !== v).map((v) => ({ old: old.get(v.id), next: v })),
    ...before.filter((v) => !next.has(v.id)).map((v) => ({ old: v, next: undefined }))];
}

export function createCloudRepository(client: SupabaseClient, owner: string): CloudRepository {
  let taskRows = new Map<string, TaskRow>();
  let journalRows = new Map<string, JournalRow>();
  const snapshot = (): AppData => ({
    schemaVersion: 1, seededAt: new Date().toISOString(),
    tasks: [...taskRows.values()].map(mapTask), journalEntries: [...journalRows.values()].map(mapJournal),
  });
  return {
    async load() {
      const [tasks, journals] = await Promise.all([
        allRows<TaskRow>(client, "tasks", owner), allRows<JournalRow>(client, "daily_journal", owner),
      ]);
      if (new Set(journals.map((r) => r.entry_date)).size !== journals.length) throw new Error("Duplicate journal dates; review in Supabase before editing.");
      taskRows = new Map(tasks.map((r) => [taskId(r), r]));
      journalRows = new Map(journals.map((r) => [mapJournal(r).id, r]));
      return snapshot();
    },
    async save(before, after) {
      const tasks = changed(before.tasks, after.tasks);
      const journals = changed(before.journalEntries, after.journalEntries);
      // One UI action must be a single-row transaction, not a snapshot overwrite.
      if (tasks.length + journals.length > 1) throw new Error("A single save cannot change multiple records.");
      const t = tasks[0];
      if (t) {
        if (!t.old && t.next) {
          const a = t.next;
          const { data, error } = await client.from("tasks").insert({
            owner_id: owner, source_key: TASK_PREFIX + a.id, title: a.title, description: a.description,
            status: statusToDb[a.status], priority: priorityToDb[a.priority], due_date: a.dueDate,
            completed_date: a.completedAt ? todayKey(new Date(a.completedAt)) : null,
            metadata: { life_dashboard: { waitingOn: a.waitingOn, notes: a.notes } },
          }).select().single();
          if (error) throw error;
          taskRows.set(taskId(data as TaskRow), data as TaskRow);
        } else if (t.old) {
          const row = taskRows.get(t.old.id);
          if (!row) throw new Error("Reload the dashboard before editing.");
          const filter = (q: ReturnType<ReturnType<SupabaseClient["from"]>["update"]>) =>
            q.eq("owner_id", owner).eq("id", row.id).eq("updated_at", row.updated_at);
          if (!t.next) {
            const { data, error } = await client.from("tasks").delete().eq("owner_id", owner).eq("id", row.id).eq("updated_at", row.updated_at).select("id").maybeSingle();
            if (error || !data) throw new Error("Task changed elsewhere or could not be deleted. Refresh before retrying.");
            taskRows.delete(t.old.id);
          } else {
            const patch = taskPatch(t.old, t.next, row);
            if (Object.keys(patch).length) {
              const { data, error } = await filter(client.from("tasks").update(patch)).select().maybeSingle();
              if (error || !data) throw new Error("Task changed elsewhere or could not be saved. Refresh before retrying.");
              taskRows.set(t.old.id, data as TaskRow);
            }
          }
        }
      }
      const j = journals[0];
      if (j) {
        if (!j.next) throw new Error("Journal records cannot be deleted from this app.");
        if (!j.old) {
          const a = j.next;
          const existing = await client.from("daily_journal").select("id").eq("owner_id", owner).eq("entry_date", a.date).limit(1);
          if (existing.error || existing.data.length) throw new Error("This journal date may already exist. Refresh before retrying.");
          const { data, error } = await client.from("daily_journal").insert({
            owner_id: owner, source_key: JOURNAL_PREFIX + owner + ":" + a.date,
            entry_date: a.date, sections: a.sections, timezone: "America/Chicago",
          }).select().single();
          if (error) throw error;
          const row = data as JournalRow;
          journalRows.set(mapJournal(row).id, row);
        } else {
          const row = journalRows.get(j.old.id);
          if (!row) throw new Error("Reload the dashboard before editing.");
          const { data, error } = await client.from("daily_journal").update(journalPatch(j.old, j.next, row))
            .eq("owner_id", owner).eq("id", row.id).eq("updated_at", row.updated_at).select().maybeSingle();
          if (error || !data) throw new Error("Journal changed elsewhere or could not be saved. Refresh before retrying.");
          journalRows.set(j.old.id, data as JournalRow);
        }
      }
      return snapshot();
    },
  };
}
