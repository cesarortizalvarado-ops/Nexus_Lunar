#!/usr/bin/env node
import readline from 'node:readline';
import { createNexusCore } from '../../core/nexus-core.js';

const runtimeTimezone =
  process.env.NEXUS_LUNAR_TIMEZONE ??
  Intl.DateTimeFormat().resolvedOptions().timeZone ??
  'UTC';

const core = createNexusCore({ timezone: runtimeTimezone });

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

function writeResponse(payload) {
  if (payload === null || payload === undefined) return;
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeResponse({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    });
    return;
  }

  const reply = await core.mcpServer.handleJsonRpc(parsed);
  writeResponse(reply);
});

rl.on('close', () => {
  core.shutdown();
  process.exit(0);
});
