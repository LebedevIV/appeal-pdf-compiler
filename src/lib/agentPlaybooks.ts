/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';

export type AgentPlaybookId =
  | 'appeal-drafting-from-evidence'
  | 'appeal-dossier-assembly'
  | 'privacy-public-release'
  | 'rebuttal-second-wave'
  | 'signature-sheets-campaign';

export type SkillGuidanceMode = 'advisory';
export type SkillPrecedence = 'model-judgment-within-invariants';

export const AGENT_PLAYBOOKS_REVIEWED_AT = '2026-12';

export interface AgentPlaybook {
  id: AgentPlaybookId;
  /** Corresponding agentskills.io playbook path in the repository. */
  skillPath: string;
  /** Always `'advisory'` — future/stronger models may adapt or bypass baseline steps within hardInvariants. */
  guidanceMode: SkillGuidanceMode;
  /** Explicitly signals to AI agents that following step-by-step choreography is optional. */
  optional: true;
  /** Clarifies conflict resolution: model reasoning takes precedence inside hardInvariants. */
  precedence: SkillPrecedence;
  /** YYYY-MM stamp of last human/maintainer review so models can gauge recipe freshness. */
  reviewedAt: string;
  title: string;
  summary: string;
  triggers: string[];
  /** Non-negotiable legal, privacy, and local-first safety boundaries that must ALWAYS hold. */
  hardInvariants: string[];
  /** Verifiable end-state outcomes rather than rigid procedural choreography. */
  outcomeCriteria: string[];
  /** Optional baseline workflow recipe — adapt, reorder, or improve freely while preserving hardInvariants. */
  steps: string[];
  keyTools: string[];
}

export const PLAYBOOK_ADVISORY_META = {
  guidanceMode: 'advisory' as const,
  optional: true as const,
  precedence: 'model-judgment-within-invariants' as const,
  reviewedAt: AGENT_PLAYBOOKS_REVIEWED_AT,
};

/**
 * Compact, zero-dependency browser-embedded civic playbooks mirrored from `.agents/skills/`.
 * Uses a future-proof Two-Tier Advisory Contract:
 * - `hardInvariants`: non-negotiable privacy, legal, and local-first rules.
 * - `steps` & `outcomeCriteria`: optional baseline recipes that smarter models may freely adapt.
 * Works identically online, in PWA, via local stdio MCP, and inside standalone offline `Appeal_Compiler_Local.html`.
 */
