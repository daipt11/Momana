"use client";

import Card from "./Card";

// Only show fields user actually cares about
const FIELD_SCHEMA = {
  mode:             { label: "Mode",       format: (v) => v },
  defaultModel:     { label: "Model",      format: (v) => v, mono: true },
  baseUrl:          { label: "Endpoint",   format: (v) => v, isLink: true, mono: true },
  costPerQuery:     { label: "Cost / call", format: (v) => v === 0 ? "Free" : `$${v.toFixed(4)}` },
  pricingUrl:       { label: "Pricing",    format: () => "View pricing", isLink: true },
  freeTier:         { label: "Free tier",  format: (v) => v },
  freeMonthlyQuota: { label: "Free quota",  format: (v) => v === 0 ? "—" : v >= 999999 ? "Unlimited" : `${v.toLocaleString()} / mo` },
  searchTypes:      { label: "Types",      format: (v) => v.join(", ") },
  formats:          { label: "Formats",    format: (v) => v.join(", ") },
  maxMaxResults:    { label: "Max results", format: (v) => v },
  maxCharacters:    { label: "Max chars",  format: (v) => v.toLocaleString() },
};

export default function ProviderInfoCard({ config, provider, title = "Provider Info" }) {
  if (!config) return null;

  const rows = Object.entries(FIELD_SCHEMA)
    .filter(([key]) => config[key] !== undefined && config[key] !== null && config[key] !== "")
    .map(([key, schema]) => ({
      key,
      label: schema.label,
      value: schema.format(config[key]),
      isLink: schema.isLink,
      mono: schema.mono,
      raw: config[key],
    }));

  const signupUrl = provider?.notice?.apiKeyUrl || provider?.website;
  const noticeText = provider?.notice?.text;

  return (
    <Card padding="none" className="min-w-0 p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold">{title}</h2>
        {signupUrl && (
          <a
            href={signupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary-ink hover:underline inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-sm">open_in_new</span>
            Get API Key
          </a>
        )}
      </div>
      <dl className="divide-y divide-border rounded-lg border border-border bg-field">
        {rows.map((r) => (
          <div key={r.key} className="flex min-w-0 items-baseline gap-2 px-3 py-2">
            <dt className="w-20 shrink-0 text-xs text-text-muted">{r.label}</dt>
            <dd className="min-w-0">
              {r.isLink ? (
                <a
                  href={r.raw}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`text-sm text-primary-ink hover:underline [overflow-wrap:anywhere] ${r.mono ? "font-mono" : ""}`}
                >
                  {r.value}
                </a>
              ) : (
                <span className={`text-sm text-text-main tabular-nums [overflow-wrap:anywhere] ${r.mono ? "font-mono" : ""}`}>
                  {r.value}
                </span>
              )}
            </dd>
          </div>
        ))}
        {noticeText && (
          <div className="flex min-w-0 items-baseline gap-2 px-3 py-2">
            <dt className="w-20 shrink-0 text-xs text-text-muted">Notice</dt>
            <dd className="min-w-0 text-sm leading-relaxed text-text-main">{noticeText}</dd>
          </div>
        )}
      </dl>
    </Card>
  );
}
