import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const teamNames = { aka: '紅組', shiro: '白組', niji: '虹組' };
const teamRoutes = {
  aka: {
    channelId: process.env.DISCORD_CHANNEL_RUDRA_AKA || '',
    roleId: process.env.DISCORD_ROLE_RUDRA_AKA || '',
  },
  shiro: {
    channelId: process.env.DISCORD_CHANNEL_RUDRA_SHIRO || '',
    roleId: process.env.DISCORD_ROLE_RUDRA_SHIRO || '',
  },
  niji: {
    channelId: process.env.DISCORD_CHANNEL_RUDRA_NIJI || '',
    roleId: process.env.DISCORD_ROLE_RUDRA_NIJI || '',
  },
};

const tableFields = [
  ['slot', '枠'],
  ['name', '参加者'],
  ['role', '役割'],
  ['server', 'サーバー'],
  ['schedule', '予定'],
];

export function shouldDispatchConfirmation(confirmation) {
  if (!confirmation || typeof confirmation !== 'object') return false;
  const status = String(confirmation.discordStatus || '').trim().toLowerCase();
  return status === '' || status === 'pending' || status === 'failed';
}

function normalizeCell(value) {
  return String(value == null ? '' : value)
    .normalize('NFC')
    .replace(/[\uFE00-\uFE0F\u200B-\u200D]/g, '')
    .replace(/[\r\n\t|]/g, ' ')
    .replace(/`/g, '｀')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractRoleFromRow(row) {
  for (const value of [row && row.name, row && row.slot]) {
    const match = String(value == null ? '' : value)
      .match(/(?:\(([^()]*)\)|（([^（）]*)）)\s*$/);
    const role = match && (match[1] || match[2] || '');
    if (role) return normalizeCell(role);
  }
  return '';
}

function displayWidth(value) {
  let width = 0;
  for (const character of String(value)) {
    const code = character.codePointAt(0);
    const wide =
      (code >= 0x1100 && code <= 0x115f) ||
      code === 0x2329 || code === 0x232a ||
      (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe19) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1faff) ||
      (code >= 0x20000 && code <= 0x3fffd);
    width += wide ? 2 : 1;
  }
  return width;
}

function padCell(value, width) {
  return value + ' '.repeat(Math.max(0, width - displayWidth(value)));
}

export function formatScheduleTable(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('confirmation has no schedule rows');
  }

  const hasObjects = rows.some(row => row && typeof row === 'object' && !Array.isArray(row));
  let headers;
  let values;
  if (hasObjects) {
    headers = tableFields.map(([, label]) => label);
    values = rows.map(row => tableFields.map(([key]) => {
      const cell = normalizeCell(row && typeof row === 'object' ? row[key] : '');
      return key === 'role' && cell === '' ? extractRoleFromRow(row) : cell;
    }));
  } else if (rows.some(Array.isArray)) {
    const arrays = rows.map(row => Array.isArray(row) ? row : [row]);
    const columnCount = Math.max(...arrays.map(row => row.length));
    headers = Array.from({ length: columnCount }, (_, index) => `列${index + 1}`);
    values = arrays.map(row => headers.map((_, index) => normalizeCell(row[index])));
  } else {
    headers = ['予定'];
    values = rows.map(row => [normalizeCell(row)]);
  }

  const normalizedHeaders = headers.map(normalizeCell);
  const widths = normalizedHeaders.map((header, index) =>
    Math.max(displayWidth(header), ...values.map(row => displayWidth(row[index] || '')))
  );
  const border = `+${widths.map(width => '-'.repeat(width + 2)).join('+')}+`;
  const formatRow = row =>
    `| ${row.map((cell, index) => padCell(cell || '', widths[index])).join(' | ')} |`;

  return [
    border,
    formatRow(normalizedHeaders),
    border,
    ...values.map(formatRow),
    border,
  ].join('\n');
}

export function buildDiscordMessage(confirmation, roleId) {
  const teamKey = String(confirmation.teamKey || '').trim().toLowerCase();
  const teamName = teamNames[teamKey];
  if (!teamName) throw new Error(`unsupported teamKey: ${teamKey || '(empty)'}`);

  const lines = [`<@&${roleId}>`];
  if (confirmation.isUpdate === true) lines.push('【更新確定】');
  const summary = String(confirmation.summaryText || '')
    .trim()
    .replace(/```/g, '｀｀｀');
  if (summary) {
    lines.push(summary);
  } else {
    const fullJobNames = {
      ソード: 'グラディエーター',
      グラ: 'グラディエーター',
      グラディエーター: 'グラディエーター',
      シールド: 'テンプラー',
      テン: 'テンプラー',
      テンプラー: 'テンプラー',
      ボウ: 'レンジャー',
      レン: 'レンジャー',
      レンジ: 'レンジャー',
      レンジャー: 'レンジャー',
      アサ: 'アサシン',
      アサシン: 'アサシン',
      シャドウ: 'アサシン',
      スペル: 'ソーサラー',
      ソサ: 'ソーサラー',
      ソーサラー: 'ソーサラー',
      スピリット: 'スピリットマスター',
      スピ: 'スピリットマスター',
      スピリットマスター: 'スピリットマスター',
      キュア: 'クレリック',
      クレ: 'クレリック',
      クレリック: 'クレリック',
      チャント: 'チャンター',
      チャン: 'チャンター',
      チャンター: 'チャンター',
      拳: 'ファイター',
      ファイター: 'ファイター',
    };
    const participantRows = new Map();
    for (const row of Array.isArray(confirmation.rows) ? confirmation.rows : []) {
      const slot = Number(Array.isArray(row) ? row[0] : row && row.slot);
      if (Number.isInteger(slot) && slot >= 1 && slot <= 10) {
        participantRows.set(slot, row);
      }
    }

    const dateTime = [confirmation.date, confirmation.timeSlot]
      .map(value => normalizeCell(value))
      .filter(Boolean)
      .join(' ');
    lines.push(`📅 開催日時：${dateTime}`);
    let emptyCount = 0;
    for (let ptIndex = 0; ptIndex < 2; ptIndex++) {
      lines.push(`第${ptIndex + 1}PT`);
      for (let slot = ptIndex * 5 + 1; slot <= ptIndex * 5 + 5; slot++) {
        const row = participantRows.get(slot);
        const rowName = normalizeCell(Array.isArray(row) ? row[1] : row && row.name);
        if (!rowName) {
          emptyCount++;
          continue;
        }
        const nameMatch = rowName.match(/^(.*?)(?:\([^()]*\)|（[^（）]*）)\s*$/);
        const characterName = (nameMatch ? nameMatch[1] : rowName).trim();
        const rowObject = Array.isArray(row)
          ? { name: rowName, slot: row[0] }
          : row;
        const role = normalizeCell(row && (Array.isArray(row) ? row[2] : row.role)) ||
          extractRoleFromRow(rowObject);
        const fullRole = fullJobNames[role] || role;
        lines.push(fullRole ? `${characterName} ${fullRole}` : characterName);
      }
    }
    if (emptyCount > 0) lines.push(`@${emptyCount}`);
  }
  lines.push('```text', formatScheduleTable(confirmation.rows), '```');
  return lines.join('\n');
}

