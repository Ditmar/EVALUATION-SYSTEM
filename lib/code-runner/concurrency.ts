/**
 * In-memory concurrency gate for Piston calls — same single-container
 * assumption as `RateLimiter`. Piston has its own job queue, but this keeps
 * one busy classroom from piling up requests that would only time out on our
 * side anyway.
 *
 * Kept on `globalThis` because two module graphs share one process: the
 * Next.js bundles (exam/lab `/run` routes) and the Socket.IO server started
 * by `server.ts` (live challenges). Both must count against the same limit.
 */
export class Semaphore {
  private active = 0;
  private queue: Array<() => void> = [];
  constructor(private readonly max: number) {}

  async acquire(timeoutMs: number): Promise<boolean> {
    if (this.active < this.max) {
      this.active++;
      return true;
    }
    return new Promise<boolean>((resolve) => {
      const grant = () => {
        clearTimeout(timer);
        this.active++;
        resolve(true);
      };
      const timer = setTimeout(() => {
        this.queue = this.queue.filter((g) => g !== grant);
        resolve(false);
      }, timeoutMs);
      this.queue.push(grant);
    });
  }

  release(): void {
    this.active--;
    const next = this.queue.shift();
    if (next) next();
  }
}

function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

const globalForRunner = globalThis as unknown as { __codeRunSemaphore?: Semaphore };

export function codeRunSemaphore(): Semaphore {
  globalForRunner.__codeRunSemaphore ??= new Semaphore(intEnv("CODE_RUN_MAX_CONCURRENCY", 4));
  return globalForRunner.__codeRunSemaphore;
}