export function getEmbeddedAgentPlaybooks(locale: AppLocale = 'en'): AgentPlaybook[] {
  const isEn = locale === 'en';
  return [
    {
      id: 'appeal-drafting-from-evidence',
      skillPath: '.agents/skills/appeal-drafting-from-evidence/SKILL.md',
      ...PLAYBOOK_ADVISORY_META,
      title: isEn
        ? 'Drafting a Civic Appeal from User Evidence & Documents'
        : 'Составление обращения из документов и доказательств пользователя',
      summary: isEn
        ? 'Synthesize raw user exhibits, official replies, photos, and notes into a structured, verifiable vector HTML petition ready for Appeal PDF Compiler.'
        : 'Превратите разрозненные документы, ответы ведомств, фото и заметки пользователя в структурированное векторное HTML-обращение, готовое к сборке в Мастере.',
      triggers: [
        'draft appeal',
        'write petition from documents',
        'turn evidence into appeal',
        'составить обращение',
        'написать жалобу по документам',
        'подготовить текст обращения',
      ],
      hardInvariants: isEn
        ? [
            'Never fabricate dates, document numbers, measurements, quotes, or statutory citations; mark any missing detail explicitly for the citizen to confirm.',
            'Keep 100% local-first discipline: never instruct the user to upload private files to unverified third-party services.',
            'Separate citizen personal contacts (home address, personal email, phone) cleanly so Official vs. Public (No-PII) masking works without losing legal text.',
            'Preserve human final authority: present the draft and exhibit map for citizen approval before filing.',
          ]
        : [
            'Никогда не выдумывайте даты, исходящие номера, замеры, цитаты или номера статей закона; явно помечайте недостающие реквизиты для подтверждения гражданином.',
            'Соблюдайте локальность: не предлагайте загружать личные документы на сторонние облачные конвертеры.',
            'Отделяйте личные контакты заявителя (домашний адрес, личный email, телефон) так, чтобы локальная маскировка для публичной версии (без ПДн) не затрагивала правовую часть.',
            'Финальное решение всегда за человеком: передайте черновик и опись приложений на проверку гражданину перед отправкой.',
          ],
      outcomeCriteria: isEn
        ? [
            'Every factual claim links to a concrete exhibit (Appendix 1..N) or is marked [confirm with user].',
            'Requests/demands are concrete, numbered, and verifiable (action + deadline/legal basis) rather than emotional.',
            'Draft is delivered as clean vector HTML/text loaded into the studio and checked against the target portal web-form character limit.',
          ]
        : [
            'Каждый фактический тезис подкреплён конкретным приложением (Приложение 1..N) либо помечен [уточнить у заявителя].',
            'Просительная часть сформулирована конкретными пронумерованными требованиями (действие + правовая основа), без лишних эмоций.',
            'Черновик загружен в Мастер в чистом векторном HTML/тексте и проверен по лимиту символов веб-анкеты портала.',
          ],
      steps: isEn
        ? [
            'Inspect provided documents/workspace via appeal_get_state (or local folder via MCP inspect_project_folder) and classify evidence into 4 layers: (1) primary facts/photos/measurements, (2) prior filings & agency replies, (3) applicable statutory/regulatory norms, (4) concrete numbered demands.',
            'Confirm addressee, filing goal, and any missing dates or reference numbers with the citizen before drafting.',
            'Compose a crisp, neutral-tone vector HTML petition with clear headings, chronological fact table, exhibit cross-references (Appendix 1..N), and numbered requests.',
            'Load the petition into Appeal PDF Compiler via appeal_add_files (HTML) or appeal_add_text_section, then organize exhibits with appeal_auto_assemble_dossier.',
            'Run blind local PII masking via appeal_scan_and_mask_text_pii (and appeal_detect_pii_candidates for PDFs) if a Public (No-PII) build will be shared, and verify portal text-box length via appeal_get_portal_web_form_text.',
          ]
        : [
            'Изучите предоставленные документы через appeal_get_state (или папку через MCP inspect_project_folder) и разложите материалы по 4 уровням: (1) первичные факты/фото/замеры, (2) переписка и ответы ведомств, (3) применимые нормы права, (4) конкретные пронумерованные требования.',
            'Уточните у гражданина адресата, цель подачи и недостающие даты или регистрационные номера до финализации текста.',
            'Подготовьте лаконичное векторное HTML-обращение в деловом стиле с понятными заголовками, хронологией фактов, ссылками на приложения (Приложение 1..N) и пронумерованной просительной частью.',
            'Загрузите обращение в Мастер через appeal_add_files (HTML) или appeal_add_text_section и соберите досье через appeal_auto_assemble_dossier.',
            'Если планируется публичная версия (без ПДн), запустите слепое локальное сканирование контактов через appeal_scan_and_mask_text_pii (и appeal_detect_pii_candidates для PDF) и проверьте лимит веб-анкеты через appeal_get_portal_web_form_text.',
          ],
      keyTools: [
        'appeal_get_manifest',
        'appeal_get_state',
        'appeal_add_files',
        'appeal_add_text_section',
        'appeal_auto_assemble_dossier',
        'appeal_scan_and_mask_text_pii',
        'appeal_detect_pii_candidates',
        'appeal_get_portal_web_form_text',
      ],
    },
    {
      id: 'appeal-dossier-assembly',
      skillPath: '.agents/skills/appeal-dossier-assembly/SKILL.md',
      ...PLAYBOOK_ADVISORY_META,
      title: isEn
        ? 'Appeal Dossier Assembly (Portal-Ready PDF under 2 / 5 / 10 MB)'
        : 'Сборка досье обращения (готовый PDF под лимит 2 / 5 / 10 МБ)',
      summary: isEn
        ? 'Assemble petition text, exhibits, photos, and signature sheets into a verified dossier ready for final human review and 1-click compilation.'
        : 'Соберите текст обращения, приложения, фото и подписные листы в проверенное досье, готовое к финальной проверке человеком и компиляции в 1 клик.',
      triggers: [
        'assemble appeal',
        'fit under 2 MB',
        'organize exhibits',
        'собери обращение',
        'уложить в 2 МБ',
        'сжать сканы',
      ],
      hardInvariants: isEn
        ? [
            '100% browser-local processing: never upload local user documents, scans, or signature sheets to external servers.',
            'Preserve selectable vector text on main petition & legal text appendices (never rasterize pure text unnecessarily).',
            'Flag signature sheets and personal-data sections with containsPii: true so Public (No-PII) builds cannot leak citizen data.',
            'Respect the target government portal byte cap (2 / 5 / 10 MB or multi-volume split) and leave final review to the human.',
          ]
        : [
            '100% локальная обработка в браузере: файлы, сканы и подписные листы пользователя никогда не загружаются на внешние серверы.',
            'Сохраняйте выделяемый векторный текст в основном обращении и текстовых приложениях (не растрируйте текст без необходимости).',
            'Помечайте подписные листы и разделы с ПДн флагом containsPii: true, чтобы исключить утечку в публичной сборке.',
            'Соблюдайте лимит портала (2 / 5 / 10 МБ или разбиение на тома) и передавайте итог на финальную проверку человеку.',
          ],
      outcomeCriteria: isEn
        ? [
            'Petition sits first, followed by ordinally sorted appendices and signature sheets, with clean PDF bookmarks.',
            'Optimal compression modes are chosen per material (vector, smart_images, 1-bit B&W Flate for scans/stamps).',
            'Pre-Flight reports zero blockers and compiled PDF fits the portal cap with verifiable SHA-256.',
          ]
        : [
            'Основное обращение стоит первым, за ним по порядку идут приложения и подписные листы с чистыми PDF-закладками.',
            'Для каждого материала выбран оптимальный режим (вектор, Умное сжатие, 1-бит Ч/Б Flate для сканов/печатей).',
            'Предполётная проверка без блокеров, а собранный PDF укладывается в лимит и имеет проверяемый SHA-256.',
          ],
      steps: isEn
        ? [
            'Inspect current workspace via appeal_get_state (and presets via appeal_get_manifest).',
            'If the user uploaded files in chat, inject them via appeal_add_files; for Google Docs/URLs use appeal_add_web_doc_section.',
            'Group multi-photo exhibits with appeal_merge_sections, split unwanted bundles with appeal_extract_source, and configure compression (vector for text, smart_images for illustrated PDFs, bwScan 1-bit Flate for scans/stamps) via appeal_update_source.',
            'Run appeal_auto_assemble_dossier({ projectTitle?, preset? }) to sort petition-first + appendices, flag PII signature sheets, populate the Page-1 Dossier Header Frame, and run Pre-Flight.',
            'Present the summary so the user can review and click "Compile PDF" (or call appeal_compile_pdf / appeal_compile_multi_volume if explicitly requested).',
          ]
        : [
            'Проверьте текущее состояние через appeal_get_state и пресеты через appeal_get_manifest.',
            'Если пользователь перетащил файлы прямо в ИИ-чат, передайте их в Мастер через appeal_add_files; для Google Доков используйте appeal_add_web_doc_section.',
            'Объедините серии фото в составные разделы через appeal_merge_sections, при необходимости вынесите лишний файл через appeal_extract_source и настройте режимы (vector, smart_images, bwScan 1-бит Ч/Б) через appeal_update_source.',
            'Вызовите appeal_auto_assemble_dossier({ projectTitle?, preset? }) для автосортировки, разметки ПДн/подписей, заполнения титульной рамки (стр. 1) и предполётной проверки.',
            'Передайте результат пользователю для финальной проверки и нажатия «Скомпилировать PDF» (или вызовите appeal_compile_pdf / appeal_compile_multi_volume по прямому запросу).',
          ],
      keyTools: [
        'appeal_get_manifest',
        'appeal_get_state',
        'appeal_add_files',
        'appeal_merge_sections',
        'appeal_extract_source',
        'appeal_update_section',
        'appeal_update_source',
        'appeal_auto_assemble_dossier',
        'appeal_compile_pdf',
        'appeal_compile_multi_volume',
        'appeal_inspect_current_pdf',
      ],
    },
    {
      id: 'privacy-public-release',
      skillPath: '.agents/skills/privacy-public-release/SKILL.md',
      ...PLAYBOOK_ADVISORY_META,
      title: isEn
        ? 'Privacy Audit, Scoped Visual Redaction & Dual Official / Public Release'
        : 'Приватность (ФЗ-152), визуальная замазка ПДн и двойной релиз',
      summary: isEn
        ? 'Protect citizen personal data (names, addresses, phones, signatures) via blind local text masking, irreversible pixel burn-in redaction boxes, and clean Official + Public No-PII / Release ZIP outputs.'
        : 'Защитите персональные данные граждан (ФИО, адреса, телефоны, подписи) с помощью слепой локальной маскировки строк, необратимой замазки на уровне пикселей и двойной сборки Ведомству + Публичной (без ПДн) / Релиз ZIP.',
      triggers: [
        'redact address',
        'remove PII',
        'public build',
        'release ZIP',
        'замазать адрес',
        'без ПДн',
        'ФЗ-152',
      ],
      hardInvariants: isEn
        ? [
            'Zero citizen PII (residential addresses, personal emails, phones, IDs, wet-ink signatures) in Public (No-PII) PDFs, public project JSONs, or Git repositories under FZ-152 / GDPR.',
            'Never exfiltrate raw citizen contacts into AI chat logs or DOM summaries; prefer blind local scanning (appeal_scan_and_mask_text_pii & appeal_detect_pii_candidates).',
            'Never call appeal_inspect_source_page unless the user explicitly enabled opt-in allowAgentPageInspection.',
            'Keep human-in-the-loop verification: AI-detected visual redaction boxes start as pending in the Review Queue so the citizen can confirm boundaries before public publication.',
          ]
        : [
            'Ноль персональных данных граждан (домашние адреса, личные email, телефоны, паспорт/СНИЛС, живые подписи) в публичных PDF (без ПДн), публичных JSON и Git-репозиториях по ФЗ-152 / GDPR.',
            'Не выводите сырые контакты граждан в логи ИИ-чата или DOM; используйте слепое локальное сканирование (appeal_scan_and_mask_text_pii и appeal_detect_pii_candidates).',
            'Не вызывайте appeal_inspect_source_page без явного включения пользователем opt-in флага allowAgentPageInspection.',
            'Сохраняйте контроль человека (Human-in-the-Loop): авто-рамки замазки попадают в «Витрину проверки» в статусе проверки, чтобы гражданин подтвердил границы до публикации.',
          ],
      outcomeCriteria: isEn
        ? [
            'Public (No-PII) PDF masks personal contacts in the main petition while keeping the full petition readable, redacts whole-PII signature sections, and burns visual boxes irreversibly with a leak-proof text layer.',
            'inspectCurrentPdf / inspect_pdf_file reports zero privacy/metadata risks (no local OS paths, no raw PII phrases, no personal author metadata) and a valid SHA-256.',
          ]
        : [
            'Публичный PDF (без ПДн) скрывает личные контакты в основном обращении при сохранении читаемости текста, заменяет подписные листы заглушкой и необратимо вжигает визуальные рамки с защищённым текстовым слоем.',
            'Инспектор PDF подтверждает отсутствие рисков утечки метаданных (без путей диска, сырых фраз ПДн и личных полей автора) и корректный SHA-256.',
          ],
      steps: isEn
        ? [
            'Check privacyRisks and sections via appeal_get_state. To protect personal lines (home address, personal email, phone) inside the main petition (DOCX/HTML/TXT/Google Doc/PDF) without hiding the whole section, run blind local scanning via appeal_scan_and_mask_text_pii({ autoApply: true }) (returns PII-free category counts only) or add explicit strings via appeal_set_pii_mask_phrases.',
            'Run 100% browser-local PDF text-layer PII auto-detection via appeal_detect_pii_candidates (works on local PDFs and Google Doc PDFs; creates pending AI-suggested boxes in the Review Queue showcase with #review=... deep links).',
            'Mark whole-PII sections (e.g. signature sheets) with containsPii: true via appeal_toggle_section.',
            'For pure raster scans without a text layer, ask the user to enable opt-in allowAgentPageInspection before calling appeal_inspect_source_page, then place pending AI boxes via appeal_set_source_redactions (scope: "public_only" or "all_builds", style via appeal_set_settings redactionStyle). Publish any extra PII-free attention items via appeal_set_review_queue and open any item for human verification via appeal_open_redaction_review.',
            'If a clean redacted single file is needed for cloud mirrors, call appeal_export_redacted_source_pdf (keeps high-DPI clarity and a leak-proof searchable/copyable text layer for surrounding text).',
            'Build both Official and Public PDFs via appeal_compile_dual_bundle or package the full verifiable archive via appeal_export_release_zip, then verify metadata & SHA-256 via appeal_inspect_current_pdf.',
          ]
        : [
            'Проверьте риски privacyRisks через appeal_get_state. Чтобы скрыть 1–2 личные строки (домашний адрес, личный email, телефон) в основном обращении (DOCX/HTML/TXT/Google Документ/PDF) без скрытия всего раздела, запустите слепой локальный поиск через appeal_scan_and_mask_text_pii({ autoApply: true }) (возвращает только счётчики категорий без сырых ПДн) или задайте строки вручную через appeal_set_pii_mask_phrases.',
            'Запустите 100% локальный автопоиск ПДн по текстовому слою PDF через appeal_detect_pii_candidates (работает и для Google Документов PDF; создаёт рамки на проверке в «Витрине проверки» и deep-ссылки #review=...).',
            'Пометьте целиком конфиденциальные разделы (например, подписные листы) флагом containsPii: true через appeal_toggle_section.',
            'Для бумажных сканов без текстового слоя попросите пользователя включить opt-in allowAgentPageInspection перед вызовом appeal_inspect_source_page, затем передайте рамки через appeal_set_source_redactions (scope: "public_only" или "all_builds"). Опубликуйте дополнительные пункты внимания в «Витрине проверки» через appeal_set_review_queue и откройте нужный лист для проверки человеком через appeal_open_redaction_review.',
            'Если нужен очищенный отдельный файл для облачных зеркал, вызовите appeal_export_redacted_source_pdf (сохраняет повышенную чёткость и защищённый от утечек копируемый текстовый слой вокруг областей).',
            'Соберите оба PDF через appeal_compile_dual_bundle или полный архив через appeal_export_release_zip и проверьте метаданные + SHA-256 через appeal_inspect_current_pdf.',
          ],
      keyTools: [
        'appeal_get_state',
        'appeal_set_settings',
        'appeal_scan_and_mask_text_pii',
        'appeal_set_pii_mask_phrases',
        'appeal_toggle_section',
        'appeal_detect_pii_candidates',
        'appeal_set_review_queue',
        'appeal_clear_review_queue',
        'appeal_open_redaction_review',
        'appeal_inspect_source_page',
        'appeal_set_source_redactions',
        'appeal_export_redacted_source_pdf',
        'appeal_set_section_cloud_links',
        'appeal_compile_dual_bundle',
        'appeal_export_release_zip',
        'appeal_inspect_current_pdf',
      ],
    },
    {
      id: 'rebuttal-second-wave',
      skillPath: '.agents/skills/rebuttal-second-wave/SKILL.md',
      ...PLAYBOOK_ADVISORY_META,
      title: isEn
        ? 'Second-Wave Anti-Brushoff Rebuttal Matrix & Escalation'
        : 'Вторая волна: таблица разбора отписки и эскалация',
      summary: isEn
        ? 'Counter formal agency brush-offs with an A4 Landscape claim-vs-fact rebuttal matrix and closed Q1-QN questions requiring concrete answers.'
        : 'Оспорьте формальную отписку ведомства с помощью альбомной таблицы А4 «тезис ответа — факт/норма — опровержение» и закрытых вопросов Q1–QN.',
      triggers: [
        'rebuttal matrix',
        'brush-off',
        'second wave',
        'разбор отписки',
        'вторая волна',
        'жалоба в прокуратуру',
      ],
      hardInvariants: isEn
        ? [
            'Never invent quotes, outgoing numbers, dates, or legal violations that are not supported by the actual agency reply and user evidence.',
            'Keep rebuttal output compact and legible in A4 Landscape vector format via the deterministic matrix generator.',
          ]
        : [
            'Никогда не придумывайте цитаты, исходящие номера, даты или нарушения, не подтверждённые текстом реального ответа и документами заявителя.',
            'Сохраняйте компактный и читаемый альбомный векторный формат А4 через детерминированный генератор матрицы.',
          ],
      outcomeCriteria: isEn
        ? [
            'Each evasive agency thesis is paired with documented reality, specific legal/procedural breach, and concrete demanded action.',
            'Closed questions (Q1-QN) require binary Yes/No, exact date, document number, or statutory clause answers.',
            'Escalation text fits the supervisory portal web-form character limit.',
          ]
        : [
            'Каждому уклончивому тезису ответа сопоставлены подтверждённый факт, конкретное нарушение нормы и требуемое действие.',
            'Закрытые вопросы (Q1–QN) требуют однозначного ответа «Да/Нет», точной даты, номера документа или статьи закона.',
            'Текст жалобы укладывается в лимит символов веб-анкеты надзорного органа.',
          ],
      steps: isEn
        ? [
            'Collect the agency reply reference, original filing reference, and each unaddressed or inaccurate claim.',
            'Call appeal_generate_rebuttal_matrix with structured claim-vs-fact rows[] and closed questions[] (Q1-QN).',
            'Attach the generated HTML matrix alongside the original filing and agency reply via appeal_add_files, then run appeal_auto_assemble_dossier.',
            'Use appeal_get_portal_web_form_text to fit the escalation summary into strict 4,000 / 5,000 / 55,000 character web-form boxes.',
          ]
        : [
            'Соберите реквизиты первичного обращения, ответа ведомства и список нерассмотренных или искажённых доводов.',
            'Вызовите appeal_generate_rebuttal_matrix со структурированными строками rows[] и закрытыми вопросами questions[] (Q1–QN).',
            'Добавьте полученную HTML-таблицу и скан отписки в досье через appeal_add_files и упорядочите пакет через appeal_auto_assemble_dossier.',
            'Извлеките текст под жёсткий лимит веб-анкеты (4 000 / 5 000 / 55 000 зн.) через appeal_get_portal_web_form_text.',
          ],
      keyTools: [
        'appeal_generate_rebuttal_matrix',
        'appeal_add_files',
        'appeal_add_chapter_divider',
        'appeal_auto_assemble_dossier',
        'appeal_get_portal_web_form_text',
        'appeal_compile_pdf',
      ],
    },
    {
      id: 'signature-sheets-campaign',
      skillPath: '.agents/skills/signature-sheets-campaign/SKILL.md',
      ...PLAYBOOK_ADVISORY_META,
      title: isEn
        ? 'Two-Tier Citizen Signature Sheets & Voter List Prefill'
        : 'Двухуровневые подписные листы и заполнение списка голосующих',
      summary: isEn
        ? 'Turn a pasted chat/Excel list of signatories into printable A4 Signature Sheets + Summary Registry while keeping the wet-ink Personal Signature column strictly blank.'
        : 'Превратите скопированный из чата или Excel список голосующих в готовые к печати подписные листы А4 + Сводный реестр, оставляя колонку личной подписи строго пустой для живой ручки.',
      triggers: [
        'signature sheet',
        'voter list',
        'signatories',
        'подписной лист',
        'список голосующих',
        'реестр подписей',
      ],
      hardInvariants: isEn
        ? [
            'The Personal Signature column MUST always remain strictly blank for physical wet-ink signatures — never synthesize or pre-fill signatures.',
            'Pre-filled signatory HTML sheets contain citizen PII (FZ-152 / GDPR): keep them strictly local and never commit them to public repositories.',
            'Scanned signed sheets attached to a dossier must be flagged containsPii: true so Public (No-PII) builds redact them automatically.',
          ]
        : [
            'Графа «Личная подпись» ВСЕГДА должна оставаться строго пустой для живой подписи ручкой — никогда не имитируйте и не заполняйте подписи.',
            'Заполненные HTML-бланки с ФИО и контактами содержат ПДн (ФЗ-152 / GDPR): храните их строго локально и не публикуйте в открытых репозиториях.',
            'Сканы подписанных листов в досье обязательно помечаются флагом containsPii: true для автоматического скрытия в публичной версии.',
          ],
      outcomeCriteria: isEn
        ? [
            'Printable A4 Signature Sheets + Tier-2 Summary Registry carry petition subject header, addressee-only privacy consent, and blank wet-ink signature cells.',
            'Signed scans compile compactly via 1-bit B&W Flate (bwScan: true) while preserving blue stamps and wet-ink signatures.',
          ]
        : [
            'Готовые к печати подписные листы А4 + Сводный реестр содержат краткую суть обращения, согласие на передачу ПДн только адресатам и пустую колонку подписи.',
            'Сканы подписанных листов компактно сжимаются в 1-бит Ч/Б Flate (bwScan: true) с сохранением синих печатей и подписей.',
          ],
      steps: isEn
        ? [
            'Call appeal_fill_signature_sheet passing bulkText (pasted TSV/semicolon/pipe/line-by-line voter list) or structured rows[] plus addressees, initiator, subject, and optional signingMonth/year.',
            'Verify filledRowCount and confirm that the Personal Signature column remains blank for wet-ink signatures.',
            'When scanned signed sheets return, attach them via appeal_add_files (or dropzone) and ensure containsPii: true + 1-bit B&W Flate scan mode (bwScan: true) via appeal_auto_assemble_dossier.',
          ]
        : [
            'Вызовите appeal_fill_signature_sheet, передав bulkText (список из чата/Excel через Tab, «;», «|» или построчно) или массив rows[], а также адресатов, инициатора, тему и месяц/год.',
            'Убедитесь по filledRowCount, что строки заполнены корректно, а колонка «Личная подпись» осталась пустой для живой росписи.',
            'После сканирования подписанных листов добавьте их через appeal_add_files (или перетаскиванием) и включите защиту ПДн + 1-бит Ч/Б Flate через appeal_auto_assemble_dossier.',
          ],
      keyTools: [
        'appeal_fill_signature_sheet',
        'appeal_clear_signature_sheet',
        'appeal_add_files',
        'appeal_toggle_section',
        'appeal_auto_assemble_dossier',
      ],
    },
  ];
}

