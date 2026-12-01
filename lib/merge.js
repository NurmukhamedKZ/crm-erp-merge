// Чистая логика объединения: без сети и состояния, поэтому повторный запуск даёт тот же результат.

export function normPhone(raw) {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 10) return '+7' + d;
  if (d.length === 11 && (d[0] === '7' || d[0] === '8')) return '+7' + d.slice(1);
  return null;
}

export function normEmail(raw) {
  const e = String(raw ?? '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

// «Мелочёвка»: клиенты с итоговой суммой меньше порога не попадают в отчёт.
const MIN_AMOUNT = 200;

const uniq = (xs) => [...new Set(xs.filter(Boolean))];

function toRecord(source, name, phones, emails, amount, updated) {
  phones = uniq(phones.map(normPhone));
  emails = uniq(emails.map(normEmail));
  return { source, name, phones, emails, contacts: [...phones, ...emails], amount: Number(amount) || 0, updated: Date.parse(updated) || 0 };
}

// Транзитивное объединение (union-find) по общим контактам, кроме тех, что в skip.
function group(records, skip) {
  const parent = records.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const owner = new Map();
  records.forEach((r, i) => {
    for (const c of r.contacts) {
      if (skip.has(c)) continue;
      if (owner.has(c)) parent[find(i)] = find(owner.get(c));
      else owner.set(c, i);
    }
  });
  return records.map((_, i) => find(i));
}

// Служебный контакт связывает 3+ разных клиентов. «Разные» = не связаны между собой
// никакими другими контактами. Записи, где кроме этого контакта ничего нет, отличить нельзя,
// поэтому они не считаются (иначе личный email из 3 записей одного человека стал бы служебным).
// ponytail: O(контакты × записи); два служебных контакта на одних и тех же людях могут
// маскировать друг друга — тогда искать итеративно.
export function sharedContacts(records) {
  const all = uniq(records.flatMap((r) => r.contacts));
  return all.filter((c) => {
    const roots = group(records, new Set([c]));
    const clients = records.flatMap((r, i) => (r.contacts.includes(c) && r.contacts.length > 1 ? [roots[i]] : []));
    return new Set(clients).size >= 3;
  });
}

export function merge(crm, erp) {
  const records = [
    ...crm.filter((x) => x.status !== 'spam').map((x) => toRecord('crm', x.name, [x.phone], [x.email], x.amount, x.updated_at)),
    ...erp.map((x) => toRecord('erp', x.full_name, x.contacts?.phones ?? [], x.contacts?.emails ?? [], x.balance, x.changed)),
  ].filter((r) => r.contacts.length);

  const shared = new Set(sharedContacts(records));
  const groups = Map.groupBy(records.map((r, i) => [r, i]), (() => {
    const roots = group(records, shared);
    return ([, i]) => roots[i];
  })());

  const clients = [...groups.values()].map((members) => {
    const rs = members.map(([r]) => r);
    return {
      name: rs.reduce((a, b) => (b.updated > a.updated ? b : a)).name,
      phones: uniq(rs.flatMap((r) => r.phones)).filter((p) => !shared.has(p)).sort(),
      emails: uniq(rs.flatMap((r) => r.emails)).filter((e) => !shared.has(e)).sort(),
      amount: Math.round(rs.reduce((s, r) => s + r.amount, 0) * 100) / 100,
      sources: uniq(rs.map((r) => r.source)).sort(),
    };
  });

  const reported = clients.filter((c) => c.amount >= MIN_AMOUNT);

  return {
    clients: reported,
    stats: {
      crm_fetched: crm.length,
      erp_fetched: erp.length,
      records_dropped: crm.length + erp.length - records.length,
      duplicates_merged: records.length - clients.length,
      unique_clients: reported.length,
    },
  };
}
