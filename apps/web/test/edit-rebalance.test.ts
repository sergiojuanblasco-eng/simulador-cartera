/**
 * Integración (solo si LIVE_DB=1): rebalanceo flexible entre carteras y edición de movimientos,
 * con las acciones reales contra una base de datos local (PostgREST + Postgres con el esquema real).
 */
import { createHmac, randomUUID } from 'node:crypto';
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));

const run = process.env.LIVE_DB === '1';
const SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';
const USER = randomUUID();
const sql = (q: string) => execSync(`psql -h /var/tmp -p 5499 -U postgres sb -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();

function jwt(sub: string): string {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b({ alg: 'HS256', typ: 'JWT' });
  const body = b({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${head}.${body}.${createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')}`;
}

vi.mock('@/lib/auth', () => ({
  requireUser: async () => ({
    user: { id: USER, email: 'x@test.es', user_metadata: {} },
    supabase: createClient('http://localhost:54321', 'anon', { global: { headers: { Authorization: `Bearer ${jwt(USER)}` } }, auth: { persistSession: false } }),
  }),
}));

describe.skipIf(!run)('rebalanceo flexible y edición de movimientos', () => {
  let ids: Record<string, string>;
  let actions: typeof import('@/app/(app)/actions');

  const txs = (holding: string) => sql(`select string_agg(tipo||':'||cantidad||':'||coalesce(precio::text,'-')||':'||importe||':'||comision, ' | ' order by created_at, tipo) from transactions where holding_id='${holding}'`);

  beforeAll(async () => {
    actions = await import('@/app/(app)/actions');
    // Base de pruebas local: se parte siempre de cero
    sql('truncate transactions, holdings, portfolios, accounts, asset_prices, assets cascade');
    const A = randomUUID(), B = randomUUID(), PM = randomUUID(), PL = randomUUID(), AC = randomUUID(), HA = randomUUID(), HB = randomUUID();
    sql(`insert into auth.users (id, email) values ('${USER}', 'x@test.es') on conflict do nothing`);
    sql(`insert into public.profiles (id) values ('${USER}') on conflict do nothing`);
    sql(`insert into assets (id, nombre, tipo, proveedor) values ('${A}', 'Fondo A', 'fondo', 'manual'), ('${B}', 'Fondo B', 'fondo', 'manual')`);
    sql(`insert into asset_prices (asset_id, fecha, precio) values ('${A}', '2026-01-10', 10), ('${A}', '2026-06-01', 10), ('${B}', '2026-06-01', 30)`);
    sql(`insert into portfolios (id, user_id, nombre, objetivo) values ('${PM}', '${USER}', 'Medio plazo', 'medio_plazo'), ('${PL}', '${USER}', 'Largo plazo', 'largo_plazo')`);
    sql(`insert into accounts (id, user_id, nombre) values ('${AC}', '${USER}', 'Broker')`);
    sql(`insert into holdings (id, user_id, portfolio_id, account_id, asset_id) values ('${HA}', '${USER}', '${PM}', '${AC}', '${A}'), ('${HB}', '${USER}', '${PL}', '${AC}', '${B}')`);
    sql(`insert into transactions (user_id, holding_id, tipo, fecha, cantidad, precio, importe) values ('${USER}', '${HA}', 'compra', '2026-01-10', 100, 10, 1000)`);
    ids = { A, B, PM, PL, AC, HA, HB };
  });

  it('permite sacar más importe del que valía el producto si lo indicas con participaciones y precio', async () => {
    // Al precio de mercado (10) valía 1.000 €; se vendió a 12 y se compró B a 30: ambas cifras las pones tú
    const r = await actions.rebalance({
      fromHoldingId: ids.HA!, toHoldingId: ids.HB!, fecha: '2026-06-01', modo: 'venta',
      salida: { cantidad: 60, precio: 12, comision: 1.5 },
      entrada: { cantidad: 23.5, precio: 30.6 },
    });
    expect(r).toEqual({ ok: true });
    expect(txs(ids.HA!)).toContain('venta:60.0000000000:12.00000000:720.00:1.50');
    expect(txs(ids.HB!)).toContain('compra:23.5000000000:30.60000000:719.10:0.00');
  });

  it('rechaza sacar más participaciones de las que tienes (y lo dice con claridad)', async () => {
    const r = await actions.rebalance({
      fromHoldingId: ids.HA!, toHoldingId: ids.HB!, fecha: '2026-06-01', modo: 'venta',
      salida: { cantidad: 50, precio: 12 }, entrada: { importe: 600 },
    });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/solo tienes 40/);
  });

  it('traspaso a otra cartera: el importe entra igual y las participaciones las indicas tú', async () => {
    const r = await actions.rebalance({
      fromHoldingId: ids.HA!, toHoldingId: ids.HB!, fecha: '2026-06-01', modo: 'traspaso',
      salida: { cantidad: 10, precio: 11 }, entrada: { cantidad: 3.5 },
    });
    expect(r).toEqual({ ok: true });
    expect(sql(`select string_agg(tipo||':'||importe||':'||cantidad, ' | ' order by tipo) from transactions where tipo::text like 'traspaso%'`))
      .toBe('traspaso_salida:110.00:10.0000000000 | traspaso_entrada:110.00:3.5000000000');
  });

  it('destino nuevo en otra cartera: crea el producto en esa cartera', async () => {
    const C = randomUUID();
    sql(`insert into assets (id, nombre, tipo, proveedor) values ('${C}', 'Fondo C', 'fondo', 'manual')`);
    sql(`insert into asset_prices (asset_id, fecha, precio) values ('${C}', '2026-06-01', 5)`);
    const r = await actions.rebalance({
      fromHoldingId: ids.HA!, toAsset: { kind: 'local', id: C, nombre: 'Fondo C' }, toPortfolioId: ids.PL!, fecha: '2026-06-01', modo: 'venta',
      salida: { importe: 100 }, entrada: { importe: 100 },
    });
    expect(r).toEqual({ ok: true });
    expect(sql(`select p.nombre from holdings h join portfolios p on p.id=h.portfolio_id where h.asset_id='${C}'`)).toBe('Largo plazo');
  });

  it('edita una aportación (fecha, importe, participaciones) y una retirada', async () => {
    const id = sql(`select id from transactions where holding_id='${ids.HA}' and tipo='compra'`);
    const r = await actions.updateTransaction({ fecha: '2026-01-05', legs: [{ id, importe: 1100, cantidad: 110, comision: 2 }] });
    expect(r).toEqual({ ok: true });
    expect(sql(`select fecha||' '||cantidad||' '||precio||' '||importe||' '||comision from transactions where id='${id}'`))
      .toBe('2026-01-05 110.0000000000 10.00000000 1100.00 2.00');
  });

  it('edita las dos partes de un traspaso: el importe que entra es el que sale', async () => {
    const sal = sql(`select id from transactions where tipo='traspaso_salida'`);
    const ent = sql(`select id from transactions where tipo='traspaso_entrada'`);
    const r = await actions.updateTransaction({ fecha: '2026-06-01', legs: [{ id: ent, cantidad: 3.6 }, { id: sal, cantidad: 10, precio: 12 }] });
    expect(r).toEqual({ ok: true });
    expect(sql(`select string_agg(tipo||':'||importe||':'||cantidad, ' | ' order by tipo) from transactions where tipo::text like 'traspaso%'`))
      .toBe('traspaso_salida:120.00:10.0000000000 | traspaso_entrada:120.00:3.6000000000');
  });

  it('no deja editar un traspaso con una sola de sus partes', async () => {
    const sal = sql(`select id from transactions where tipo='traspaso_salida'`);
    const r = await actions.updateTransaction({ fecha: '2026-06-01', legs: [{ id: sal, importe: 50, cantidad: 4 }] });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/pareja/);
  });

  it('no deja una posición en negativo al editar', async () => {
    // La aportación de 110 participaciones sostiene las ventas y traspasos posteriores: no se puede bajar a 5
    const compra = sql(`select id from transactions where holding_id='${ids.HA}' and tipo='compra'`);
    const r = await actions.updateTransaction({ fecha: '2026-01-05', legs: [{ id: compra, cantidad: 5, precio: 10 }] });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/más participaciones de las que tenías/);
    expect(sql(`select cantidad from transactions where id='${compra}'`)).toBe('110.0000000000');
  });

  it('si falla la segunda parte no se queda a medias: los dos cambios o ninguno', async () => {
    const sal = sql(`select id from transactions where tipo='traspaso_salida'`);
    const ent = sql(`select id from transactions where tipo='traspaso_entrada'`);
    const r = await actions.updateTransaction({ fecha: '2026-06-01', legs: [{ id: ent, cantidad: 3.6 }, { id: sal, cantidad: 9999, precio: 12 }] });
    expect(r.ok).toBe(false);
    expect(sql(`select string_agg(tipo||':'||importe||':'||cantidad, ' | ' order by tipo) from transactions where tipo::text like 'traspaso%'`))
      .toBe('traspaso_salida:120.00:10.0000000000 | traspaso_entrada:120.00:3.6000000000');
  });
});
