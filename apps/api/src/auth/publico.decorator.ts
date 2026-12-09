import { SetMetadata } from '@nestjs/common';

export const ROTA_PUBLICA = 'rota-publica';

/** Libera a rota (ou o controller) do guard global de autenticação. */
export const Publico = () => SetMetadata(ROTA_PUBLICA, true);
