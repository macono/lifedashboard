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
