import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MODULES, MODULE_GROUPS } from "@/lib/modules";

export function SectionsDirectory() {
  return <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-10">
    <h1 className="text-2xl font-semibold tracking-tight">Life Dashboard sections</h1>
    <p className="text-muted-foreground mt-1 text-sm">{MODULES.length} sections. Browse your stored information, tasks and journal.</p>
    <div className="mt-7 space-y-7">
      {MODULE_GROUPS.map(group => <section key={group}>
        <h2 className="text-muted-foreground mb-3 text-sm font-medium">{group}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {MODULES.filter(m => m.group === group).map(module => <Link href={module.href} key={module.code} className="bg-card hover:border-primary/60 flex items-start gap-3 rounded-xl border p-4 transition-colors">
            <span className="bg-primary/10 text-primary grid size-9 shrink-0 place-items-center rounded-lg"><module.icon className="size-5"/></span>
            <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold leading-snug">{module.name}</h3><p className="text-muted-foreground mt-1 text-xs leading-relaxed">{module.description}</p></div>
            <ChevronRight className="text-muted-foreground size-4 shrink-0"/>
          </Link>)}
        </div>
      </section>)}
    </div>
  </div>;
}
