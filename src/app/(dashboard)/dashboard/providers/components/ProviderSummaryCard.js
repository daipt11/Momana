import Link from "next/link";
import { Badge, Card } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { FREE_PROVIDERS, OAUTH_PROVIDERS, WEB_COOKIE_PROVIDERS } from "@/shared/constants/providers";

export const PROVIDER_AUTH_LABELS = { oauth: "OAuth", apikey: "API key", cookie: "Cookie", none: "No auth" };

export function getProviderAuthModes(provider) {
  if (provider.noAuth) return ["none"];
  if (provider.authModes?.length) return provider.authModes;
  if (OAUTH_PROVIDERS[provider.id] || FREE_PROVIDERS[provider.id]) return ["oauth"];
  if (provider.authType === "cookie" || WEB_COOKIE_PROVIDERS[provider.id]) return ["cookie"];
  return ["apikey"];
}

export default function ProviderSummaryCard({
  provider, href, iconSrc, total, modelCount, status, statusTone, hasError, toggle, isCustom, services = [],
}) {
  const statusColor = hasError ? "bg-danger" : statusTone === "success" ? "bg-success" : "bg-text-muted";

  return (
    <Card
      padding="none"
      className={`relative flex min-w-0 flex-col transition-colors hover:bg-surface-2 ${hasError ? "border-l-4 border-l-danger" : ""}`}
    >
      <Link
        href={href}
        className="flex min-w-0 flex-1 flex-col gap-4 rounded-xl p-4 focus-visible:outline-none focus-visible:shadow-focus"
      >
        <div className={`flex min-w-0 items-start gap-2 ${toggle ? "pr-10" : ""}`}>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-3" aria-hidden="true">
            <ProviderIcon
              src={iconSrc}
              alt=""
              size={28}
              className="rounded-md object-contain"
              fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
              fallbackColor={provider.color}
            />
          </div>
          <div className="min-w-0">
            <h2 className="font-heading text-xl font-semibold leading-snug [overflow-wrap:anywhere]">
              {provider.name || provider.id}
              <span aria-hidden="true" className={`ml-2 inline-block size-2 rounded-full align-middle ${statusColor}`} />
            </h2>
            <div className="mt-1 flex flex-wrap gap-1">
              {getProviderAuthModes(provider).map((mode) => (
                <Badge key={mode} variant={mode === "oauth" ? "primary" : "neutral"} className="rounded">
                  {PROVIDER_AUTH_LABELS[mode] || mode}
                </Badge>
              ))}
              {isCustom && <Badge className="rounded">Custom</Badge>}
            </div>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-text-muted">
            <span>{total} account{total === 1 ? "" : "s"}</span>
            {modelCount !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span>{modelCount === 0 ? "No models" : `${modelCount} model${modelCount === 1 ? "" : "s"}`}</span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1 text-xs">{status}</div>
        </div>
      </Link>
      {services.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-4">
          {services.map((service) => service.href && service.href !== href ? (
            <Link
              key={service.id}
              href={service.href}
              aria-label={`${provider.name || provider.id}: ${service.label}`}
              className="rounded-full border border-border px-2 py-0.5 text-xs text-text-muted hover:border-primary hover:text-text-main focus-visible:outline-none focus-visible:shadow-focus"
            >
              {service.label}
            </Link>
          ) : (
            <Badge key={service.id}>{service.label}</Badge>
          ))}
        </div>
      )}
      {toggle && <div className="absolute right-4 top-4">{toggle}</div>}
    </Card>
  );
}
