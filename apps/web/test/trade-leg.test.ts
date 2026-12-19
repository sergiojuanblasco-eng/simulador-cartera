import { describe, expect, it } from 'vitest';
import { resolveLeg } from '../src/lib/trade-leg';

describe('resolveLeg', () => {
  it('con importe y participaciones calcula el precio', () => {
    expect(resolveLeg({ importe: 1000, cantidad: 8 }, null, 'X')).toEqual({ importe: 1000, cantidad: 8, precio: 125 });
  });
  it('con participaciones y precio calcula el importe', () => {
    expect(resolveLeg({ cantidad: 3.5, precio: 120.1 }, null, 'X')).toEqual({ importe: 420.35, cantidad: 3.5, precio: 120.1 });
  });
  it('con importe y precio calcula las participaciones', () => {
    const r = resolveLeg({ importe: 500, precio: 25 }, null, 'X');
    expect(r).toEqual({ importe: 500, cantidad: 20, precio: 25 });
  });
  it('con solo el importe usa el precio de mercado', () => {
    expect(resolveLeg({ importe: 500 }, 50, 'X')).toEqual({ importe: 500, cantidad: 10, precio: 50 });
  });
  it('con una sola cifra y sin precio de mercado pide más datos', () => {
    expect(typeof resolveLeg({ importe: 500 }, null, 'Fondo A')).toBe('string');
    expect(typeof resolveLeg({}, 10, 'Fondo A')).toBe('string');
  });
  it('el importe puede superar lo que valía el producto en mercado', () => {
    // 10 participaciones vendidas a 130 aunque el precio de mercado conocido fuese 100
    expect(resolveLeg({ cantidad: 10, precio: 130 }, 100, 'X')).toEqual({ importe: 1300, cantidad: 10, precio: 130 });
  });
});
