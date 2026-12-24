"use client";

import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LanguageToggle({ className }: { className?: string }) {
  const [lang, setLang] = useLang();

  return (
    <div
      role="group"
      aria-label="Language / Bahasa"
      className={cn(
        "inline-flex overflow-hidden rounded border lg-border bg-surface text-xs font-semibold",
        className
      )}
    >
      {(["id", "en"] as const).map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={cn(
            "lg-transition touch-target px-3",
            lang === code
              ? "bg-primary text-on-primary"
              : "text-muted hover:text-ink"
          )}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
