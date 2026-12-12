import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateBillTotals,
  calculateKPIs,
  filterMedicines,
  formatCurrency,
  getExpiryStatus,
  getStockStatus,
  sortByFEFO,
} from './helpers';

// 12:00 IST on 15 June 2026: "today" for every expiry count below
const NOW = new Date('2026-06-15T06:30:00Z');

// The UTC calendar day `days` after 15 June 2026, as an expiry date is stored
const inDays = (days) => new Date(Date.UTC(2026, 5, 15 + days)).toISOString();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getExpiryStatus', () => {
  it.each([
    [-5, 'expired'],
    [0, 'expired'], // expired from 00:00 IST on the expiry day
    [1, 'critical'],
    [30, 'critical'],
    [31, 'warning'],
    [90, 'warning'],
    [91, 'good'],
  ])('%i days out is %s', (days, status) => {
    expect(getExpiryStatus(inDays(days))).toMatchObject({ status, days });
  });

  it('counts the IST day, not the UTC day', () => {
    // 20:00 UTC on 14 June is already 01:30 IST on 15 June, so a batch expiring on the 15th has expired
    vi.setSystemTime(new Date('2026-06-14T20:00:00Z'));
    expect(getExpiryStatus(inDays(0)).status).toBe('expired');
  });
});

describe('getStockStatus', () => {
  it.each([
    [0, 10, 'out', 'Out of Stock'],
    [5, 10, 'critical', 'Critically Low'],
    [8, 10, 'low', 'Low Stock'],
    [11, 10, 'ok', 'In Stock'],
  ])('quantity %i with reorder level %i is %s', (quantity, reorderLevel, status, label) => {
    expect(getStockStatus(quantity, reorderLevel)).toMatchObject({ status, label });
  });
});

describe('formatCurrency', () => {
  it('formats rupees with Indian digit grouping', () => {
    expect(formatCurrency(123456.5)).toBe('₹1,23,456.50');
  });
});

describe('sortByFEFO', () => {
  it('puts the earliest first batch first and medicines without batches last, without mutating the input', () => {
    const medicines = [
      { name: 'none', batches: [] },
      { name: 'late', batches: [{ expiryDate: inDays(60) }] },
      { name: 'early', batches: [{ expiryDate: inDays(10) }] },
    ];
    expect(sortByFEFO(medicines).map((m) => m.name)).toEqual(['early', 'late', 'none']);
    expect(medicines[0].name).toBe('none');
  });
});

describe('filterMedicines', () => {
  const medicines = [
    { name: 'Paracetamol', category: 'Analgesic', batches: [{ batchNumber: 'PCM-01', rackNumber: 'A1' }] },
    { name: 'Amoxicillin', category: 'Antibiotic', batches: [{ batchNumber: 'AMX-07', rackNumber: 'B2' }] },
    { name: 'Cetirizine', category: 'Antihistamine' },
  ];
  const names = (query) => filterMedicines(medicines, query).map((m) => m.name);

  it('returns everything for an empty query', () => {
    expect(filterMedicines(medicines, '')).toBe(medicines);
  });

  it('matches name, category, batch number and rack number, ignoring case', () => {
    expect(names('PARA')).toEqual(['Paracetamol']);
    expect(names('anti')).toEqual(['Amoxicillin', 'Cetirizine']);
    expect(names('amx-07')).toEqual(['Amoxicillin']);
    expect(names('a1')).toEqual(['Paracetamol']);
  });
});

describe('calculateKPIs', () => {
  it('counts low stock and classifies each medicine by its closest batch', () => {
    const medicines = [
      { quantity: 50, reorderLevel: 10, batches: [{ expiryDate: inDays(200) }, { expiryDate: inDays(-1) }] }, // expired
      { quantity: 5, reorderLevel: 10, batches: [{ expiryDate: inDays(20) }] }, // low stock, near expiry
      { quantity: 0, reorderLevel: 10, batches: [{ expiryDate: inDays(60) }] }, // out of stock, near expiry
      { quantity: 20, reorderLevel: 10, batches: [] },
    ];
    expect(calculateKPIs(medicines)).toEqual({ total: 4, lowStock: 2, nearExpiry: 2, expired: 1 });
  });
});

describe('calculateBillTotals', () => {
  it('adds 10% tax to the subtotal', () => {
    const totals = calculateBillTotals([{ total: 100 }, { total: 50 }]);
    expect(totals.subtotal).toBe(150);
    expect(totals.tax).toBeCloseTo(15);
    expect(totals.total).toBeCloseTo(165);
  });
});
