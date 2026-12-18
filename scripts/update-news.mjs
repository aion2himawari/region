import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_PATH = path.resolve('data/aion2-news.json');

function formatJstNow() {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date()) + ' JST';
}

async function main() {
  const raw = await fs.readFile(DATA_PATH, 'utf8');
  const current = JSON.parse(raw);

  // TODO: 公式サイトのお知らせURLが決まったらここに fetch + 抽出処理を追加
  // 取得失敗時は current.updates をそのまま維持して壊れないようにする

  const next = {
    ...current,
    updatedAt: formatJstNow(),
  };

  await fs.writeFile(DATA_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log('Updated:', next.updatedAt);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});