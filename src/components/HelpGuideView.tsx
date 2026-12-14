/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import React from 'react';
import {
  Bookmark,
  ExternalLink,
  FileCode2,
  FileText,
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

      <div
        data-testid="help-case-study-card"
        className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
            <FileText className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
            <span>
              {t(
                'Живой эталонный кейс и пример готового PDF (< 1,95 МБ, без ПДн)',
                'Real-World Reference Case Study & Compiled PDF Example (< 1.95 MB, No PII)',
              )}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-700">
            {t(
              'Федеральное коллективное обращение в Госдуму ФС РФ (№ вх2.8-15-324522): 19 стр. текста, векторные таблицы, 15 стр. фототаблиц 127 электросамокатов и публичная версия без ПДн, собранные этим мастером.',
              'Federal legislative petition (State Duma Reg. No. вх2.8-15-324522): 19 pages of legal text, vector tables, 15 pages of 127-scooter photo plates, and Public (No-PII) output compiled with this studio.',
            )}
          </p>
        </div>
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://github.com/LebedevIV/sim-regulation-russia/blob/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-case-study-pdf-link"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#193d60]"
            >
              <span>{t('Готовый PDF (GitHub)', 'Compiled PDF (GitHub)')}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <a
              href="https://gitverse.ru/igor_lebedev/sim-regulation-russia/content/main/dossier/00_%D0%9E%D0%B1%D1%80%D0%B0%D1%89%D0%B5%D0%BD%D0%B8%D0%B5_%D0%93%D0%94_324522_%D0%94%D0%9E%D0%A1%D0%AC%D0%95_PUBLIC_NO_PII.pdf"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-case-study-gitverse-pdf-link"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span>{t('PDF · GitVerse', 'PDF · GitVerse')}</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
            <span>{t('Репозиторий кейса:', 'Case Study Repo:')}</span>
            <a
              href="https://github.com/LebedevIV/sim-regulation-russia"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-case-study-repo-link"
              className="inline-flex items-center gap-1 font-semibold text-sky-800 underline underline-offset-2 hover:text-sky-950"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://gitverse.ru/igor_lebedev/sim-regulation-russia"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="help-case-study-gitverse-repo-link"
              className="inline-flex items-center gap-1 font-semibold text-sky-800 underline underline-offset-2 hover:text-sky-950"
            >
              <span>GitVerse</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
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
                <em>Pro</em> mode (under <strong>+ More</strong>). On the local server (
                <code className="font-mono">npm run dev</code>), built-in SSRF-hardened proxying
                fetches Vector PDF or Compact Vector HTML automatically. Inside standalone offline
                HTML, you can optionally point <em>Custom CORS Proxy URL</em> (under the collapsible{' '}
                <em>Paths &amp; Proxy</em> spoiler) to your local server (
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
                — в <em>Профессиональном</em> режиме (меню <strong>«+ Ещё»</strong>) можно
                подключать публичные ссылки Google Docs / Sheets / Slides («Все, у кого есть ссылка:
                Читатель»). При запуске через сервер (<code className="font-mono">npm run dev</code>)
                загрузка идёт через встроенный SSRF-защищённый прокси. В автономном HTML можно
                указать свой <em>CORS-прокси URL</em> (в свёрнутом спойлере{' '}
                <em>«Пути и прокси»</em>) — например, локальный{' '}
                <code className="font-mono">http://127.0.0.1:3000/api/fetch-web-doc</code> или
                личный HTTPS Cloudflare Worker — либо нажать{' '}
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
                  Portal Web-Form Plain Text Helper (55,000 / 4,000 / 5,000-Char Counter)
                </strong>{' '}
                — Section 3 automatically extracts clean unformatted text from your main petition
                (DOCX, HTML, PDF, Google Doc, or text block), appends the SHA-256 exhibit inventory,
                lets you switch field-cap presets in 1 click (55,000 State Duma, 4,000 POS
                Gosuslugi / Federation Council / Regional portals, 5,000 Regulations.gov), tracks
                exact remaining characters, and copies the result in 1 click.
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
                <strong className="text-slate-900">
                  Visual Redaction, Local PII Auto-Detection &amp; Review Queue Showcase
                </strong>{' '}
                — click <strong>Scan PII</strong> in the right-rail <strong>Review Queue</strong> (or{' '}
                <strong>Auto-detect PII</strong> inside <strong>Redact PII</strong>) to scan PDF text
                layers 100% locally for personal emails, phones, residential addresses (filtering out
                agency letterheads), and IDs. Clicking any card in the Review Queue (or a{' '}
                <code className="font-mono">#review=...</code> link from an AI assistant) opens{' '}
                <strong>Redact PII</strong> zoomed onto that box — drag the box or its 8 corner/edge
                handles to fine-tune boundaries and click <strong>Confirm &amp; Next →</strong>. Pick
                from 3 100%-opaque burn-in styles (<em>Graphite + PII</em>, <em>Light + PII</em>, or{' '}
                <em>Black</em>), zoom <code className="font-mono">50–400%</code> /{' '}
                <code className="font-mono">Space+drag</code> pan, choose scope (<em>Public PDF only</em>{' '}
                or <em>All PDFs incl. Official</em>), or click{' '}
                <strong>Download Redacted PDF of this file</strong> — available directly on{' '}
                <strong>any PDF, image, or Google Doc PDF</strong> in both Simple and Pro modes.
                When only 1–2 personal lines (home address, personal email, phone) appear inside a
                text petition, DOCX, HTML, or Google Doc, open{' '}
                <strong>Mask my contacts/strings (Public)</strong> in the right rail (with 1-click{' '}
                <strong>Find contacts</strong>) to hide those exact strings automatically in Public
                builds without hiding the whole section. Redacted PDF pages automatically keep a
                protected high-DPI clarity floor and a leak-proof invisible text layer so
                surrounding text remains searchable (<code className="font-mono">Ctrl+F</code>) and
                copyable while hidden PII is permanently absent from both pixels and text.
              </li>
              <li>
                <strong className="text-slate-900">
                  1-Click Release ZIP &amp; Local SHA-256 PDF Verifier
                </strong>{' '}
                — open the <strong>Batch Export</strong> spoiler in the right compile dock to export
                a complete offline <strong>Release ZIP</strong> (Official + Public PDF, SHA-256
                inventory, portal web-form text, sanitized project JSON, and{' '}
                <code className="font-mono">MANIFEST.json</code>). Click{' '}
                <strong>Verify PDF</strong> (or open <em>Privacy → PDF Verifier</em>) to compute
                local SHA-256 hashes, check 2/5/10 MB portal fit, inspect bookmarks, and audit PDF
                metadata for disk-path or PII leaks.
              </li>
              <li>
                <strong className="text-slate-900">
                  Installable Offline App (PWA) &amp; Single-File Appeal_Compiler_Local.html
                </strong>{' '}
                — install the studio directly to your desktop or home screen via the header{' '}
                <strong>Install App</strong> button for offline PWA use, or export a single portable{' '}
                <code className="font-mono">Appeal_Compiler_Local.html</code> (embedded DejaVu
                Sans fonts + PDF engine) that opens via double-click with zero internet.
              </li>
              <li>
                <strong className="text-slate-900">
                  3-Tab Results, Quick SHA Copy, Split-Screen Bar &amp; Global Drag &amp; Drop
                </strong>{' '}
                — compiled results are cleanly organized into 3 tabs (<em>Preview / SHA-256 / Web-Form</em>)
                with a 1-click <code className="font-mono">SHA</code> copy button in the sticky
                compile bar, collapsible Cloud Mirrors summary strips, a dedicated sticky bottom bar
                for narrow split-screen windows (<code className="font-mono">&lt; 1024px</code>),
                and safe window-wide drag &amp; drop (dropping anywhere adds files cleanly without
                accidentally navigating the browser tab away).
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
                <em>«Публичная (без ПДн)»</em> или откройте блок <strong>«Пакетный экспорт»</strong>{' '}
                → <strong>«Ведомству + Без ПДн»</strong> — компилятор за один проход подготовит и
                полный файл для приёмной, и очищенный <code className="font-mono">_PUBLIC_NO_PII.pdf</code>.
              </li>
              <li>
                <strong className="text-slate-900">
                  Визуальная замазка, автопоиск ПДн и «Витрина проверки»
                </strong>{' '}
                — нажмите <strong>«Найти ПДн»</strong> в <strong>«Витрине проверки»</strong> справа
                (или <strong>«Найти ПДн авто»</strong> внутри <strong>«Замазки ПДн»</strong>), чтобы
                100% локально найти в текстовом слое PDF личные e-mail, телефоны, домашние адреса
                (без шапок ведомств) и реквизиты. Клик по любой карточке в «Витрине проверки» (или по
                ссылке <code className="font-mono">#review=...</code> из ИИ-чата) откроет нужную
                страницу в <strong>«Замазке ПДн»</strong> с приближением на рамку — сдвиньте её или
                потяните за 8 уголков и нажмите <strong>«Подтвердить и далее →»</strong>. Доступны 3
                на 100% непрозрачных стиля (<em>Графит + ПДн</em>, <em>Светлый + ПДн</em>,{' '}
                <em>Чёрный</em>), масштаб <code className="font-mono">50–400%</code> /{' '}
                <code className="font-mono">Пробел+перетаскивание</code>, выбор области (
                <em>Только публичная</em> или <em>Все PDF, включая ведомство</em>) и кнопка{' '}
                <strong>«Скачать замазанный PDF этого файла»</strong> — доступно на{' '}
                <strong>любом PDF, фото или Google Документе (PDF)</strong> как в простом, так и в
                профессиональном режиме. Если в тексте основного обращения (DOCX, HTML, TXT или
                Google Документе) нужно скрыть только 1–2 строки (домашний адрес, личный email,
                телефон), откройте справа блок{' '}
                <strong>«Скрыть мои контакты / строки (Публичная)»</strong> (с кнопкой{' '}
                <strong>«Найти контакты»</strong>) — строки скроются в публичном PDF и веб-анкете,
                не скрывая весь раздел. На замазанных страницах PDF сохраняются повышенная чёткость
                шрифтов и защищённый невидимый текстовый слой: окружающий текст можно искать (
                <code className="font-mono">Ctrl+F</code>) и копировать, а скрытые ПДн полностью
                отсутствуют и в пикселях, и в тексте.
              </li>
              <li>
                <strong className="text-slate-900">
                  Релиз-архив ZIP в 1 клик и локальный SHA-256 Верификатор PDF
                </strong>{' '}
                — в блоке <strong>«Пакетный экспорт»</strong> доступен экспорт готового офлайн-архива{' '}
                <strong>«Релиз ZIP»</strong> (Официальный + Публичный PDF, SHA-256 опись, текст
                веб-анкеты, очищенный JSON проекта и <code className="font-mono">MANIFEST.json</code>).
                Кнопка <strong>«Проверить PDF»</strong> (или вкладка <em>Приватность → Верификатор</em>)
                локально вычисляет SHA-256, сверяет его с эталоном, проверяет лимиты 2/5/10 МБ,
                закладки и ищет утечки путей ПК или ПДн в метаданных.
              </li>
              <li>
                <strong className="text-slate-900">
                  Помощник текста веб-анкеты (55 000 / 4 000 / 5 000 зн.) и авторазбиение на тома
                </strong>{' '}
                — во вкладке <em>«Веб-анкета»</em> блока результатов извлекается чистый текст
                основного обращения с переключателем лимитов поля (<strong>55 000 зн.</strong>{' '}
                Госдума РФ, <strong>4 000 зн.</strong> ПОС Госуслуги / Совет Федерации / Регионы,{' '}
                <strong>5 000 зн.</strong> Regulations.gov) и SHA-256 описью. Для сверхбольших
                досье нажмите <strong>«На тома ≤ лимит»</strong> — пакет разобьётся на
                последовательные тома <code className="font-mono">Том_1_из_N.pdf</code> с общей
                сводной SHA-256 описью.
              </li>
              <li>
                <strong className="text-slate-900">
                  Установка как PWA-приложение и автономный Appeal_Compiler_Local.html
                </strong>{' '}
                — установите студию на рабочий стол кнопкой <strong>«Установить»</strong> в шапке
                для мгновенной офлайн-работы без сервера или экспортируйте единый автономный файл{' '}
                <code className="font-mono">Appeal_Compiler_Local.html</code> со встроенными
                шрифтами DejaVu Sans и PDF-движком.
              </li>
              <li>
                <strong className="text-slate-900">
                  3 вкладки результатов, быстрый копир SHA, нижняя панель Split-Screen и защита Drag &amp; Drop
                </strong>{' '}
                — результаты компиляции аккуратно разложены по 3 вкладкам (<em>Превью / SHA-256 / Веб-анкета</em>),
                в узкой док-панели сборки появилась кнопка быстрого копирования{' '}
                <code className="font-mono">SHA</code>, облачные зеркала свёрнуты в компактную
                полосу, на узких экранах (<code className="font-mono">&lt; 1024px</code>) работает
                нижняя панель сборки, а перетаскивание файлов принимается по всему окну без риска
                случайного ухода со страницы.
              </li>
              <li>
                <strong className="text-slate-900">Быстрый поиск, фильтры, Предполётная проверка и Лупа превью</strong>{' '}
                — ищите по названиям, именам файлов, путям и URL, фильтруйте разделы (<em>Все / Не привязаны / ПДн / Исключены</em>),
                свободно вводите лимит в КБ или МБ (<code className="font-mono">3,5 мб</code>),
                проверяйте готовность в <strong>«Предполётной проверке»</strong> и открывайте
                растровые страницы в полноэкранной лупе (<code className="font-mono">Вписать / 100% / 150%</code>,{' '}
                <code className="font-mono">← / → / Esc</code>).
              </li>
              <li>
                <strong className="text-slate-900">
                  <Keyboard className="mr-1 inline h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                  Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y) и Ctrl+Enter
                </strong>{' '}
                — мгновенная отмена и повтор любых структурных изменений без повторного выбора
                файлов, а <code className="font-mono">Ctrl+Enter</code> запускает компиляцию PDF.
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
                'Режимы интерфейса: Простой и Профессиональный (переключатель в шапке слева от RU | EN)',
                'Interface Modes: Simple vs. Pro (Header Switch Left of RU | EN)',
              )}
            </h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {t(
              'Переключатель «Простой | Профессиональный» в верхней шапке (левее выбора языка) скрывает редкие инженерные опции, оставляя чистый и понятный мастер для быстрой сборки пакета. Все настройки проекта и маски замазки сохраняются при переключении.',
              'The Simple | Pro switch in the top header (just left of the language switcher) hides specialized engineering controls for a calm, focused workflow while preserving every project setting and PII redaction box intact.',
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
                    {t('Дополнительно в Профессиональном режиме', 'Added in Pro Mode')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-600">
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-900">
                    {t('Добавление материалов и верхняя панель', 'Adding Sources & Project Bar')}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Открыть папку (в т.ч. Google Диск / Яндекс Диск), Глобальное перетаскивание в окно, + Вставить (Docs/Word), + Текст, Undo/Redo, Поиск и фильтры',
                      'Open folder (incl. Google Drive / Yandex.Disk), Global window Drag & Drop, + Paste (Docs/Word), + Text, Undo/Redo, Search & filters',
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Меню «+ Ещё» (+ Google Doc / URL, + Составное приложение, + Глава-разделитель), кнопка «Проверить PDF (SHA-256)», экспорт «Локальный HTML»',
                      '+ More menu (+ Google Doc / URL, + Composite appendix, + Chapter divider), Verify PDF (SHA-256) shortcut, Offline HTML export',
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-900">
                    {t('Карточка раздела и файлы', 'Section Card & Files')}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Вкл/выкл раздела, метка ПДн, добавление файлов / буфера / текста, переключатель и авто-подсказка 1-бит Ч/Б скана, сортировка, сворачивание',
                      'Exclude toggle, PII shield, add files / paste / text, 1-bit B&W scan toggle & suggestion, reorder, collapse',
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Визуальная «Замазка ПДн», ориентация и поворот 90°, диапазон страниц, ручной режим PDF (Вектор/Умное/Гибрид), рамка «Досье», сворачиваемые «Зеркала», полные пути на диске, скачивание 1 раздела, вынос ↗',
                      'Visual Redact PII editor, orientation & 90° rotation, page range, per-file PDF compression mode, Page-1 Dossier, collapsible Cloud Mirrors, full OS disk paths, single-section PDF download, extract ↗',
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-900">
                    {t('Сборка, экспорт и результаты', 'Compilation, Batch Export & Results')}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Выбор приёмной и умный лимит КБ/МБ, Автоподгон, Предполётная проверка, 3 вкладки результатов (Превью + Лупа, SHA-256 + быстрый копир SHA, Веб-анкета со счётчиком зн.)',
                      'Portal preset & smart KB/MB limit, Auto-fit, Pre-Flight Check, 3-tab Results (Preview + Zoom Lightbox, SHA-256 + quick SHA copy, Portal Web-Form Helper)',
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {t(
                      'Режим (Сжатый / Эталон), Аудитория (Ведомству / Без ПДн), Пакетный экспорт (Оба PDF, На тома ≤ лимит, Релиз ZIP), ручные ползунки px/JPEG, Карта веса, Вшивание шаблона в PDF, спойлер «Пути и прокси»',
                      'Build Mode (Compressed / Master), Audience (Official / Public No PII), Batch Export (Official + Public, Split ≤ limit, Release ZIP), manual px/JPEG sliders, Size Budget Breakdown, Embed template in PDF, Paths & Proxy spoiler',
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section
          data-testid="help-ai-agents-card"
          className="rounded-lg border border-slate-200 bg-white p-5 md:col-span-2"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Globe className="h-4 w-4 text-[#0f2942]" aria-hidden="true" />
            <h2>
              {t(
                'Эталонный ИИ-слой: локальный HTML + WebMCP, независимый stdio MCP, скилы и MIT',
                'AI-Native Local-First Standard: Offline HTML + WebMCP, Portless stdio MCP, Skills & MIT',
              )}
            </h2>
          </div>
          {/* Highlighted Offline Local HTML + Browser AI Chat & 3 Autonomous Assembly Paths */}
          <div
            data-testid="help-offline-ai-callout"
            className="mt-3 rounded-lg border border-sky-200 bg-sky-50/70 p-4 text-xs leading-relaxed text-slate-700"
          >
            <p className="font-semibold text-[#0f2942]">
              {t(
                'Важно: автономный файл Appeal_Compiler_Local.html тоже управляется ИИ-чатом вашего браузера',
                'Key Tip: Standalone Offline Appeal_Compiler_Local.html Also Works with Your Browser AI Chat',
              )}
            </p>
            <p className="mt-1.5 text-slate-700">
              {t(
                'Даже если вы скачали автономный однофайловый компилятор (Appeal_Compiler_Local.html) и открыли его двойным кликом без интернета, сервера и Node.js — он всё равно открывается в вашем браузере. Встроенный ИИ-чат или боковая панель ИИ браузера (Chrome Gemini, Edge Copilot, Comet, Dia и др.) автоматически читает паспорт, 5 опциональных рекомендательных плейбуков (appeal_get_playbook — включая составление обращения из документов и работу с ПДн) и команды страницы со 100% паритетом интерфейса (WebMCP, 45 инструментов / window.__APPEAL_COMPILER_API__ v1.10.0, 52 метода, включая слепую локальную маскировку контактов scanAndMaskTextPii, автопоиск ПДн и «Витрину проверки») — документы никуда не отправляются.',
                'Even when you save the standalone single-file compiler (Appeal_Compiler_Local.html) and double-click it locally with zero internet, server, or Node.js, it still runs inside your browser. Your browser’s built-in AI chat or side-panel assistant (Chrome Gemini, Edge Copilot, Comet, Dia, etc.) automatically reads the page’s capability manifest, 5 optional advisory civic playbooks (appeal_get_playbook — incl. drafting appeals from user evidence & PII privacy), and full-parity commands (WebMCP, 45 tools / window.__APPEAL_COMPILER_API__ v1.10.0, 52 methods incl. blind local contact auto-masking scanAndMaskTextPii, local PII auto-detection & Review Queue Showcase) — your documents never leave your device.',
              )}
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
              <div className="rounded-md border border-slate-200/90 bg-white p-2.5">
                <p className="font-semibold text-slate-900">
                  {t('1. Файлы в окно Мастера', '1. Drop Files in Studio')}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  {t(
                    'Перетащите все документы и фото в поле загрузки Мастера (в том числе в локальном HTML) и попросите ИИ-чат браузера собрать обращение — агент сгруппирует фото, выставит сжатие и ПДн, заполнит титульную рамку и проверит лимит (appeal_auto_assemble_dossier).',
                    'Drop all documents and photos into the Studio dropzone (works in offline HTML too) and ask your browser AI chat to organize the appeal — the agent groups photos, tunes compression & PII flags, fills the Page-1 header, and runs Pre-Flight (appeal_auto_assemble_dossier).',
                  )}
                </p>
              </div>
              <div className="rounded-md border border-slate-200/90 bg-white p-2.5">
                <p className="font-semibold text-slate-900">
                  {t('2. Файлы прямо в ИИ-чат браузера', '2. Drop Files into Browser AI Chat')}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  {t(
                    'Перетащите документы и снимки прямо в боковой ИИ-чат браузера при открытом Мастере и попросите создать досье — агент сам передаст файлы в Мастер (appeal_add_files), выстроит порядок разделов и подготовит проект к компиляции.',
                    'Drag documents and photos straight into the browser AI chat alongside the open Studio and ask it to build the filing — the agent injects the files directly (appeal_add_files), structures sections, and readies the package for compilation.',
                  )}
                </p>
              </div>
              <div className="rounded-md border border-slate-200/90 bg-white p-2.5">
                <p className="font-semibold text-slate-900">
                  {t('3. Папка на диске через ИИ-агента', '3. Local Folder via Desktop/IDE Agent')}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  {t(
                    'Укажите десктопному/IDE-агенту (Claude Desktop, Gemini CLI, Cursor, Codex) папку с материалами — через локальный stdio MCP (npm run mcp) агент сгенерирует appeal-project.json, а Мастер откроет всю структуру в 1 клик.',
                    'Point a desktop/IDE agent (Claude Desktop, Gemini CLI, Cursor, Codex) at your case folder — via portless stdio MCP (npm run mcp) it generates appeal-project.json so the Studio loads the full structure in 1 click.',
                  )}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] font-medium text-[#0f2942]">
              {t(
                'Результат во всех трёх сценариях: агент автоматически собирает и проверяет структуру обращения, а вам остаётся только финально проверить состав и нажать кнопку «Скомпилировать PDF».',
                'Result across all 3 workflows: the agent automatically assembles and verifies the dossier structure, leaving only a quick final review and one click on "Compile PDF" for you.',
              )}
            </p>
          </div>

          {isEn ? (
            <div className="mt-3 grid grid-cols-1 gap-3 text-xs leading-relaxed text-slate-600 md:grid-cols-2">
              <div className="space-y-2">
                <p>
                  <strong className="text-slate-900">
                    Browser-Native AI Layer (Works Online on <code className="font-mono">:3000</code>,
                    PWA &amp; Standalone Offline <code className="font-mono">Appeal_Compiler_Local.html</code>):
                  </strong>{' '}
                  Even when opened directly as a local single-file HTML (zero Node.js, zero server,
                  zero terminal), the page embeds a complete AI layer: a JSON-LD{' '}
                  <code className="font-mono">SoftwareApplication</code> passport, a privacy-safe
                  live state JSON (<code className="font-mono">#appeal-agent-live-state</code> —
                  strictly omitting petition text, PII notes, disk paths, and proxy URLs),
                  accessible <code className="font-mono">aria-label</code> /{' '}
                  <code className="font-mono">data-testid</code> controls, progressive{' '}
                  <strong>WebMCP</strong> (<code className="font-mono">navigator.modelContext</code>,
                  45 tools covering 100% of studio actions + 5 optional advisory offline playbooks via{' '}
                  <code className="font-mono">appeal_get_playbook</code>), and{' '}
                  <code className="font-mono">window.__APPEAL_COMPILER_API__</code>{' '}
                  (<code className="font-mono">v1.10.0</code>, 52 methods:{' '}
                  <code className="font-mono">getPlaybook</code>,{' '}
                  <code className="font-mono">scanAndMaskTextPii</code>,{' '}
                  <code className="font-mono">setPiiMaskPhrases</code>,{' '}
                  <code className="font-mono">addFiles</code>,{' '}
                  <code className="font-mono">updateSource</code>,{' '}
                  <code className="font-mono">mergeSections</code>,{' '}
                  <code className="font-mono">extractSource</code>,{' '}
                  <code className="font-mono">setSectionCloudLinks</code>,{' '}
                  <code className="font-mono">autoAssembleDossier</code>,{' '}
                  <code className="font-mono">detectPiiCandidates</code>,{' '}
                  <code className="font-mono">setReviewQueue</code>,{' '}
                  <code className="font-mono">openRedactionReview</code>, opt-in{' '}
                  <code className="font-mono">inspectSourcePage</code>, compile,{' '}
                  <code className="font-mono">compileSingleSection</code>, Dual Bundle,
                  Multi-Volume, <code className="font-mono">setSourceOutlineTitle</code>,{' '}
                  <code className="font-mono">setSourceRedactions</code>,{' '}
                  <code className="font-mono">exportRedactedSourcePdf</code>,{' '}
                  <code className="font-mono">fillSignatureSheet</code>,{' '}
                  <code className="font-mono">generateRebuttalMatrix</code>,{' '}
                  <code className="font-mono">getPortalWebFormText</code>,{' '}
                  <code className="font-mono">exportReleaseZip</code>,{' '}
                  <code className="font-mono">inspectCurrentPdf</code>).
                </p>
                <p>
                  <strong className="text-slate-900">Universal Worldwide Civic Use:</strong> Select
                  from the open community portal presets catalog (
                  <code className="font-mono">RU / EU / US / UK / KZ</code> in{' '}
                  <code className="font-mono">src/data/portalPresets.json</code>), inspect the{' '}
                  <strong>Size Budget Breakdown</strong>, and use{' '}
                  <strong>Templates → Rebuttal Matrix (2nd Wave)</strong> if an agency sends a
                  formal brush-off.
                </p>
              </div>
              <div className="space-y-2">
                <p>
                  <strong className="text-slate-900">
                    Independent Portless <code className="font-mono">stdio</code> MCP Server &amp;
                    Optional Advisory Skills (Not Bound to Port <code className="font-mono">3000</code>):
                  </strong>{' '}
                  Starting the web server (<code className="font-mono">npm run dev</code> / port{' '}
                  <code className="font-mono">3000</code>) intentionally <strong>never</strong>{' '}
                  exposes MCP over HTTP/TCP (blocking cross-site <code className="font-mono">localhost</code>{' '}
                  CSRF attacks). For desktop/IDE agents (Claude Desktop, Gemini CLI, Cursor, Codex),
                  the client spawns <code className="font-mono">npm run mcp</code> independently
                  over <code className="font-mono">stdin/stdout</code> (9 tools including{' '}
                  <code className="font-mono">generate_signature_sheets_html</code> with chat/Excel{' '}
                  <code className="font-mono">bulkSignatoriesText</code>,{' '}
                  <code className="font-mono">format_portal_web_form_text</code>, and{' '}
                  <code className="font-mono">inspect_pdf_file</code>, 8 resources incl.{' '}
                  <code className="font-mono">appeal://skills/*</code>, 5 optional advisory prompts, zero open
                  ports — works even with port <code className="font-mono">3000</code> stopped),
                  paired with <code className="font-mono">AI_AGENT_GUIDE.md</code>,{' '}
                  <code className="font-mono">/llms.txt</code>, <code className="font-mono">AGENTS.md</code>,
                  and 7 portable <code className="font-mono">agentskills.io</code> workflows in{' '}
                  <code className="font-mono">.agents/skills/</code>.
                </p>
                <p>
                  <strong className="text-slate-900">Open-Source MIT License:</strong> Free to use,
                  adapt, fork, and adopt as a local-first AI-ready web blueprint worldwide.{' '}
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
                  <strong className="text-slate-900">
                    Браузерный ИИ-слой (работает на <code className="font-mono">:3000</code>, в PWA
                    и автономно в <code className="font-mono">Appeal_Compiler_Local.html</code>):
                  </strong>{' '}
                  даже при открытии локального HTML-файла без Node.js и сервера страница уже
                  содержит полный ИИ-слой для боковых ИИ-чатов браузера: паспорт JSON-LD{' '}
                  <code className="font-mono">SoftwareApplication</code>, приватный live-снимок (
                  <code className="font-mono">#appeal-agent-live-state</code> — без текста
                  обращений, заметок ПДн, путей диска и прокси), семантические{' '}
                  <code className="font-mono">aria-label</code> /{' '}
                  <code className="font-mono">data-testid</code>, прогрессивный{' '}
                  <strong>WebMCP</strong> (<code className="font-mono">navigator.modelContext</code>,
                  45 инструментов — 100% паритет действий Мастера + 5 опциональных рекомендательных офлайн-плейбуков{' '}
                  <code className="font-mono">appeal_get_playbook</code>) и{' '}
                  <code className="font-mono">window.__APPEAL_COMPILER_API__</code>{' '}
                  (<code className="font-mono">v1.10.0</code>, 52 метода:{' '}
                  <code className="font-mono">getPlaybook</code>,{' '}
                  <code className="font-mono">scanAndMaskTextPii</code>,{' '}
                  <code className="font-mono">setPiiMaskPhrases</code>,{' '}
                  <code className="font-mono">addFiles</code>,{' '}
                  <code className="font-mono">updateSource</code>,{' '}
                  <code className="font-mono">mergeSections</code>,{' '}
                  <code className="font-mono">extractSource</code>,{' '}
                  <code className="font-mono">setSectionCloudLinks</code>,{' '}
                  <code className="font-mono">autoAssembleDossier</code>,{' '}
                  <code className="font-mono">detectPiiCandidates</code>,{' '}
                  <code className="font-mono">setReviewQueue</code>,{' '}
                  <code className="font-mono">openRedactionReview</code>, opt-in{' '}
                  <code className="font-mono">inspectSourcePage</code>, компиляция,{' '}
                  <code className="font-mono">compileSingleSection</code>, оба PDF, тома,{' '}
                  <code className="font-mono">setSourceOutlineTitle</code>,{' '}
                  <code className="font-mono">setSourceRedactions</code>,{' '}
                  <code className="font-mono">exportRedactedSourcePdf</code>,{' '}
                  <code className="font-mono">fillSignatureSheet</code>,{' '}
                  <code className="font-mono">generateRebuttalMatrix</code>,{' '}
                  <code className="font-mono">getPortalWebFormText</code>,{' '}
                  <code className="font-mono">exportReleaseZip</code>,{' '}
                  <code className="font-mono">inspectCurrentPdf</code>).
                </p>
                <p>
                  <strong className="text-slate-900">Универсальная методика для любых стран мира:</strong>{' '}
                  выбирайте приёмные из открытого международного каталога пресетов (
                  <code className="font-mono">RU / EU / US / UK / KZ</code> в{' '}
                  <code className="font-mono">src/data/portalPresets.json</code>), смотрите{' '}
                  <strong>Карту веса по разделам</strong> и используйте шаблон{' '}
                  <strong>Шаблоны → Разбор отписки (2-я волна)</strong> при формальных отписках.
                </p>
              </div>
              <div className="space-y-2">
                <p>
                  <strong className="text-slate-900">
                    Независимый <code className="font-mono">stdio</code> MCP без портов и опциональные скилы
                    (разделён с портом <code className="font-mono">3000</code>):
                  </strong>{' '}
                  запуск веб-сервера (<code className="font-mono">npm run dev</code> / порт{' '}
                  <code className="font-mono">3000</code>) намеренно <strong>не поднимает</strong>{' '}
                  MCP по HTTP/TCP — это исключает кросс-сайтовые CSRF-атаки на{' '}
                  <code className="font-mono">localhost</code>. Десктопные и IDE-агенты (Claude
                  Desktop, Gemini CLI, Cursor, Codex) запускают{' '}
                  <code className="font-mono">npm run mcp</code> отдельно через{' '}
                  <code className="font-mono">stdin/stdout</code> (9 инструментов, включая{' '}
                  <code className="font-mono">generate_signature_sheets_html</code> с массовой
                  вставкой <code className="font-mono">bulkSignatoriesText</code>,{' '}
                  <code className="font-mono">format_portal_web_form_text</code> и{' '}
                  <code className="font-mono">inspect_pdf_file</code>, 8 ресурсов вкл.{' '}
                  <code className="font-mono">appeal://skills/*</code>, 5 опциональных промптов, 0 открытых
                  портов — работает даже при выключенном порте <code className="font-mono">3000</code>)
                  в связке с <code className="font-mono">AI_AGENT_GUIDE.md</code>,{' '}
                  <code className="font-mono">/llms.txt</code>, <code className="font-mono">AGENTS.md</code>{' '}
                  и 7 переносимыми <code className="font-mono">agentskills.io</code>-скилами из{' '}
                  <code className="font-mono">.agents/skills/</code>.
                </p>
                <p>
                  <strong className="text-slate-900">Свободная лицензия MIT:</strong> открытый код
                  свободен для использования, адаптации и заимствования как эталон приватных
                  AI-ready веб-приложений.{' '}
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
