/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React from 'react';
import {
  Bookmark,
  FileCode2,
  FolderSync,
  Globe,
  HelpCircle,
  Keyboard,
  Layers,
  Lock,
  SlidersHorizontal,
} from 'lucide-react';
import { useLocale } from '../i18n/LocaleContext';

interface HelpGuideViewProps {
  onOpenCompiler: () => void;
}

export const HelpGuideView: React.FC<HelpGuideViewProps> = ({ onOpenCompiler }) => {
  const { locale, t } = useLocale();
  const isEn = locale === 'en';

  return (
    <div data-testid="help-guide-view" className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-800">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            {t('Справочник мастера компиляции', 'Compiler Reference Guide')}
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
            {t(
              'Справка: эффективное сжатие сканов и иллюстраций, автосборка и API для ИИ-агентов',
              'Guide: Smart Scan & Illustration Compression, Auto-Grouping & AI-Agent API',
            )}
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
            {t(
              'Универсальный инструмент для граждан и ИИ-агентов в любой стране мира: как уместить максимум чётких иллюстраций, схем и подписных листов в жёсткие лимиты электронных приёмных (2 / 5 / 10 МБ), сохранив 100% векторного текста, ссылок и читаемых печатей.',
              'A universal civic toolkit for citizens and AI agents in any country: pack the maximum number of sharp illustrations, charts, and signed sheets into strict government portal caps (2 / 5 / 10 MB) while keeping 100% vector text, clickable links, and legible stamps.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCompiler}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#0f2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#193d60]"
        >
          {t('Вернуться в компилятор', 'Back to Compiler')}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <SlidersHorizontal className="h-4 w-4 text-[#0f2942]" aria-hidden="true" />
            <h2>
              {t(
                'Эффективное сжатие сканов и иллюстраций под лимит приёмной',
                'High-Efficiency Compression by Material Type',
              )}
            </h2>
          </div>
          {isEn ? (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">B&amp;W Scan — 1-bit Flate (Signature sheets, official letters, stamped scans)</strong>{' '}
                — encodes scans as razor-sharp 1-bit bi-level <code className="font-mono">/FlateDecode</code>{' '}
                streams with zero JPEG halos (typically <strong>2–5× smaller</strong> than JPEG:
                ~25–60 KB/page). Adaptive local thresholding removes paper shadows while preserving
                blue ink stamps and handwritten signatures so dozens of signature sheets fit inside a
                single 2 MB filing.
              </li>
              <li>
                <strong className="text-slate-900">Smart Compress — Vector Text + Recompressed Photos (Illustrated analytical appendices)</strong>{' '}
                — leaves 100% of PDF vector text, tables, fonts, and clickable links untouched while
                selectively downscaling and JPEG-recompressing only embedded photos inside the PDF.
                Auto-selected when PDF diagnostics detect mixed text + heavy photos.
              </li>
              <li>
                <strong className="text-slate-900">Lossless Vector (Main petition, DOCX, HTML tables, text PDFs)</strong>{' '}
                — copies vector PDFs 1:1 and renders DOCX/HTML/Markdown natively with embedded
                Unicode <code className="font-mono">DejaVu Sans</code>, repeating table headers, and
                clickable links at minimal byte cost (~10–25 KB/page).
              </li>
              <li>
                <strong className="text-slate-900">Hybrid — Page 1 Vector + Pages 2..N Compressed (Summary table + photo plates)</strong>{' '}
                — preserves the opening analytical table on page 1 in sharp vector while compressing
                multi-page photographic evidence starting from page 2.
              </li>
              <li>
                <strong className="text-slate-900">Compress All + Adaptive Auto-Fit (Heavy color photos &amp; complex scans)</strong>{' '}
                — rasterizes heavy color exhibits and runs a two-phase narrowing search over width and
                JPEG quality (down to 600 px / 0.15) to land cleanly below the portal cap (2 / 5 / 10 MB)
                with maximum visual clarity.
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Ч/Б скан 1-бит Flate (Подписные листы, сканы писем, штампы и подписи)</strong>{' '}
                — кодирует сканы в предельно чёткий 1-битный поток <code className="font-mono">/FlateDecode</code>{' '}
                без мыльных JPEG-ореолов (обычно <strong>в 2–5 раз компактнее</strong> JPEG: ~25–60 КБ/стр.).
                Адаптивный локальный порог убирает серый фон бумаги и бережно сохраняет синие печати
                и живые подписи — в лимит 2 МБ помещаются десятки подписных листов.
              </li>
              <li>
                <strong className="text-slate-900">Умное сжатие — текст вектор + фото JPEG (Приложения с иллюстрациями и схемами)</strong>{' '}
                — оставляет 100% текста, векторных таблиц, шрифтов и ссылок чёткими и выделяемыми,
                аккуратно ужимая только встроенные фотографии внутри PDF. Выбирается автоматически при
                диагностике смешанных PDF.
              </li>
              <li>
                <strong className="text-slate-900">Вектор без сжатия (Основное обращение, DOCX, HTML-таблицы, текстовые PDF)</strong>{' '}
                — копирует текстовые PDF 1:1 и нативно верстает DOCX/HTML/Markdown со встроенным
                шрифтом <code className="font-mono">DejaVu Sans</code>, повтором шапок таблиц и
                кликабельными ссылками (~10–25 КБ/стр.).
              </li>
              <li>
                <strong className="text-slate-900">Гибрид — Стр. 1 вектор + 2..N сжать (Сводная таблица + фототаблицы)</strong>{' '}
                — оставляет титульную аналитическую таблицу на 1-й странице векторной, а цветные
                фотодоказательства со 2-й страницы сжимает под лимит приёмной.
              </li>
              <li>
                <strong className="text-slate-900">Сжать все страницы + адаптивный автоподгон (Цветные фото и тяжёлые сканы)</strong>{' '}
                — пережимает тяжёлые цветные иллюстрации и плавно подбирает разрешение и качество JPEG
                всё более мелкими шагами (до 600 px / 0.15), чтобы вписаться ровно в лимит приёмной
                с максимальной наглядностью для чиновников и экспертов.
              </li>
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Layers className="h-4 w-4 text-[#0f2942]" aria-hidden="true" />
            <h2>
              {t(
                'Автогруппировка папок, приложений и подписных листов',
                'Auto-Grouping Folders, Appendices & Signature Sheets',
              )}
            </h2>
          </div>
          {isEn ? (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Appendix / Exhibit / Annex Folders</strong> —
                when adding a project folder, files inside any subfolder named &ldquo;Appendix&rdquo;,
                &ldquo;Exhibit&rdquo;, &ldquo;Annex&rdquo;, or &ldquo;Приложение&rdquo; are combined
                into one composite section and auto-placed in ordinal order (1, 2, 3 or A, B, C).
              </li>
              <li>
                <strong className="text-slate-900">Two-Tier Signature Sheets &amp; Summary Registry</strong> —
                standalone files or folders named &ldquo;Signature Sheet(s)&rdquo; or
                &ldquo;Подписной лист / Подписные листы&rdquo; merge automatically into one composite
                section. Use the built-in interactive template (
                <code className="font-mono">universal_signature_sheets.html</code>) in the Templates
                tab to print independent volunteer sheets plus a Title Summary Registry (Inventory).
              </li>
              <li>
                <strong className="text-slate-900">Sidebar Drag-and-Drop</strong> — drag a section
                onto the top/bottom edge of another to reorder, or onto its center to nest it into a
                composite section (extract back with <span className="font-mono">↗</span>).
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Папки «Приложение ...»</strong> — при добавлении
                папки проекта все файлы внутри подпапки со словом «Приложение» автоматически
                объединяются в один составной раздел с естественной нумерацией и порядком.
              </li>
              <li>
                <strong className="text-slate-900">«Подписной лист» и «Сводный реестр»</strong> —
                отдельные файлы и папки с подписными листами автоматически объединяются в единый
                составной раздел с верхней плашкой со сдвигом вниз. Во вкладке «Шаблоны» доступен
                автономный интерактивный конструктор{' '}
                <code className="font-mono">universal_signature_sheets.html</code> (независимые
                листы + титульный Сводный реестр).
              </li>
              <li>
                <strong className="text-slate-900">Перетаскивание в меню разделов</strong> —
                перетащите раздел на верхний/нижний край другого для смены порядка или в центр
                элемента, чтобы вложить его в составной раздел (вынести обратно можно стрелкой{' '}
                <span className="font-mono">↗</span>).
              </li>
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <h2>
              {t(
                'Google Документы, веб-источники и облачные зеркала',
                'Google Docs, Web Sources & Cloud Mirrors',
              )}
            </h2>
          </div>
          {isEn ? (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Public Google Docs / Sheets / Slides</strong> —
                enable &ldquo;Anyone with the link: Viewer&rdquo; and paste the URL. Choose{' '}
                <em>Vector PDF</em> for exact layout (with Smart Compress &amp; 1-bit B&amp;W
                options) or <em>Compact Vector HTML</em> for minimal-size vector tables and
                compressed embedded photos.
              </li>
              <li>
                <strong className="text-slate-900">Clickable Cloud Mirror Banners &amp; Page-1 Dossier Frame</strong>{' '}
                — toggle &ldquo;Dossier&rdquo; on any section to stamp a compact legal framing header
                at the top of page 1 (auto-filled from your package structure and portal preset,
                shifting opening text down cleanly), and toggle &ldquo;Mirrors&rdquo; to embed
                clickable links to uncompressed originals. Note: the State Duma e-filing portal (
                <code className="font-mono">priemnaya.duma.gov.ru</code>) enforces a{' '}
                <strong className="text-slate-900">55,000-character limit</strong> in its plain-text
                submission box (plus a 2 MB PDF attachment cap).
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Публичные ссылки Google Docs / Sheets / Slides</strong>{' '}
                — откройте доступ «Все, у кого есть ссылка: Читатель» и вставьте ссылку. Доступны
                экспорт в <em>Векторный PDF</em> (с поддержкой «Умного сжатия» и «Ч/Б скан 1-бит»)
                или в <em>Компактный вектор HTML</em> (минимальный вес таблиц + сжатие фото).
              </li>
              <li>
                <strong className="text-slate-900">Рамка «Досье» на 1-й странице и лимит Госдумы (55 000 знаков)</strong>{' '}
                — в электронной приёмной Госдумы (<code className="font-mono">priemnaya.duma.gov.ru</code>)
                текстовое поле обращения ограничено{' '}
                <strong className="text-slate-900">55 000 символами</strong> (без форматирования),
                а вложение — 2 МБ. Кнопка «Досье» добавляет компактную векторную рамку-титул сверху
                1-й страницы (по ч. 2 ст. 7 ФЗ № 59-ФЗ, со сдвигом текста вниз и автозаполнением по
                составу пакета и выбранной приёмной), а «Зеркала» вшивают кликабельные ссылки на
                оригиналы в облаке.
              </li>
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FolderSync className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <h2>
              {t(
                'Папка проекта, автосохранение JSON и шаблон в PDF',
                'Project Folders, Auto-Save JSON & Legacy PDF Recovery',
              )}
            </h2>
          </div>
          {isEn ? (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Auto-Detect Latest Project JSON (v1–v6)</strong> —
                opening a project folder automatically loads the newest valid project JSON by Unix
                timestamp and relinks all files while preserving saved modes (Smart Compress, 1-bit
                B&amp;W), user overrides, PDF diagnostics, and detected orientations.
              </li>
              <li>
                <strong className="text-slate-900">Live Folder Auto-Save &amp; Timestamped Exports</strong>{' '}
                — in Chromium browsers with write permission, edits auto-save in-place to{' '}
                <code className="font-mono">appeal-project.json</code>; manual exports add a
                sortable <code className="font-mono">YYYY-MM-DD_HH-MM-SS</code> timestamp.
              </li>
              <li>
                <strong className="text-slate-900">Source File Paths &amp; Optional Disk Base Path</strong>{' '}
                — every attached or missing file row shows its full project-relative path with
                1-click copy. Because web browsers restrict access to OS drive paths for security,
                you can optionally paste your local base folder path in Settings (e.g.,{' '}
                <code className="font-mono">D:\Appeals\2026</code>) to display full absolute paths
                locally; it is automatically stripped from Public PDFs.
              </li>
              <li>
                <strong className="text-slate-900">Invisible PDF Metadata &amp; Legacy Recovery</strong>{' '}
                — compiled PDFs store the full v6 project structure invisibly (and older PDFs without
                embedded JSON are recovered via bookmarks, page orientations, and mirror URIs).
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Автоподхват актуального JSON (v1–v6)</strong> —
                при открытии папки проекта мастер находит самую свежую версию JSON по метке времени,
                привязывает файлы и полностью восстанавливает режимы («Умное сжатие», «Ч/Б скан
                1-бит»), ручные фиксации, диагностику слоёв PDF и ориентацию.
              </li>
              <li>
                <strong className="text-slate-900">Автосохранение правок в папку и дата в имени</strong>{' '}
                — в Chromium при доступе на запись изменения автоматически сохраняются в{' '}
                <code className="font-mono">appeal-project.json</code>; при ручном экспорте к имени
                JSON добавляется дата и время <code className="font-mono">ГГГГ-ММ-ДД_ЧЧ-ММ-СС</code>.
              </li>
              <li>
                <strong className="text-slate-900">Полные пути к файлам-источникам</strong> — в
                каждой строке файла отображается путь внутри папки проекта с копированием в 1 клик.
                Поскольку браузеры по соображениям безопасности скрывают имя диска/корня ОС, в
                настройках можно опционально указать <em>Базовый путь папки на диске</em> (например,{' '}
                <code className="font-mono">D:\Appeals\2026</code>), чтобы видеть и копировать
                полные абсолютные пути (в публичный PDF этот путь никогда не попадает).
              </li>
              <li>
                <strong className="text-slate-900">Невидимая структура внутри PDF</strong> — при
                компиляции в метаданные PDF записывается полная структура проекта v6, а старые PDF
                без встроенного шаблона восстанавливаются по закладкам, ссылкам зеркал и ориентации
                страниц.
              </li>
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Lock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <h2>
              {t(
                'Автоназвание проекта, ориентация и главы-разделители',
                'Auto Project Title, Page Orientation & Chapter Dividers',
              )}
            </h2>
          </div>
          {isEn ? (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Smart Project Title + Lock Button</strong> —
                until locked with the checkmark button, the project title automatically follows the
                first text document section. Click the checkmark (or edit manually) to freeze it.
              </li>
              <li>
                <strong className="text-slate-900">Per-Source Orientation, 90° Rotation &amp; Rich Vector HTML</strong>{' '}
                — each section detects its orientation (portrait / landscape / mixed), and every
                individual file, web doc, or text block can override orientation or rotate clockwise
                (<code className="font-mono">0° / 90° / 180° / 270°</code>) without losing vector
                text. HTML &amp; <code className="font-mono">.docx</code> tables, callouts, and
                paragraphs preserve <code className="font-mono">&lt;strong&gt;</code> bold, inline
                colors, and clickable links natively.
              </li>
              <li>
                <strong className="text-slate-900">
                  <Bookmark className="mr-1 inline h-3.5 w-3.5 text-[#0f2942]" aria-hidden="true" />
                  Multi-Level PDF Bookmarks &amp; Internal Headings
                </strong>{' '}
                — every compiled PDF automatically embeds a UTF-16BE bookmark tree (Chapters →
                Sections → Files &amp; internal <code className="font-mono">H1–H3</code> headings
                propagated from Google Docs PDF/HTML, Word <code className="font-mono">.docx</code>,
                HTML, Markdown, and PDFs with outlines) with exact scroll targets and clickable
                chapter divider <code className="font-mono">/GoTo</code> links.
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Название проекта из 1-го текстового раздела</strong>{' '}
                — пока кнопка фиксации (с галкой) не нажата, название проекта автоматически берётся из
                первого текстового документа пакета. Нажмите кнопку с галкой (или отредактируйте поле
                вручную), чтобы закрепить название.
              </li>
              <li>
                <strong className="text-slate-900">Ориентация, поворот 90° и оформление HTML/DOCX</strong>{' '}
                — ориентацией и поворотом по часовой стрелке (<code className="font-mono">0° / 90° / 180° / 270°</code>)
                можно управлять для каждого отдельного файла, веб-документа или текста в разделе без
                потери векторного слоя. Таблицы, выводы и абзацы HTML и{' '}
                <code className="font-mono">.docx</code> сохраняют жирный шрифт, цвета и ссылки.
              </li>
              <li>
                <strong className="text-slate-900">
                  <Bookmark className="mr-1 inline h-3.5 w-3.5 text-[#0f2942]" aria-hidden="true" />
                  Многоуровневые PDF-закладки и заголовки документов
                </strong>{' '}
                — в каждый собранный PDF автоматически вшивается оглавление боковой панели (Главы →
                Разделы → Файлы и внутренние заголовки <code className="font-mono">H1–H3</code> из
                Google Документов PDF/HTML, Word <code className="font-mono">.docx</code>, HTML,
                Markdown и исходных PDF с закладками) с точным переходом к заголовку и кликабельным
                содержанием глав.
              </li>
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileCode2 className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <h2>
              {t(
                'Публичная сборка без ПДн, локальный HTML и горячие клавиши',
                'Public Build (No PII), Offline HTML & Keyboard Shortcuts',
              )}
            </h2>
          </div>
          {isEn ? (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Public Build (No PII) for Supporters &amp; Open Releases</strong>{' '}
                — when a supporters group or community chat needs to review your petition without
                seeing personal data (signature sheets, phone numbers, home addresses), switch Build
                Audience to <em>Public (No PII)</em>. Auto-detected signature sheets and any section
                marked <code className="font-mono">PII</code> are replaced by a 1-page GDPR / FZ-152
                redaction notice (or omitted), the output gets a{' '}
                <code className="font-mono">_PUBLIC_NO_PII.pdf</code> suffix, and private links &amp;
                local paths are stripped from embedded PDF metadata.
              </li>
              <li>
                <strong className="text-slate-900">Per-Section &amp; Per-Item Exclude Switches</strong>{' '}
                — temporarily exclude any section, chapter, or individual file (shaded gray in cards
                and sidebar) without deleting sources when tailoring packages for different agencies
                or audiences.
              </li>
              <li>
                <strong className="text-slate-900">Single-File Appeal_Compiler_Local.html</strong>{' '}
                — bundles the full UI, PDF engine, DejaVu Sans Unicode/Cyrillic fonts, and SHA-256
                hashing into one HTML file. Double-click locally with zero internet or server.
              </li>
              <li>
                <strong className="text-slate-900">Instant Search, Status Filters &amp; Collapsible Cards</strong>{' '}
                — in large dossiers, filter sections by title, filename, disk path, or URL, switch
                quick filters (<em>All / Missing / PII / Excluded</em>), and collapse individual cards
                or use <em>Collapse all / Expand all</em> to navigate effortlessly.
              </li>
              <li>
                <strong className="text-slate-900">Smart KB/MB Limit Input, Pre-Flight Check &amp; Full-Screen Zoom</strong>{' '}
                — type any custom portal limit freely in KB or MB (e.g. <code className="font-mono">3500</code>{' '}
                or <code className="font-mono">3.5 MB</code>; validated on Enter/blur), review the
                live <strong>Pre-Flight Portal Readiness Check</strong> with 1-click jumps to missing
                files or errors, and click any raster preview page (or <em>Zoom</em>) to inspect
                compressed stamps and signatures full-screen (<code className="font-mono">Fit / 100% / 150%</code>,{' '}
                <code className="font-mono">← / →</code>, <code className="font-mono">Esc</code>).
              </li>
              <li>
                <strong className="text-slate-900">
                  <Keyboard className="mr-1 inline h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                  Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y) &amp; Ctrl+Enter
                </strong>{' '}
                — undo/redo structural edits (deletions, moves, merges, excludes, PII flags) without
                re-attaching files, and press <code className="font-mono">Ctrl+Enter</code> to
                compile the final PDF.
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">Публичная сборка (без ПДн) для группы поддержки и GitHub</strong>{' '}
                — когда группа поддержки должна ознакомиться с текстом обращения и доказательствами,
                но не должна видеть подписные листы с персональными данными граждан (ФЗ № 152-ФЗ),
                переключите аудиторию сборки в режим <em>«Публичная (без ПДн)»</em>. Подписные листы
                и разделы с пометкой <code className="font-mono">ПДн</code> заменятся на
                лист-уведомление об исключении ПДн (или пропустятся), файл получит суффикс{' '}
                <code className="font-mono">_PUBLIC_NO_PII.pdf</code>, а приватные ссылки и локальные
                пути вычистятся из метаданных PDF.
              </li>
              <li>
                <strong className="text-slate-900">Выключатели разделов и элементов</strong> —
                позволяют точечно и временно исключить любой раздел, главу или отдельный файл
                (карточка и строка в меню подсвечиваются серым) без удаления, чтобы быстро собирать
                версии под разные ведомства или аудитории.
              </li>
              <li>
                <strong className="text-slate-900">Автономный файл Appeal_Compiler_Local.html</strong>{' '}
                — содержит весь интерфейс, PDF-движок, кириллические шрифты DejaVu Sans и расчёт
                SHA-256 внутри одной страницы. Открывается двойным кликом в браузере без интернета и
                сервера (соблюдение ФЗ № 152-ФЗ).
              </li>
              <li>
                <strong className="text-slate-900">Быстрый поиск, фильтры и сворачивание карточек</strong>{' '}
                — в больших пакетах ищите по названиям разделов, именам файлов, путям на диске и URL,
                отбирайте нужные блоки (<em>Все / Не привязаны / ПДн / Исключены</em>) и сворачивайте
                карточки кнопкой <em>«Свернуть все»</em> (переход из левого меню автоматически разворачивает
                нужный раздел).
              </li>
              <li>
                <strong className="text-slate-900">Умный ввод лимита КБ/МБ, Предполётная проверка и Лупа превью</strong>{' '}
                — вводите лимит приёмной свободно в КБ или МБ (например, <code className="font-mono">3500</code>{' '}
                или <code className="font-mono">3,5 мб</code> — значение фиксируется по Enter или при
                уходе с поля), контролируйте готовность пакета в панели{' '}
                <strong>«Предполётная проверка»</strong> с переходом к проблемным разделам в 1 клик,
                а также кликайте по растровому превью (или кнопке <em>«Увеличить»</em>) для
                полноэкранного осмотра печатей и подписей (<code className="font-mono">Вписать / 100% / 150%</code>,{' '}
                <code className="font-mono">← / →</code>, <code className="font-mono">Esc</code>).
              </li>
              <li>
                <strong className="text-slate-900">
                  <Keyboard className="mr-1 inline h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                  Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y) и Ctrl+Enter
                </strong>{' '}
                — мгновенная отмена и повтор любых структурных изменений (удаление, перемещение,
                объединение, выключатели, ПДн) без повторного выбора файлов, а{' '}
                <code className="font-mono">Ctrl+Enter</code> запускает компиляцию PDF.
              </li>
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 md:col-span-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-[#0f2942]" aria-hidden="true" />
            <h2>
              {t(
                'Универсальность для любых стран, ИИ-агенты и лицензия MIT',
                'Universal Worldwide Civic Use, AI-Agent Automation API & MIT License',
              )}
            </h2>
          </div>
          {isEn ? (
            <div className="mt-3 grid grid-cols-1 gap-3 text-xs leading-relaxed text-slate-600 md:grid-cols-2">
              <div className="space-y-2">
                <p>
                  <strong className="text-slate-900">Built for Any Jurisdiction Worldwide:</strong>{' '}
                  Select from the open community portal presets catalog (
                  <code className="font-mono">RU / EU / US / UK / KZ</code> in{' '}
                  <code className="font-mono">src/data/portalPresets.json</code>). After compiling,
                  inspect the <strong>Size Budget Breakdown</strong> bar to see which sections take
                  the most KB and apply 1-click optimizations (including automatic{' '}
                  <strong>Document Scan / Blue Stamp</strong> 1-bit B&amp;W suggestions on scanned
                  exhibits). Use the <strong>Templates → Rebuttal Matrix (2nd Wave)</strong> tab if
                  an agency sends a formal brush-off.
                </p>
                <p>
                  <strong className="text-slate-900">Need Help? Ask Your AI Assistant:</strong>{' '}
                  Point any AI assistant to <code className="font-mono">AI_AGENT_GUIDE.md</code> or{' '}
                  <code className="font-mono">/llms.txt</code> in the repository — it contains the
                  complete compression decision matrix, project JSON schema, and step-by-step civic
                  instructions in machine-readable form.
                </p>
              </div>
              <div className="space-y-2">
                <p>
                  <strong className="text-slate-900">
                    Browser API &amp; Local <code className="font-mono">stdio</code> MCP Server:
                  </strong>{' '}
                  External browser agents can drive the studio directly via{' '}
                  <code className="font-mono">window.__APPEAL_COMPILER_API__</code> (including
                  inside offline <code className="font-mono">Appeal_Compiler_Local.html</code>). For
                  local IDE/CLI agents (Claude Desktop, Gemini CLI, Cursor), run{' '}
                  <code className="font-mono">npm run mcp</code> — a zero-dependency{' '}
                  <code className="font-mono">stdio</code> MCP server (7 tools, 3 resources, zero
                  open network ports and no mutating HTTP API).
                </p>
                <p>
                  <strong className="text-slate-900">Open-Source MIT License:</strong> Free to use,
                  adapt, fork, and integrate worldwide.{' '}
                  <span className="font-medium text-slate-800">
                    Copyright © 2026 Lebedev Igor Viktorovich + Gemini.
                  </span>
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-3 text-xs leading-relaxed text-slate-600 md:grid-cols-2">
              <div className="space-y-2">
                <p>
                  <strong className="text-slate-900">Универсальная методика для любых стран мира:</strong>{' '}
                  выбирайте приёмные из открытого международного каталога пресетов (
                  <code className="font-mono">RU / EU / US / UK / KZ</code> в{' '}
                  <code className="font-mono">src/data/portalPresets.json</code>). После компиляции
                  смотрите <strong>Карту веса по разделам</strong> и применяйте оптимизации в 1
                  клик (включая авто-подсказку <strong>1-бит Ч/Б</strong> для распознанных сканов с
                  синими печатями). Если ведомство прислало формальную отписку — используйте шаблон{' '}
                  <strong>Шаблоны → Разбор отписки (2-я волна)</strong>.
                </p>
                <p>
                  <strong className="text-slate-900">Подсказки через любого ИИ-агента:</strong> если
                  трудно разобраться в настройках, передайте своему ИИ-ассистенту файл{' '}
                  <code className="font-mono">AI_AGENT_GUIDE.md</code> или{' '}
                  <code className="font-mono">/llms.txt</code> — там в структурированном виде
                  описаны назначение мастера, матрица режимов сжатия и пошаговые сценарии.
                </p>
              </div>
              <div className="space-y-2">
                <p>
                  <strong className="text-slate-900">
                    Браузерный API и локальный <code className="font-mono">stdio</code> MCP-сервер:
                  </strong>{' '}
                  браузерные ИИ-агенты управляют мастером через{' '}
                  <code className="font-mono">window.__APPEAL_COMPILER_API__</code> (в том числе
                  внутри офлайн-файла <code className="font-mono">Appeal_Compiler_Local.html</code>
                  ). Для локальных агентов в IDE/терминале (Claude Desktop, Gemini CLI, Cursor)
                  доступна команда <code className="font-mono">npm run mcp</code> — локальный{' '}
                  <code className="font-mono">stdio</code> MCP-сервер (7 инструментов, 3 ресурса,
                  без открытых сетевых портов и без мутирующего HTTP API).
                </p>
                <p>
                  <strong className="text-slate-900">Свободная лицензия MIT:</strong> открытый код
                  свободен для использования, адаптации и интеграции в любых проектах.{' '}
                  <span className="font-medium text-slate-800">
                    Copyright © 2026 Lebedev Igor Viktorovich + Gemini.
                  </span>
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
