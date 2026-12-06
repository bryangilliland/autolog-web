"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCost } from "@/lib/format";
import { browserLocale } from "@/lib/locale";
import type { ParsedReceipt, Suggestion } from "@/lib/types";

export function SuggestionPanel({
  text,
  parsed,
  useful,
  dateFilled,
  costFilled,
  mileageFilled,
  services,
  onUseDate,
  onUseCost,
  onUseMileage,
  onUseService,
  onUseEmpty,
  lineCount,
  onAddLines,
}: {
  text: string;
  parsed: ParsedReceipt;
  useful: boolean;
  dateFilled: boolean;
  costFilled: boolean;
  mileageFilled: boolean;
  services: string[];
  onUseDate: (value: string) => void;
  onUseCost: (cents: number) => void;
  onUseMileage: (value: number) => void;
  onUseService: (value: string) => void;
  onUseEmpty: () => void;
  lineCount: number;
  onAddLines: () => void;
}) {
  const locale = browserLocale();
  const [showText, setShowText] = useState(false);
  const hasServiceToApply = parsed.services.some((service) => !hasService(services, service.value));
  const canApply =
    Boolean(parsed.date && !dateFilled) ||
    Boolean(parsed.totalCents && !costFilled) ||
    Boolean(parsed.mileage && !mileageFilled) ||
    hasServiceToApply;

  return (
    <div className="rounded-md border border-line bg-[var(--paper)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-2xl uppercase tracking-wide">From the receipt</h3>
        {canApply ? (
          <Button size="sm" variant="accent" onClick={onUseEmpty}>
            Use empty fields
          </Button>
        ) : null}
      </div>
      {!text ? (
        <p className="mt-2 text-sm">No text was found. The photo stays attached. Enter the service yourself.</p>
      ) : !useful ? (
        <p className="mt-2 text-sm">Nothing usable was found for the date, total, mileage, line items, or known services. The photo stays attached.</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {parsed.date ? (
            <SuggestionRow
              label="Date"
              value={parsed.date.value}
              suggestion={parsed.date}
              disabled={dateFilled}
              disabledLabel="Date already entered"
              onUse={() => onUseDate(parsed.date!.value)}
            />
          ) : null}
          {parsed.totalCents ? (
            <SuggestionRow
              label="Total"
              value={formatCost(parsed.totalCents.value, locale)}
              suggestion={parsed.totalCents}
              disabled={costFilled}
              disabledLabel="Cost already entered"
              onUse={() => onUseCost(parsed.totalCents!.value)}
            />
          ) : null}
          {parsed.mileage ? (
            <SuggestionRow
              label="Mileage"
              value={String(parsed.mileage.value)}
              suggestion={parsed.mileage}
              disabled={mileageFilled}
              disabledLabel="Mileage already entered"
              onUse={() => onUseMileage(parsed.mileage!.value)}
            />
          ) : null}
          {parsed.services.map((service) => (
            <SuggestionRow
              key={`${service.value}-${service.lineNumber}`}
              label="Service"
              value={service.value}
              suggestion={service}
              disabled={hasService(services, service.value)}
              disabledLabel="Already added"
              onUse={() => onUseService(service.value)}
            />
          ))}
          {lineCount > 0 ? (
            <li className="rounded-md border border-line bg-card p-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Line items</p>
                  <p className="font-semibold">
                    {lineCount} line{lineCount === 1 ? "" : "s"} found
                  </p>
                  <p className="text-xs text-muted">Shown in the Line items box above. Nothing is added twice.</p>
                </div>
                <Button size="sm" variant="outline" onClick={onAddLines}>
                  Add scanned lines
                </Button>
              </div>
            </li>
          ) : null}
        </ul>
      )}
      <button type="button" className="mt-3 text-sm font-semibold underline" onClick={() => setShowText((open) => !open)} aria-expanded={showText}>
        {showText ? "Hide recognized text" : "Show recognized text"}
      </button>
      {showText ? (
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-card p-3 text-xs leading-5">{text || "No text recognized."}</pre>
      ) : null}
    </div>
  );
}

function SuggestionRow<T>({
  label,
  value,
  suggestion,
  disabled,
  disabledLabel,
  onUse,
}: {
  label: string;
  value: string;
  suggestion: Suggestion<T>;
  disabled: boolean;
  disabledLabel: string;
  onUse: () => void;
}) {
  return (
    <li className="rounded-md border border-line bg-card p-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>
          <p className="font-semibold">{value}</p>
          <p className="text-xs text-muted">
            Line {suggestion.lineNumber}: {suggestion.line}
          </p>
        </div>
        <Button size="sm" variant="outline" disabled={disabled} onClick={onUse}>
          {disabled ? disabledLabel : "Use"}
        </Button>
      </div>
    </li>
  );
}

function hasService(services: string[], label: string): boolean {
  return services.some((service) => service.toLowerCase() === label.toLowerCase());
}