async function readGasConfig() {
  const envGasUrl = String(process.env.GAS_URL || '').trim();
  const envGasPass = String(process.env.BACKUP_PASS || '').trim();
  if (envGasUrl && envGasPass) return { gasUrl: envGasUrl, gasPass: envGasPass };

  const source = await readFile(path.join(rootPath, 'script.js'), 'utf8');
  const configMatch = source.match(/\b(?:const|let|var)\s+CONFIG\s*=\s*\{([\s\S]*?)^\s*\};/m);
  if (!configMatch) throw new Error('CONFIG block was not found in script.js');
  const configSource = configMatch[1].replace(
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
    (match, quoted) => quoted || ' ',
  );

  function readConfigString(name) {
    const match = configSource.match(
      new RegExp(`(?:^|[,\\n])\\s*(?:${name}|["']${name}["'])\\s*:\\s*("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')`, 'm'),
    );
    if (!match) return '';
    const value = match[1];
    return value[0] === '"'
      ? JSON.parse(value)
      : value.slice(1, -1).replace(/\\(['\\])/g, '$1');
  }

  const gasUrl = envGasUrl || readConfigString('GAS_URL');
  const gasPass = envGasPass || readConfigString('BACKUP_PASS');
  if (!gasUrl || !gasPass) throw new Error('GAS_URL or BACKUP_PASS is missing from script.js CONFIG');
  return { gasUrl, gasPass };
}

async function readJsonResponse(response, operation) {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${operation} HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${operation} returned invalid JSON (HTTP ${response.status})`);
  }
}

async function fetchConfirmations(gasUrl, gasPass) {
  const url = new URL(gasUrl);
  url.searchParams.set('action', 'getAll');
  url.searchParams.set('pass', gasPass);
  url.searchParams.set('t', String(Date.now()));
  const response = await fetch(url, { redirect: 'follow' });
  const result = await readJsonResponse(response, 'GAS getAll');
  if (!result || result.ok !== true) {
    throw new Error(`GAS getAll failed: ${(result && result.error) || 'invalid response'}`);
  }
  if (result.confirmations === undefined) return [];
  if (!Array.isArray(result.confirmations)) {
    throw new Error('GAS getAll returned invalid confirmations');
  }
  return result.confirmations;
}

async function updateConfirmationStatus(gasUrl, gasPass, confirmId, discordStatus, fetchImpl = fetch) {
  const response = await fetchImpl(gasUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({
      action: 'updateConfirmStatus',
      pass: gasPass,
      confirmId,
      discordStatus,
    }),
    redirect: 'follow',
  });
  const result = await readJsonResponse(response, `GAS status update ${confirmId}`);
  if (
    !result ||
    result.ok !== true ||
    result.confirmId !== confirmId ||
    result.discordStatus !== discordStatus
  ) {
    throw new Error(
      `GAS status update ${confirmId} failed: ${(result && result.error) || 'invalid response'}`,
    );
  }
}

async function postToDiscord(channelId, roleId, message, token, fetchImpl = fetch) {
  const response = await fetchImpl(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      content: message,
      allowed_mentions: { parse: [], roles: [roleId] },
    }),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`Discord HTTP ${response.status}: ${detail}`);
  }
}

export async function dispatchConfirmations({
  confirmations,
  gasUrl,
  gasPass,
  token,
  routes = teamRoutes,
  fetchImpl = fetch,
  log = console,
}) {
  const processedIds = new Set();
  for (const confirmation of confirmations) {
    const confirmId = String(confirmation && confirmation.confirmId || '').trim();
    if (!confirmId) {
      log.warn('[rudra-confirmation] skipped entry without confirmId');
      continue;
    }
    if (processedIds.has(confirmId)) continue;
    processedIds.add(confirmId);
    if (!shouldDispatchConfirmation(confirmation)) continue;

    try {
      const teamKey = String(confirmation.teamKey || '').trim().toLowerCase();
      const route = routes[teamKey];
      if (!route) throw new Error(`unsupported teamKey: ${teamKey || '(empty)'}`);
      if (!/^\d+$/.test(route.channelId) || !/^\d+$/.test(route.roleId)) {
        throw new Error(`missing or invalid channel/role ID for ${teamKey}`);
      }
      const message = buildDiscordMessage(confirmation, route.roleId);
      await postToDiscord(route.channelId, route.roleId, message, token, fetchImpl);
    } catch (error) {
      log.error(`[rudra-confirmation] confirmId=${confirmId} failed: ${String(error)}`);
      try {
        await updateConfirmationStatus(gasUrl, gasPass, confirmId, 'failed', fetchImpl);
      } catch (statusError) {
        log.error(
          `[rudra-confirmation] confirmId=${confirmId} failed to persist failed status: ${String(statusError)}`,
        );
      }
      continue;
    }

    try {
      await updateConfirmationStatus(gasUrl, gasPass, confirmId, 'sent', fetchImpl);
      log.info(`[rudra-confirmation] confirmId=${confirmId} sent`);
    } catch (statusError) {
      log.error(
        `[rudra-confirmation] confirmId=${confirmId} posted but sent status was not saved: ${String(statusError)}`,
      );
    }
  }
}

async function main() {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new Error('DISCORD_BOT_TOKEN is required');
  const gasConfig = await readGasConfig();
  const confirmations = await fetchConfirmations(gasConfig.gasUrl, gasConfig.gasPass);
  await dispatchConfirmations({
    confirmations,
    ...gasConfig,
    token,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`[rudra-confirmation] fatal: ${String(error)}`);
    process.exitCode = 1;
  });
}
