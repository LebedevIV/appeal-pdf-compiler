/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useLocale } from '../i18n/LocaleContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { t } = useLocale();
  const { uiMode, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (uiMode === 'hidden') {
    return null;
  }

  if (uiMode === 'native_prompt') {
    return (
      <button
        type="button"
        onClick={() => void install()}
        data-testid="pwa-install-btn"
        title={t(
          'Установить как офлайн-приложение (PWA) для работы без интернета',
          'Install as an offline-capable app (PWA)',
        )}
        className="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border border-[#0f2942]/20 bg-[#0f2942] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#193d60]"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{t('Установить', 'Install App')}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        data-testid="pwa-ios-install-btn"
        title={t('Установить на экран «Домой» (iOS Safari)', 'Add to Home Screen (iOS Safari)')}
        className="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
      >
        <Share className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{t('На экран', 'Install iOS')}</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-ios-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 id="pwa-ios-guide-title" className="text-base font-bold text-slate-900">
                {t('Установка на iPhone / iPad', 'Install on iPhone / iPad')}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label={t('Закрыть', 'Close')}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
              <li>
                {t(
                  'Нажмите кнопку «Поделиться» (квадрат со стрелкой вверх) на панели Safari.',
                  'Tap the Share button in the Safari toolbar.',
                )}
              </li>
              <li>
                {t(
                  'Прокрутите меню вниз и выберите «На экран „Домой“».',
                  'Scroll down and tap Add to Home Screen.',
                )}
              </li>
              <li>
                {t(
                  'После установки компилятор и встроенные шрифты DejaVu Sans будут работать полностью офлайн.',
                  'Once installed, the compiler and DejaVu Sans fonts work 100% offline.',
                )}
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-lg bg-[#0f2942] py-2 text-sm font-semibold text-white hover:bg-[#193d60]"
            >
              {t('Понятно', 'Got it')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
