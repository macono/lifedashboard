import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoredRecord } from "./section-records";

export type FinanceData = { accounts: StoredRecord[]; snapshots: StoredRecord[]; transactions: StoredRecord[] };
export function meta(row: StoredRecord) {
  return row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata as StoredRecord : {};
}
export function numeric(value: unknown): number | null {
  // Postgres numeric fields may be returned as strings. Never coerce missing values to zero.
  if (typeof value === "string" && value.trim()) { const n = Number(value); return Number.isFinite(n) ? n : null; }
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
export const str = (value: unknown, fallback = "—") => typeof value === "string" && value.trim() ? value : fallback;
export function money(value: unknown, currency = "USD") {
  const n = numeric(value);
  if (n === null) return "Unavailable";
  try { return new Intl.NumberFormat("en-US",{style:"currency",currency}).format(n); } catch { return n.toLocaleString("en-US") + " " + currency; }
}
export function niceCategory(value: unknown) {
  return str(value,"Uncategorized").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
}
export function currentAccounts(rows: StoredRecord[]) {
  const imports = rows.filter(r=>meta(r).kind==="linked_account_snapshot");
  const capture = imports.map(r=>str(meta(r).capture_date,"")).sort().at(-1) ?? "";
  return {capture, accounts: imports.filter(r=>meta(r).capture_date===capture)};
}
export function financeTotals(rows: StoredRecord[]) {
  const balances = rows.filter(r=>r.currency==="USD" && numeric(meta(r).balance)!==null);
  const total = (predicate:(row:StoredRecord,n:number)=>boolean) => balances.reduce((n,row)=>{
    const b=numeric(meta(row).balance)!;
    return n+(predicate(row,b)?Math.round(b*100):0);
  },0)/100;
  return { cash: balances.length ? total(r=>r.account_type==="depository") : null,
    investments: balances.length ? total(r=>r.account_type==="investment") : null,
    assets: balances.length ? total((_r,n)=>n>0) : null,
    liabilities: balances.length ? -total((_r,n)=>n<0) : null,
    net: balances.length ? total(()=>true) : null,
    included: balances.length, excluded: rows.length-balances.length };
}
export function latestSnapshot(rows:StoredRecord[],kind:string) {
  return rows.filter(r=>meta(r).kind===kind).sort((a,b)=>str(b.as_of_date,"").localeCompare(str(a.as_of_date,"")))[0];
}
export function displayActivity(snapshot:StoredRecord|undefined) {
  if(!snapshot) return null;
  const m=meta(snapshot);
  const categories=Array.isArray(m.categories)?m.categories.filter((x):x is StoredRecord=>!!x&&typeof x==="object"&&!Array.isArray(x)):[];
  return {start:str(m.date_start),end:str(m.date_end),outflow:numeric(m.outflow),credits:numeric(m.credits),count:numeric(m.count),detailCount:numeric(m.detail_count),complete:m.history_complete===true,
    categories:categories.filter(c=>numeric(c.outflow)!==null).sort((a,b)=>(numeric(b.outflow)??0)-(numeric(a.outflow)??0))};
}
export async function loadFinance(client:SupabaseClient, owner:string, signal:AbortSignal): Promise<FinanceData> {
  if(!owner) throw new Error("Sign in required");
  const results=await Promise.all([
    client.from("financial_accounts").select("id,name,account_type,institution,currency,status,metadata").eq("owner_id",owner).order("institution").limit(500).abortSignal(signal),
    client.from("financial_snapshots").select("id,metric,as_of_date,value,currency,verification_status,metadata").eq("owner_id",owner).order("as_of_date",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).limit(500).abortSignal(signal),
    client.from("financial_transactions").select("id,description,transaction_date,amount,currency,category,account_name,metadata").eq("owner_id",owner).order("transaction_date",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).limit(250).abortSignal(signal),
  ]);
  if(results.some(r=>r.error||!r.data)) throw new Error("Unable to read saved financial records");
  return {accounts:results[0].data as unknown as StoredRecord[],snapshots:results[1].data as unknown as StoredRecord[],transactions:results[2].data as unknown as StoredRecord[]};
}

export const ACCOUNT_GROUPS = [
  { label: "Bank accounts", types: ["depository"], color: "#0ea5e9" },
  { label: "Investments & retirement", types: ["investment"], color: "#6366f1" },
  { label: "Credit cards", types: ["credit"], color: "#e879a0" },
  { label: "Loans & mortgages", types: ["loan"], color: "#f59e0b" },
  { label: "Other accounts", types: [], color: "#64748b" },
] as const;

/** Compare like-currency balances only; missing data is never plotted as zero. */
export function groupedAccounts(accounts: StoredRecord[]) {
  const known = ACCOUNT_GROUPS.flatMap(g => [...g.types]) as string[];
  return ACCOUNT_GROUPS.map(group => {
    const rows = accounts.filter(row => group.types.length
      ? (group.types as readonly string[]).includes(str(row.account_type,""))
      : !known.includes(str(row.account_type,"")));
    const usd = rows.filter(row => row.currency === "USD" && numeric(meta(row).balance) !== null);
    const max = Math.max(0, ...usd.map(row => Math.abs(numeric(meta(row).balance)!)));
    const net = usd.length ? usd.reduce((sum, row) => sum + Math.round(numeric(meta(row).balance)! * 100), 0) / 100 : null;
    return {...group, rows, max, net, comparable: usd.length === rows.length };
  }).filter(group=>group.rows.length > 0);
}
export function balanceMagnitude(row: StoredRecord, max: number): number | null {
  const balance = numeric(meta(row).balance);
  return row.currency !== "USD" || balance === null ? null : max > 0 ? Math.min(100, Math.abs(balance) / max * 100) : 0;
}
export function accountSlices(rows: StoredRecord[], direction: "assets" | "liabilities") {
  return rows.flatMap(row => {
    const value = numeric(meta(row).balance);
    if (row.currency !== "USD" || value === null || (direction === "assets" ? value <= 0 : value >= 0)) return [];
    return [{row, value: Math.abs(value)}];
  }).sort((a,b)=>b.value-a.value);
}
export function linkedBalanceHistory(rows: StoredRecord[]) {
  const points = new Map<string, number>();
  for(const row of rows) {
    const m=meta(row), date=str(row.as_of_date,""), value=numeric(row.value);
    if(m.kind==="linked_balance_summary" && m.role==="net" && row.currency==="USD" && /^\d{4}-\d{2}-\d{2}$/.test(date) && value!==null && !points.has(date)) points.set(date,value);
  }
  return [...points].sort(([a],[b])=>a.localeCompare(b)).slice(-12).map(([date,value])=>({date,value}));
}
