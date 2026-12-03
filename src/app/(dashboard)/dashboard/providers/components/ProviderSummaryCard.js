import Link from "next/link";
import { Badge, Card } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { FREE_PROVIDERS, OAUTH_PROVIDERS, WEB_COOKIE_PROVIDERS } from "@/shared/constants/providers";

export default function ProviderSummaryCard({
  provider, href, iconSrc, total, modelCount, status, hasError, toggle, isCustom,
}) {
  const isOAuth = !!(OAUTH_PROVIDERS[provider.id] || FREE_PROVIDERS[provider.id] || provider.authModes?.includes("oauth"));
  const authLabel = provider.noAuth ? "No auth"
    : isOAuth ? "OAuth"
    : (provider.authType === "cookie" || WEB_COOKIE_PROVIDERS[provider.id]) ? "Cookie"
    : "API key";

  return (
    <Card
      padding="none"
      className={`relative min-w-0 transition-colors hover:bg-surface-2 ${hasError ? "border-l-4 border-l-danger" : ""}`}
    >
      <Link
        href={href}
        className="flex h-full min-w-0 flex-col gap-4 rounded-xl p-4 focus-visible:outline-none focus-visible:shadow-focus"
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
            <h3 className="font-heading text-base font-semibold leading-snug [overflow-wrap:anywhere]">
              {provider.name || provider.id}
            </h3>
            <div className="mt-1 flex flex-wrap gap-1">
              <Badge variant={isOAuth ? "primary" : "neutral"} className="rounded">
                {authLabel}
              </Badge>
              {isCustom && <Badge className="rounded">Custom</Badge>}
            </div>
          </div>
        </div>
        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-2">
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
      {toggle && <div className="absolute right-4 top-4">{toggle}</div>}
    </Card>
  );
}
