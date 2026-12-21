"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, AlertCircle, Banknote, ChartPie, CreditCard, Landmark, LoaderCircle, RefreshCw, ShieldCheck, TrendingUp, Wallet, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCloudClient, useCloudOwner } from "@/lib/data/provider";
import { currentAccounts, displayActivity, financeTotals, latestSnapshot, loadFinance, meta, money, niceCategory, numeric, str, type FinanceData } from "@/lib/data/finance";
import type { StoredRecord } from "@/lib/data/section-records";

export function FinanceOverview() {
  const client=useCloudClient(),owner=useCloudOwner();
  const [state,setState]=useState<{kind:"loading"}|{kind:"error"}|{kind:"ready";data:FinanceData}>({kind:"loading"});
  const [attempt,setAttempt]=useState(0);
  const [search,setSearch]=useState("");
  const [showValues,setShowValues]=useState(true);
  useEffect(()=>{
    if(!client||!owner)return;
    const controller=new AbortController();
    loadFinance(client,owner,controller.signal).then(data=>{if(!controller.signal.aborted)setState({kind:"ready",data});},()=>{if(!controller.signal.aborted)setState({kind:"error"});});
    return ()=>controller.abort();
  },[client,owner,attempt]);
  function refresh(){setState({kind:"loading"});setAttempt(a=>a+1);}
  return <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 lg:px-8 lg:py-10">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><Link className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary" href="/sections"><ArrowLeft className="size-4"/> All sections</Link><h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight"><Wallet className="size-7 text-primary"/> Financial Overview</h1><p className="mt-2 text-sm text-muted-foreground">Your private saved financial picture. Balances and activity are imported snapshots, not live bank data.</p></div>
      <div className="flex gap-2"><Button variant="outline" size="sm" onClick={()=>setShowValues(v=>!v)}>{showValues?"Hide amounts":"Show amounts"}</Button><Button variant="outline" size="sm" onClick={refresh} disabled={state.kind==="loading"}><RefreshCw/> Reload saved data</Button></div>
    </header>
    {!client||!owner?<p className="rounded-xl border bg-card p-6">Sign in to your Supabase dashboard to view your saved finances.</p>:state.kind==="loading"?<p role="status" className="flex items-center gap-2 rounded-xl border bg-card p-6 text-muted-foreground"><LoaderCircle className="size-4 animate-spin"/> Loading your saved finances…</p>:state.kind==="error"?<div role="alert" className="rounded-xl border bg-card p-6"><p>Unable to load your financial records.</p><Button className="mt-3" onClick={refresh}>Try again</Button></div>:<FinanceContent data={state.data} search={search} setSearch={setSearch} showValues={showValues}/>}
  </div>;
}
function FinanceContent({data,search,setSearch,showValues}:{data:FinanceData;search:string;setSearch:(s:string)=>void;showValues:boolean}){
  const {capture,accounts}=useMemo(()=>currentAccounts(data.accounts),[data.accounts]);
  const totals=financeTotals(accounts);
  const warnings=accounts.filter(a=>a.status!=="Linked");
  const format=(value:unknown,currency="USD")=>showValues?money(value,currency):"••••";
  const spending=displayActivity(latestSnapshot(data.snapshots,"posted_activity_summary"));
  const credit=latestSnapshot(data.snapshots,"credit_status");
  const filtered=data.transactions.filter(t=>[t.description,t.account_name,t.category].some(v=>str(v,"").toLowerCase().includes(search.toLowerCase())));
  const nonImported=data.snapshots.filter(r=>!meta(r).kind);
  const accountGroup=[{name:"Bank accounts",types:["depository"],icon:Landmark},{name:"Investment & retirement",types:["investment"],icon:TrendingUp},{name:"Credit cards & loans",types:["credit","loan"],icon:CreditCard},{name:"Other accounts",types:[],icon:Wallet}];
  const allocation=[{label:"Bank accounts",value:totals.cash??0,color:"bg-sky-400"},{label:"Investments",value:totals.investments??0,color:"bg-indigo-400"}].filter(x=>x.value>0);
  const denominator=allocation.reduce((s,a)=>s+a.value,0);
  return <>
    {accounts.length===0?<div className="rounded-xl border bg-card p-6">No imported linked-account snapshots are saved yet. Import your financial data through ChatGPT to populate this section.</div>:<>
      <section className="dark rounded-2xl border border-white/10 bg-[#111a30] p-5 text-slate-100 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-medium text-slate-300">Net linked account balance</p><p className="mt-3 break-words text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{format(totals.net)}</p><p className="mt-2 text-xs text-slate-400">Positive balances minus negative balances · not full net worth</p></div><span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-300"><ShieldCheck className="size-4"/> Private · saved {capture}</span></div>
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 sm:grid-cols-4">{[{label:"Total linked assets",value:totals.assets,icon:Banknote},{label:"Linked liabilities",value:totals.liabilities,icon:CreditCard},{label:"Bank balances",value:totals.cash,icon:Landmark},{label:"Investments",value:totals.investments,icon:ChartPie}].map(item=><div key={item.label} className="min-w-0 rounded-xl bg-white/5 p-3"><item.icon className="size-4 text-indigo-300"/><p className="mt-2 text-xs text-slate-300">{item.label}</p><p className="mt-1 break-words text-lg font-semibold tabular-nums sm:text-xl">{format(item.value)}</p></div>)}</div>
        <p className="mt-4 text-xs text-slate-400">{totals.included} USD balances included{totals.excluded>0?` · ${totals.excluded} missing or non-USD balance(s) excluded`:""}. Individual dates differ. Property, unlinked assets and debts are not included.</p>
      </section>
      {warnings.length>0&&<div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><AlertCircle className="mt-0.5 size-4 shrink-0"/><div><p className="font-semibold">Connection needs attention</p><p>{warnings.map(a=>str(a.institution)).filter((v,i,arr)=>arr.indexOf(v)===i).join(", ")} has an older saved balance; it remains included in the linked-account totals. Check Finances in ChatGPT to repair the connection.</p></div></div>}
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-xl border bg-card p-5"><h2 className="font-semibold">Asset allocation by account type</h2><p className="mt-1 text-xs text-muted-foreground">Positive bank and investment totals, not individual security allocation.</p>{showValues&&denominator>0?<><div className="mt-5 flex h-4 overflow-hidden rounded-full bg-muted">{allocation.map(a=><div key={a.label} className={a.color} style={{width:`${a.value/denominator*100}%`}}/>)}</div>{allocation.map(a=><div key={a.label} className="mt-3 flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${a.color}`}/>{a.label}</span><span className="tabular-nums font-medium">{format(a.value)} · {(a.value/denominator*100).toFixed(1)}%</span></div>)}</>:<p className="mt-4 text-sm text-muted-foreground">{showValues?"No positive bank or investment balances.":"Amounts hidden."}</p>}</section>
        <section className="rounded-xl border bg-card p-5"><h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-primary"/> Credit score</h2><p className="mt-4 text-2xl font-semibold">{credit&&meta(credit).state==="not_connected"?"Not connected":"Unavailable"}</p><p className="mt-2 text-sm text-muted-foreground">No verified score has been imported. Connect Experian through ChatGPT Finances if you choose to add it.</p></section>
      </div>
      <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Accounts</h2><span className="text-sm text-muted-foreground">{accounts.length} saved accounts</span></div>{accountGroup.map(group=>{
        const items=accounts.filter(a=>group.types.length?group.types.includes(str(a.account_type)):!["investment","depository","credit","loan"].includes(str(a.account_type)));
        if(!items.length)return null;
        return <div className="overflow-hidden rounded-xl border bg-card" key={group.name}><h3 className="flex items-center gap-2 border-b bg-muted/30 px-4 py-3 text-sm font-semibold"><group.icon className="size-4 text-primary"/>{group.name}</h3><div className="divide-y">{items.map(a=><AccountRow key={String(a.id)} row={a} showValues={showValues}/>)}</div></div>;
      })}</section>
    </>}
    {spending&&<section className="rounded-xl border bg-card p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-xl font-semibold">Posted account activity</h2><p className="mt-1 text-xs text-muted-foreground">{spending.start} – {spending.end} · {spending.count??"Unknown number of"} posted records</p></div><span className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">{spending.complete?"Available history imported":"Partial source coverage"}</span></div><div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-lg border p-4"><p className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><ArrowUpRight className="size-4 text-rose-600"/> Gross account outflows</p><p className="mt-2 break-words text-2xl font-semibold tabular-nums">{format(spending.outflow)}</p></div><div className="rounded-lg border p-4"><p className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><ArrowDownLeft className="size-4 text-emerald-600"/> Account credits</p><p className="mt-2 break-words text-2xl font-semibold tabular-nums">{format(spending.credits)}</p></div></div><p className="mt-3 text-xs text-muted-foreground">Includes transfers and repayments; gross activity is not the same as spending or income. Categories follow saved transaction labels.</p>
      {showValues&&spending.categories.length>0&&<div className="mt-5 space-y-3"><h3 className="text-sm font-semibold">Outflows by recorded category</h3>{spending.categories.map(c=><div key={str(c.name)}><div className="mb-1 flex items-center justify-between gap-2 text-sm"><span>{niceCategory(c.name)}</span><span className="font-medium tabular-nums">{format(c.outflow)}</span></div><div className="h-2 rounded-full bg-muted"><div className={str(c.name)==="transfers"?"h-full rounded-full bg-slate-400":"h-full rounded-full bg-indigo-500"} style={{width:`${Math.min(100,100*(numeric(c.outflow)??0)/(numeric(spending.categories[0].outflow)||1))}%`}}/></div></div>)}</div>}
    </section>}
    <section className="overflow-hidden rounded-xl border bg-card"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div><h2 className="font-semibold">Recent saved transactions</h2><p className="mt-1 text-xs text-muted-foreground">{data.transactions.length} imported details · posted only; not full transaction history</p></div><div className="relative w-full sm:w-60"><Search className="absolute top-2.5 left-3 size-4 text-muted-foreground"/><Input className="pl-9" placeholder="Search saved transactions" aria-label="Search saved transactions" value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
      <div className="divide-y">{filtered.length?filtered.map(t=>{const amount=numeric(t.amount);return <div className="flex items-start justify-between gap-3 p-4" key={String(t.id)}><div className="min-w-0"><p className="break-words text-sm font-medium">{str(t.description)}</p><p className="mt-1 text-xs text-muted-foreground">{str(t.transaction_date)} · {str(t.account_name)} · {niceCategory(t.category)}</p></div><div className="shrink-0 text-right"><p className={`font-medium tabular-nums ${amount!==null&&amount<0?"text-emerald-700":""}`}>{amount===null?"Unavailable":format(-amount,str(t.currency,"USD"))}</p><p className="text-xs text-muted-foreground">{amount===null?"":amount>0?"Debit":amount<0?"Credit":"Zero amount"}</p></div></div>}):<p className="p-6 text-center text-sm text-muted-foreground">No matching saved records.</p>}</div>
    </section>
    {nonImported.length>0&&<section className="rounded-xl border bg-card p-5"><h2 className="font-semibold">Other recorded financial metrics</h2><p className="mt-1 text-xs text-muted-foreground">Separate saved records; not included in linked-account totals.</p>{nonImported.slice(0,10).map(r=><div key={String(r.id)} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm"><div><p className="font-medium">{str(r.metric)}</p><p className="text-xs text-muted-foreground">{str(r.as_of_date)} · {str(r.verification_status,"Unverified")}</p></div><span className="font-medium">{showValues?(r.currency?money(r.value,str(r.currency)):str(r.value,String(numeric(r.value)??"Unavailable"))):"••••"}</span></div>)}</section>}
    <p className="text-xs text-muted-foreground">Reload reads saved Supabase records only. To update bank balances or activity, ask ChatGPT to import a fresh Finances snapshot.</p>
  </>;
}
function AccountRow({row,showValues}:{row:StoredRecord;showValues:boolean}){
  const m=meta(row),currency=str(row.currency,"USD");
  const balance=numeric(m.balance), available=numeric(m.available);
  const type=str(row.account_type);
  const negative=balance!==null&&balance<0;
  const needsAttention=row.status!=="Linked";
  return <div className="flex flex-wrap items-start justify-between gap-2 p-4"><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{str(row.name)}</p><p className="mt-1 text-xs text-muted-foreground">{str(row.institution)} · {niceCategory(m.subtype)}</p><p className="mt-2 text-xs text-muted-foreground">Balance date: {str(m.balance_date,"Unknown")}{needsAttention?<span className="ml-2 text-amber-800">· Connection needs attention</span>:null}</p></div><div className="text-right"><p className="font-semibold tabular-nums">{showValues?money(balance===null?null:negative?-balance:balance,currency):"••••"}</p><p className="text-xs text-muted-foreground">{balance===null?"Unknown balance":negative?"Amount owed / negative balance":"Saved balance"}</p>{available!==null&&["depository","credit"].includes(type)&&<p className="mt-1 text-xs text-muted-foreground">{type==="credit"?"Available credit":"Saved available balance"}: {showValues?money(available,currency):"••••"}</p>}</div></div>;
}
