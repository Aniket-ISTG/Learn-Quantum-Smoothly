const test = require("node:test");
const assert = require("node:assert/strict");
const grok = require("../ai/grok");

const KEY = "gsk_test_secret_key_123";
const schema = {
  type: "object",
  properties: { answer: { type: "string" } },
  required: ["answer"],
  additionalProperties: false,
};
const opts = { system: "sys", user: "usr", schemaName: "demo", schema, maxTokens: 777, reasoningEffort: "medium" };

function stub(t, impl) {
  const realFetch = global.fetch;
  const realKey = process.env.GROQ_API_KEY;
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return impl(url, init);
  };
  t.after(() => {
    global.fetch = realFetch;
    if (realKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = realKey;
    console.error = realConsoleError;
  });
  const realConsoleError = console.error;
  console.error = () => {};
  return calls;
}

function reply(status, body) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) };
}

test("exports keep the three originals and add the new ones", () => {
  for (const name of ["generateGrokText", "generateGrokJson", "streamGrokText", "generateStructured", "AiUnavailableError", "AiRateLimitError", "AiSchemaError"]) {
    assert.equal(typeof grok[name], "function", name);
  }
});

test("request body carries the strict schema and both limits; result is parsed", async (t) => {
  process.env.GROQ_API_KEY = KEY;
  const calls = stub(t, () => reply(200, { choices: [{ message: { content: '{"answer":"ok"}' } }] }));
  const out = await grok.generateStructured(opts);
  assert.deepEqual(out, { answer: "ok" });
  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.response_format, { type: "json_schema", json_schema: { name: "demo", strict: true, schema } });
  assert.equal(body.max_completion_tokens, 777);
  assert.equal(body.reasoning_effort, "medium");
  assert.deepEqual(body.messages.map((m) => m.role), ["system", "user"]);
});

test("reasoningEffort defaults to low", async (t) => {
  process.env.GROQ_API_KEY = KEY;
  const calls = stub(t, () => reply(200, { choices: [{ message: { content: "{}" } }] }));
  const { reasoningEffort, ...rest } = opts;
  await grok.generateStructured(rest);
  assert.equal(JSON.parse(calls[0].init.body).reasoning_effort, "low");
});

test("400 schema mismatch throws AiSchemaError", async (t) => {
  process.env.GROQ_API_KEY = KEY;
  stub(t, () => reply(400, { error: { message: "Generated JSON does not match the expected schema" } }));
  await assert.rejects(grok.generateStructured(opts), (e) => e instanceof grok.AiSchemaError);
});

test("malformed JSON content throws AiSchemaError", async (t) => {
  process.env.GROQ_API_KEY = KEY;
  stub(t, () => reply(200, { choices: [{ message: { content: "not json" } }] }));
  await assert.rejects(grok.generateStructured(opts), (e) => e instanceof grok.AiSchemaError);
});

test("429 throws AiRateLimitError", async (t) => {
  process.env.GROQ_API_KEY = KEY;
  stub(t, () => reply(429, "slow down"));
  await assert.rejects(grok.generateStructured(opts), (e) => e instanceof grok.AiRateLimitError);
});

test("other failures throw AiUnavailableError", async (t) => {
  process.env.GROQ_API_KEY = KEY;
  stub(t, () => reply(500, "boom"));
  await assert.rejects(grok.generateStructured(opts), (e) => e instanceof grok.AiUnavailableError);
});

test("missing key throws AiUnavailableError without calling fetch", async (t) => {
  delete process.env.GROQ_API_KEY;
  const calls = stub(t, () => reply(200, {}));
  await assert.rejects(grok.generateStructured(opts), (e) => e instanceof grok.AiUnavailableError);
  assert.equal(calls.length, 0);
});

test("the API key never appears in a thrown message", async (t) => {
  process.env.GROQ_API_KEY = KEY;
  for (const status of [400, 429, 500]) {
    stub(t, () => reply(status, `echo Bearer ${KEY} Generated JSON does not match the expected schema`));
    await assert.rejects(grok.generateStructured(opts), (e) => {
      assert.ok(!String(e.message).includes(KEY), `status ${status}`);
      return true;
    });
  }
});
