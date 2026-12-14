/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import {
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  handleMcpJsonRpcRequest,
  handleMcpJsonRpcRequestAsync,
} from './mcpHandlers';

test('MCP initialize, tools/list, and resources/list respond with valid JSON-RPC 2.0 payloads', () => {
  const initRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal(initRes?.jsonrpc, '2.0');
  assert.equal(initRes?.id, 1);
  const initResult = initRes?.result as {
    protocolVersion: string;
    capabilities: { prompts?: { listChanged: boolean } };
    serverInfo: { name: string; version: string };
  };
  assert.equal(initResult.protocolVersion, MCP_PROTOCOL_VERSION);
  assert.equal(initResult.serverInfo.name, MCP_SERVER_NAME);
  assert.equal(initResult.serverInfo.version, MCP_SERVER_VERSION);
  assert.deepEqual(initResult.capabilities.prompts, { listChanged: false });

  const notif = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  });
  assert.equal(notif, null);

  const toolsRes = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tools = (toolsRes?.result as { tools: Array<{ name: string }> }).tools;
  assert.ok(tools.length >= 9);
  assert.ok(tools.some((t) => t.name === 'list_portal_presets'));
  assert.ok(tools.some((t) => t.name === 'build_project_json'));
  assert.ok(tools.some((t) => t.name === 'audit_project_privacy'));
  assert.ok(tools.some((t) => t.name === 'format_portal_web_form_text'));
  assert.ok(tools.some((t) => t.name === 'inspect_pdf_file'));

  const resList = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
  const resources = (resList?.result as { resources: Array<{ uri: string }> }).resources;
  assert.equal(resources.length, 8);
  assert.ok(resources.some((r) => r.uri === 'appeal://guide/ai-agent'));
  assert.ok(resources.some((r) => r.uri === 'appeal://skills/appeal-drafting-from-evidence'));
  assert.ok(resources.some((r) => r.uri === 'appeal://skills/privacy-public-release'));

  const promptList = handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 4, method: 'prompts/list' });
  const prompts = (promptList?.result as { prompts: Array<{ name: string; description: string }> })
    .prompts;
  assert.equal(prompts.length, 5);
  assert.ok(prompts.some((p) => p.name === 'appeal-drafting-from-evidence'));
  assert.ok(prompts.every((p) => p.description.toLowerCase().includes('optional advisory')));
});

