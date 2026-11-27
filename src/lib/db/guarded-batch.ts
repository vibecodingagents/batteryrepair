/**
 * Guarded atomic D1 batch (doc 28).
 *
 * D1 `batch()` runs statements in one transaction and rolls back if any
 * statement errors, but an UPDATE that matches zero rows is NOT an error.
 * `guard()` inserts `changes()` of the immediately preceding statement into
 * `mutation_guards`, whose CHECK (ok = 1) makes the batch fail — and therefore
 * roll back completely — when the guarded write did not affect exactly one row.
 */
export class GuardFailedError extends Error {
  constructor(readonly guardLabel: string | undefined) {
    super("A guarded precondition failed; the batch was rolled back");
    this.name = "GuardFailedError";
  }
}

interface Step {
  stmt: D1PreparedStatement;
  label?: string;
}

export class GuardedBatch {
  private readonly steps: Step[] = [];
  private readonly mutationId = crypto.randomUUID();
  private guardCount = 0;
  private readonly labels = new Map<string, string>();

  constructor(private readonly db: D1Database) {}

  /** Add a statement whose effect is not asserted. */
  add(stmt: D1PreparedStatement): this {
    this.steps.push({ stmt });
    return this;
  }

  /** Add a single-row write that MUST affect exactly one row. */
  guarded(stmt: D1PreparedStatement, label?: string): this {
    this.steps.push({ stmt });
    const guardId = `${this.mutationId}:${this.guardCount++}`;
    if (label) this.labels.set(guardId, label);
    this.steps.push({
      stmt: this.db
        .prepare("INSERT INTO mutation_guards (mutation_id, ok) VALUES (?, changes())")
        .bind(guardId),
      ...(label ? { label } : {}),
    });
    return this;
  }

  async run(): Promise<D1Result[]> {
    const cleanup = this.db
      .prepare("DELETE FROM mutation_guards WHERE mutation_id LIKE ?")
      .bind(`${this.mutationId}:%`);
    const statements = [...this.steps.map((s) => s.stmt), cleanup];
    try {
      const results = await this.db.batch(statements);
      return results.slice(0, -1);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/mutation_guards_ok_ck|CHECK constraint failed/i.test(message)) {
        throw new GuardFailedError(undefined);
      }
      throw err;
    }
  }
}
