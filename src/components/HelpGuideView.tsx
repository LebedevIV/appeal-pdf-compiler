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

        <section
          data-testid="help-cloud-docs-card"
          className="rounded-lg border border-slate-200 bg-white p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <h2>
              {t(
                'Google Документы, Google Диск / Яндекс Диск, вставка из буфера и CORS',
                'Google Docs, Cloud Drive Sync, Rich Paste & Offline CORS Solutions',
              )}
            </h2>
          </div>
          {isEn ? (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">
                  Best Zero-CORS Way: Google Drive / Yandex.Disk Desktop Folder Sync
                </strong>{' '}
                — install the official <strong>Google Drive for Desktop</strong> or{' '}
                <strong>Yandex.Disk</strong> desktop app so your cloud folders appear as ordinary
                local folders on your computer. Open that synced folder via{' '}
                <strong>Open folder</strong>: every document, PDF, DOCX, and scan is read directly
                as a local file with zero CORS restrictions, automatic reload on each compile, and
                100% compatibility with offline <code className="font-mono">Appeal_Compiler_Local.html</code>.
              </li>
              <li>
                <strong className="text-slate-900">
                  Rich Clipboard Paste (<code className="font-mono">Ctrl+A → Ctrl+C → Paste</code>)
                </strong>{' '}
                — in Google Docs, Word, or LibreOffice, copy the formatted document and click{' '}
                <strong>+ Paste (Docs/Word)</strong> (or <strong>Paste</strong> inside any section).
                Headings, tables, bold, colors, and clickable links are converted straight into a
                crisp vector <code className="font-mono">.html</code> source — zero CORS and zero
                intermediate file downloads, even inside offline{' '}
                <code className="font-mono">file://</code> HTML.
              </li>
              <li>
                <strong className="text-slate-900">
                  Live Web URLs, Custom CORS Proxy &amp; 1-Click Direct Download
                </strong>{' '}
                — paste a public Google Docs / Sheets / Slides URL (Viewer access) in{' '}
                <em>Advanced</em> mode. On the local server (<code className="font-mono">npm run dev</code>),
                built-in SSRF-hardened proxying fetches Vector PDF or Compact Vector HTML
                automatically. Inside standalone offline HTML, you can optionally point{' '}
                <em>Custom CORS Proxy URL</em> to your local server (
                <code className="font-mono">http://127.0.0.1:3000/api/fetch-web-doc</code>) or your
                own HTTPS Cloudflare Worker, or click the 1-click{' '}
                <strong>Download directly (PDF / HTML)</strong> link shown on any CORS alert.
              </li>
              <li>
                <strong className="text-slate-900">
                  Clickable Cloud Mirror Banners &amp; Page-1 Dossier Frame
                </strong>{' '}
                — toggle &ldquo;Dossier&rdquo; to stamp a compact legal framing header at the top of
                page 1, and &ldquo;Mirrors&rdquo; to embed clickable links to uncompressed originals.
                Note: the State Duma e-filing portal (
                <code className="font-mono">priemnaya.duma.gov.ru</code>) enforces a{' '}
                <strong className="text-slate-900">55,000-character limit</strong> in its plain-text
                submission box (plus a 2 MB PDF attachment cap).
              </li>
            </ul>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600">
              <li>
                <strong className="text-slate-900">
                  Лучший способ без CORS: папка Google Диска или Яндекс Диска на ПК
                </strong>{' '}
                — установите официальное приложение <strong>Google Диск для ПК</strong> или{' '}
                <strong>Яндекс Диск</strong>, чтобы ваши облачные документы и приложения были
                доступны на компьютере как обычные локальные файлы в папке. Откройте эту папку через{' '}
                <strong>«Открыть папку»</strong>: компилятор подхватит DOCX, PDF, HTML и сканы
                напрямую без ограничений CORS, будет автоматически перечитывать свежие правки при
                каждой сборке и полностью работать даже в офлайн-файле{' '}
                <code className="font-mono">Appeal_Compiler_Local.html</code>.
              </li>
              <li>
                <strong className="text-slate-900">
                  Вставка с оформлением из буфера (<code className="font-mono">Ctrl+A → Ctrl+C</code>)
                </strong>{' '}
                — скопируйте текст прямо в Google Документах, Word или LibreOffice и нажмите{' '}
                <strong>«+ Вставить (Docs/Word)»</strong> (или <strong>«Из буфера»</strong> внутри
                раздела). Заголовки, таблицы, жирный шрифт и ссылки преобразуются напрямую в чёткий
                векторный <code className="font-mono">.html</code> — без скачивания промежуточных
                файлов и без CORS даже в локальном <code className="font-mono">file://</code> HTML.
              </li>
              <li>
                <strong className="text-slate-900">
                  Веб-ссылки, свой CORS-прокси и скачивание в 1 клик
                </strong>{' '}
                — в <em>Продвинутом</em> режиме можно подключать публичные ссылки Google Docs /
                Sheets / Slides («Все, у кого есть ссылка: Читатель»). При запуске через сервер (
                <code className="font-mono">npm run dev</code>) загрузка идёт через встроенный
                прокси. В автономном HTML можно указать свой <em>CORS-прокси URL</em> (например,
                локальный <code className="font-mono">http://127.0.0.1:3000/api/fetch-web-doc</code>{' '}
                или личный HTTPS Cloudflare Worker) либо нажать кнопку{' '}
                <strong>«Скачать напрямую (PDF / HTML)»</strong> прямо в уведомлении об ошибке CORS.
              </li>
              <li>
                <strong className="text-slate-900">
                  Рамка «Досье» на 1-й странице и лимит Госдумы (55 000 знаков)
                </strong>{' '}
                — в электронной приёмной Госдумы (
                <code className="font-mono">priemnaya.duma.gov.ru</code>) текстовое поле ограничено{' '}
                <strong className="text-slate-900">55 000 символами</strong>, а вложение — 2 МБ.
                Кнопка «Досье» добавляет векторную рамку-титул сверху 1-й страницы (по ч. 2 ст. 7
                ФЗ № 59-ФЗ), а «Зеркала» вшивают кликабельные ссылки на оригиналы в облаке.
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
                <strong className="text-slate-900">
                  Public Build (No PII) &amp; 1-Click Dual Bundle (Official + Public)
                </strong>{' '}
                — when supporters or journalists need to review your petition without seeing
                personal data (signature sheets, phone numbers, home addresses), toggle{' '}
                <em>Public (No PII)</em> or click <strong>Build Both: Official + Public</strong> to
                generate both the full agency PDF and the sanitized{' '}
                <code className="font-mono">_PUBLIC_NO_PII.pdf</code> in a single pass.
              </li>
              <li>
                <strong className="text-slate-900">
                  Portal Web-Form Plain Text Helper (55,000 / 5,000-Char Counter)
                </strong>{' '}
                — Section 3 automatically extracts clean unformatted text from your main petition
                (DOCX, HTML, PDF, Google Doc, or text block), appends the SHA-256 exhibit inventory,
                tracks exact remaining characters against the selected portal cap, and copies the
                result in 1 click.
              </li>
              <li>
                <strong className="text-slate-900">
                  Auto Multi-Volume Split (Vol. 1 of N ≤ Portal Limit)
                </strong>{' '}
                — for massive evidence packages or when you prefer crisp high-DPI pages instead of
                heavy compression, click <strong>Split ≤ limit</strong> to divide the dossier into
                sequential PDF volumes (<code className="font-mono">Vol_1_of_N.pdf</code>,{' '}
                <code className="font-mono">Vol_2_of_N.pdf</code>) respecting section boundaries
                (with automatic page-range splitting for oversized exhibits) and generating one
                combined SHA-256 inventory across all volumes.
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
                <strong className="text-slate-900">
                  Публичная сборка (без ПДн) и кнопка «Собрать оба PDF» за 1 проход
                </strong>{' '}
                — когда группе поддержки или СМИ нужно передать обращение без подписных листов и
                персональных данных (ФЗ № 152-ФЗ), переключите аудиторию на{' '}
                <em>«Публичная (без ПДн)»</em> или нажмите{' '}
                <strong>«Собрать оба: Ведомству + Без ПДн»</strong> — компилятор за один проход
                подготовит и полный файл для приёмной, и очищенный{' '}
                <code className="font-mono">_PUBLIC_NO_PII.pdf</code>.
              </li>
              <li>
                <strong className="text-slate-900">
                  Помощник текста веб-анкеты (счётчик 55 000 зн. Госдумы и др.)
                </strong>{' '}
                — в блоке 3 автоматически извлекается чистый текст без разметки из основного
                обращения (DOCX, HTML, PDF, Google Doc или текста), приклеивается SHA-256 опись,
                отображается живой счётчик символов против лимита выбранной приёмной и кнопка
                копирования в 1 клик.
              </li>
              <li>
                <strong className="text-slate-900">
                  Авторазбиение на тома (Том 1 из N ≤ лимита приёмной)
                </strong>{' '}
                — если сверхбольшое досье не помещается в один файл (или вы хотите сохранить
                высокую чёткость сканов без сильного сжатия), нажмите{' '}
                <strong>«На тома ≤ лимит»</strong>: компилятор разобьёт пакет по границам разделов
                (а при необходимости и постранично) на тома{' '}
                <code className="font-mono">Том_1_из_N.pdf</code>, пронумерует листы каждого тома и
                сформирует общую сводную SHA-256 опись всех томов.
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

        <section
          data-testid="help-ui-modes-card"
          className="rounded-lg border border-slate-200 bg-white p-5 md:col-span-2"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <SlidersHorizontal className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <h2>
              {t(
                'Режимы интерфейса: Простой и Продвинутый (переключатель в верхней панели)',
                'Interface Modes: Simple vs. Advanced (Toolbar Switch)',
              )}
            </h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {t(
              'Переключатель «Простой | Продвинутый» в панели проекта позволяет скрыть редкие инженерные опции, оставив чистый и понятный мастер для быстрой сборки пакета. Все настройки проекта сохраняются при переключении.',
              'The Simple | Advanced switch in the project toolbar lets you hide specialized engineering controls for a clean, focused workflow while keeping every underlying project setting intact.',
            )}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th className="px-3 py-2 font-semibold">{t('Область', 'Area')}</th>
                  <th className="px-3 py-2 font-semibold">
                    {t('Простой режим', 'Simple Mode')}
                  </th>
                  <th className="px-3 py-2 font-semibold">
                    {t('Дополнительно в Продвинутом режиме', 'Added in Advanced Mode')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-600">
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-900">
                    {t('Добавление материалов', 'Adding Sources')}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Открыть папку (в т.ч. Google Диск / Яндекс Диск), Перетаскивание файлов, + Вставить (Docs/Word), + Текст, Undo/Redo, Поиск и фильтры',
                      'Open folder (incl. Google Drive / Yandex.Disk), Drag & drop files, + Paste (Docs/Word), + Text, Undo/Redo, Search & filters',
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      '+ Google Doc / URL, + Составное приложение, + Глава-разделитель, экспорт «Локальный HTML»',
                      '+ Google Doc / URL, + Composite appendix, + Chapter divider, Offline HTML export',
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-900">
                    {t('Карточка раздела и файлы', 'Section Card & Files')}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Вкл/выкл раздела, метка ПДн, добавление файлов / буфера / текста, авто-подсказка 1-бит Ч/Б скана, сортировка, сворачивание',
                      'Exclude toggle, PII shield, add files / paste / text, 1-bit B&W scan toggle & suggestion, reorder, collapse',
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Ориентация и поворот 90°, диапазон страниц, ручной выбор режима PDF (Вектор/Умное/Гибрид), рамка «Досье», «Зеркала», полные пути на диске, скачивание 1 раздела, вынос ↗',
                      'Orientation & 90° rotation, page range, per-file PDF compression mode, Page-1 Dossier, Cloud Mirrors, full OS disk paths, single-section PDF download, extract ↗',
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-900">
                    {t('Сборка и сжатие', 'Compilation & Budget')}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Аудитория (Для ведомства / Без ПДн), Ведомству + Без ПДн, Разбиение на тома ≤ лимита, Выбор приёмной и умный лимит КБ/МБ, Автоподгон, Предполётная проверка, Помощник веб-анкеты (счётчик зн.), Лупа превью, SHA-256 опись',
                      'Build Audience (Official / Public No PII), Official + No PII, Split into Volumes ≤ limit, Portal preset & smart KB/MB limit, Auto-fit, Pre-Flight Check, Portal Web-Form Helper (char counter), Page Zoom Lightbox, SHA-256 inventory',
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Ручные ползунки разрешения (px) и JPEG, Карта веса по разделам, Вшивание шаблона в PDF, Базовый путь на диске, Свой CORS-прокси URL',
                      'Manual pixel width & JPEG sliders, Size Budget Breakdown chart, Embed template in PDF, Base disk folder path, Custom CORS Proxy URL',
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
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
