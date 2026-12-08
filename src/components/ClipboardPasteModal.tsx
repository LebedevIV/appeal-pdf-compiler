/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, FileCode2, FileText, X } from 'lucide-react';
import { useLocale } from '../i18n/LocaleContext';
import { buildClipboardDocument, type ParsedClipboardDocument } from '../lib/clipboardHtml';

interface ClipboardPasteModalProps {
  open: boolean;
  targetSectionTitle?: string | null;
  onClose: () => void;
  onInsertDocument: (doc: ParsedClipboardDocument) => void;
}

export const ClipboardPasteModal: React.FC<ClipboardPasteModalProps> = ({
  open,
  targetSectionTitle,
  onClose,
  onInsertDocument,
}) => {
  const { locale, t } = useLocale();
  const pasteZoneRef = useRef<HTMLDivElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [manualText, setManualText] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setManualText('');
    const timer = window.setTimeout(() => {
      pasteZoneRef.current?.focus();
    }, 30);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handlePasteEvent = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData?.getData('text/html') || '';
    const plain = e.clipboardData?.getData('text/plain') || '';
    const built = buildClipboardDocument({ html, plainText: plain, locale });
    if (!built) {
      setErrorMsg(
        t(
          'Буфер обмена пуст или не содержит текста/разметки. Скопируйте документ (Ctrl+A → Ctrl+C) в Google Документах, Word или браузере и нажмите Ctrl+V здесь.',
          'Clipboard is empty or has no text/markup. Copy your document (Ctrl+A -> Ctrl+C) in Google Docs, Word, or a browser, then press Ctrl+V here.',
        ),
      );
      return;
    }
    setErrorMsg('');
    onInsertDocument(built);
    onClose();
  };

  const handleManualInsert = () => {
    const built = buildClipboardDocument({ html: '', plainText: manualText, locale });
    if (!built) {
      setErrorMsg(
        t(
          'Введите или вставьте текст документа перед добавлением.',
          'Type or paste document text before inserting.',
        ),
      );
      return;
    }
    setErrorMsg('');
    onInsertDocument(built);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t('Вставка документа из буфера обмена', 'Paste document from clipboard')}
      data-testid="clipboard-paste-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <ClipboardPaste className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                {t('Вставить из буфера (Google Docs / Word)', 'Paste from Clipboard (Google Docs / Word)')}
              </h2>
              {targetSectionTitle && (
                <p className="text-[11px] text-slate-500 truncate">
                  {t(`В раздел: ${targetSectionTitle}`, `Into section: ${targetSectionTitle}`)}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть окно вставки', 'Close paste modal')}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs leading-relaxed text-slate-600">
            {t(
              'Скопируйте обращение в Google Документах, Word, LibreOffice или на веб-странице (Ctrl+A → Ctrl+C), затем нажмите Ctrl+V (или Cmd+V) в рамке ниже. Заголовки, таблицы, списки и ссылки автоматически сохранятся в векторный HTML-документ без CORS и без скачивания файлов.',
              'Copy your document in Google Docs, Word, LibreOffice, or a web page (Ctrl+A -> Ctrl+C), then press Ctrl+V (or Cmd+V) inside the box below. Headings, tables, lists, and links are preserved as a crisp vector HTML document — no CORS and no intermediate downloads.',
            )}
          </p>

          <div
            ref={pasteZoneRef}
            tabIndex={0}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={t('Область вставки Ctrl+V', 'Ctrl+V paste area')}
            data-testid="clipboard-paste-zone"
            onPaste={handlePasteEvent}
            onInput={(e) => {
              setManualText((e.currentTarget.textContent || '').trim());
            }}
            className="min-h-[120px] rounded-xl border-2 border-dashed border-emerald-400 bg-emerald-50/50 p-4 text-center outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 transition cursor-text flex flex-col items-center justify-center gap-2"
          >
            <div className="pointer-events-none select-none flex flex-col items-center gap-1.5">
              <div className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-xs border border-emerald-200">
                <FileCode2 className="h-4 w-4 text-emerald-600" />
                {t('Нажмите Ctrl+V (Cmd+V) прямо здесь', 'Press Ctrl+V (Cmd+V) right here')}
              </div>
              <span className="text-[11px] text-slate-500">
                {t(
                  'Поддерживается богатое форматирование (HTML) и обычный текст',
                  'Supports rich formatting (HTML) and plain text',
                )}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <FileText className="h-3.5 w-3.5 text-slate-400" />
              {t('100% локально в браузере', '100% browser-local processing')}
            </span>
            <div className="flex items-center gap-2">
              {manualText.length > 0 && (
                <button
                  type="button"
                  onClick={handleManualInsert}
                  data-testid="clipboard-paste-submit-btn"
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                >
                  {t('Добавить текст', 'Insert text')}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                {t('Отмена', 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
