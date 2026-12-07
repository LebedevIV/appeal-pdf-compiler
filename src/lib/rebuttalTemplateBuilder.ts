/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import type { AppLocale } from '../i18n/locale';
import { escapeTemplateHtmlText } from './signatureSheetBuilder';

export interface RebuttalRowItem {
  argumentRef: string;
  agencyQuote: string;
  contradiction: string;
  demand: string;
}

export interface RebuttalQuestionItem {
  question: string;
  dossierRef: string;
}

export interface RebuttalTemplateParams {
  title: string;
  oversightBody: string;
  originalFilingRef: string;
  agencyReplyRef: string;
  dateLabel: string;
  rows: RebuttalRowItem[];
  questions: RebuttalQuestionItem[];
}

export interface RebuttalBuildOptions {
  hideEmbeddedToolbar?: boolean;
}

export function getDefaultRebuttalParams(locale: AppLocale = 'ru'): RebuttalTemplateParams {
  if (locale === 'en') {
    return {
      title: 'Second-Wave Escalation: Brush-Off Rebuttal & Closed Question Matrix',
      oversightBody: 'Supervisory Authority / Ombudsman / Inspector General / Appellate Committee',
      originalFilingRef: 'Original Filing #2026-0412 (submitted 2026-09-14)',
      agencyReplyRef: 'Agency Reply #18-4/902 (dated 2026-10-12)',
      dateLabel: '2026-10-20',
      rows: [
        {
          argumentRef:
            'Exhibit B (pp. 8–11): Official inspection log confirms 14 unresolved safety violations in the district.',
          agencyQuote:
            '"Routine monitoring is carried out in accordance with existing schedules; no systemic breaches were noted."',
          contradiction:
            'Directly contradicts the agency’s own signed inspection log (Exhibit B, p. 9) and ignores all 14 cited incidents without factual assessment.',
          demand:
            'Order a substantive on-site audit and issue a written finding addressing each of the 14 documented violations.',
        },
        {
          argumentRef:
            'Main Petition §3 (p. 3) & Exhibit C (p. 14): Request for formal statutory interpretation and enforcement timeline.',
          agencyQuote:
            '"Your appeal has been taken into consideration and forwarded for general information."',
          contradiction:
            'Formalistic brush-off: provides zero legal reasoning, no responsible official, and no deadline for corrective action.',
          demand:
            'Oblige the agency to provide a reasoned, point-by-point written response within the statutory review period.',
        },
      ],
      questions: [
        {
          question:
            'Does the agency confirm or contest the authenticity of the 14 recorded incidents listed in Exhibit B? If contested, cite the specific counter-evidence.',
          dossierRef: 'Exhibit B, pp. 8–11 (Bookmark: "Exhibit B")',
        },
        {
          question:
            'Which exact statutory clause justifies postponing mandatory enforcement measures beyond the current quarter?',
          dossierRef: 'Main Petition §2, p. 2',
        },
        {
          question:
            'What concrete corrective measures, responsible official, and completion date have been assigned to resolve the violation?',
          dossierRef: 'Main Petition §4, p. 4',
        },
      ],
    };
  }

  return {
    title: 'Таблица разбора формальной отписки и матрица закрытых вопросов («Вторая волна»)',
    oversightBody: 'Прокуратура / Вышестоящий орган / Уполномоченный по правам человека / Профильный комитет',
    originalFilingRef: 'Первичное обращение вх. № 2026-0412 от 14.09.2026',
    agencyReplyRef: 'Ответ ведомства исх. № 18-4/902 от 12.10.2026 (приложен в скане 1-бит Ч/Б)',
    dateLabel: '20.10.2026',
    rows: [
      {
        argumentRef:
          'Приложение Б (стр. 8–11): Официальный акт проверки фиксирует 14 неустранённых нарушений безопасности.',
        agencyQuote:
          '«Мероприятия проводятся в плановом порядке в рамках действующего законодательства, системных нарушений не выявлено».',
        contradiction:
          'Прямо противоречит собственному подписанному акту проверки (Приложение Б, стр. 9); ни один из 14 фактов в ответе не оценён (нарушение п. 1 и 4 ч. 1 ст. 10 ФЗ № 59-ФЗ).',
        demand:
          'Признать ответ неполным, провести проверку по существу и обязать ведомство дать мотивированную оценку по каждому из 14 эпизодов.',
      },
      {
        argumentRef:
          'Основное обращение §3 (стр. 3) и Приложение В (стр. 14): Требование указать нормативный срок и ответственное должностное лицо.',
        agencyQuote:
          '«Ваше обращение принято к сведению и будет учтено в дальнейшей работе».',
        contradiction:
          'Формальная отписка без правового обоснования, без сроков исполнения и без ответа на прямо поставленный вопрос заявителей.',
        demand:
          'Обязать ведомство направить повторный мотивированный ответ по пунктам с конкретными сроками и ответственными.',
      },
    ],
    questions: [
      {
        question:
          'Подтверждает ли ведомство достоверность 14 эпизодов, зафиксированных в Приложении Б? В случае несогласия — просим указать конкретные опровергающие документы.',
        dossierRef: 'Приложение Б, стр. 8–11 (закладка «Приложение Б»)',
      },
      {
        question:
          'Какой конкретной нормой права обосновано непринятие мер реагирования в установленный законом срок?',
        dossierRef: 'Основное обращение §2, стр. 2',
      },
      {
        question:
          'Какие конкретные меры, в какие сроки и каким ответственным должностным лицом будут приняты по существу обращения?',
        dossierRef: 'Основное обращение §4, стр. 4',
      },
    ],
  };
}

