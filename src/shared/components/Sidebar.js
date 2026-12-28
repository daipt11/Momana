"use client";

import PropTypes from "prop-types";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import { APP_CONFIG } from "@/shared/constants/config";

const navItems = [
  { href: "/dashboard/endpoint", label: "Endpoint & Key", icon: "vpn_key" },
  { href: "/dashboard/providers", label: "Providers", icon: "dns" },
  { href: "/dashboard/combos", label: "Combo", icon: "layers" },
  { href: "/dashboard/usage", label: "Usage", icon: "bar_chart" },
];

const systemItems = [
  { href: "/dashboard/settings/pricing", label: "Pricing", icon: "payments" },
  { href: "/dashboard/profile", label: "Settings", icon: "settings" },
];

export default function Sidebar({ onClose }) {
  const pathname = usePathname();
  const isActive = (href) => {
    if (href === "/dashboard/endpoint") {
      return pathname === "/dashboard" || pathname.startsWith("/dashboard/endpoint");
    }
    return pathname.startsWith(href);
  };

  const renderLink = ({ href, label, icon }) => {
    const active = isActive(href);
    return (
      <Link
        key={href}
        href={href}
        onClick={onClose}
        aria-label={label}
        title={label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "sidebar-link flex h-10 shrink-0 items-center gap-3 rounded-full px-4 text-sm transition-colors focus-visible:outline-none focus-visible:shadow-focus",
          active
            ? "bg-primary font-semibold text-on-primary"
            : "text-text-muted hover:bg-surface-3 hover:text-text-main"
        )}
      >
        <span className="material-symbols-outlined" aria-hidden="true">{icon}</span>
        <span className="sidebar-label">{label}</span>
      </Link>
    );
  };

  return (
    <aside className="dashboard-sidebar sticky top-0 flex h-dvh min-h-0 shrink-0 flex-col border-r border-border bg-sidebar text-text-main">
      <Link href="/dashboard" aria-label={APP_CONFIG.name} title={APP_CONFIG.name} onClick={onClose} className="sidebar-brand flex h-16 shrink-0 items-center gap-2 rounded-lg px-6 focus-visible:outline-none focus-visible:shadow-focus">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-on-primary" aria-hidden="true">
          <span className="material-symbols-outlined">hub</span>
        </span>
        <span className="sidebar-label font-heading text-xl font-bold">{APP_CONFIG.name}</span>
      </Link>

      <nav aria-label="Main navigation" className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
        <div className="flex flex-col gap-1">{navItems.map(renderLink)}</div>
        <div className="flex flex-col gap-1">
          <p className="sidebar-label mb-1 px-4 text-xs font-medium uppercase tracking-wider text-text-muted">System</p>
          {systemItems.map(renderLink)}
        </div>
      </nav>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-3 py-4">
        <span className="sidebar-label pl-3 text-xs tabular-nums text-text-muted">v{APP_CONFIG.version}</span>
      </div>
    </aside>
  );
}

Sidebar.propTypes = {
  onClose: PropTypes.func,
};