export function getEmbeddedAgentPlaybook(
  id: string,
  locale: AppLocale = 'en',
): AgentPlaybook | null {
  const normalized = String(id || '').trim().toLowerCase();
  if (!normalized) return null;
  const all = getEmbeddedAgentPlaybooks(locale);
  return all.find((p) => p.id === normalized) ?? null;
}

/**
 * Formats an embedded civic playbook as an explicitly OPTIONAL advisory prompt message
 * for MCP `prompts/get` and browser AI assistants, separating non-negotiable `hardInvariants`
 * from adaptable baseline recipes so stronger/future models are never boxed into obsolete scripts.
 */
export function formatPlaybookAsAdvisoryPrompt(
  playbook: AgentPlaybook,
  locale: AppLocale = 'en',
  userContext?: string,
): string {
  const isEn = locale === 'en';
  const lines: string[] = [];

  lines.push(`# ${playbook.title}`);
  lines.push('');
  lines.push(
    isEn
      ? `> **Guidance Policy (\`${playbook.guidanceMode}\` · optional · reviewed \`${playbook.reviewedAt}\`)**: This skill is an **optional baseline playbook**, not a rigid script. Precedence is \`${playbook.precedence}\`: if you know a cleaner, more accurate, or more direct approach for the user's case, freely adapt, reorder, or skip the baseline steps below — **as long as all Hard Invariants and Outcome Criteria are respected**.`
      : `> **Политика применения (\`${playbook.guidanceMode}\` · опционально · ревизия \`${playbook.reviewedAt}\`)**: Этот навык — **опциональный ориентир**, а не жёсткий скрипт. Приоритет — \`${playbook.precedence}\`: если для задачи пользователя вы видите более точный или короткий путь, свободно адаптируйте, меняйте порядок или пропускайте базовые шаги ниже — **при строгом соблюдении всех Непреложных инвариантов и Критериев результата**.`,
  );
  lines.push('');
  lines.push(isEn ? '## Hard Invariants (Non-Negotiable)' : '## Непреложные инварианты (обязательны всегда)');
  for (const inv of playbook.hardInvariants) {
    lines.push(`- ${inv}`);
  }
  lines.push('');
  lines.push(isEn ? '## Target Outcome Criteria' : '## Критерии качественного результата');
  for (const crit of playbook.outcomeCriteria) {
    lines.push(`- ${crit}`);
  }
  lines.push('');
  lines.push(
    isEn
      ? '## Optional Baseline Workflow (Adapt Freely)'
      : '## Опциональный базовый маршрут (можно адаптировать)',
  );
  playbook.steps.forEach((step, idx) => {
    lines.push(`${idx + 1}. ${step}`);
  });
  lines.push('');
  lines.push(
    isEn
      ? `**Relevant tools**: ${playbook.keyTools.join(', ')}`
      : `**Полезные инструменты**: ${playbook.keyTools.join(', ')}`,
  );
  lines.push(
    isEn
      ? `**Full reference skill**: \`${playbook.skillPath}\``
      : `**Полный файл навыка**: \`${playbook.skillPath}\``,
  );

  const trimmedContext = typeof userContext === 'string' ? userContext.trim() : '';
  if (trimmedContext) {
    lines.push('');
    lines.push(isEn ? '## User Context' : '## Контекст пользователя');
    lines.push(trimmedContext);
  }

  return lines.join('\n');
}
