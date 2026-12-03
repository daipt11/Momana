"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG } from "@/shared/constants/config";
import useSettingsStore from "@/store/settingsStore";

const navItems = [
  { href: "/dashboard/endpoint", label: "Endpoint & Key", icon: "api" },
  { href: "/dashboard/providers", label: "Providers", icon: "dns" },
  // { href: "/dashboard/basic-chat", label: "Basic Chat", icon: "chat" }, // Hidden
  { href: "/dashboard/combos", label: "Combo", icon: "layers" },
  { href: "/dashboard/usage", label: "Usage", icon: "bar_chart" },
  { href: "/dashboard/cli-tools", label: "CLI Tools", icon: "terminal" },
  { href: "/dashboard/skills", label: "Skills", icon: "extension" },
];

const debugItems = [
  { href: "/dashboard/console-log", label: "Console Log", icon: "terminal" },
  { href: "/dashboard/translator", label: "Translator", icon: "translate" },
];

const systemItems = [
  { href: "/dashboard/proxy-pools", label: "Proxy Pools", icon: "lan" },
];

export default function Sidebar({ onClose }) {
  const pathname = usePathname();
  const [enableTranslator, setEnableTranslator] = useState(false);

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data?.enableTranslator) setEnableTranslator(true);
    });
  }, []);

  const isActive = (href) => {
    if (href === "/dashboard/endpoint") {
      return pathname === "/dashboard" || pathname.startsWith("/dashboard/endpoint");
    }
    return pathname.startsWith(href);
  };

  return (
    <>
      <aside className="dashboard-sidebar flex h-full min-h-0 shrink-0 flex-col bg-sidebar text-text-main">
        {/* Product mark and name */}
        <div className="shrink-0">
          <Link href="/dashboard" aria-label={APP_CONFIG.name} title={APP_CONFIG.name} onClick={onClose} className="sidebar-brand flex h-12 items-center gap-2 px-5 rounded-brand focus-visible:outline-none focus-visible:shadow-focus">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <path d="m7.5 12 3 3 6-6" />
            </svg>
            <span className="sidebar-label text-sm font-semibold text-text-main">{APP_CONFIG.name}</span>
            <span className="sidebar-label ml-auto text-xs text-text-muted tabular-nums">v{APP_CONFIG.version}</span>
          </Link>
        </div>

        {/* Navigation */}
        <nav aria-label="Main navigation" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 pb-3 custom-scrollbar">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              aria-label={item.label}
              title={item.label}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={cn(
                "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                isActive(item.href)
                  ? "bg-surface-3 text-text-main"
                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
              )}
            >
              <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                {item.icon}
              </span>
              <span className="sidebar-label text-sm">{item.label}</span>
            </Link>
          ))}

          {/* System section */}
          <div className="mt-auto flex flex-col gap-1 pt-8">
            <p className="sidebar-label px-3 text-xs text-text-subtle mb-3">
              System
            </p>

            {systemItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                aria-label={item.label}
                title={item.label}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                  isActive(item.href)
                    ? "bg-surface-3 text-text-main"
                    : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                )}
              >
                <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="sidebar-label text-sm">{item.label}</span>
              </Link>
            ))}

            {/* Debug items (inside System section, before Settings) */}
            {debugItems.map((item) => {
              const show = item.href !== "/dashboard/translator" || enableTranslator;
              return show ? (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  aria-label={item.label}
                  title={item.label}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={cn(
                    "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                    isActive(item.href)
                      ? "bg-surface-3 text-text-main"
                      : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                  )}
                >
                  <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="sidebar-label text-sm">{item.label}</span>
                </Link>
              ) : null;
            })}

            {/* Settings */}
            <Link
              href="/dashboard/profile"
              onClick={onClose}
              aria-label="Settings"
              title="Settings"
              aria-current={isActive("/dashboard/profile") ? "page" : undefined}
              className={cn(
                "sidebar-link flex h-9 shrink-0 items-center gap-2 px-3 rounded-brand text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                isActive("/dashboard/profile")
                  ? "bg-surface-3 text-text-main"
                  : "text-text-muted hover:bg-surface-2 hover:text-text-main"
              )}
            >
              <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                settings
              </span>
              <span className="sidebar-label text-sm">Settings</span>
            </Link>
          </div>
        </nav>

      </aside>
    </>
  );
}

Sidebar.propTypes = {
  onClose: PropTypes.func,
};
