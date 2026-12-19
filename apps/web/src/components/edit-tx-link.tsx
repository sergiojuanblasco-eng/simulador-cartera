import Link from 'next/link';

export function EditTxLink({ id }: { id: string }) {
  return (
    <Link href={`/movimientos/${id}`} aria-label="Editar movimiento" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20 H8 L19 9 L15 5 L4 16 Z M13 7 L17 11" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </Link>
  );
}
