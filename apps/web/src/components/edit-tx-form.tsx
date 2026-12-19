'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { updateTransaction } from '@/app/(app)/actions';
import { legFromValues, LegFields, legValues, setLeg, type LegState } from '@/components/leg-fields';
import { Alert, AmountInput, Button, Field, Input } from '@/components/ui';
import { numEs, parseEsNumber } from '@/lib/format';

export interface EditLegProps {
  id: string;
  tipo: string;
  etiqueta: string;
  producto: string;
  cartera: string;
  importe: number;
  cantidad: number;
  comision: number;
  notas: string | null;
}

const TRADE = new Set(['compra', 'venta', 'traspaso_salida', 'traspaso_entrada']);

/** Formulario para corregir un movimiento (o las dos partes de un traspaso o rebalanceo). */
export function EditTxForm({ legs, fecha: fecha0, today }: { legs: EditLegProps[]; fecha: string; today: string }) {
  const router = useRouter();
  const [fecha, setFecha] = useState(fecha0);
  const [states, setStates] = useState<LegState[]>(() => legs.map((l) => (TRADE.has(l.tipo) ? legFromValues(l.importe, l.cantidad) : { importe: numEs(l.importe, 2, 2), cantidad: '', precio: '', editados: ['importe'] })));
  const [coms, setComs] = useState<string[]>(() => legs.map((l) => (l.comision > 0 ? numEs(l.comision, 2, 2) : '')));
  const [notas, setNotas] = useState<string[]>(() => legs.map((l) => l.notas ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const traspaso = legs.length === 2 && legs.every((l) => l.tipo.startsWith('traspaso_'));
  const salidaIdx = legs.findIndex((l) => l.tipo === 'traspaso_salida');
  const importeSalida = traspaso && salidaIdx >= 0 ? legValues(states[salidaIdx]!).importe : null;

  const setState = (i: number, s: LegState) => setStates((cur) => cur.map((x, k) => (k === i ? s : x)));
  const setAt = <T,>(arr: T[], i: number, v: T) => arr.map((x, k) => (k === i ? v : x));

  const save = () => {
    setError(null);
    start(async () => {
      const payload = legs.map((l, i) => {
        if (TRADE.has(l.tipo)) {
          const lock = traspaso && l.tipo === 'traspaso_entrada' ? importeSalida : undefined;
          const v = legValues(states[i]!, lock);
          if (!v.importe && !v.cantidad) return null;
          return { id: l.id, ...v.payload, comision: parseEsNumber(coms[i]!) ?? 0, notas: notas[i] };
        }
        return { id: l.id, importe: parseEsNumber(states[i]!.importe) ?? undefined, notas: notas[i] };
      });
      if (payload.some((p) => p === null)) { setError('Indica el importe o las participaciones.'); return; }
      const r = await updateTransaction({ fecha, legs: payload as NonNullable<(typeof payload)[number]>[] });
      if (r.ok) { router.push('/movimientos'); router.refresh(); } else setError(r.error ?? 'Algo ha fallado.');
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {traspaso ? <Alert tone="info">Es un traspaso: el importe que entra es el que sale. Puedes corregir las participaciones o el precio de cada parte.</Alert> : null}
      <Field label="Fecha" htmlFor="efecha"><Input id="efecha" type="date" value={fecha} max={today} onChange={(e) => setFecha(e.target.value)} /></Field>

      {legs.map((l, i) => (
        <section key={l.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" aria-label={l.etiqueta}>
          <div className="flex flex-col">
            <h2 className="text-[15px] font-semibold">{l.etiqueta} · {l.producto}</h2>
            <span className="text-xs text-muted">{l.cartera}</span>
          </div>
          {TRADE.has(l.tipo) ? (
            <LegFields id={`e${i}`} leg={states[i]!} onChange={(s) => setState(i, s)}
              lockImporte={traspaso && l.tipo === 'traspaso_entrada' ? importeSalida : undefined}>
              {l.tipo === 'compra' || l.tipo === 'venta' ? (
                <Field label="Comisión (€)" htmlFor={`ecom${i}`}><AmountInput id={`ecom${i}`} value={coms[i]!} placeholder="0,00" onValueChange={(v) => setComs((c) => setAt(c, i, v))} /></Field>
              ) : null}
            </LegFields>
          ) : (
            <Field label="Importe (€)" htmlFor={`eimp${i}`}>
              <AmountInput id={`eimp${i}`} value={states[i]!.importe} onValueChange={(v) => setState(i, setLeg(states[i]!, 'importe', v))} />
            </Field>
          )}
          <Field label="Notas (opcional)" htmlFor={`enot${i}`}>
            <Input id={`enot${i}`} value={notas[i]!} maxLength={500} onChange={(e) => setNotas((n) => setAt(n, i, e.target.value))} />
          </Field>
        </section>
      ))}

      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-col gap-2">
        <Button type="button" disabled={pending} onClick={save}>{pending ? 'Guardando…' : 'Guardar cambios'}</Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => router.push('/movimientos')}>Cancelar</Button>
      </div>
    </div>
  );
}
