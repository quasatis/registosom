import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canonicalImportHash } from "../../services/domain/src/idempotency.ts";

describe("idempotência da importação", () => {
  it("gera o mesmo hash quando a ordem dos itens muda", () => {
    const left = canonicalImportHash(
      { items: [{ itemKey: "b", filename: "b.wav" }, { itemKey: "a", filename: "a.wav" }] },
      [
        { itemKey: "b", sha256: "bbb" },
        { itemKey: "a", sha256: "aaa" },
      ],
    );
    const right = canonicalImportHash(
      { items: [{ itemKey: "a", filename: "a.wav" }, { itemKey: "b", filename: "b.wav" }] },
      [
        { itemKey: "a", sha256: "aaa" },
        { itemKey: "b", sha256: "bbb" },
      ],
    );
    assert.equal(left, right);
  });

  it("muda o hash quando o conteúdo muda", () => {
    const base = [{ itemKey: "a", sha256: "aaa" }];
    const first = canonicalImportHash({ items: [{ itemKey: "a", filename: "a.wav" }] }, base);
    const second = canonicalImportHash({ items: [{ itemKey: "a", filename: "a.wav" }] }, [{ itemKey: "a", sha256: "ccc" }]);
    assert.notEqual(first, second);
  });
});
