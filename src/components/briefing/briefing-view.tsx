"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Download, Maximize, Pause, Play, Presentation, RefreshCw, Save, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useCloudClient, useCloudOwner } from "@/lib/data/provider";
import { BRIEFING_MODULES, chicagoDate, loadBriefing, periodRange, savedBriefing, sectionSummary, validRange, type Period, type BriefingSnapshot } from "@/lib/data/briefing";
import { TABLES, type DashboardModule } from "@/lib/modules";

const PERIODS: {value: Period; label: string}[] = [{value:"today",label:"Today"}, {value:"week",label:"Last 7 days"}, {value:"month",label:"Last 30 days"}, {value:"custom",label:"Custom"}, {value:"all",label:"All history"}];

export function BriefingView() {
  const client = useCloudClient();
  const owner = useCloudOwner();
  const [selected, setSelected] = useState(BRIEFING_MODULES.map(m => m.code));
  const [period, setPeriod] = useState<Period>("today");
  const [custom, setCustom] = useState(() => ({start:chicagoDate(),end:chicagoDate()}));
  const [seconds, setSeconds] = useState(20);
  const [autoplay, setAutoplay] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [snapshot, setSnapshot] = useState<BriefingSnapshot | null>(null);
  const [deck, setDeck] = useState<DashboardModule[]>([]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveKey, setSaveKey] = useState("");
  const request = useRef<AbortController | null>(null);
  const player = useRef<HTMLDivElement>(null);
  const activeModule = deck[index];
  const range = periodRange(period, chicagoDate(), custom);
  const valid = !range || validRange(range);
  useEffect(() => () => { request.current?.abort(); if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);
  useEffect(() => {
    if (!playing || !snapshot || index >= deck.length - 1) return;
    const timer = window.setTimeout(() => setIndex(i => Math.min(i + 1, deck.length - 1)), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [playing, snapshot, index, deck.length, seconds]);
  useEffect(() => {
    if (!snapshot) return;
    function listener(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || (event.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA|BUTTON|A/.test(event.target.tagName))) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        setIndex(i => Math.max(0, Math.min(deck.length - 1, i + (event.key === "ArrowRight" ? 1 : -1))));
      } else if (event.code === "Space") {
        event.preventDefault(); setPlaying(p => !p);
      }
    }
    window.addEventListener("keydown",listener);
    return () => window.removeEventListener("keydown",listener);
  }, [snapshot, deck.length]);
  useEffect(() => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, [index, snapshot]);
  async function start(refresh = false) {
    if (!client || !owner || loading || !valid || !selected.length) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const nextDeck = refresh ? deck : BRIEFING_MODULES.filter(m => selected.includes(m.code));
    const nextRange = refresh && snapshot ? snapshot.range : range;
    setLoading(true); setStatus(""); setPlaying(false);
    try {
      const data = await loadBriefing(client, owner, nextDeck, nextRange, controller.signal);
      if (controller.signal.aborted) return;
      setSnapshot(data); setDeck(nextDeck); setIndex(0); setPlaying(autoplay);
      setSaved(false); setSaveKey("dashboard-briefing:" + crypto.randomUUID());
    } catch { if (!controller.signal.aborted) setStatus("Unable to load the briefing. Please try again."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  function backToSetup() {
    setPlaying(false); setSnapshot(null); setStatus(""); request.current?.abort(); setLoading(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
  async function save() {
    if (!snapshot || !client || !owner || saving || saved || !saveKey) return;
    setSaving(true); setStatus("");
    try {
      const { error } = await client.from("daily_briefings").insert(savedBriefing(owner,snapshot,deck,saveKey));
      if (error) {
        // An interrupted response may follow a successful insert. Verify before claiming success.
        const existing = await client.from("daily_briefings").select("id").eq("owner_id",owner).eq("source_key",saveKey).maybeSingle();
        if (existing.error || !existing.data) throw new Error("Save failed");
      }
      setSaved(true); setStatus("Briefing saved to your private Daily Briefings records.");
    } catch { setStatus("Could not confirm the save. Retry to check or save the same briefing."); }
    finally { setSaving(false); }
  }
  function readSlide() {
    if (!snapshot || !activeModule || !("speechSynthesis" in window)) { setStatus("Read aloud is not supported by this browser."); return; }
    const voice = window.speechSynthesis.getVoices().find(v => v.localService && v.lang.startsWith("en"));
    if (!voice) { setStatus("No on-device English voice is available. Private data will not be sent to an online voice."); return; }
    setPlaying(false);
    const utterance = new SpeechSynthesisUtterance(activeModule.name + ". " + sectionSummary(activeModule,snapshot));
    utterance.voice = voice; window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance);
    setStatus("");
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (player.current?.requestFullscreen) await player.current.requestFullscreen();
      else setStatus("Fullscreen isn't supported here. Rotate your phone or use the normal presentation view.");
    } catch { setStatus("Fullscreen is unavailable in this browser."); }
  }
  if (!client || !owner) return <div className="mx-auto max-w-4xl p-6"><h1 className="text-2xl font-semibold">Briefing Mode</h1><p className="mt-3 text-muted-foreground">Sign in with your Supabase account to brief your private records. Demo data is not used.</p><Button asChild className="mt-4"><Link href="/">Back to overview</Link></Button></div>;
  return <div className="briefing-player mx-auto max-w-6xl space-y-5 px-4 py-6 lg:px-8" ref={player}>
    {!snapshot ? <>
      <header><Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4"/> Overview</Link><h1 className="mt-3 flex items-center gap-3 text-3xl font-semibold tracking-tight"><Presentation className="size-7 text-primary"/> Briefing Mode</h1><p className="mt-2 text-sm text-muted-foreground">Present the saved records from your Life Dashboard. Choose your sections and dates; generated from Supabase when you start.</p></header>
      <div className="grid gap-5 lg:grid-cols-[1fr_19rem]">
        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Sections · {selected.length} of {BRIEFING_MODULES.length}</h2><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={()=>setSelected(BRIEFING_MODULES.map(m=>m.code))}>Select all</Button><Button variant="ghost" size="sm" onClick={()=>setSelected([])}>Clear</Button></div></div>
          <div className="grid gap-2 sm:grid-cols-2">{BRIEFING_MODULES.map(m=><label key={m.code} className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3 hover:bg-accent/60"><input type="checkbox" className="size-4 accent-indigo-600" checked={selected.includes(m.code)} onChange={e=>setSelected(old=>e.target.checked?[...old,m.code]:old.filter(code=>code!==m.code))}/><m.icon className="size-4 shrink-0 text-muted-foreground"/><span className="text-sm font-medium">{m.name}</span></label>)}</div>
        </section>
        <section className="h-fit space-y-5 rounded-xl border bg-card p-5">
          <div><h2 className="font-semibold">Date range</h2><div className="mt-3 grid grid-cols-2 gap-2">{PERIODS.map(p=><Button key={p.value} variant={period===p.value?"default":"outline"} size="sm" onClick={()=>setPeriod(p.value)} aria-pressed={period===p.value}>{p.label}</Button>)}</div>
          {period==="custom"&&<div className="mt-3 space-y-2">{(["start","end"] as const).map(key=><label key={key} className="block text-sm capitalize">{key}<input className="mt-1 block w-full rounded-md border p-2" type="date" value={custom[key]} onChange={e=>setCustom(v=>({...v,[key]:e.target.value}))}/></label>)}</div>}
          <p className="mt-3 text-xs text-muted-foreground">{range ? `${range.start} to ${range.end} · Central time` : "All saved dates"}. Ongoing inventories are not date-filtered.</p>{!valid&&<p role="alert" className="mt-2 text-sm text-destructive">Choose a valid start and end date.</p>}</div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={autoplay} onChange={e=>setAutoplay(e.target.checked)}/> Automatic advance</label>
          <label className="block text-sm">Time per slide<select className="mt-1 block w-full rounded-md border bg-background p-2" value={seconds} onChange={e=>setSeconds(Number(e.target.value))}>{[15,20,30].map(s=><option key={s} value={s}>{s} seconds</option>)}</select></label>
          <Button size="lg" className="w-full" disabled={!selected.length||!valid||loading} onClick={()=>void start()}><Play/>{loading?"Loading records…":"Start briefing"}</Button>
          <p className="text-xs text-muted-foreground">No AI-generated advice or external live feeds. Empty or unreadable sources are identified on each slide.</p>
        </section>
      </div>
    </> : activeModule && <>
      <div className="briefing-screen space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="ghost" onClick={backToSetup} disabled={saving||loading}><ArrowLeft/> Setup</Button><div className="flex flex-wrap gap-1"><Button variant="outline" size="sm" disabled={loading||saving} onClick={()=>void start(true)}><RefreshCw/>{loading?"Refreshing…":"Refresh"}</Button><Button variant="outline" size="sm" disabled={saving||saved||loading} onClick={()=>void save()}>{saved?<Check/>:<Save/>}{saved?"Saved":saving?"Saving…":"Save"}</Button><Button variant="outline" size="sm" onClick={()=>{setPlaying(false);if("speechSynthesis" in window)window.speechSynthesis.cancel();window.print();}}><Download/> PDF / print</Button><Button variant="outline" size="sm" onClick={()=>void fullscreen()}><Maximize/> Full screen</Button></div></div>
        <Slide module={activeModule} snapshot={snapshot} number={index+1} total={deck.length}/>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2"><Button variant="outline" size="sm" disabled={index===0} onClick={()=>setIndex(i=>i-1)}><ChevronLeft/> Previous</Button><Button size="sm" disabled={index===deck.length-1} onClick={()=>setIndex(i=>i+1)}>Next <ChevronRight/></Button></div>
          <div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={deck.length===1} onClick={()=>{if(index===deck.length-1)setIndex(0);setPlaying(p=>index===deck.length-1||!p);}}>{playing&&index<deck.length-1?<Pause/>:<Play/>}{index===deck.length-1?"Replay":playing?"Pause":"Auto play"}</Button><Button size="sm" variant="outline" onClick={readSlide}><Volume2/> Read aloud</Button></div>
        </div>
        <label className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">Jump to section<select className="min-w-0 flex-1 rounded-md border bg-background p-2 text-foreground" value={index} onChange={e=>setIndex(Number(e.target.value))}>{deck.map((m,i)=><option key={m.code} value={i}>{i+1}. {m.name}</option>)}</select></label>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{width:`${100*(index+1)/deck.length}%`}}/></div>
        <p className="text-xs text-muted-foreground">Arrow keys: previous / next · Space: play / pause. Saved data as read at {new Date(snapshot.generatedAt).toLocaleString("en-US",{timeZone:"America/Chicago",timeZoneName:"short"})}.</p>
      </div>
      <div className="briefing-print hidden">{deck.map((m,i)=><Slide key={m.code} module={m} snapshot={snapshot} number={i+1} total={deck.length}/>)}</div>
    </>}
    {status&&<p role="status" className="rounded-lg border bg-card p-3 text-sm">{status}</p>}
  </div>;
}

function Slide({module,snapshot,number,total}:{module:DashboardModule;snapshot:BriefingSnapshot;number:number;total:number}) {
  const results = module.tables.map(table=>snapshot.tables[table]);
  const unready = results.filter(r=>!r||r.count===null).length;
  return <article className="briefing-slide dark min-w-0 rounded-2xl border border-white/10 bg-[#10182d] p-5 text-slate-100 sm:p-8">
    <header className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-400/15 text-indigo-300"><module.icon className="size-6"/></div><div><p className="text-xs font-medium uppercase tracking-widest text-indigo-300">{module.group} · Life briefing</p><h1 className="mt-1 text-2xl font-semibold leading-tight tracking-tight sm:text-4xl">{module.name}</h1></div></div><span className="shrink-0 text-xs tabular-nums text-slate-400">{number} / {total}</span></header>
    <p className="mt-4 text-sm text-slate-300">{module.description} {snapshot.range ? `${snapshot.range.start} – ${snapshot.range.end} (CT)` : "All saved dates"}</p>
    <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{module.tables.map(table=>{
      const result=snapshot.tables[table];
      return <section key={table} className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-4">
        <h2 className="text-sm font-medium text-slate-200">{TABLES[table].label}</h2><div className="mt-2 flex items-baseline gap-2"><span className="text-4xl font-semibold tabular-nums">{result?.count??"—"}</span><span className="text-xs text-slate-400">records</span></div>
        <p className="mt-1 text-xs text-slate-400">{result?.scope??"Unavailable"}</p>
        {result?.metrics&&<div className="mt-4 grid grid-cols-3 gap-1">{result.metrics.map(m=><div key={m.label} className="rounded-lg bg-white/5 p-2"><p className="text-lg font-semibold tabular-nums">{m.value}</p><p className="text-[11px] text-slate-300">{m.label}</p></div>)}</div>}
        {result?.count===null||!result?<p className="mt-4 text-sm text-amber-300">Could not read this source.</p>:result.count===0?<p className="mt-4 text-sm text-slate-400">No matching saved records.</p>:result.items.length?<ul className="mt-4 divide-y divide-white/10">{result.items.map((item,i)=><li key={i} className="break-words py-2 first:pt-0"><p className="text-sm font-medium">{item.title}</p>{item.detail&&<p className="mt-1 text-xs text-slate-400">{item.detail}</p>}</li>)}</ul>:<p className="mt-4 text-sm text-slate-400">Details omitted for privacy or no open tasks.</p>}
        {result?.items.length ? <p className="mt-2 text-xs text-slate-400">{table==="tasks"&&result.metrics?"Up to 3 open tasks by due date":"Up to 3 saved records"}</p>:null}
      </section>;
    })}</div>
    <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4"><p className="text-xs text-slate-400">{unready ? `${unready} source(s) unavailable · refresh to retry` : "Record-based summary · not a live external feed"}</p><Link className="briefing-detail inline-flex items-center gap-2 text-sm font-medium text-indigo-300 hover:underline" href={module.href}>Open section <ArrowRight className="size-4"/></Link></footer>
  </article>;
}
