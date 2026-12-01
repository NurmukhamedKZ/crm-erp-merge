import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge, normPhone } from './lib/merge.js';

const lead = (phone, email, extra = {}) => ({ name: 'n', phone, email, amount: 200, updated_at: '2026-01-01T00:00:00Z', ...extra });

test('нормализация телефонов', () => {
  assert.equal(normPhone('8 (999) 123-45-67'), '+79991234567');
  assert.equal(normPhone('9991234567'), '+79991234567');
  assert.equal(normPhone('123'), null);
});

test('цепочка, служебный контакт, спам, пустые записи', () => {
  const office = '+74951234567';
  const { clients, stats } = merge(
    [
      // один человек по цепочке: телефон -> email; email из 3 записей не служебный
      lead('+79990000001', 'a@x.ru'),
      lead('', ' A@X.ru ', { name: 'свежее', updated_at: '2026-02-01T00:00:00Z' }),
      // трое разных людей с общим телефоном
      lead(office, 'b@x.ru'),
      lead(office, 'c@x.ru'),
      lead(office, 'd@x.ru'),
      lead('+79990000009', 's@x.ru', { status: 'spam' }),
      lead('abc', ''),
      // мелочёвка: 199 не выводим, ровно 200 (b, c, d выше) остаётся
      lead('+79990000002', 'small@x.ru', { amount: 199 }),
    ],
    [{ full_name: 'n', contacts: { phones: ['89990000001'], emails: ['a@x.ru'] }, balance: 10, changed: '2026-01-01T00:00:00Z' }],
  );
  assert.deepEqual(stats, { crm_fetched: 8, erp_fetched: 1, records_dropped: 2, duplicates_merged: 2, unique_clients: 4 });
  assert.deepEqual(clients[0], { name: 'свежее', phones: ['+79990000001'], emails: ['a@x.ru'], amount: 410, sources: ['crm', 'erp'] });
  assert.ok(clients.every((c) => !c.phones.includes(office)));
});
