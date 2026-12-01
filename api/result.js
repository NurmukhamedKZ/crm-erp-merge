import { merge } from '../lib/merge.js';

const BASE = 'https://test.ooobs.ru/api/v3';

async function fetchPage(source, page) {
  const res = await fetch(`${BASE}/${source}?page=${page}`, {
    headers: { 'X-Auth-Token': process.env.API_TOKEN },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`${source} page ${page}: HTTP ${res.status}`);
  return res.json();
}

export async function fetchAll(source) {
  const first = await fetchPage(source, 1);
  const rest = await Promise.all(
    Array.from({ length: first.total_pages - 1 }, (_, i) => fetchPage(source, i + 2)),
  );
  return [first, ...rest].flatMap((p) => p.items);
}

export default async function handler(req, res) {
  try {
    const [crm, erp] = await Promise.all([fetchAll('crm'), fetchAll('erp')]);
    res.status(200).json(merge(crm, erp));
  } catch (err) {
    console.error(err);
    // частичный результат не отдаём: суммы и статистика были бы неверными
    res.status(502).json({ error: 'Источник данных недоступен' });
  }
}
