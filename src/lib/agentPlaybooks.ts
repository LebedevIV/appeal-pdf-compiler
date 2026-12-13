/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';

export type AgentPlaybookId =
  | 'appeal-dossier-assembly'
  | 'privacy-public-release'
  | 'rebuttal-second-wave'
  | 'signature-sheets-campaign';

export interface AgentPlaybook {
  id: AgentPlaybookId;
  /** Corresponding agentskills.io playbook path in the repository. */
  skillPath: string;
  title: string;
  summary: string;
  triggers: string[];
  steps: string[];
  keyTools: string[];
}

/**
 * Compact, zero-dependency browser-embedded playbooks mirrored from `.agents/skills/`.
 * Ensures built-in browser AI chats working inside standalone offline `Appeal_Compiler_Local.html`
 * (without disk access to `.agents/skills/`) receive the exact same civic methodology and tool workflows
 * as desktop/IDE agents.
 */
export function getEmbeddedAgentPlaybooks(locale: AppLocale = 'en'): AgentPlaybook[] {
  const isEn = locale === 'en';
  return [
    {
      id: 'appeal-dossier-assembly',
      skillPath: '.agents/skills/appeal-dossier-assembly/SKILL.md',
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
      title: isEn
        ? 'Privacy Audit, Scoped Visual Redaction & Dual Official / Public Release'
        : 'Приватность (ФЗ-152), визуальная замазка ПДн и двойной релиз',
      summary: isEn
        ? 'Protect citizen personal data (names, addresses, phones, signatures) via section PII flags, irreversible pixel burn-in redaction boxes, and clean Official + Public No-PII / Release ZIP outputs.'
        : 'Защитите персональные данные граждан (ФИО, адреса, телефоны, подписи) с помощью меток ПДн, необратимой замазки на уровне пикселей и двойной сборки Ведомству + Публичной (без ПДн) / Релиз ZIP.',
      triggers: [
        'redact address',
        'remove PII',
        'public build',
        'release ZIP',
        'замазать адрес',
        'без ПДн',
        'ФЗ-152',
      ],
      steps: isEn
        ? [
            'Check privacyRisks and sections via appeal_get_state, and run 100% browser-local PDF text-layer PII auto-detection via appeal_detect_pii_candidates (creates pending AI-suggested boxes in the Review Queue showcase with #review=... deep links).',
            'Mark sensitive sections (e.g. signature sheets) with containsPii: true via appeal_toggle_section.',
            'For pure raster scans without a text layer, ask the user to enable opt-in allowAgentPageInspection before calling appeal_inspect_source_page, then place pending AI boxes via appeal_set_source_redactions (scope: "public_only" or "all_builds", style via appeal_set_settings redactionStyle). Publish any extra PII-free attention items via appeal_set_review_queue and open any item for human verification via appeal_open_redaction_review.',
            'If a clean redacted single file is needed for cloud mirrors, call appeal_export_redacted_source_pdf (keeps high-DPI clarity and a leak-proof searchable/copyable text layer for surrounding text).',
            'Build both Official and Public PDFs via appeal_compile_dual_bundle or package the full verifiable archive via appeal_export_release_zip, then verify metadata & SHA-256 via appeal_inspect_current_pdf.',
          ]
        : [
            'Проверьте риски privacyRisks через appeal_get_state и запустите 100% локальный автопоиск ПДн по текстовому слою PDF через appeal_detect_pii_candidates (создаёт рамки на проверке в «Витрине проверки» и deep-ссылки #review=...).',
            'Пометьте разделы с ПДн (например, подписные листы) флагом containsPii: true через appeal_toggle_section.',
            'Для бумажных сканов без текстового слоя попросите пользователя включить opt-in allowAgentPageInspection перед вызовом appeal_inspect_source_page, затем передайте рамки через appeal_set_source_redactions (scope: "public_only" или "all_builds"). Опубликуйте дополнительные пункты внимания в «Витрине проверки» через appeal_set_review_queue и откройте нужный лист для проверки человеком через appeal_open_redaction_review.',
            'Если нужен очищенный отдельный файл для облачных зеркал, вызовите appeal_export_redacted_source_pdf (сохраняет повышенную чёткость и защищённый от утечек копируемый текстовый слой вокруг областей).',
            'Соберите оба PDF через appeal_compile_dual_bundle или полный архив через appeal_export_release_zip и проверьте метаданные + SHA-256 через appeal_inspect_current_pdf.',
          ],
      keyTools: [
        'appeal_get_state',
        'appeal_set_settings',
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
