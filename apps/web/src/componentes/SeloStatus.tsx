import { STATUS_NOTA, type StatusNota } from '../util/statusNota';

export function SeloStatus({ status }: { status: StatusNota }) {
  const s = STATUS_NOTA.find((x) => x.v === status);
  return <span className={`selo ${s?.selo ?? 'neutro'}`}>{s?.rotulo ?? status}</span>;
}
