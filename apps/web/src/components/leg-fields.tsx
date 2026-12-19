'use client';

import type { ReactNode } from 'react';
import { AmountInput, Field } from '@/components/ui';
import { numEs, parseEsNumber } from '@/lib/format';

export type LegField = 'importe' | 'cantidad' | 'precio';

/**
 * Una operación se describe con tres cifras ligadas (importe = participaciones × precio).
 * Se rellenan las dos que quieras y la tercera se calcula sola: `editados` guarda cuáles
 * se tocaron por última vez (la más reciente primero).
 */
export interface LegState {
  importe: string;
  cantidad: string;
  precio: string;
  editados: LegField[];
}

export const EMPTY_LEG: LegState = { importe: '', cantidad: '', precio: '', editados: [] };

export function setLeg(s: LegState, field: LegField, value: string): LegState {
  return { ...s, [field]: value, editados: [field, ...s.editados.filter((f) => f !== field)].slice(0, 3) };
}

/** Estado inicial a partir de cifras ya guardadas (importe y participaciones; el precio sale de ellas). */
export function legFromValues(importe: number, cantidad: number): LegState {
  return {
    importe: numEs(importe, 2, 2),
    cantidad: numEs(cantidad, 10),
    precio: '',
    editados: ['cantidad', 'importe'],
  };
}

const pos = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;

export interface LegValues {
  importe: number | null;
  cantidad: number | null;
  precio: number | null;
  /** La cifra que se calcula sola (null si faltan datos). */
  derived: LegField | null;
  /** Lo que se escribe en cada campo. */
  display: Record<LegField, string>;
  /** Lo que se envía al servidor: solo lo que escribió la persona (el servidor completa el resto). */
  payload: { importe?: number; cantidad?: number; precio?: number };
}

/** `lockImporte`: el importe ya está fijado desde fuera (p. ej. el de la salida en un traspaso). */
export function legValues(s: LegState, lockImporte?: number | null): LegValues {
  const typed = (f: LegField) => parseEsNumber(s[f]);
  const locked = lockImporte !== undefined && lockImporte !== null;
  let eds = s.editados.filter((f) => f !== 'importe' || !locked).filter((f) => pos(typed(f)));
  eds = eds.slice(0, locked ? 1 : 2);

  const v: Record<LegField, number | null> = {
    importe: locked ? lockImporte! : (eds.includes('importe') ? typed('importe') : null),
    cantidad: eds.includes('cantidad') ? typed('cantidad') : null,
    precio: eds.includes('precio') ? typed('precio') : null,
  };
  let derived: LegField | null = null;
  const { importe: i, cantidad: c, precio: p } = v;
  if (pos(i) && pos(c) && !pos(p)) { v.precio = i / c; derived = 'precio'; }
  else if (pos(i) && pos(p) && !pos(c)) { v.cantidad = i / p; derived = 'cantidad'; }
  else if (pos(c) && pos(p) && !pos(i)) { v.importe = Math.round(c * p * 100) / 100; derived = 'importe'; }

  const show = (f: LegField, n: number | null): string => {
    if (f === derived && n !== null) return f === 'importe' ? numEs(n, 2, 2) : numEs(n, f === 'precio' ? 4 : 6);
    if (f === 'importe' && locked) return numEs(lockImporte!, 2, 2);
    return s[f];
  };
  const payload: LegValues['payload'] = {};
  if (eds.includes('importe') && !locked && pos(v.importe)) payload.importe = v.importe;
  if (eds.includes('cantidad') && pos(v.cantidad)) payload.cantidad = v.cantidad;
  if (eds.includes('precio') && pos(v.precio)) payload.precio = v.precio;
  return {
    ...v, derived, payload,
    display: { importe: show('importe', v.importe), cantidad: show('cantidad', v.cantidad), precio: show('precio', v.precio) },
  };
}

export function LegFields({ id, leg, onChange, lockImporte, hint, children }: {
  id: string;
  leg: LegState;
  onChange: (s: LegState) => void;
  lockImporte?: number | null;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  const vals = legValues(leg, lockImporte);
  const locked = lockImporte !== undefined && lockImporte !== null;
  const derivedTag = (f: LegField) => (vals.derived === f ? 'calculado' : undefined);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2.5">
        <Field label="Importe (€)" htmlFor={`${id}-imp`} hint={locked ? 'el de la salida' : derivedTag('importe')}>
          <AmountInput id={`${id}-imp`} value={vals.display.importe} disabled={locked} placeholder="2.000,00"
            onValueChange={(v) => onChange(setLeg(leg, 'importe', v))} />
        </Field>
        <Field label="Participaciones" htmlFor={`${id}-qty`} hint={derivedTag('cantidad')}>
          <AmountInput id={`${id}-qty`} value={vals.display.cantidad} placeholder="12,5"
            onValueChange={(v) => onChange(setLeg(leg, 'cantidad', v))} />
        </Field>
        <Field label="Precio (€)" htmlFor={`${id}-px`} hint={derivedTag('precio')}>
          <AmountInput id={`${id}-px`} value={vals.display.precio} placeholder="160,00"
            onValueChange={(v) => onChange(setLeg(leg, 'precio', v))} />
        </Field>
      </div>
      {hint ? <p className="-mt-1 text-[13px] leading-relaxed text-muted">{hint}</p> : null}
      {children}
    </div>
  );
}
