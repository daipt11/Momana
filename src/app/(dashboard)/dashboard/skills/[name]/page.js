import { notFound } from "next/navigation";
import { getOverview } from "@/lib/skills/service.js";
import SkillDetailClient from "./SkillDetailClient";

export const dynamic = "force-dynamic";

export default async function SkillDetailPage({ params }) {
  const { name } = await params;
  const overview = await getOverview();
  const skill = overview.skills.find((entry) => entry.name === decodeURIComponent(name));
  if (!skill) notFound();
  // node:sqlite rows have a null prototype, which React cannot pass to a client component.
  return <SkillDetailClient skill={structuredClone(skill)} targets={structuredClone(overview.targets)} />;
}
