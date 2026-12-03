"use client";

import { useTheme } from "@/shared/hooks/useTheme";
import { cn } from "@/shared/utils/cn";

export default function ThemeToggle({ className, variant = "default" }) {
  const { isDark, toggleTheme } = useTheme();

  const variants = {
    default: cn(
      "flex items-center justify-center size-8 shrink-0 rounded-md",
      "text-text-muted hover:text-text-main",
      "hover:bg-surface-3 transition-colors duration-150 ease-out cursor-pointer"
    ),
    card: cn(
      "flex items-center justify-center size-8 shrink-0 rounded-md",
      "bg-surface hover:bg-surface-3",
      "border border-border",
      "text-text-muted hover:text-text-main",
      "transition-colors duration-150 ease-out cursor-pointer group"
    ),
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(variants[variant] || variants.default, "focus-visible:outline-none focus-visible:shadow-focus", className)}
      aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
      title={`Switch to ${isDark ? "light" : "dark"} mode`}
    >
      <span aria-hidden="true"
        className={cn(
          "material-symbols-outlined text-[18px]",
          variant === "card" && "transition-transform duration-150 motion-reduce:transition-none motion-safe:group-hover:rotate-12"
        )}
      >
        {isDark ? "light_mode" : "dark_mode"}
      </span>
    </button>
  );
}
