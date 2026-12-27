import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDiscordMessage,
  dispatchConfirmations,
  formatScheduleTable,
  shouldDispatchConfirmation,
} from './dispatch-rudra-confirmations.mjs';

test('only pending, failed, and unmarked confirmations are eligible', () => {
  assert.equal(shouldDispatchConfirmation({ discordStatus: 'pending' }), true);
  assert.equal(shouldDispatchConfirmation({ discordStatus: 'failed' }), true);
  assert.equal(shouldDispatchConfirmation({}), true);
  assert.equal(shouldDispatchConfirmation({ discordStatus: 'sent' }), false);
  assert.equal(shouldDispatchConfirmation({ discordStatus: 'unknown' }), false);
});

test('builds a fenced fixed-width table and labels update confirmations', () => {
  const message = buildDiscordMessage({
    teamKey: 'aka',
    isUpdate: true,
    summaryText: '紅組の予定',
    rows: [{ slot: 1, name: '山田', schedule: '〇参加' }],
  }, '123456');

  assert.match(message, /^<@&123456>\n【更新確定】/);
  assert.match(message, /```text\n/);
  assert.match(message, /参加者/);
  assert.match(message, /山田/);
});

test('formats both PTs when summaryText is empty', () => {
  const message = buildDiscordMessage({
    teamKey: 'aka',
    summaryText: '  ',
    date: '12/30',
    timeSlot: '21:00',
    rows: [
      { slot: 1, name: '山田(グラ)', schedule: '〇参加' },
      { slot: 6, name: '佐藤(クレ)', schedule: '〇参加' },
    ],
  }, '123456');

  assert.match(message, /📅 開催日時：12\/30 21:00\n第1PT\n山田 グラディエーター/);
  assert.match(message, /第2PT\n佐藤 クレリック/);
});

test('sanitizes code fences and table separators from cell data', () => {
  const table = formatScheduleTable([{ slot: 1, name: 'A|B```', schedule: '〇参加\n遅刻' }]);
  assert.equal(table.includes('```'), false);
  assert.equal(table.includes('|B'), false);
  assert.equal(table.includes('\n遅刻'), false);
});

test('continues processing after a confirmation fails and skips sent entries', async () => {
  const requests = [];
  const errors = [];
  const confirmations = [
    { confirmId: 'bad', teamKey: 'aka', discordStatus: 'pending', rows: [{ name: 'A' }] },
    { confirmId: 'already-sent', teamKey: 'aka', discordStatus: 'sent', rows: [{ name: 'B' }] },
    { confirmId: 'good', teamKey: 'shiro', discordStatus: 'pending', rows: [{ name: 'C' }] },
  ];
  const routes = {
    aka: { channelId: '101', roleId: '201' },
    shiro: { channelId: '102', roleId: '202' },
  };
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    requests.push({ target, options });
    if (target.includes('/channels/101/messages')) {
      return { ok: false, status: 500, text: async () => 'discord unavailable' };
    }
    if (target.includes('/channels/102/messages')) {
      return { ok: true, status: 200, text: async () => '' };
    }
    return {
      ok: true,
      status: 200,
      text: async () => {
        const payload = JSON.parse(options.body);
        return JSON.stringify({
          ok: true,
          confirmId: payload.confirmId,
          discordStatus: payload.discordStatus,
        });
      },
    };
  };

  await dispatchConfirmations({
    confirmations,
    gasUrl: 'https://example.test/gas',
    gasPass: 'pass',
    token: 'token',
    routes,
    fetchImpl,
    log: { info() {}, warn() {}, error(message) { errors.push(message); } },
  });

  assert.equal(errors.some(message => message.includes('confirmId=bad')), true);
  assert.equal(requests.some(request => request.target.includes('/channels/101/messages')), true);
  assert.equal(requests.some(request => request.target.includes('/channels/102/messages')), true);
  assert.equal(
    requests.filter(request => request.target.includes('/channels/') && request.options.method === 'POST').length,
    2,
  );
  const statusUpdates = requests
    .filter(request => request.options.body && request.target === 'https://example.test/gas')
    .map(request => JSON.parse(request.options.body));
  assert.deepEqual(
    statusUpdates.map(update => [update.confirmId, update.discordStatus]),
    [['bad', 'failed'], ['good', 'sent']],
  );
});

test('marks a confirmation failed when its role ID is invalid', async () => {
  const requests = [];
  const errors = [];
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    const body = JSON.parse(options.body);
    return {
      ok: true,
      text: async () => JSON.stringify({
        ok: true,
        confirmId: body.confirmId,
        discordStatus: body.discordStatus,
      }),
    };
  };

  await dispatchConfirmations({
    confirmations: [{ confirmId: 'invalid-role', teamKey: 'aka', rows: [{ slot: 1, name: 'A' }] }],
    gasUrl: 'https://example.test/gas',
    gasPass: 'pass',
    token: 'token',
    routes: { aka: { channelId: '101', roleId: 'not-a-role' } },
    fetchImpl,
    log: { info() {}, warn() {}, error(message) { errors.push(message); } },
  });

  assert.equal(errors.some(message => message.includes('confirmId=invalid-role failed')), true);
  assert.equal(requests.some(request => request.url.includes('/channels/')), false);
  assert.deepEqual(
    requests.map(request => JSON.parse(request.options.body).discordStatus),
    ['failed'],
  );
});

test('skips duplicate confirmation IDs', async () => {
  const requests = [];
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    requests.push({ target, options });
    if (target.includes('/channels/')) return { ok: true, text: async () => '' };
    const body = JSON.parse(options.body);
    return {
      ok: true,
      text: async () => JSON.stringify({
        ok: true,
        confirmId: body.confirmId,
        discordStatus: body.discordStatus,
      }),
    };
  };

  await dispatchConfirmations({
    confirmations: [
      { confirmId: 'duplicate', teamKey: 'aka', rows: [{ slot: 1, name: 'A' }] },
      { confirmId: 'duplicate', teamKey: 'aka', rows: [{ slot: 1, name: 'A' }] },
    ],
    gasUrl: 'https://example.test/gas',
    gasPass: 'pass',
    token: 'token',
    routes: { aka: { channelId: '101', roleId: '201' } },
    fetchImpl,
    log: { info() {}, warn() {}, error() {} },
  });

  assert.equal(requests.filter(request => request.target.includes('/channels/')).length, 1);
  assert.deepEqual(
    requests
      .filter(request => request.target === 'https://example.test/gas')
      .map(request => JSON.parse(request.options.body).discordStatus),
    ['sent'],
  );
});
