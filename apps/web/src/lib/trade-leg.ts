/**
 * Una operación de compra o venta se describe con tres cifras ligadas:
 * importe = participaciones × precio. Basta con dos; si solo hay una se completa con el precio
 * de mercado del día. Función pura, sin acceso a datos.
 */
export interface LegInput {
  importe?: number | null;
  cantidad?: number | null;
  precio?: number | null;
}

export interface LegResolved {
  importe: number;
  cantidad: number;
  precio: number;
}

const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Devuelve la operación completa o el motivo por el que no se puede (texto para la persona). */
export function resolveLeg(leg: LegInput, market: number | null, nombre: string): LegResolved | string {
  const i = ok(leg.importe) ? leg.importe : null;
  const c = ok(leg.cantidad) ? leg.cantidad : null;
  const p = ok(leg.precio) ? leg.precio : null;

  if (i !== null && c !== null) return { importe: round2(i), cantidad: c, precio: i / c };
  if (i !== null && p !== null) return { importe: round2(i), cantidad: i / p, precio: p };
  if (c !== null && p !== null) return { importe: round2(c * p), cantidad: c, precio: p };
  if (i !== null || c !== null) {
    if (!market) return `No tenemos el precio de ese día de ${nombre}: indica también el precio o las participaciones.`;
    return i !== null
      ? { importe: round2(i), cantidad: i / market, precio: market }
      : { importe: round2(c! * market), cantidad: c!, precio: market };
  }
  return p !== null
    ? `Indica el importe o las participaciones de ${nombre}.`
    : `Indica el importe de ${nombre}.`;
}
