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
        "inline-flex overflow-hidden rounded-md border fintech-border bg-panel text-xs font-semibold",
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
            "fintech-cta touch-target px-3",
            lang === code
              ? "bg-signal text-vault"
              : "text-ink-muted hover:text-ink"
          )}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
