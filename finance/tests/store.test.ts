import { describe, expect, it } from "vitest";
import { Store } from "../src/lib/store";
import type { DocBody, DocStore, Docs } from "../src/lib/platform";
import type { Txn } from "../src/lib/types";

/** A db whose writes land only when we say so, and whose snapshots we push by hand. */
function fakeDb() {
  let emit: (d: Docs, fresh: boolean) => void = () => {};
  const server: Docs = {};
  const queue: (() => void)[] = [];
  const db: DocStore = {
    kind: "claude",
    listen(cb) {
      emit = cb;
      setTimeout(() => cb({ ...server }, true), 0);
      return () => {};
    },
    write(id: string, data: DocBody) {
      return new Promise<void>((res) => queue.push(() => ((server[id] = data), res())));
    },
    async remove(id: string) {
      delete server[id];
    },
  };
  return { db, server, flush: () => queue.splice(0).forEach((f) => f()), push: () => emit({ ...server }, true) };
}

const t = (id: string, amount: number): Txn => ({ id, date: "2026-12-05", amount, kind: "expense", merchant: "x", category: "other", source: "manual", createdAt: 1 });

describe("store", () => {
  it("keeps a pending write when an older snapshot arrives", async () => {
    const f = fakeDb();
    const s = new Store();
    await s.start(f.db);
    await new Promise((r) => setTimeout(r, 5));
    const p = s.upsertTxns([t("a", 10)]);
    // the server has not stored it yet; a snapshot without it arrives
    f.push();
    expect(s.get().data.months["2026-12"]?.txns.map((x) => x.id)).toEqual(["a"]);
    // a second edit built on top must still contain the first
    const p2 = s.upsertTxns([t("b", 20)]);
    f.flush();
    await p;
    f.flush();
    await p2;
    f.push();
    expect(s.get().data.months["2026-12"].txns.map((x) => x.id).sort()).toEqual(["a", "b"]);
    expect((f.server["m-2026-12"] as unknown as { txns: Txn[] }).txns).toHaveLength(2);
  });

  it("moves a transaction between months when its date changes, and undoes it", async () => {
    const f = fakeDb();
    const s = new Store();
    await s.start(f.db);
    await new Promise((r) => setTimeout(r, 5));
    const w = s.upsertTxns([t("a", 10)]);
    f.flush();
    await w;
    const w2 = s.upsertTxns([{ ...t("a", 10), date: "2026-11-30" }], "תיקון תאריך");
    f.flush();
    await w2;
    expect(s.get().data.months["2026-12"].txns).toHaveLength(0);
    expect(s.get().data.months["2026-11"].txns).toHaveLength(1);
    const u = s.undo();
    await new Promise((r) => setTimeout(r, 0));
    f.flush();
    await u;
    expect(s.get().data.months["2026-12"].txns).toHaveLength(1);
    expect(s.get().data.months["2026-11"]).toBeUndefined();
  });
});
