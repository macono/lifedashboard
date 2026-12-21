import { notFound } from "next/navigation";
import { FinanceOverview } from "@/components/finance/finance-overview";
import { ModuleView } from "@/components/sections/module-view";
import { RECORD_MODULES } from "@/lib/modules";

export const dynamicParams = false;
export function generateStaticParams() { return RECORD_MODULES.map(module => ({ section: module.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return { title: (RECORD_MODULES.find(module => module.slug === section)?.name ?? "Section") + " · Life Dashboard" };
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!RECORD_MODULES.some(module => module.slug === section)) notFound();
  if (section === "financial-overview") return <FinanceOverview/>;
  return <ModuleView key={section} slug={section}/>;
}
