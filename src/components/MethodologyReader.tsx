/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React, { useState } from 'react';
import { BookOpen, Check, Copy, Download } from 'lucide-react';
import { getMethodologyChapters } from '../data/methodologyDocs';
import { triggerBlobDownload } from '../lib/pdfEngine';
import { useLocale } from '../i18n/LocaleContext';

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((tok, i) => {
    const linkMatch = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      return (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-sky-700 underline underline-offset-2 hover:text-sky-900 break-words"
        >
          {renderInlineFormatting(label)}
        </a>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] text-slate-800"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={i} className="italic text-slate-700">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function renderMarkdownBlocks(markdown: string): React.ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed === '---') {
      nodes.push(<hr key={`hr-${i}`} className="my-5 border-slate-200" />);
      i++;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      nodes.push(
        <h2 key={`h1-${i}`} className="mb-3 text-xl font-bold tracking-tight text-slate-900">
          {trimmed.slice(2)}
        </h2>,
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      nodes.push(
        <h3 key={`h2-${i}`} className="mt-6 mb-2.5 text-base font-bold text-slate-900">
          {trimmed.slice(3)}
        </h3>,
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      nodes.push(
        <h4 key={`h3-${i}`} className="mt-4 mb-1.5 text-sm font-semibold text-slate-900">
          {trimmed.slice(4)}
        </h4>,
      );
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parseRow = (row: string) =>
        row
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(tableLines[0]);
      const bodyRows = tableLines.slice(2).map(parseRow);

      nodes.push(
        <div key={`tbl-${i}`} className="my-4 overflow-x-auto rounded-md border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2.5 font-semibold text-slate-900">
                    {renderInlineFormatting(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx} className="bg-white">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2.5 align-top leading-relaxed text-slate-700">
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      nodes.push(
        <blockquote
          key={`bq-${i}`}
          className="my-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700"
        >
          {renderInlineFormatting(quoteLines.join(' '))}
        </blockquote>,
      );
      continue;
    }

    // Unordered or ordered list
    if (/^(\* |- |\d+\. )/.test(trimmed)) {
      const isOrdered = /^\d+\. /.test(trimmed);
      const listItems: string[] = [];
      while (i < lines.length && /^(\s*\* |\s*- |\s*\d+\. )/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*(\* |- |\d+\. )/, '').trim());
        i++;
      }
      const ListTag = isOrdered ? 'ol' : 'ul';
      nodes.push(
        <ListTag
          key={`list-${i}`}
          className={`my-3 space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 ${
            isOrdered ? 'list-decimal' : 'list-disc'
          }`}
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ListTag>,
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('|') &&
      !lines[i].trim().startsWith('> ') &&
      lines[i].trim() !== '---' &&
      !/^(\* |- |\d+\. )/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    nodes.push(
      <p key={`p-${i}`} className="my-3 text-sm leading-relaxed text-slate-700">
        {renderInlineFormatting(paraLines.join(' '))}
      </p>,
    );
  }

  return nodes;
}

export const MethodologyReader: React.FC = () => {
  const { locale, t } = useLocale();
  const chapters = getMethodologyChapters(locale);
  const [selectedId, setSelectedId] = useState(chapters[0].id);
  const [copied, setCopied] = useState(false);

  const activeChapter = chapters.find((c) => c.id === selectedId) || chapters[0];

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(activeChapter.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadMarkdown = () => {
    triggerBlobDownload(
      activeChapter.content,
      activeChapter.fileName,
      'text/markdown;charset=utf-8',
    );
  };

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-6 sm:px-6">
      <div className="mb-6 border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {t(
            'Методика подготовки доказательных обращений',
            'Evidence-Based Civic Petition Methodology',
          )}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>
            {t('Папка репозитория: methodology/', 'Repository folder: methodology/en/')}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t(
              '4 руководства (ФЗ № 59-ФЗ, ФЗ № 152-ФЗ, SHA-256)',
              '4 Guides (4-Level Evidence, Anti-Deflection, Privacy, SHA-256)',
            )}
          </span>
          <span aria-hidden="true">·</span>
          <span>MIT</span>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Chapter List */}
        <nav
          aria-label={t('Разделы методики', 'Methodology chapters')}
          className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-4"
        >
          {chapters.map((ch) => {
            const isSelected = ch.id === activeChapter.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelectedId(ch.id)}
                aria-current={isSelected ? 'true' : undefined}
                className={`block w-full px-4 py-3.5 text-left transition-colors ${
                  isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      isSelected ? 'text-[#0f2942]' : 'text-slate-900'
                    }`}
                  >
                    {ch.number}. {ch.title}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{ch.summary}</p>
                <span className="mt-1.5 block font-mono text-[11px] text-slate-400">
                  {ch.repoPath}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active Chapter Article */}
        <article className="rounded-lg border border-slate-200 bg-white p-5 sm:p-7 lg:col-span-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BookOpen className="h-4 w-4 text-slate-700" aria-hidden="true" />
              <span className="font-mono">{activeChapter.repoPath}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    {t('Скопировано', 'Copied')}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('Копировать Markdown', 'Copy Markdown')}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#193d60]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Скачать .md', 'Download .md')}
              </button>
            </div>
          </div>

          <div className="max-w-3xl">{renderMarkdownBlocks(activeChapter.content)}</div>
        </article>
      </div>
    </div>
  );
};
