/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  ScanSearch,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  UnifiedReviewQueueItem,
  UnifiedReviewQueueSummary,
} from '../lib/reviewQueue';
import { useLocale } from '../i18n/LocaleContext';

interface ReviewQueuePanelProps {
  reviewQueue: UnifiedReviewQueueSummary;
  hasPdfSources: boolean;
  isScanningPii?: boolean;
  onScanAllPdfsForPii?: () => void;
  onOpenReviewItem: (item: UnifiedReviewQueueItem) => void;
  onResolveReviewItem?: (itemId: string) => void;
  onClearReviewQueue?: () => void;
}

export const ReviewQueuePanel: React.FC<ReviewQueuePanelProps> = ({
  reviewQueue,
  hasPdfSources,
  isScanningPii = false,
  onScanAllPdfsForPii,
  onOpenReviewItem,
  onResolveReviewItem,
  onClearReviewQueue,
}) => {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(true);

  const hasItems = reviewQueue.totalCount > 0;
  const hasCustomItems = reviewQueue.items.some((item) => item.origin === 'agent_custom');

  // Hide completely when there are neither PDF sources to scan nor any review items
  if (!hasItems && !hasPdfSources) return null;

  const pendingCount = reviewQueue.pendingCount;
  const toneClass =
    pendingCount > 0
      ? 'border-sky-300 bg-sky-50/75 text-sky-950'
      : hasItems
        ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950'
        : 'border-slate-200 bg-slate-50/80 text-slate-800';

  return (
    <section
      data-testid="review-queue-panel"
      data-pending-count={pendingCount}
      aria-label={t('Витрина проверки ПДн и замечаний', 'PII & AI review queue showcase')}
      className={`rounded-lg border px-3 py-2 text-[11px] ${toneClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="review-queue-toggle-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-semibold"
        >
          {pendingCount > 0 ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
          ) : hasItems ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : (
            <ScanSearch className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
          )}
          <span className="truncate">
            {pendingCount > 0
              ? t(
                  `Витрина проверки (${pendingCount})`,
                  `Review queue (${pendingCount})`,
                )
              : hasItems
                ? t('Витрина проверки: всё проверено', 'Review queue: all verified')
                : t('Автопоиск ПДн в PDF', 'Auto-scan PDFs for PII')}
          </span>
          {hasItems &&
            (expanded ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
            ))}
        </button>

        {hasPdfSources && onScanAllPdfsForPii && (
          <button
            type="button"
            data-testid="scan-all-pii-btn"
            disabled={isScanningPii}
            onClick={onScanAllPdfsForPii}
            title={t(
              'Локально просканировать текстовые слои всех прикреплённых PDF на наличие e-mail, телефонов, адресов, СНИЛС/паспортов и предложить рамки закрашивания',
              'Locally scan text layers of all attached PDFs for emails, phones, addresses, and IDs to suggest redaction boxes',
            )}
            className="inline-flex shrink-0 items-center gap-1 rounded bg-[#0f2942] px-2 py-1 text-[10px] font-semibold text-white transition-colors hover:bg-[#193d60] disabled:opacity-50"
          >
            {isScanningPii ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <ScanSearch className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {isScanningPii
                ? t('Поиск...', 'Scanning...')
                : hasItems
                  ? t('Искать ещё', 'Rescan')
                  : t('Найти ПДн', 'Scan PII')}
            </span>
          </button>
        )}
      </div>

      {!hasItems && hasPdfSources && (
        <p className="mt-1 text-[10px] leading-snug text-slate-600">
          {t(
            '100% локальный поиск ПДн (адреса, e-mail, телефоны, ID) по текстовому слою PDF. Найденные участки появятся кнопками для проверки и подгонки.',
            '100% browser-local PII scan (addresses, emails, phones, IDs) across PDF text layers. Findings appear as interactive review buttons.',
          )}
        </p>
      )}

      {hasItems && expanded && (
        <div className="mt-2 space-y-1.5 border-t border-current/10 pt-2">
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
            {reviewQueue.items.map((item, idx) => {
              const Icon =
                item.severity === 'pii'
                  ? ShieldAlert
                  : item.severity === 'warning'
                    ? AlertTriangle
                    : Info;
              const iconColor = item.resolved
                ? 'text-emerald-600'
                : item.severity === 'pii'
                  ? 'text-sky-700'
                  : item.severity === 'warning'
                    ? 'text-amber-600'
                    : 'text-slate-600';

              const locationParts: string[] = [];
              if (item.sourceFileName) locationParts.push(item.sourceFileName);
              else locationParts.push(item.sectionTitle);
              if (item.page !== undefined) {
                locationParts.push(t(`стр. ${item.page}`, `p. ${item.page}`));
              }

              return (
                <div
                  key={item.id}
                  className={`flex items-stretch gap-1 rounded-md border transition-colors ${
                    item.resolved
                      ? 'border-emerald-200/80 bg-white/70 opacity-75'
                      : 'border-sky-200/90 bg-white hover:border-sky-400'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`review-queue-item-${idx}`}
                    onClick={() => onOpenReviewItem(item)}
                    className="flex min-w-0 flex-1 items-start gap-2 px-2 py-1.5 text-left"
                  >
                    <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconColor}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`truncate font-semibold ${
                            item.resolved ? 'line-through text-slate-500' : 'text-slate-900'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="shrink-0 text-[10px] font-semibold text-sky-700">
                          {item.canOpenRedaction
                            ? t('Проверить →', 'Review →')
                            : t('Перейти', 'Jump')}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-slate-500">
                        {locationParts.join(' · ')}
                      </div>
                      {item.note && (
                        <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-600">
                          {item.note}
                        </p>
                      )}
                    </div>
                  </button>

                  {item.origin === 'agent_custom' && !item.resolved && onResolveReviewItem && (
                    <button
                      type="button"
                      data-testid={`review-queue-resolve-${idx}`}
                      onClick={() => onResolveReviewItem(item.id)}
                      aria-label={t(`Отметить проверенным: ${item.title}`, `Mark reviewed: ${item.title}`)}
                      title={t('Отметить проверенным', 'Mark as reviewed')}
                      className="flex shrink-0 items-center justify-center border-l border-slate-100 px-2 text-emerald-700 transition-colors hover:bg-emerald-50"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] text-slate-600">
            <span>
              {reviewQueue.piiPendingCount > 0
                ? t(
                    'Нажмите на карточку, чтобы открыть лист, поправить рамку и нажать «Подтвердить».',
                    'Click any card to open the page, adjust the redaction box, and click "Confirm".',
                  )
                : t(
                    'Нажмите на пункт, чтобы перейти к нужному документу.',
                    'Click any item to open the referenced document.',
                  )}
            </span>
            {hasCustomItems && onClearReviewQueue && (
              <button
                type="button"
                data-testid="review-queue-clear-btn"
                onClick={onClearReviewQueue}
                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-rose-700"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                {t('Очистить заметки ИИ', 'Clear AI notes')}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
