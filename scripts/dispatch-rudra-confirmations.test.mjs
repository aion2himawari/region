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
