"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import PropTypes from "prop-types";
import ProviderIcon from "@/shared/components/ProviderIcon";
import ThemeToggle from "@/shared/components/ThemeToggle";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import { MEDIA_PROVIDER_KINDS, AI_PROVIDERS } from "@/shared/constants/providers";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import Badge from "./Badge";
import LanguageSwitcher from "./LanguageSwitcher";

const getPageInfo = (pathname) => {
  if (!pathname) return { title: "", breadcrumbs: [] };

  // Media provider detail: /dashboard/media-providers/[kind]/[id]
  const mediaDetailMatch = pathname.match(/\/media-providers\/([^/]+)\/([^/]+)$/);
  if (mediaDetailMatch) {
    const kindId = mediaDetailMatch[1];
    const providerId = mediaDetailMatch[2];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    const provider = AI_PROVIDERS[providerId];
    return {
      title: provider?.name || providerId,
      breadcrumbs: [
        { label: "Media Providers", href: "/dashboard/providers" },
        { label: kindConfig?.label || kindId, href: `/dashboard/media-providers/${kindId}` },
        { label: provider?.name || providerId, image: getProviderIconSrc(providerId) },
      ],
    };
  }

  // Media provider kind: /dashboard/media-providers/[kind]
  const mediaKindMatch = pathname.match(/\/media-providers\/([^/]+)$/);
  if (mediaKindMatch) {
    const kindId = mediaKindMatch[1];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    return {
      title: kindConfig?.label || kindId,
      breadcrumbs: [],
    };
  }

  // Provider detail page: /dashboard/providers/[id]
  const providerMatch = pathname.match(/\/providers\/([^/]+)$/);
  if (providerMatch) {
    const providerId = providerMatch[1];
    const providerInfo =
      OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId];
    if (providerInfo) {
      return {
        title: providerInfo.name,
        breadcrumbs: [
          { label: "Providers", href: "/dashboard/providers" },
          {
            label: providerInfo.name,
            image: getProviderIconSrc(providerInfo.id),
          },
        ],
      };
    }
  }

  if (pathname.includes("/providers") && !pathname.includes("/media-providers"))
    return {
      title: "Providers",
      breadcrumbs: [],
    };
  if (pathname.includes("/combos"))
    return {
      title: "Combos",
      breadcrumbs: [],
    };
  if (pathname.includes("/usage"))
    return {
      title: "Usage & Analytics",
      breadcrumbs: [],
    };
  if (pathname.includes("/auth-files"))
    return {
      title: "Auth Files",
      breadcrumbs: [],
    };
  if (pathname.includes("/quota"))
    return {
      title: "Quota Tracker",
      breadcrumbs: [],
    };
  if (pathname.includes("/mitm"))
    return {
      title: "MITM Proxy",
      breadcrumbs: [],
    };
  if (pathname.includes("/token-saver"))
    return {
      title: "Token Saver",
      breadcrumbs: [],
    };
  if (pathname.includes("/basic-chat"))
    return {
      title: "Basic Chat",
      breadcrumbs: [],
    };
  if (pathname.includes("/cli-tools"))
    return {
      title: "CLI Tools",
      breadcrumbs: [],
    };
  if (pathname.includes("/proxy-pools"))
    return {
      title: "Proxy Pools",
      breadcrumbs: [],
    };
  if (pathname.includes("/skills"))
    return {
      title: "Skills",
      breadcrumbs: [],
    };
  if (pathname.includes("/endpoint"))
    return {
      title: "Endpoint & Key",
      breadcrumbs: [],
    };
  if (pathname.includes("/profile"))
    return {
      title: "Settings",
      breadcrumbs: [],
    };
  if (pathname.includes("/translator"))
    return {
      title: "Translator",
      breadcrumbs: [],
    };
  if (pathname.includes("/console-log"))
    return {
      title: "Console Log",
      breadcrumbs: [],
    };
  if (pathname === "/dashboard")
    return {
      title: "Endpoint & Key",
      breadcrumbs: [],
    };
  return { title: "", breadcrumbs: [] };
};

