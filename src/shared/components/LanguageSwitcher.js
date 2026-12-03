"use client";

import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { LOCALES, LOCALE_COOKIE, normalizeLocale } from "@/i18n/config";
import { onLocaleChange, reloadTranslations } from "@/i18n/runtime";

function getLocaleFromCookie() {
  if (typeof document === "undefined") return "en";
  const cookie = document.cookie
    .split(";")
    .find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  const value = cookie ? decodeURIComponent(cookie.split("=")[1]) : "en";
  return normalizeLocale(value);
}

// Locale display names are translated by runtime i18n
const getLocaleInfo = (locale) => {
  const locales = {
    "en": { name: "English" },
    "vi": { name: "Tiếng Việt" },
    "zh-CN": { name: "简体中文" },
    "zh-TW": { name: "繁體中文" },
    "ja": { name: "日本語" },
    "pt-BR": { name: "Português (Brasil)" },
    "pt-PT": { name: "Português (Portugal)" },
    "ko": { name: "한국어" },
    "es": { name: "Español" },
    "de": { name: "Deutsch" },
    "fr": { name: "Français" },
    "he": { name: "עברית" },
    "ar": { name: "العربية" },
    "ru": { name: "Русский" },
    "pl": { name: "Polski" },
    "cs": { name: "Čeština" },
    "nl": { name: "Nederlands" },
    "tr": { name: "Türkçe" },
    "uk": { name: "Українська" },
    "tl": { name: "Tagalog" },
    "id": { name: "Indonesia" },
    "th": { name: "ไทย" },
    "km": { name: "ខ្មែរ" },
    "hi": { name: "हिन्दी" },
    "bn": { name: "বাংলা" },
    "ur": { name: "اردو" },
    "ro": { name: "Română" },
    "sv": { name: "Svenska" },
    "it": { name: "Italiano" },
    "el": { name: "Ελληνικά" },
    "hu": { name: "Magyar" },
    "fi": { name: "Suomi" },
    "da": { name: "Dansk" },
    "no": { name: "Norsk" },
    "fa": { name: "فارسی" }
  };
  return locales[locale] || { name: locale };
};

export default function LanguageSwitcher({ className = "", isOpen: controlledOpen, onClose, hideTrigger = false, compact = false }) {
  const locale = useSyncExternalStore(onLocaleChange, getLocaleFromCookie, () => "en");
  const [isPending, setIsPending] = useState(false);
  const [internalOpen, setInternalOpen] = useState(false);
  const modalRef = useRef(null);

  const isControlled = typeof controlledOpen === "boolean";
  const isOpen = isControlled ? controlledOpen : internalOpen;
  const setIsOpen = useCallback((value, nextLocale = locale) => {
    if (isControlled) {
      if (!value && onClose) onClose(nextLocale);
    } else {
      setInternalOpen(value);
    }
  }, [isControlled, onClose, locale]);

  // Close modal when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (modalRef.current && !modalRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen, setIsOpen]);

  const handleSetLocale = async (nextLocale) => {
    if (nextLocale === locale || isPending) return;

    setIsPending(true);
    try {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: nextLocale }),
      });
      
      // Reload translations without full page reload
      await reloadTranslations();
      setIsOpen(false, nextLocale);
    } catch (err) {
      console.error("Failed to set locale:", err);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className={className}>
      {/* Trigger button */}
      {!hideTrigger && compact && (
        <div role="group" aria-label="Language" data-i18n-skip="true" className="flex gap-0.5 rounded-lg border border-border bg-surface p-0.5">
          {["en", "vi"].map((option) => (
            <button
              key={option}
              type="button"
              disabled={isPending}
              aria-pressed={option === locale}
              aria-label={getLocaleInfo(option).name}
              onClick={() => handleSetLocale(option)}
              className="h-7 rounded-md px-1.5 text-xs font-medium uppercase text-text-muted transition-colors hover:text-text-main focus-visible:outline-none focus-visible:shadow-focus aria-pressed:bg-primary aria-pressed:text-on-primary sm:px-2"
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {!hideTrigger && !compact && (
        <button
          onClick={() => setIsOpen(!isOpen)}
          disabled={isPending}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-text-muted hover:text-text-main hover:bg-surface-2 transition-colors focus-visible:outline-none focus-visible:shadow-focus cursor-pointer"
          title="Language"
          aria-label="Select language"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          data-i18n-skip="true"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">language</span>
          <span className="text-sm font-medium">{getLocaleInfo(locale).name}</span>
        </button>
      )}

      {/* Portal modal - renders at document.body to avoid parent layout constraints */}
      {isOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" data-i18n-skip="true">
          {/* Overlay */}
          <div
            className="absolute inset-0 bg-black/40 fade-in"
            onClick={() => setIsOpen(false)}
          />

          {/* Modal content */}
          <div
            ref={modalRef}
            className="relative w-full bg-surface border border-border rounded-xl shadow-[var(--shadow-elevated)] fade-in max-w-2xl flex flex-col max-h-[80vh]"
          >
            {/* Modal header */}
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="font-heading text-xl font-semibold text-text-main leading-snug">Select language</h2>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-md text-text-muted hover:bg-surface-2 hover:text-text-main transition-colors focus-visible:outline-none focus-visible:shadow-focus cursor-pointer"
                aria-label="Close"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Modal body - fixed grid columns, equal sizing */}
            <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-2">
                {LOCALES.map((item) => {
                  const active = locale === item;
                  const info = getLocaleInfo(item);
                  return (
                    <button
                      key={item}
                      onClick={() => handleSetLocale(item)}
                      disabled={isPending}
                      className={`flex flex-col items-center justify-start gap-1 px-2 py-3 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:shadow-focus w-full cursor-pointer ${
                        active
                          ? "bg-primary/15 text-primary-ink ring-1 ring-primary/40"
                          : "text-text-main hover:bg-surface-2"
                      } ${isPending ? "opacity-70 cursor-wait" : ""}`}
                      title={info.name}
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">language</span>
                      {/* Fixed 2-line height so all cards are uniform */}
                      <span className="text-center leading-tight line-clamp-2 h-8 flex items-center">{info.name}</span>
                      {active && (
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">check</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
