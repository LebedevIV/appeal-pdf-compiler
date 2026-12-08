/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomProxyRequest,
  extractHtmlTitle,
  isBlockedHostname,
  isPrivateOrBlockedIp,
  normalizeCustomProxyUrl,
  normalizeWebDocUrl,
} from './webDocUtils.ts';

describe('webDocUtils — Google Docs & Web Document normalization', () => {
  it('converts Google Docs edit URL to vector PDF, compact HTML, or TXT when requested', () => {
    const raw = 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit?usp=sharing';
    const pdfNorm = normalizeWebDocUrl(raw, 'pdf');
    assert.equal(pdfNorm.provider, 'google_docs');
    assert.equal(
      pdfNorm.fetchUrl,
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/export?format=pdf',
    );
    assert.equal(pdfNorm.supportsFormatSwitch, true);
    assert.deepEqual(pdfNorm.supportedExportFormats, ['pdf', 'html', 'txt']);

    const htmlNorm = normalizeWebDocUrl(raw, 'html');
    assert.equal(
      htmlNorm.fetchUrl,
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/export?format=html',
    );
    assert.match(htmlNorm.defaultFileName, /\.html$/);

    const txtNorm = normalizeWebDocUrl(raw, 'txt');
    assert.equal(
      txtNorm.fetchUrl,
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/export?format=txt',
    );
  });

  it('converts Google Sheets URL preserving gid into landscape fit-width vector PDF (and falls back from html to pdf)', () => {
    const raw = 'https://docs.google.com/spreadsheets/d/SheetID12345/edit#gid=987654';
    const norm = normalizeWebDocUrl(raw, 'pdf');
    assert.equal(norm.provider, 'google_sheets');
    assert.deepEqual(norm.supportedExportFormats, ['pdf', 'txt']);
    assert.equal(
      norm.fetchUrl,
      'https://docs.google.com/spreadsheets/d/SheetID12345/export?format=pdf&portrait=false&fitw=true&gid=987654',
    );
    const htmlFallback = normalizeWebDocUrl(raw, 'html');
    assert.equal(htmlFallback.fetchUrl, norm.fetchUrl);
  });

  it('converts Google Slides, Google Drive, and GitHub blob links cleanly', () => {
    const slides = normalizeWebDocUrl(
      'https://docs.google.com/presentation/d/SlideID999/edit',
      'pdf',
    );
    assert.equal(slides.fetchUrl, 'https://docs.google.com/presentation/d/SlideID999/export/pdf');

    const drive = normalizeWebDocUrl(
      'https://drive.google.com/file/d/DriveFile777/view?usp=sharing',
    );
    assert.equal(drive.fetchUrl, 'https://drive.google.com/uc?export=download&id=DriveFile777');

    const gh = normalizeWebDocUrl(
      'https://github.com/civic-tools/appeal-pdf-compiler/blob/main/README.md',
    );
    assert.equal(
      gh.fetchUrl,
      'https://raw.githubusercontent.com/civic-tools/appeal-pdf-compiler/main/README.md',
    );
  });

  it('rejects non-HTTP(S) schemes', () => {
    assert.throws(() => normalizeWebDocUrl('file:///etc/passwd'));
    assert.throws(() => normalizeWebDocUrl('javascript:alert(1)'));
    assert.throws(() => normalizeWebDocUrl('ftp://example.com/doc.pdf'));
  });

  it('blocks loopback, private, link-local, metadata, and IPv4-mapped IPv6 addresses', () => {
    assert.equal(isBlockedHostname('localhost'), true);
    assert.equal(isBlockedHostname('metadata.google.internal'), true);
    assert.equal(isBlockedHostname('docs.google.com'), false);

    assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
    assert.equal(isPrivateOrBlockedIp('10.0.0.5'), true);
    assert.equal(isPrivateOrBlockedIp('172.16.10.1'), true);
    assert.equal(isPrivateOrBlockedIp('192.168.1.10'), true);
    assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
    assert.equal(isPrivateOrBlockedIp('::1'), true);
    assert.equal(isPrivateOrBlockedIp('::ffff:127.0.0.1'), true);
    assert.equal(isPrivateOrBlockedIp('::ffff:7f00:1'), true);
    assert.equal(isPrivateOrBlockedIp('fd00::1'), true);
    assert.equal(isPrivateOrBlockedIp('fe80::1'), true);

    assert.equal(isPrivateOrBlockedIp('142.250.190.78'), false);
    assert.equal(isPrivateOrBlockedIp('1.1.1.1'), false);
    assert.equal(isPrivateOrBlockedIp('2606:4700:4700::1111'), false);
  });

  it('extracts and decodes HTML document titles', () => {
    const title = extractHtmlTitle('<html><head><title>  Обращение &laquo;СИМ&raquo; &mdash; 2026 </title></head></html>');
    assert.equal(title, 'Обращение «СИМ» — 2026');
  });

  it('localizes provider labels and validation errors for EN and RU locales', () => {
    const enDoc = normalizeWebDocUrl(
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit',
      'html',
      'en',
    );
    assert.equal(enDoc.providerLabel, 'Google Doc');

    const enWeb = normalizeWebDocUrl('https://example.com/exhibit.pdf', 'pdf', 'en');
    assert.equal(enWeb.providerLabel, 'Web Document');

    const ruWeb = normalizeWebDocUrl('https://example.com/exhibit.pdf', 'pdf', 'ru');
    assert.equal(ruWeb.providerLabel, 'Веб-документ');

    assert.throws(() => normalizeWebDocUrl('', 'pdf', 'en'), /Enter a document URL/);
    assert.throws(
      () => normalizeWebDocUrl('ftp://example.com/a.pdf', 'pdf', 'en'),
      /Only public http:\/\/ and https:\/\//,
    );
    assert.throws(() => normalizeWebDocUrl('', 'pdf', 'ru'), /Укажите ссылку/);
  });

  it('validates custom CORS proxy URLs securely (https or loopback http only)', () => {
    assert.equal(normalizeCustomProxyUrl(''), '');
    assert.equal(normalizeCustomProxyUrl('   '), '');
    assert.equal(
      normalizeCustomProxyUrl('https://my-worker.example.workers.dev/'),
      'https://my-worker.example.workers.dev',
    );
    assert.equal(
      normalizeCustomProxyUrl('http://127.0.0.1:3000/api/fetch-web-doc/'),
      'http://127.0.0.1:3000/api/fetch-web-doc',
    );
    assert.equal(
      normalizeCustomProxyUrl('http://localhost:3000/api/fetch-web-doc'),
      'http://localhost:3000/api/fetch-web-doc',
    );
    // Reject non-loopback plain HTTP and dangerous schemes
    assert.equal(normalizeCustomProxyUrl('http://example.com/proxy'), '');
    assert.equal(normalizeCustomProxyUrl('javascript:alert(1)'), '');
    assert.equal(normalizeCustomProxyUrl('file:///etc/passwd'), '');
  });

  it('builds JSON POST for /api/fetch-web-doc and GET ?url= for personal Cloudflare Workers', () => {
    const doc = normalizeWebDocUrl(
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit',
      'html',
      'ru',
    );

    const localReq = buildCustomProxyRequest(
      'http://127.0.0.1:3000/api/fetch-web-doc',
      doc,
      'html',
      'ru',
    );
    assert.ok(localReq);
    assert.equal(localReq.mode, 'appeal_api');
    assert.equal(localReq.url, 'http://127.0.0.1:3000/api/fetch-web-doc');
    assert.equal(localReq.init.method, 'POST');
    assert.deepEqual(JSON.parse(String(localReq.init.body)), {
      url: doc.originalUrl,
      preferredFormat: 'html',
      locale: 'ru',
    });

    const workerReq = buildCustomProxyRequest(
      'https://docs-proxy.example.workers.dev',
      doc,
      'html',
      'en',
    );
    assert.ok(workerReq);
    assert.equal(workerReq.mode, 'query_proxy');
    assert.equal(workerReq.init.method, 'GET');
    assert.equal(
      workerReq.url,
      `https://docs-proxy.example.workers.dev?url=${encodeURIComponent(doc.fetchUrl)}`,
    );

    const workerWithQuery = buildCustomProxyRequest(
      'https://docs-proxy.example.workers.dev/fetch?token=abc',
      doc,
      'html',
      'en',
    );
    assert.ok(workerWithQuery);
    assert.equal(
      workerWithQuery.url,
      `https://docs-proxy.example.workers.dev/fetch?token=abc&url=${encodeURIComponent(doc.fetchUrl)}`,
    );

    assert.equal(buildCustomProxyRequest('http://untrusted.example.com', doc), null);
  });
});