test('MCP tools recommend compression, build & save project JSON, inspect folder, and audit privacy', () => {
  const recRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: {
      name: 'recommend_compression_strategy',
      arguments: {
        locale: 'en',
        files: [
          { fileName: 'signature_sheet_1.pdf', isScanned: true, hasBlueStampsOrSignatures: true },
          { fileName: 'analytical_report.pdf', sizeKB: 2400, hasPhotos: true },
          { fileName: 'petition.docx', sizeKB: 45 },
        ],
      },
    },
  });
  const recPayload = JSON.parse(
    (recRes?.result as { content: Array<{ text: string }> }).content[0].text,
  );
  assert.equal(recPayload.recommendations[0].bwScan, true);
  assert.equal(recPayload.recommendations[1].recommendedMode, 'smart_images');
  assert.equal(recPayload.recommendations[2].recommendedMode, 'vector_text');

  // Build project JSON into a temp directory and audit privacy
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appeal-mcp-test-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf'),
      'Sample exhibit text',
      'utf8',
    );
    const buildRes = handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'build_project_json',
        arguments: {
          locale: 'en',
          projectTitle: 'Civic Safety Petition',
          presetId: 'eu_peti_5mb',
          buildAudience: 'public_no_pii',
          projectBaseDir: '/Users/citizen/Appeals',
          sections: [
            {
              title: 'Main Petition',
              inlineHeading: 'Main Petition',
              inlineText: 'Contact: test-citizen@example.org',
            },
            {
              title: 'Appendix A — Official Replies',
              files: [
                {
                  fileName: '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
                  relativePath: '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
                  outlineTitle: 'Ответ мэрии от 18.11.2026 № 27.1-18-3927',
                  mode: 'vector',
                },
              ],
            },
            {
              title: 'Signature Sheets',
              excluded: true,
              containsPii: true,
              inlineText: 'Signed list',
            },
          ],
          writeToDir: tmpDir,
        },
      },
    });
    const buildPayload = JSON.parse(
      (buildRes?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    assert.equal(buildPayload.ok, true);
    assert.ok(fs.existsSync(buildPayload.writtenFilePath));
    assert.equal(buildPayload.config.settings.targetLimitKB, 4850);
    assert.equal(buildPayload.config.settings.buildAudience, 'public_no_pii');
    assert.equal(buildPayload.config.projectBaseDir, '/Users/citizen/Appeals');
    assert.equal(
      buildPayload.config.sections[1].sourcesMeta[0].outlineTitle,
      'Ответ мэрии от 18.11.2026 № 27.1-18-3927',
    );
    assert.equal(
      buildPayload.config.sections[1].sourcesMeta[0].fileName,
      '01_Ответ_мэрии_18.11.2026_27.1-18-3927.pdf',
    );

    const inspectRes = handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: {
        name: 'inspect_project_folder',
        arguments: { folderPath: tmpDir, locale: 'en' },
      },
    });
    const inspectPayload = JSON.parse(
      (inspectRes?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    assert.equal(inspectPayload.supportedFileCount, 1);
    assert.equal(
      inspectPayload.files[0].suggestedOutlineTitle,
      'Ответ мэрии 18.11.2026 27.1-18-3927',
    );
    assert.equal(inspectPayload.existingProjectJsonPath, buildPayload.writtenFilePath);

    const auditRes = handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: {
        name: 'audit_project_privacy',
        arguments: { projectFilePath: buildPayload.writtenFilePath, locale: 'en' },
      },
    });
    const auditPayload = JSON.parse(
      (auditRes?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    // Email in Main Petition should be flagged; excluded Signature Sheets should be ignored
    assert.ok(auditPayload.riskCount >= 1);
    assert.ok(auditPayload.risks.some((r: { code: string }) => r.code === 'email'));
    assert.equal(typeof auditPayload.piiSectionCount, 'number');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP resources/read serves AI_AGENT_GUIDE.md, portalPresets.json, and civic SKILL.md files; prompts/get returns optional advisory prompts', () => {
  const readRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 20,
    method: 'resources/read',
    params: { uri: 'appeal://catalog/portal-presets' },
  });
  const text = (readRes?.result as { contents: Array<{ text: string }> }).contents[0].text;
  const parsed = JSON.parse(text);
  assert.ok(Array.isArray(parsed.presets));
  assert.ok(parsed.presets.length >= 9);

  const skillRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 21,
    method: 'resources/read',
    params: { uri: 'appeal://skills/appeal-drafting-from-evidence' },
  });
  const skillText = (skillRes?.result as { contents: Array<{ text: string }> }).contents[0].text;
  assert.ok(skillText.includes('name: appeal-drafting-from-evidence'));
  assert.ok(skillText.includes('guidance_mode: advisory'));

  const promptRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 22,
    method: 'prompts/get',
    params: {
      name: 'appeal-drafting-from-evidence',
      arguments: { locale: 'ru', context: 'Ответ мэрии + 5 фото дороги' },
    },
  });
  const promptResult = promptRes?.result as {
    description: string;
    messages: Array<{ role: string; content: { type: string; text: string } }>;
  };
  assert.ok(promptResult.description.includes('advisory'));
  assert.equal(promptResult.messages.length, 1);
  assert.equal(promptResult.messages[0].role, 'user');
  assert.ok(promptResult.messages[0].content.text.includes('опциональный ориентир'));
  assert.ok(promptResult.messages[0].content.text.includes('Непреложные инварианты'));
  assert.ok(promptResult.messages[0].content.text.includes('Ответ мэрии + 5 фото дороги'));
});

