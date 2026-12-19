'use client';

import { useState, useTransition } from 'react';
import { ProductPicker } from '@/components/product-picker';
import { Alert, Button, Field, Input, Segmented, Select, AmountInput } from '@/components/ui';
import { Done, PortfolioList, StepTitle, WizardHeader } from '@/components/wizard-parts';
import type { AssetChoice } from '@/lib/asset-choice';
import { EMPTY_LEG, LegFields, legValues, setLeg, type LegState } from '@/components/leg-fields';
import { eur, numEs, parseEsNumber } from '@/lib/format';
import type { WizardData } from '@/lib/wizard-data';
import { rebalance } from '../../actions';

const OTHER = '__otro__';

export function RebalanceWizard({ data }: { data: WizardData }) {
  const [step, setStep] = useState(1);
  const [portfolio, setPortfolio] = useState<string | null>(data.portfolios.length === 1 ? data.portfolios[0]!.id : null);
  // Cartera de destino: por defecto, la misma que el origen
  const [destPortfolio, setDestPortfolio] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [asset, setAsset] = useState<AssetChoice | null>(null);
  const [salida, setSalida] = useState<LegState>(EMPTY_LEG);
  const [entrada, setEntrada] = useState<LegState>(EMPTY_LEG);
  const [comSalida, setComSalida] = useState('');
  const [comEntrada, setComEntrada] = useState('');
  const [fecha, setFecha] = useState(data.today);
  const [modo, setModo] = useState<'traspaso' | 'venta'>('traspaso');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  const inPortfolio = data.holdings.filter((h) => h.portfolioId === portfolio);
  const withBalance = inPortfolio.filter((h) => h.cantidad > 1e-9);
  const portfolioName = data.portfolios.find((p) => p.id === portfolio)?.nombre ?? '';
  const dest = destPortfolio ?? portfolio;
  const destName = data.portfolios.find((p) => p.id === dest)?.nombre ?? '';
  const entreCarteras = !!dest && dest !== portfolio;
  const inDest = data.holdings.filter((h) => h.portfolioId === dest);
  const fromH = data.holdings.find((h) => h.id === from);

  if (done) {
    return <Done title="Rebalanceo registrado"
      text={entreCarteras
        ? `Tu patrimonio total no cambia. El dinero ha pasado de ${portfolioName} a ${destName}: lo aportado de cada cartera se ajusta.`
        : `Tu capital aportado no cambia: solo se ha movido dinero dentro de ${portfolioName}.`}
      onAgain={() => { setStep(1); setFrom(''); setTo(''); setAsset(null); setSalida(EMPTY_LEG); setEntrada(EMPTY_LEG); setComSalida(''); setComEntrada(''); setDestPortfolio(null); setDone(false); }} />;
  }

  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col gap-5">
      <WizardHeader label="Rebalanceo" step={step} total={2} onBack={step > 1 ? () => setStep(1) : undefined} />

      {step === 1 ? (
        <>
          <StepTitle title="¿De qué cartera sale el dinero?" sub="Después podrás elegir si se queda en esta cartera o pasa a otra." />
          <PortfolioList portfolios={data.portfolios} holdings={data.holdings} value={portfolio} onChange={(id) => { setPortfolio(id); setDestPortfolio(null); setFrom(''); setTo(''); setAsset(null); }} />
        </>
      ) : (
        <>
          <StepTitle title="Mover dinero" sub={entreCarteras
            ? <>De <strong className="text-ink">{portfolioName}</strong> a <strong className="text-ink">{destName}</strong>. Tu patrimonio total no cambia, pero sí lo aportado a cada cartera.</>
            : <>Dentro de <strong className="text-ink">{portfolioName}</strong>. No cuenta como aportación nueva.</>} />
          {withBalance.length === 0 ? <Alert tone="info">Esta cartera no tiene productos con saldo.</Alert> : null}
          <Field label="Desde" htmlFor="desde">
            <Select id="desde" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Elige un producto…</option>
              {withBalance.map((h) => <option key={h.id} value={h.id}>{h.nombre} · {eur(h.valor)}</option>)}
            </Select>
          </Field>
          {data.portfolios.length > 1 ? (
            <Field label="Hacia la cartera" htmlFor="cartera-destino">
              <Select id="cartera-destino" value={dest ?? ''} onChange={(e) => { setDestPortfolio(e.target.value === portfolio ? null : e.target.value); setTo(''); setAsset(null); }}>
                {data.portfolios.map((p) => <option key={p.id} value={p.id}>{p.id === portfolio ? `${p.nombre} (la misma)` : p.nombre}</option>)}
              </Select>
            </Field>
          ) : null}
          <Field label="Hacia" htmlFor="hacia">
            <Select id="hacia" value={to} onChange={(e) => { setTo(e.target.value); if (e.target.value !== OTHER) setAsset(null); }}>
              <option value="">Elige un producto…</option>
              {inDest.filter((h) => h.id !== from).map((h) => <option key={h.id} value={h.id}>{h.nombre}</option>)}
              <option value={OTHER}>+ Otro producto…</option>
            </Select>
          </Field>
          {to === OTHER ? <ProductPicker value={asset} onChange={setAsset} label="Producto de destino" /> : null}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">¿Cómo se ha hecho?</span>
            <Segmented label="Modo" value={modo} onChange={setModo} options={[{ value: 'traspaso', label: 'Traspaso entre fondos' }, { value: 'venta', label: 'Venta y compra' }]} />
            <p className="text-[13px] leading-relaxed text-muted">
              {modo === 'traspaso'
                ? 'Traspaso: en España los traspasos entre fondos no tributan; se mantiene la fecha y el coste de compra original.'
                : 'Venta y compra: se registra una venta (con su ganancia o pérdida) y una compra nueva, cada una con su importe, participaciones y precio.'}
              {entreCarteras ? ' Solo cambia la cartera a la que pertenece el dinero.' : ''}
            </p>
          </div>
          <Field label="Fecha" htmlFor="rfecha"><Input id="rfecha" type="date" value={fecha} max={data.today} onChange={(e) => setFecha(e.target.value)} /></Field>

          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" aria-label="Lo que sale">
            <h2 className="text-[15px] font-semibold">Lo que sale{fromH ? <> de <span className="text-brand-dark">{fromH.nombre}</span></> : null}</h2>
            <LegFields id="sal" leg={salida} onChange={setSalida}
              hint={fromH
                ? <>Tienes {numEs(fromH.cantidad, 4)} participaciones (≈ {eur(fromH.valor, 2)} al último precio). Escribe lo que de verdad cobraste: puede ser más o menos que eso. Con dos datos basta; si solo pones el importe se usa el precio de mercado del día.</>
                : 'Elige primero el producto de origen.'}>
              {fromH ? (
                <button type="button" className="self-start py-1 text-sm font-semibold text-brand"
                  onClick={() => setSalida({ importe: numEs(fromH.valor, 2, 2), cantidad: numEs(fromH.cantidad, 10), precio: '', editados: ['cantidad', 'importe'] })}>
                  Sacarlo todo ({numEs(fromH.cantidad, 4)} part.)
                </button>
              ) : null}
              {modo === 'venta' ? (
                <Field label="Comisión (€)" htmlFor="com-sal"><AmountInput id="com-sal" value={comSalida} onValueChange={setComSalida} placeholder="0,00" /></Field>
              ) : null}
            </LegFields>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4" aria-label="Lo que entra">
            <h2 className="text-[15px] font-semibold">Lo que entra{to && to !== OTHER ? <> en <span className="text-brand-dark">{inDest.find((h) => h.id === to)?.nombre}</span></> : to === OTHER && asset ? <> en <span className="text-brand-dark">{asset.nombre}</span></> : null}</h2>
            <LegFields id="ent" leg={entrada} onChange={setEntrada} lockImporte={modo === 'traspaso' ? legValues(salida).importe : undefined}
              hint={modo === 'traspaso'
                ? 'El importe es el que sale. Indica las participaciones que recibes o su precio; si lo dejas vacío se usa el precio de mercado del día.'
                : 'Participaciones que has comprado y precio al que las compraste. Puede no coincidir exactamente con lo que sacaste (comisiones, diferencias de precio…). Con dos datos basta.'}>
              {modo === 'venta' ? (
                <Field label="Comisión (€)" htmlFor="com-ent"><AmountInput id="com-ent" value={comEntrada} onValueChange={setComEntrada} placeholder="0,00" /></Field>
              ) : null}
            </LegFields>
          </section>
        </>
      )}

      <div className="mt-auto flex flex-col gap-3">
        {error ? <Alert>{error}</Alert> : null}
        <Button type="button" disabled={pending || !portfolio || (step === 2 && (!from || !to || (to === OTHER && !asset)))}
          onClick={() => {
            setError(null);
            if (step === 1) { setStep(2); return; }
            const sal = legValues(salida);
            if (!sal.importe && !sal.cantidad) { setError('Indica lo que sale: el importe o las participaciones.'); return; }
            const ent = legValues(entrada, modo === 'traspaso' ? sal.importe : undefined);
            if (modo === 'venta' && !ent.importe && !ent.cantidad) { setError('Indica lo que entra: el importe o las participaciones.'); return; }
            start(async () => {
              const r = await rebalance({
                fromHoldingId: from, toHoldingId: to === OTHER ? null : to, toAsset: to === OTHER ? asset : null,
                toPortfolioId: to === OTHER ? dest : null,
                fecha, modo,
                salida: { ...sal.payload, comision: parseEsNumber(comSalida) },
                entrada: { ...ent.payload, comision: parseEsNumber(comEntrada) },
              });
              if (r.ok) setDone(true); else setError(r.error ?? 'Algo ha fallado.');
            });
          }}>
          {pending ? 'Guardando…' : step === 1 ? 'Continuar' : 'Guardar rebalanceo'}
        </Button>
      </div>
    </div>
  );
}
