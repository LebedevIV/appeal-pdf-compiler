/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { handleMcpJsonRpcRequestAsync, type JsonRpcRequest } from './mcpHandlers';

/**
 * Local-only Model Context Protocol (MCP) server over stdio.
 *
 * Security design:
 * - Zero TCP/HTTP ports opened (eliminates localhost CSRF & DNS-rebinding risk).
 * - Runs strictly under the user's local desktop / IDE AI client (Claude Desktop,
 *   Gemini CLI, Cursor, Windsurf, Codex CLI) via `npm run mcp`.
 * - Supports both Content-Length framed JSON-RPC and newline-delimited JSON (NDJSON).
 */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

let buffer = Buffer.alloc(0);
let useContentLengthFraming = false;
let processingChain: Promise<void> = Promise.resolve();

function writeMessage(msg: unknown) {
  const json = JSON.stringify(msg);
  if (useContentLengthFraming) {
    const bytes = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function processPayloadAsync(rawJson: string) {
  const trimmed = rawJson.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed) as JsonRpcRequest;
    const res = await handleMcpJsonRpcRequestAsync(req, REPO_ROOT);
    if (res) {
      writeMessage(res);
    }
  } catch (err) {
    writeMessage({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32700,
        message: `Parse error: ${err instanceof Error ? err.message : String(err)}`,
      },
    });
  }
}

function enqueuePayload(rawJson: string) {
  processingChain = processingChain.then(() => processPayloadAsync(rawJson));
}

function drainBuffer() {
  while (buffer.length > 0) {
    const headStr = buffer.toString('utf8', 0, Math.min(buffer.length, 64));
    if (/^content-length:/i.test(headStr)) {
      useContentLengthFraming = true;
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;
      const headerBlock = buffer.toString('utf8', 0, headerEnd);
      const match = /content-length:\s*(\d+)/i.exec(headerBlock);
      if (!match) {
        buffer = buffer.subarray(headerEnd + 4);
        continue;
      }
      const len = parseInt(match[1], 10);
      const total = headerEnd + 4 + len;
      if (buffer.length < total) return;
      const payload = buffer.toString('utf8', headerEnd + 4, total);
      buffer = buffer.subarray(total);
      enqueuePayload(payload);
    } else {
      const nl = buffer.indexOf('\n');
      if (nl === -1) return;
      const line = buffer.toString('utf8', 0, nl);
      buffer = buffer.subarray(nl + 1);
      enqueuePayload(line);
    }
  }
}

process.stdin.on('data', (chunk: Buffer) => {
  buffer = Buffer.concat([buffer, chunk]);
  drainBuffer();
});

process.stdin.on('end', () => {
  if (buffer.length > 0) {
    enqueuePayload(buffer.toString('utf8'));
  }
  void processingChain.finally(() => {
    process.exit(0);
  });
});