test('MCP async inspect_pdf_file computes SHA-256, checks portal fit, and validates expected hash', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appeal-mcp-pdf-'));
  try {
    const doc = await PDFDocument.create();
    doc.addPage([595.28, 841.89]);
    doc.setTitle('Sample Petition');
    const pdfBytes = await doc.save();
    const pdfPath = path.join(tmpDir, 'sample_appeal.pdf');
    fs.writeFileSync(pdfPath, pdfBytes);

    const firstRes = await handleMcpJsonRpcRequestAsync({
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: {
        name: 'inspect_pdf_file',
        arguments: { pdfFilePath: pdfPath, locale: 'en' },
      },
    });
    const firstPayload = JSON.parse(
      (firstRes?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    assert.equal(firstPayload.ok, true);
    assert.equal(firstPayload.report.pageCount, 1);
    assert.equal(firstPayload.report.portalFit.fits2MB, true);
    assert.equal(firstPayload.report.sha256Hex.length, 64);
    assert.equal(firstPayload.report.sha256Match, 'not_provided');

    const verifyRes = await handleMcpJsonRpcRequestAsync({
      jsonrpc: '2.0',
      id: 31,
      method: 'tools/call',
      params: {
        name: 'inspect_pdf_file',
        arguments: {
          pdfFilePath: pdfPath,
          expectedSha256: firstPayload.report.sha256Hex,
          locale: 'en',
        },
      },
    });
    const verifyPayload = JSON.parse(
      (verifyRes?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    assert.equal(verifyPayload.report.sha256Match, 'match');

    const mismatchRes = await handleMcpJsonRpcRequestAsync({
      jsonrpc: '2.0',
      id: 32,
      method: 'tools/call',
      params: {
        name: 'inspect_pdf_file',
        arguments: {
          pdfFilePath: pdfPath,
          expectedSha256: '0'.repeat(64),
          locale: 'en',
        },
      },
    });
    const mismatchPayload = JSON.parse(
      (mismatchRes?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    assert.equal(mismatchPayload.report.sha256Match, 'mismatch');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP generate_signature_sheets_html parses bulkSignatoriesText, expands rows, and flags PII while keeping signature column blank', () => {
  const bulkList = [
    '№\tФИО\tНаселённый пункт и контакт\tДата',
    '1\tИванов Иван Иванович\tг. Екатеринбург, ivanov@example.ru\t10.12.2026',
    '2\tПетрова Мария Сергеевна\tг. Москва, petrova@example.ru',
    '3\tСидоров Алексей Петрович\tг. Казань, sidorov@example.ru',
  ].join('\n');

  const res = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 40,
    method: 'tools/call',
    params: {
      name: 'generate_signature_sheets_html',
      arguments: {
        locale: 'ru',
        sheetNumber: '1',
        rowCount: 10,
        signingMonth: '12',
        year: '2026',
        bulkSignatoriesText: bulkList,
        prefilledRegistryRows: [
          { datePeriod: '10.12.2026', countText: '3 (три)', note: 'Центральный район' },
        ],
      },
    },
  });

  const payload = JSON.parse(
    (res?.result as { content: Array<{ text: string }> }).content[0].text,
  );
  assert.equal(payload.ok, true);
  assert.equal(payload.filledRowCount, 3);
  assert.equal(payload.containsPii, true);
  assert.ok(typeof payload.privacyNotice === 'string' && payload.privacyNotice.includes('152-ФЗ'));
  assert.ok(typeof payload.html === 'string');
  assert.ok(payload.html.includes('Иванов Иван Иванович'));
  assert.ok(payload.html.includes('Петрова Мария Сергеевна'));
  assert.ok(payload.html.includes('Центральный район'));
  assert.ok(!payload.html.includes('sign-col" contenteditable="true"'));
});

test('MCP format_portal_web_form_text converts HTML to clean plain text and enforces 4,000-char portal limit', () => {
  const res = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 41,
    method: 'tools/call',
    params: {
      name: 'format_portal_web_form_text',
      arguments: {
        locale: 'ru',
        htmlOrText: '<h1>Коллективное обращение</h1><p>Просим рассмотреть <b>инициативу</b>.</p>',
        limitPreset: 'pos_4000',
      },
    },
  });
  const payload = JSON.parse(
    (res?.result as { content: Array<{ text: string }> }).content[0].text,
  );
  assert.equal(payload.ok, true);
  assert.equal(payload.limitChars, 4000);
  assert.equal(payload.fitsLimit, true);
  assert.equal(payload.status, 'ok');
  assert.ok(payload.text.includes('Коллективное обращение'));
  assert.ok(payload.text.includes('Просим рассмотреть инициативу.'));
  assert.ok(!payload.text.includes('<h1>'));

  const maskedRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 42,
    method: 'tools/call',
    params: {
      name: 'format_portal_web_form_text',
      arguments: {
        locale: 'ru',
        htmlOrText: '<p>Адрес: г. Казань, ул. Баумана, д. 7, кв. 5. Email: citizen@example.ru</p>',
        piiMaskPhrases: ['г. Казань, ул. Баумана, д. 7, кв. 5', 'citizen@example.ru'],
      },
    },
  });
  const maskedPayload = JSON.parse(
    (maskedRes?.result as { content: Array<{ text: string }> }).content[0].text,
  );
  assert.equal(maskedPayload.ok, true);
  assert.equal(maskedPayload.piiMaskedCount, 2);
  assert.ok(!maskedPayload.text.includes('Баумана'));
  assert.ok(!maskedPayload.text.includes('citizen@example.ru'));
  assert.ok(maskedPayload.text.includes('[ПДн скрыты]'));
});
