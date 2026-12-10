import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { postSimulate, SimulateError, toFailure } from "../api.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const REQ = { circuit: { cols: [["H"]] } };

const GOOD = {
  qubits: 1,
  probabilities: [0.5, 0.5],
  amplitudes: [
    [0.7071, 0],
    [0.7071, 0],
  ],
  bloch: [{ x: 1, y: 0, z: 0 }],
  displays: [],
  measurements: [],
  measuredWires: [],
  measurementDistribution: {},
};

function stub(status, body) {
  globalThis.fetch = async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
}

test("200 returns the parsed response", async () => {
  stub(200, GOOD);
  assert.deepEqual(await postSimulate(REQ), GOOD);
});

test("posts JSON to the simulate URL", async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify(GOOD), { status: 200 });
  };
  await postSimulate(REQ);
  assert.match(String(seen.url), /\/api\/circuit\/simulate$/);
  assert.equal(seen.init.method, "POST");
  assert.equal(seen.init.headers["Content-Type"], "application/json");
  assert.equal(seen.init.body, JSON.stringify(REQ));
});

test("422 body becomes SimulateError kind http", async () => {
  stub(422, { error: "Unknown gate", code: "UNKNOWN_GATE", col: 2, wire: 1 });
  await assert.rejects(postSimulate(REQ), (e) => {
    assert.ok(e instanceof SimulateError);
    assert.equal(e.kind, "http");
    assert.equal(e.status, 422);
    assert.equal(e.code, "UNKNOWN_GATE");
    assert.equal(e.col, 2);
    assert.equal(e.wire, 1);
    assert.equal(e.message, "Unknown gate");
    return true;
  });
});

test("non-JSON error body is still kind http", async () => {
  stub(500, "oops");
  await assert.rejects(postSimulate(REQ), (e) => {
    assert.equal(e.kind, "http");
    assert.equal(e.status, 500);
    return true;
  });
});

test("fetch rejection becomes network", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("failed to fetch");
  };
  await assert.rejects(postSimulate(REQ), (e) => {
    assert.ok(e instanceof SimulateError);
    assert.equal(e.kind, "network");
    return true;
  });
});

test("wrong shape becomes invalid-response", async () => {
  stub(200, { qubits: 1 });
  await assert.rejects(postSimulate(REQ), (e) => {
    assert.equal(e.kind, "invalid-response");
    return true;
  });
});

test("aborted signal rejects with AbortError", async () => {
  globalThis.fetch = async (_url, init) => {
    if (init.signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return new Response(JSON.stringify(GOOD), { status: 200 });
  };
  const ctl = new AbortController();
  ctl.abort();
  await assert.rejects(postSimulate(REQ, ctl.signal), (e) => {
    assert.equal(e.name, "AbortError");
    assert.ok(!(e instanceof SimulateError));
    return true;
  });
});

test("toFailure maps SimulateError and unknowns", () => {
  const e = new SimulateError({ kind: "http", message: "m", status: 422, code: "X" });
  assert.deepEqual(toFailure(e), {
    kind: "http",
    message: "m",
    status: 422,
    code: "X",
    col: undefined,
    wire: undefined,
  });
  assert.equal(toFailure(new Error("boom")).kind, "network");
});
