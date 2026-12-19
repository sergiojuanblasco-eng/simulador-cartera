import { describe, expect, it } from 'vitest';
import { EMPTY_LEG, legFromValues, legValues, setLeg } from '../src/components/leg-fields';

describe('cifras ligadas de una operación', () => {
  it('con participaciones y precio calcula el importe', () => {
    let s = setLeg(EMPTY_LEG, 'cantidad', '12,5');
    s = setLeg(s, 'precio', '160');
    const v = legValues(s);
    expect(v.derived).toBe('importe');
    expect(v.importe).toBe(2000);
    expect(v.display.importe).toBe('2.000,00');
    expect(v.payload).toEqual({ cantidad: 12.5, precio: 160 });
  });

  it('con importe y participaciones calcula el precio; al tocar el precio, el importe pasa a calcularse', () => {
    let s = setLeg(EMPTY_LEG, 'importe', '1.000');
    s = setLeg(s, 'cantidad', '8');
    expect(legValues(s).display.precio).toBe('125');
    s = setLeg(s, 'precio', '130');
    const v = legValues(s);
    expect(v.derived).toBe('importe'); // las dos últimas tocadas son participaciones y precio
    expect(v.importe).toBe(1040);
  });

  it('con el importe fijado desde fuera (traspaso) solo hace falta una de las otras dos', () => {
    const s = setLeg(EMPTY_LEG, 'cantidad', '4');
    const v = legValues(s, 500);
    expect(v.precio).toBe(125);
    expect(v.display.importe).toBe('500,00');
    expect(v.payload).toEqual({ cantidad: 4 });
  });

  it('con solo una cifra no calcula nada y deja que el servidor use el precio de mercado', () => {
    const v = legValues(setLeg(EMPTY_LEG, 'importe', '500'));
    expect(v.derived).toBeNull();
    expect(v.payload).toEqual({ importe: 500 });
  });

  it('al editar un movimiento ya guardado parte de su importe y sus participaciones', () => {
    const v = legValues(legFromValues(1100, 110));
    expect(v.precio).toBe(10);
    expect(v.payload).toEqual({ importe: 1100, cantidad: 110 });
  });
});
