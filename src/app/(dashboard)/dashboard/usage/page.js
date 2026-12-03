"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { CardSkeleton, Select, PageHeader } from "@/shared/components";
import UsageStats from "@/shared/components/UsageStats";
import RequestDetailsTab from "./components/RequestDetailsTab";
import RequestLog from "./components/RequestLog";
import styles from "./usage.module.css";

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "60d", label: "60D" },
  { value: "all", label: "All" },
];

export default function UsagePage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <UsageContent />
    </Suspense>
  );
}

function UsageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [period, setPeriod] = useState("today");

  const tabFromUrl = searchParams.get("tab");
  const activeTab = tabFromUrl && ["overview", "logs", "details"].includes(tabFromUrl)
    ? tabFromUrl
    : "overview";

  const handleTabChange = (value) => {
    if (value === activeTab) return;
    const params = new URLSearchParams(searchParams);
    params.set("tab", value);
    router.push(`/dashboard/usage?${params.toString()}`, { scroll: false });
  };

  return (
    <div className={`${styles.content} min-w-0`}>
      <PageHeader title="Usage" subtitle="Estimated, not actual billing" actions={(
        <>
          {activeTab === "overview" && (
            <Select
              aria-label="Usage period"
              options={PERIODS}
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              className="w-full sm:w-32"
              selectClassName="sm:h-10"
            />
          )}
          <nav aria-label="Usage views" className="flex w-full gap-1 rounded-lg border border-border bg-field p-1 sm:w-auto">
            {[{ value: "overview", label: "Overview" }, { value: "details", label: "Details" }].map((tab) => (
              <button
                key={tab.value}
                type="button"
                aria-current={activeTab === tab.value ? "page" : undefined}
                onClick={() => handleTabChange(tab.value)}
                className={`min-h-9 flex-1 rounded-md px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:shadow-[var(--shadow-focus)] ${activeTab === tab.value ? "bg-primary text-on-primary" : "text-text-muted hover:bg-surface-3 hover:text-text-main"}`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </>
      )} />
      <div className="flex min-w-0 flex-col gap-6">
        {activeTab === "overview" && (
          <Suspense fallback={<CardSkeleton />}>
            <UsageStats
              period={period}
              setPeriod={setPeriod}
              hidePeriodSelector
              recentRequests={<RequestLog onViewAll={() => handleTabChange("logs")} />}
            />
          </Suspense>
        )}
        {activeTab === "logs" && <div className={styles.requestLog}><RequestLog /></div>}
        {activeTab === "details" && <RequestDetailsTab />}
      </div>
    </div>
  );
}
