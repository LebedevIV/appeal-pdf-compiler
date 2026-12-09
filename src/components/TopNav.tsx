/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React from 'react';
import { Globe, Moon, Sun } from 'lucide-react';
import { useLocale } from '../i18n/LocaleContext';
import { useTheme } from '../theme/ThemeContext';
import { PWAInstallButton } from './PWAInstallButton';
import type { UiMode } from '../lib/uiMode';

export type AppView = 'compiler' | 'templates' | 'methodology' | 'publish' | 'help';

interface TopNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  uiMode: UiMode;
  onChangeUiMode: (mode: UiMode) => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeView,
  onSelectView,
  uiMode,
  onChangeUiMode,
}) => {
  const { locale, setLocale, t } = useLocale();
  const { theme, toggleTheme } = useTheme();

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'compiler', label: t('Компилятор', 'Compiler') },
    { id: 'templates', label: t('Шаблоны', 'Templates') },
    { id: 'methodology', label: t('Методика', 'Methodology') },
    { id: 'publish', label: t('ФЗ-152 и Релизы', 'Privacy & Releases') },
    { id: 'help', label: t('Справка', 'Help') },
  ];

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-5">
        <a
          href="#compiler"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('compiler');
          }}
          className="shrink-0 whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 sm:text-base"
        >
          Appeal Compiler
        </a>

        <nav
          aria-label={t('Основная навигация', 'Primary navigation')}
          className="hidden items-center gap-4 lg:flex xl:gap-6"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`shrink-0 whitespace-nowrap border-b-2 py-4 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#0f2942] text-slate-900'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <PWAInstallButton />
          {/* Interface Mode Switcher (Simple / Pro) */}
          <div
            role="group"
            aria-label={t('Режим интерфейса', 'Interface mode')}
            data-testid="ui-mode-switcher"
            className="inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold"
          >
            <button
              type="button"
              data-testid="ui-mode-simple-btn"
              aria-pressed={uiMode === 'simple'}
              onClick={() => onChangeUiMode('simple')}
              title={t(
                'Простой интерфейс: только основные кнопки для быстрой сборки PDF',
                'Simple mode: core controls only for fast petition PDF assembly',
              )}
              className={`rounded px-2 py-1 transition-colors ${
                uiMode === 'simple'
                  ? 'bg-[#0f2942] text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {t('Простой', 'Simple')}
            </button>
            <button
              type="button"
              data-testid="ui-mode-advanced-btn"
              aria-pressed={uiMode === 'advanced'}
              onClick={() => onChangeUiMode('advanced')}
              title={t(
                'Профессиональный интерфейс: замазка ПДн, ZIP-релиз, тома, верификатор SHA-256, Google Docs/URL, CORS-прокси, Досье, Облачные зеркала и ползунки сжатия',
                'Pro mode: visual PII redaction, Release ZIP, multi-volume split, SHA-256 verifier, Google Docs/URL, CORS proxy, Dossier, Cloud Mirrors & manual sliders',
              )}
              className={`rounded px-2 py-1 transition-colors ${
                uiMode === 'advanced'
                  ? 'bg-[#0f2942] text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {locale === 'ru' ? (
                <>
                  <span className="xl:hidden">Профи</span>
                  <span className="hidden xl:inline">Профессиональный</span>
                </>
              ) : (
                'Pro'
              )}
            </button>
          </div>
          {/* Language Switcher (RU / EN) */}
          <div
            role="group"
            aria-label={t('Язык интерфейса', 'Interface language')}
            data-testid="locale-switcher"
            className="inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold"
          >
            <Globe className="mx-1 hidden h-3 w-3 text-slate-400 sm:block" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setLocale('ru')}
              aria-pressed={locale === 'ru'}
              data-testid="locale-btn-ru"
              title="Русский язык"
              className={`rounded px-1.5 py-1 transition-colors ${
                locale === 'ru'
                  ? 'bg-[#0f2942] text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => setLocale('en')}
              aria-pressed={locale === 'en'}
              data-testid="locale-btn-en"
              title="English"
              className={`rounded px-1.5 py-1 transition-colors ${
                locale === 'en'
                  ? 'bg-[#0f2942] text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              EN
            </button>
          </div>

          {/* Day / Night Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-pressed={theme === 'dark'}
            data-testid="theme-toggle-btn"
            aria-label={
              theme === 'dark'
                ? t('Переключить на светлую (дневную) тему', 'Switch to light (day) theme')
                : t('Переключить на тёмную (ночную) тему', 'Switch to dark (night) theme')
            }
            title={
              theme === 'dark'
                ? t('Дневная тема (светлая)', 'Day theme (light)')
                : t('Ночная тема (тёмная)', 'Night theme (dark)')
            }
            className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile & split-screen (<1024px) navigation strip */}
      <nav
        aria-label={t('Мобильная навигация', 'Mobile navigation')}
        className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 px-3 py-1.5 lg:hidden"
      >
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
