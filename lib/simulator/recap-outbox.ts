/**
 * Coda degli eventi del Recap nati nel browser (manovre, PA, procedure, note).
 * Un invio fallito resta in coda e riparte al successivo, con l'orario originale.
 */
export type RecapClientEvent = {
  id: string;
  kind: "manovra" | "pressione" | "procedura" | "nota";
  ref?: string;
  title: string;
  text?: string;
};

type Queued = RecapClientEvent & { happenedAt: number };

const BATCH = 50;

export class RecapOutbox {
  private queue: Queued[] = [];
  private running: Promise<void> | null = null;

  constructor(
    private readonly send: (events: Array<RecapClientEvent & { ageMs: number }>) => Promise<boolean>,
    private readonly now: () => number = Date.now,
  ) {}

  add(event: RecapClientEvent): void {
    this.queue.push({ ...event, happenedAt: this.now() });
    void this.flush();
  }

  get pending(): number {
    return this.queue.length;
  }

  /** Svuota la coda, oppure si ferma al primo errore. Non lancia mai. */
  flush(): Promise<void> {
    this.running ??= this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0) {
      const batch = this.queue.slice(0, BATCH);
      const now = this.now();
      let saved = false;
      try {
        saved = await this.send(
          batch.map(({ happenedAt, ...event }) => ({ ...event, ageMs: Math.max(0, now - happenedAt) })),
        );
      } catch {
        saved = false;
      }
      if (!saved) return;
      const done = new Set(batch.map((event) => event.id));
      this.queue = this.queue.filter((event) => !done.has(event.id));
    }
  }
}
