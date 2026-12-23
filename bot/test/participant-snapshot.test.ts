import assert from "node:assert/strict";
import { test } from "node:test";
import { participantSnapshot } from "../../src/lib/participant-snapshot.ts";

test("Preview aceita perfis mascarados sem transferir identidade, telefone ou conversas", () => {
  const person = { name: "Teste", suffix: "0123", status: "Só prévias" };
  assert.deepEqual(participantSnapshot.parse([person]), [person]);
  for (const field of [{ id: "actor" }, { phone: "+5582999990123" }, { content: "privado" },
    { suffix: "999990123" }, { name: "(82) 99999-0123" }, { status: "admin" }]) {
    assert.equal(participantSnapshot.safeParse([{ ...person, ...field }]).success, false);
  }
});
