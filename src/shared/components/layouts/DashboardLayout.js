"use client";

import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useNotificationStore } from "@/store/notificationStore";
import Sidebar from "../Sidebar";
import Header from "../Header";

function subscribeSidebar(callback) {
  window.addEventListener("sidebar-collapse-change", callback);
  return () => window.removeEventListener("sidebar-collapse-change", callback);
}

function getSidebarCollapsed() {
  return document.documentElement.dataset.sidebarCollapsed === "true";
}

function getToastStyle(type) {
  if (type === "success") {
    return {
      color: "text-success",
      icon: "check_circle",
    };
  }
  if (type === "error") {
    return {
      color: "text-danger",
      icon: "error",
    };
  }
  if (type === "warning") {
    return {
      color: "text-warning",
      icon: "warning",
    };
  }
  return {
    color: "text-info",
    icon: "info",
  };
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarCollapsed = useSyncExternalStore(subscribeSidebar, getSidebarCollapsed, () => false);
  const pathname = usePathname();
  const mobileSidebarRef = useRef(null);
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);

  const toggleSidebar = () => {
    const collapsed = !getSidebarCollapsed();
    document.documentElement.dataset.sidebarCollapsed = String(collapsed);
    try {
      localStorage.setItem("sidebar-collapsed", String(collapsed));
    } catch { /* Storage can be unavailable in private browsing. */ }
    window.dispatchEvent(new Event("sidebar-collapse-change"));
  };

  useEffect(() => {
    if (!sidebarOpen) return;
    const opener = document.activeElement;
    mobileSidebarRef.current.querySelector("a[href]")?.focus();
    const handleKeyDown = (event) => {
      // A dialog opened from the sidebar takes Escape first and marks it handled.
      if (event.key === "Escape" && !event.defaultPrevented) setSidebarOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      opener?.focus();
    };
  }, [sidebarOpen]);

  // Preload heavy usage charts in background when browser is idle
  useEffect(() => {
    const preload = () => {
      import("@/shared/components/UsageStats").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/UsageChart").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/ProviderBarChart").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/TopModelsChart").catch(() => {});
    };
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(preload, { timeout: 4000 });
        return () => window.cancelIdleCallback(id);
      }
      const timer = setTimeout(preload, 2500);
      return () => clearTimeout(timer);
    }
  }, []);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-text-main focus:shadow-focus focus:outline-none"
      >
        Skip to content
      </a>
      <div className="fixed top-20 right-4 z-[80] flex w-[min(92vw,380px)] flex-col gap-2">
        {notifications.map((n) => {
          const style = getToastStyle(n.type);
          return (
            <div
              key={n.id}
              role={n.type === "error" ? "alert" : "status"}
              className="rounded-brand-lg border border-border bg-surface px-3 py-2 text-text-main shadow-elevated"
            >
              <div className="flex items-start gap-2">
                <span aria-hidden="true" className={`material-symbols-outlined !text-[18px] leading-5 ${style.color}`}>{style.icon}</span>
                <div className="min-w-0 flex-1">
                  {n.title ? <p className="text-xs font-semibold mb-0.5">{n.title}</p> : null}
                  <p className="text-xs whitespace-pre-wrap break-words">{n.message}</p>
                </div>
                {n.dismissible ? (
                  <button
                    type="button"
                    onClick={() => removeNotification(n.id)}
                    className="rounded-brand text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:shadow-focus"
                    aria-label="Dismiss notification"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined !text-[16px]">close</span>
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar - Desktop */}
      <div className="hidden lg:flex">
        <Sidebar />
      </div>

      {/* Sidebar - Mobile */}
      <div
        ref={mobileSidebarRef}
        inert={!sidebarOpen}
        className={`fixed inset-y-0 left-0 z-50 transform lg:hidden transition-transform duration-250 motion-reduce:transition-none ease-in-out ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar onClose={() => setSidebarOpen(false)} />
      </div>

      {/* Main content */}
      <main className="relative isolate flex flex-col flex-1 h-full min-w-0 min-h-0">
        <Header onMenuClick={() => setSidebarOpen(true)} sidebarCollapsed={sidebarCollapsed} onSidebarToggle={toggleSidebar} />
        <div id="main-content" tabIndex={-1} className={`flex-1 min-h-0 bg-bg p-4 sm:p-6 custom-scrollbar ${pathname === "/dashboard/basic-chat" ? "flex flex-col overflow-hidden" : "overflow-y-auto"}`}>
          <div className={`${pathname === "/dashboard/basic-chat" ? "flex-1 min-h-0 w-full h-full flex flex-col" : "w-full"}`}>{children}</div>
        </div>
      </main>
    </div>
  );
}
