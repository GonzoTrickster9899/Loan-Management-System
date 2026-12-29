import { describe, expect, it } from 'vitest';
import { formatCurrency } from './helpers';

describe('formatCurrency', () => {
  it.each([
    [25000, '₱25,000'],
    [1234.5, '₱1,234.5'],
    [1234.567, '₱1,234.57'],
    [0, '₱0'],
    [-500, '-₱500'],
  ])('formats %s as Philippine pesos', (amount, expected) => {
    expect(formatCurrency(amount)).toBe(expected);
  });
});
