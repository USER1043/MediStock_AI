import { describe, expect, it } from 'vitest';
import { supplierIdOf, supplierNameOf } from './suppliers';

const suppliers = [
  { _id: 's1', supplier_name: 'Apollo Distributors' },
  { _id: 's2', supplier_name: 'MedLine Pharma' },
];

describe('supplierIdOf', () => {
  it('resolves an id or a legacy name to the id', () => {
    expect(supplierIdOf('s2', suppliers)).toBe('s2');
    expect(supplierIdOf('Apollo Distributors', suppliers)).toBe('s1');
  });

  it('returns an empty string for an unknown or missing value', () => {
    expect(supplierIdOf('Unknown Co', suppliers)).toBe('');
    expect(supplierIdOf(undefined, suppliers)).toBe('');
  });
});

describe('supplierNameOf', () => {
  it('resolves an id or a legacy name to the name', () => {
    expect(supplierNameOf('s1', suppliers)).toBe('Apollo Distributors');
    expect(supplierNameOf('MedLine Pharma', suppliers)).toBe('MedLine Pharma');
  });

  it('falls back to the stored text, or a dash when there is none', () => {
    expect(supplierNameOf('Unknown Co', suppliers)).toBe('Unknown Co');
    expect(supplierNameOf('', suppliers)).toBe('—');
  });
});