export default function Header({ onMenuClick, showMenuButton = true, sidebarCollapsed = false, onSidebarToggle }) {
  const pathname = usePathname();

  const { title, breadcrumbs } = getPageInfo(pathname);
  const [gatewayOnline, setGatewayOnline] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/health", { cache: "no-store", signal: controller.signal })
      .then(async (response) => setGatewayOnline(response.ok && (await response.json()).ok === true))
      .catch(() => {
        if (!controller.signal.aborted) setGatewayOnline(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <header className="z-20 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-bg px-4 max-sm:has-[input]:h-auto max-sm:has-[input]:flex-wrap max-sm:has-[input]:py-4 sm:gap-3 sm:px-6">
      {onSidebarToggle && (
        <button
          type="button"
          onClick={onSidebarToggle}
          aria-expanded={!sidebarCollapsed}
          aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
          title={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
          className="hidden size-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface hover:text-text-main focus-visible:outline-none focus-visible:shadow-focus lg:flex"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            {sidebarCollapsed ? "left_panel_open" : "left_panel_close"}
          </span>
        </button>
      )}
      {showMenuButton && (
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation"
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface hover:text-text-main focus-visible:outline-none focus-visible:shadow-focus lg:hidden"
        >
          <span aria-hidden="true" className="material-symbols-outlined">menu</span>
        </button>
      )}

      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary-ink">
        <span className="hidden shrink-0 sm:inline">Momana</span>
        {title && <span className="hidden sm:inline" aria-hidden="true">/</span>}
        {breadcrumbs.slice(0, -1).map(({ label, href }) => (
          <div key={href} className="hidden min-w-0 items-center gap-2 lg:flex">
            <Link href={href} className="truncate rounded-md hover:underline focus-visible:outline-none focus-visible:shadow-focus">
              {label}
            </Link>
            <span aria-hidden="true">/</span>
          </div>
        ))}
        {breadcrumbs.at(-1)?.image && (
          <ProviderIcon
            src={breadcrumbs.at(-1).image}
            alt=""
            size={18}
            className="hidden size-[18px] shrink-0 object-contain sm:block"
            fallbackText={title.slice(0, 2).toUpperCase()}
          />
        )}
        <span aria-current="page" title={title} className="truncate">{title}</span>
        {gatewayOnline !== null && (
          <Badge variant={gatewayOnline ? "success" : "error"} dot size="lg" className="ml-1 shrink-0 normal-case tracking-normal">
            <span className="sr-only lg:not-sr-only">{gatewayOnline ? "Gateway online" : "Gateway offline"}</span>
          </Badge>
        )}
      </nav>

      <HeaderSearch />
      <LanguageSwitcher compact />
      <ThemeToggle />
      <details
        className="relative shrink-0"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary").focus();
        }}
      >
        <summary
          aria-label="Profile"
          title="Profile"
          className="flex size-8 list-none items-center justify-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:shadow-focus"
        >
          <span aria-hidden="true" className="material-symbols-outlined">person</span>
        </summary>
        <div className="absolute right-0 top-full mt-2 w-40 rounded-xl border border-border bg-surface p-1 shadow-elevated">
          <Link
            href="/dashboard/profile"
            onClick={(event) => { event.currentTarget.closest("details").open = false; }}
            className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-surface-3 focus-visible:outline-none focus-visible:shadow-focus"
          >
            <span aria-hidden="true" className="material-symbols-outlined">settings</span>
            Settings
          </Link>
        </div>
      </details>
    </header>
  );
}

function HeaderSearch() {
  const visible = useHeaderSearchStore((s) => s.visible);
  const query = useHeaderSearchStore((s) => s.query);
  const placeholder = useHeaderSearchStore((s) => s.placeholder);
  const setQuery = useHeaderSearchStore((s) => s.setQuery);

  if (!visible) return null;

  return (
    <div className="relative w-full shrink-0 max-sm:order-last sm:w-36 lg:w-[220px]">
      <span aria-hidden="true" className="material-symbols-outlined absolute left-2 top-1/2 -translate-y-1/2 text-text-muted !text-[16px] pointer-events-none">
        search
      </span>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        className="w-full h-8 pl-7 pr-7 rounded-md border border-control-border bg-field text-sm placeholder:text-text-subtle focus:outline-none focus:shadow-focus transition-colors"
      />
      {query && (
        <button
          type="button"
          onClick={() => setQuery("")}
          className="absolute right-1 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main p-0.5 rounded-brand focus-visible:outline-none focus-visible:shadow-focus"
          aria-label="Clear search"
        >
          <span aria-hidden="true" className="material-symbols-outlined !text-[16px]">close</span>
        </button>
      )}
    </div>
  );
}

Header.propTypes = {
  onMenuClick: PropTypes.func,
  showMenuButton: PropTypes.bool,
  sidebarCollapsed: PropTypes.bool,
  onSidebarToggle: PropTypes.func,
};
