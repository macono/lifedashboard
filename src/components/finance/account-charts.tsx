import { ChartNoAxesCombined, CircleDollarSign, Landmark, TrendingUp } from "lucide-react";
import { accountSlices, balanceMagnitude, groupedAccounts, linkedBalanceHistory, meta, money, niceCategory, numeric, str } from "@/lib/data/finance";
import type { StoredRecord } from "@/lib/data/section-records";

const palette=["#6366f1","#14b8a6","#0ea5e9","#a78bfa","#eab308","#f97316","#64748b","#ec4899","#22c55e","#8b5cf6","#94a3b8"];

export function AccountCards({accounts}:{accounts:StoredRecord[]}) {
  const groups=groupedAccounts(accounts);
  return <section aria-labelledby="all-accounts-heading" className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div><h2 id="all-accounts-heading" className="text-xl font-semibold tracking-tight">All accounts</h2><p className="mt-1 text-sm text-muted-foreground">Every saved balance is visible. Bars compare balance magnitudes within each USD account group.</p></div>
      <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">{accounts.length} accounts</span>
    </div>
    {groups.map(group=><section key={group.label} aria-label={group.label} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold"><span className="size-2.5 rounded-full" style={{backgroundColor:group.color}}/>{group.label} <span className="font-normal text-muted-foreground">({group.rows.length})</span></h3>
        {group.net!==null&&<p className="text-sm font-medium tabular-nums">{group.comparable?"Group net balance":"Known USD net balance"}: {money(group.net)}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{group.rows.map(row=><AccountCard key={String(row.id)} row={row} max={group.max} color={group.color}/>)}</div>
    </section>)}
  </section>;
}
function AccountCard({row,max,color}:{row:StoredRecord;max:number;color:string}){
  const m=meta(row),currency=str(row.currency,"USD"),balance=numeric(m.balance),available=numeric(m.available),limit=numeric(m.credit_limit);
  const type=str(row.account_type),needsAttention=row.status!=="Linked",negative=balance!==null&&balance<0;
  const width=balanceMagnitude(row,max);
  return <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card p-4 shadow-xs">
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Landmark className="size-4"/></span>
      <div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">{str(row.institution)}</p><h4 className="mt-0.5 break-words text-sm font-semibold leading-snug">{str(row.name)}</h4></div>
    </div>
    <div className="mt-4"><p className="text-xs text-muted-foreground">{negative?"Saved negative balance":balance===null?"Balance unavailable":"Saved balance"}</p><p className={`mt-0.5 break-words text-2xl font-semibold tracking-tight tabular-nums ${negative?"text-rose-700":""}`}>{money(balance,currency)}</p></div>
    {width!==null&&<div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-label={`${width.toFixed(1)} percent of the largest balance magnitude in this group`}><div className="h-full rounded-full" style={{width:`${width}%`,backgroundColor:negative?"#e11d48":color}}/></div>}
    <dl className="mt-3 space-y-1.5 border-t pt-3 text-xs">
      <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Account type</dt><dd className="text-right font-medium">{niceCategory(m.subtype??row.account_type)}</dd></div>
      {available!==null&&["depository","credit"].includes(type)&&<div className="flex justify-between gap-2"><dt className="text-muted-foreground">{type==="credit"?"Available credit":"Saved available balance"}</dt><dd className="text-right font-medium tabular-nums">{money(available,currency)}</dd></div>}
      {type==="credit"&&limit!==null&&<div className="flex justify-between gap-2"><dt className="text-muted-foreground">Saved credit limit</dt><dd className="text-right font-medium tabular-nums">{money(limit,currency)}</dd></div>}
      <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Balance date</dt><dd className="font-medium tabular-nums">{str(m.balance_date,"Unknown")}</dd></div>
    </dl>
    {needsAttention&&<p className="mt-3 rounded-md bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-900">Connection needs attention</p>}
  </article>;
}
export function AccountComposition({accounts}:{accounts:StoredRecord[]}){
  const assets=accountSlices(accounts,"assets"), debts=accountSlices(accounts,"liabilities");
  const assetTotal=assets.reduce((sum,a)=>sum+Math.round(a.value*100),0)/100;
  const liabilityTotal=debts.reduce((sum,a)=>sum+Math.round(a.value*100),0)/100;
  const stops=assets.map((a,i)=>{
    const start=100*assets.slice(0,i).reduce((sum,item)=>sum+item.value,0)/assetTotal;
    const end=i===assets.length-1?100:Math.min(100,start+100*a.value/assetTotal);
    return `${palette[i%palette.length]} ${start}% ${end}%`;
  });
  return <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
    <section className="min-w-0 rounded-xl border bg-card p-5">
      <div className="flex items-center gap-2"><CircleDollarSign className="size-5 text-primary"/><h2 className="text-lg font-semibold">Assets by account</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">Positive USD account balances; individual securities are not represented.</p>
      {assets.length>0?<div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center xl:flex-col 2xl:flex-row">
        <div className="relative mx-auto grid size-44 shrink-0 place-items-center rounded-full sm:size-48" style={{background:`conic-gradient(${stops.join(",")})`}} aria-hidden="true">
          <div className="grid size-[76%] place-content-center rounded-full bg-card text-center shadow-sm"><span className="text-xs text-muted-foreground">Linked assets</span><strong className="text-base font-semibold tabular-nums">{money(assetTotal)}</strong></div>
        </div>
        <ul className="min-w-0 flex-1 space-y-3">{assets.map((a,i)=><li key={String(a.row.id)} className="flex items-start gap-2 text-sm"><span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{backgroundColor:palette[i%palette.length]}}/><div className="min-w-0 flex-1"><p className="break-words font-medium leading-tight">{str(a.row.name)}</p><p className="text-xs text-muted-foreground">{str(a.row.institution)}</p></div><div className="shrink-0 text-right"><p className="font-semibold tabular-nums">{money(a.value)}</p><p className="text-xs text-muted-foreground">{(a.value/assetTotal*100).toFixed(1)}%</p></div></li>)}</ul>
      </div>:<p className="mt-5 text-sm text-muted-foreground">No positive USD balances are available to chart.</p>}
    </section>
    <section className="min-w-0 rounded-xl border bg-card p-5">
      <div className="flex items-center gap-2"><ChartNoAxesCombined className="size-5 text-rose-600"/><h2 className="text-lg font-semibold">Liabilities by account</h2></div>
      <p className="mt-1 text-xs text-muted-foreground">Magnitudes of negative USD balances; not payoff amounts.</p>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-rose-700 tabular-nums">{debts.length?money(liabilityTotal):accounts.some(a=>a.currency==="USD"&&numeric(meta(a).balance)!==null)?money(0):"Unavailable"}</p>
      <div className="mt-5 space-y-4">{debts.map(a=><div key={String(a.row.id)}><div className="mb-1.5 flex items-start justify-between gap-3 text-sm"><div className="min-w-0"><p className="break-words font-medium">{str(a.row.name)}</p><p className="text-xs text-muted-foreground">{str(a.row.institution)}</p></div><p className="shrink-0 tabular-nums font-semibold">{money(a.value)}</p></div><div className="h-3 overflow-hidden rounded-md bg-muted"><div className="h-full rounded-md bg-rose-500" style={{width:`${100*a.value/liabilityTotal}%`}}/></div><p className="mt-1 text-xs text-muted-foreground">{(100*a.value/liabilityTotal).toFixed(1)}% of linked negative balances</p></div>)}</div>
      {!debts.length&&<p className="mt-3 text-sm text-muted-foreground">No negative USD balances are available to chart.</p>}
    </section>
  </div>;
}
export function BalanceHistory({snapshots}:{snapshots:StoredRecord[]}){
  const points=linkedBalanceHistory(snapshots);
  if(!points.length)return null;
  const max=Math.max(1,...points.map(p=>Math.abs(p.value)));
  return <section className="rounded-xl border bg-card p-5">
    <div className="flex items-center gap-2"><TrendingUp className="size-5 text-primary"/><h2 className="text-lg font-semibold">Net linked balance history</h2></div>
    <p className="mt-1 text-xs text-muted-foreground">One point per saved import date. Not full net worth; individual balance dates may differ.</p>
    {points.length===1?<div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-4"><div><p className="text-xs text-muted-foreground">{points[0].date}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{money(points[0].value)}</p></div><p className="max-w-xs text-sm text-muted-foreground">Only one historical snapshot is saved. A comparison chart will appear as more snapshots are imported.</p></div>:<div className="mt-5 space-y-3">{points.map(p=><div key={p.date} className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2 text-sm sm:grid-cols-[7rem_minmax(0,1fr)_8rem]"><span className="text-xs tabular-nums text-muted-foreground">{p.date}</span><div className="h-3 rounded-full bg-muted"><div className={`h-full rounded-full ${p.value<0?"bg-rose-500":"bg-indigo-500"}`} style={{width:`${Math.abs(p.value)/max*100}%`}}/></div><span className="col-start-2 text-right font-medium tabular-nums sm:col-start-auto">{money(p.value)}</span></div>)}</div>}
  </section>;
}
