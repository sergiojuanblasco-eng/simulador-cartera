import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EditTxForm, type EditLegProps } from '@/components/edit-tx-form';
import { PageHeader } from '@/components/ui';
import { requireUser } from '@/lib/auth';
import { loadUserData } from '@/lib/data';
import { hoyMadrid } from '@/lib/format';
import { TX_LABEL } from '@/lib/tx-labels';

export const metadata: Metadata = { title: 'Editar movimiento' };

export default async function EditarMovimientoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const data = await loadUserData(supabase);
  const tx = data.txs.find((t) => t.id === id);
  if (!tx) notFound();

  // Traspaso o rebalanceo: las dos partes se editan juntas (primero la que sale)
  const rows = tx.grupo_id ? data.txs.filter((t) => t.grupo_id === tx.grupo_id) : [tx];
  const order = (t: { tipo: string }) => (t.tipo === 'traspaso_salida' || t.tipo === 'venta' ? 0 : 1);
  rows.sort((a, b) => order(a) - order(b));

  const hs = new Map(data.holdings.map((h) => [h.id, h]));
  const ps = new Map(data.portfolios.map((p) => [p.id, p.nombre]));
  const legs: EditLegProps[] = rows.map((t) => {
    const h = hs.get(t.holding_id);
    return {
      id: t.id,
      tipo: t.tipo,
      etiqueta: tx.grupo_id && t.tipo === 'venta' ? 'Venta' : tx.grupo_id && t.tipo === 'compra' ? 'Compra' : TX_LABEL[t.tipo],
      producto: h?.asset.nombre ?? 'Producto',
      cartera: h ? (ps.get(h.portfolio_id) ?? '') : '',
      importe: Number(t.importe),
      cantidad: Number(t.cantidad),
      comision: Number(t.comision),
      notas: t.notas,
    };
  });

  return (
    <div className="mx-auto flex max-w-md flex-col gap-5">
      <PageHeader back="/movimientos" title="Editar movimiento" subtitle={rows.length === 2 ? 'Traspaso o rebalanceo: las dos partes' : undefined} />
      <EditTxForm legs={legs} fecha={tx.fecha} today={hoyMadrid()} />
    </div>
  );
}