export function buildCustomizedRebuttalHtml(
  params: RebuttalTemplateParams,
  locale: AppLocale = 'ru',
  options: RebuttalBuildOptions = {},
): string {
  const isEn = locale === 'en';
  const esc = escapeTemplateHtmlText;
  const rows = params.rows.length > 0 ? params.rows : getDefaultRebuttalParams(locale).rows;
  const questions =
    params.questions.length > 0 ? params.questions : getDefaultRebuttalParams(locale).questions;

  const rowsHtml = rows
    .map(
      (row, idx) => `        <tr>
          <td class="col-num">${idx + 1}</td>
          <td contenteditable="true" class="edit-cell">${esc(row.argumentRef)}</td>
          <td contenteditable="true" class="edit-cell quote-cell">${esc(row.agencyQuote)}</td>
          <td contenteditable="true" class="edit-cell">${esc(row.contradiction)}</td>
          <td contenteditable="true" class="edit-cell"><strong>${esc(row.demand)}</strong></td>
        </tr>`,
    )
    .join('\n');

  const questionsHtml = questions
    .map(
      (q, idx) => `        <tr>
          <td class="col-num">Q${idx + 1}</td>
          <td contenteditable="true" class="edit-cell">${esc(q.question)}</td>
          <td contenteditable="true" class="edit-cell ref-cell">${esc(q.dossierRef)}</td>
        </tr>`,
    )
    .join('\n');

  const toolbarHtml = options.hideEmbeddedToolbar
    ? ''
    : `  <div class="toolbar no-print">
    <div>
      <strong>${isEn ? 'Second-Wave Anti-Brushoff Matrix' : 'Анти-отписочная матрица («Вторая волна»)'}</strong>
      <span class="hint">${
        isEn
          ? 'Click any blue-tinted cell to edit inline, then Print / Save as Vector PDF (A4 Landscape).'
          : 'Кликните по любой подсвеченной ячейке для правки, затем нажмите «Печать / Сохранить как векторный PDF» (A4 альбомная).'
      }</span>
    </div>
    <div class="toolbar-actions">
      <button type="button" onclick="addRebuttalRow()">${isEn ? '+ Add Rebuttal Row' : '+ Строка разбора'}</button>
      <button type="button" onclick="addQuestionRow()">${isEn ? '+ Add Question' : '+ Вопрос'}</button>
      <button type="button" class="primary" onclick="window.print()">${isEn ? 'Print / Save PDF' : 'Печать / PDF'}</button>
    </div>
  </div>`;

  return `<!--
  SPDX-License-Identifier: MIT
  Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
-->
<!DOCTYPE html>
<html lang="${isEn ? 'en' : 'ru'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(params.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 9.5pt;
      line-height: 1.38;
      color: #0f172a;
      background: #f1f5f9;
      margin: 0;
      padding: 14px;
    }
    .toolbar {
      max-width: 273mm;
      margin: 0 auto 12px auto;
      padding: 10px 14px;
      background: #0f2942;
      color: #ffffff;
      border-radius: 6px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 12px;
    }
    .toolbar .hint {
      display: block;
      font-size: 11px;
      color: #cbd5e1;
      margin-top: 2px;
    }
    .toolbar-actions {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .toolbar button {
      border: 1px solid rgba(255, 255, 255, 0.25);
      background: rgba(255, 255, 255, 0.12);
      color: #ffffff;
      border-radius: 4px;
      padding: 5px 10px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .toolbar button.primary {
      background: #059669;
      border-color: #059669;
    }
    .sheet {
      max-width: 273mm;
      margin: 0 auto;
      background: #ffffff;
      padding: 12mm;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
    }
    h1 {
      margin: 0 0 6px 0;
      font-size: 14pt;
      color: #0f2942;
      border-bottom: 2px solid #0f2942;
      padding-bottom: 5px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 14px;
      margin: 8px 0 12px 0;
      padding: 8px 10px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #0f2942;
      font-size: 8.8pt;
    }
    .meta-label {
      font-weight: 700;
      color: #334155;
    }
    h2 {
      margin: 12px 0 6px 0;
      font-size: 11pt;
      color: #0f2942;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      font-size: 8.6pt;
    }
    th, td {
      border: 1px solid #94a3b8;
      padding: 5px 7px;
      vertical-align: top;
      text-align: left;
    }
    thead th {
      background: #0f2942;
      color: #ffffff;
      font-weight: 700;
    }
    .col-num {
      width: 34px;
      text-align: center;
      font-weight: 700;
      background: #f1f5f9;
      color: #0f2942;
    }
    .edit-cell {
      background: #f8fbff;
    }
    .quote-cell {
      font-style: italic;
      color: #334155;
    }
    .ref-cell {
      width: 24%;
      font-weight: 600;
      color: #0f2942;
    }
    .summary-box {
      margin-top: 10px;
      padding: 8px 10px;
      border: 1px solid #94a3b8;
      border-left: 4px solid #b45309;
      background: #fffbeb;
      font-size: 8.8pt;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .no-print { display: none !important; }
      .sheet { max-width: none; padding: 0; box-shadow: none; }
      .edit-cell { background: #ffffff; }
      thead { display: table-header-group; }
      tr { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
${toolbarHtml}
  <div class="sheet">
    <h1 contenteditable="true">${esc(params.title)}</h1>
    <div class="meta-grid">
      <div><span class="meta-label">${isEn ? 'Oversight / Appellate Authority:' : 'Надзорный / вышестоящий орган:'}</span> <span contenteditable="true">${esc(params.oversightBody)}</span></div>
      <div><span class="meta-label">${isEn ? 'Date Compiled:' : 'Дата составления:'}</span> <span contenteditable="true">${esc(params.dateLabel)}</span></div>
      <div><span class="meta-label">${isEn ? 'Original Filing:' : 'Первичное обращение:'}</span> <span contenteditable="true">${esc(params.originalFilingRef)}</span></div>
      <div><span class="meta-label">${isEn ? 'Contested Reply:' : 'Обжалуемый ответ:'}</span> <span contenteditable="true">${esc(params.agencyReplyRef)}</span></div>
    </div>

    <h2>${
      isEn
        ? '1. Point-by-Point Rebuttal of Formalistic Brush-Off'
        : '1. Постатейный разбор формальной отписки (факт → цитата → противоречие → требование)'
    }</h2>
    <table id="rebuttal-table">
      <thead>
        <tr>
          <th style="width:34px;">№</th>
          <th style="width:23%;">${isEn ? 'Citizen Argument & Dossier Page' : 'Довод заявителей и страница досье'}</th>
          <th style="width:23%;">${isEn ? 'Verbatim Quote from Agency Reply' : 'Цитата из ответа ведомства'}</th>
          <th style="width:27%;">${isEn ? 'Factual / Legal Contradiction or Omission' : 'Противоречие фактам / закону или уход от ответа'}</th>
          <th style="width:23%;">${isEn ? 'Required Corrective Action' : 'Конкретное требование'}</th>
        </tr>
      </thead>
      <tbody>
${rowsHtml}
      </tbody>
    </table>

    <h2>${
      isEn
        ? '2. Closed Numbered Question Matrix (Anti-Brushoff Checklist)'
        : '2. Матрица закрытых пронумерованных вопросов (анти-отписочный блок)'
    }</h2>
    <table id="question-table">
      <thead>
        <tr>
          <th style="width:34px;">№</th>
          <th>${
            isEn
              ? 'Concrete Question Requiring a Reasoned Point-by-Point Answer'
              : 'Конкретный закрытый вопрос, требующий мотивированного ответа по существу'
          }</th>
          <th style="width:24%;">${isEn ? 'Linked Evidence in Compiled PDF' : 'Привязка к доказательству в PDF'}</th>
        </tr>
      </thead>
      <tbody>
${questionsHtml}
      </tbody>
    </table>

    <div class="summary-box">
      <strong>${isEn ? 'Legal Notice on Completeness of Review:' : 'Процессуальная оговорка о полноте рассмотрения:'}</strong>
      ${
        isEn
          ? 'Please address every numbered question (Q1–Q' +
            questions.length +
            ') individually with citations to verifiable records and statutory provisions. Leaving any numbered item unanswered establishes incomplete administrative review for supervisory or judicial appeal.'
          : 'Просим дать мотивированный письменный ответ по каждому пронумерованному вопросу (Q1–Q' +
            questions.length +
            ') со ссылкой на нормы права и проверенные материалы досье. Отсутствие ответа по существу хотя бы на один из указанных пунктов является документально подтверждённым нарушением требования о всестороннем и полном рассмотрении обращения.'
      }
    </div>
  </div>
  <script>
    function addRebuttalRow() {
      var tbody = document.querySelector('#rebuttal-table tbody');
      if (!tbody) return;
      var n = tbody.rows.length + 1;
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td class="col-num">' + n + '</td>' +
        '<td contenteditable="true" class="edit-cell">${isEn ? 'Exhibit ..., p. ...' : 'Приложение ..., стр. ...'}</td>' +
        '<td contenteditable="true" class="edit-cell quote-cell">${isEn ? '"Quote from reply..."' : '«Цитата из ответа...»'}</td>' +
        '<td contenteditable="true" class="edit-cell">${isEn ? 'Why the reply fails to address the evidence...' : 'В чём противоречие фактам или закону...'}</td>' +
        '<td contenteditable="true" class="edit-cell"><strong>${isEn ? 'Specific action requested...' : 'Конкретное требование...'}</strong></td>';
      tbody.appendChild(tr);
    }
    function addQuestionRow() {
      var tbody = document.querySelector('#question-table tbody');
      if (!tbody) return;
      var n = tbody.rows.length + 1;
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td class="col-num">Q' + n + '</td>' +
        '<td contenteditable="true" class="edit-cell">${isEn ? 'Closed question requiring factual answer...' : 'Закрытый вопрос, требующий ответа по существу...'}</td>' +
        '<td contenteditable="true" class="edit-cell ref-cell">${isEn ? 'Appendix ..., p. ...' : 'Приложение ..., стр. ...'}</td>';
      tbody.appendChild(tr);
    }
  </script>
</body>
</html>
`;
}
