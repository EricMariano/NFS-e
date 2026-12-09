import { Logger } from '@nestjs/common';
import { Client } from 'pg';

/**
 * LISTEN no canal do outbox numa conexão própria (fora do pool). É só otimização de latência:
 * se cair, o publicador continua no laço por intervalo; reconecta sozinho.
 */
export class OuvinteOutbox {
  private readonly log = new Logger(OuvinteOutbox.name);
  private client?: Client;
  private parado = true;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly connectionString: string,
    private readonly canal: string,
    private readonly aoNotificar: () => void,
    private readonly reconectarMs = 2000,
  ) {}

  async iniciar() {
    this.parado = false;
    await this.conectar();
  }

  private async conectar() {
    if (this.parado) return;
    const c = new Client({ connectionString: this.connectionString });
    c.on('notification', (m) => m.channel === this.canal && this.aoNotificar());
    c.on('error', (e) => {
      this.log.warn(`LISTEN caiu: ${e.message}`);
      void c.end().catch(() => undefined);
      this.agendarReconexao();
    });
    try {
      await c.connect();
      await c.query(`listen "${this.canal}"`);
      this.client = c;
      this.aoNotificar(); // cobre o que chegou enquanto estava desconectado
    } catch (e) {
      this.log.warn(`Não consegui ouvir o outbox: ${e instanceof Error ? e.message : String(e)}`);
      await c.end().catch(() => undefined);
      this.agendarReconexao();
    }
  }

  private agendarReconexao() {
    this.client = undefined;
    if (this.parado || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.conectar();
    }, this.reconectarMs);
  }

  async parar() {
    this.parado = true;
    if (this.timer) clearTimeout(this.timer);
    const c = this.client;
    this.client = undefined;
    await c?.end().catch(() => undefined);
  }
}
