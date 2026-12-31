import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  money,
  exactMoney,
  priceDecimals,
  buildRequest,
  request,
  nextCursor,
  comparisonRows,
  pricingRows,
  certifiedCost,
  endpoint,
  compact,
  pricingSummary,
  providerCount,
  logScalePos,
  priceRatio,
  bestOfferIndexes,
  CHANNEL_COLORS,
} from "../core.mjs";
const ops = JSON.parse(
  await readFile(new URL("../operations.json", import.meta.url)),
);
const op = (p, m = "GET") => ops.find((o) => o.path === p && o.method === m);
test("Manifesto: 20 rotas, 21 operações e parâmetros obrigatórios conhecidos", () => {
  assert.equal(new Set(ops.map((o) => o.path)).size, 20);
  assert.equal(ops.length, 21);
  for (const o of ops) {
    const raw = {
      id: "modelo-a",
      slug: "benchmark-a",
      q: "texto",
      ids: "a,b",
      models: "a,b",
      with: "b",
      gpu_memory_mb: 8192,
    };
    const req = buildRequest(o, raw);
    assert.equal(req.url.origin, "https://ai.cloudprice.net");
    assert.ok(!req.url.href.includes("{"));
    assert.ok(["GET", "POST"].includes(req.method));
  }
});
test("Nulo e zero; não presume unidade nem moeda", () => {
  assert.equal(money(0, "BRL"), "BRL 0");
  assert.equal(money(null, "USD"), "Não informado");
  assert.equal(money(3, null), "Não informado");
  assert.equal(money("0", "USD"), "Não informado");
});
test("Categorias de arredondamento de preço por magnitude", () => {
  // Resíduo de conversão some nas faixas caras.
  assert.equal(money(19.99998, "USD"), "USD 20");
  assert.equal(money(1.99997, "USD"), "USD 2");
  assert.equal(money(50.00002, "USD"), "USD 50");
  assert.equal(money(168, "USD"), "USD 168");
  assert.equal(money(12.345, "USD"), "USD 12,35");
  assert.equal(money(4.375, "USD"), "USD 4,375");
  // Preços pequenos mantêm precisão, sem zerar nem distorcer.
  assert.equal(money(0.695, "USD"), "USD 0,695");
  assert.equal(money(0.042, "USD"), "USD 0,042");
  assert.equal(money(0.0375, "USD"), "USD 0,0375");
  assert.equal(money(0.0017, "USD"), "USD 0,0017");
  assert.equal(money(0.000011, "USD"), "USD 0,000011");
  assert.equal(money(0.5, "USD"), "USD 0,5");
  // Valor exato continua disponível para o título.
  assert.equal(exactMoney(19.99998, "USD"), "USD 19,99998");
  assert.equal(priceDecimals(200), 0);
  assert.equal(priceDecimals(20), 2);
  assert.equal(priceDecimals(2), 3);
  assert.equal(priceDecimals(0.2), 3);
  assert.equal(priceDecimals(0.02), 4);
  assert.equal(priceDecimals(0.002), 5);
});
test("Seletores, limites e parâmetros independentes", () => {
  const u = buildRequest(op("/models"), {
    currency: "brl",
    creator: "x,y",
    provider: "a,b",
    has_pricing: "false",
    q: "a?b&c",
    page_size: 24,
    next_token: "ab/c+=",
  }).url;
  assert.equal(u.searchParams.get("currency"), "BRL");
  assert.equal(u.searchParams.get("creator"), "x,y");
  assert.equal(u.searchParams.get("provider"), "a,b");
  assert.equal(u.searchParams.get("has_pricing"), "false");
  assert.equal(u.searchParams.get("next_token"), "ab/c+=");
  assert.equal(u.searchParams.get("q"), "a?b&c");
  assert.throws(() => buildRequest(op("/models"), { page_size: 1001 }));
  assert.throws(() => buildRequest(op("/models"), { currency: "X" }));
  assert.throws(() => buildRequest(op("/models/bulk"), { ids: "a,b,c,d,e,f" }));
  assert.throws(() => buildRequest(op("/models/{id}/compare"), { id: "a" }));
  assert.throws(() => buildRequest(op("/models/resolve"), { ids: "a,,b" }));
  assert.throws(() => buildRequest(op("/instances/gpu-fit"), {}));
  assert.throws(() =>
    buildRequest(op("/models/{id}/instances"), { id: "a", quant: "invalid" }),
  );
});
test("Normaliza e limita POST; a operação só estima custo", () => {
  const c = buildRequest(op("/calculate", "POST"), {
    models: "a,b",
    input_tokens: 1000,
    output_tokens: 0,
    calls: 2,
  });
  assert.equal(c.method, "POST");
  assert.deepEqual(c.body, {
    models: ["a", "b"],
    input_tokens: 1000,
    output_tokens: 0,
    calls: 2,
  });
  assert.equal(c.url.search, "");
  assert.throws(() =>
    buildRequest(op("/calculate", "POST"), { models: "a,b,c,d,e,f" }),
  );
});
test("Paginação usa apenas cursor retornado", () => {
  assert.equal(
    nextCursor({ pagination: { has_next: true, next_token: "opaque" } }),
    "opaque",
  );
  assert.equal(
    nextCursor({ pagination: { has_next: false, next_token: "old" } }),
    null,
  );
  assert.equal(nextCursor({}), null);
});
test("Mantém separação por provedor, região, dimensão e unidade", () => {
  const a = {
    provider_model_id: "v",
    dimension: "output",
    price: 0,
    unit: "tokens / 1M",
    above_tokens: 0,
    source_id: "origem",
  };
  const d = {
    currency: "USD",
    models: [
      {
        model_id: "m",
        prices_by_provider: [
          { provider_name: "A", region: "br", prices: [a] },
          {
            provider_name: "B",
            region: "eu",
            prices: [{ ...a, price: null, unit: "por chamada" }],
          },
        ],
      },
    ],
  };
  const out = comparisonRows(d);
  assert.equal(out.length, 2);
  assert.equal(out[0].preço, "USD 0");
  assert.equal(out[1].preço, "Não informado");
  assert.notEqual(out[0].unidade, out[1].unidade);
  assert.notEqual(out[0].região, out[1].região);
  assert.equal(out[0].fonte, "origem");
  const v = pricingRows({
    currency: "BRL",
    providers: [
      {
        provider_id: "P",
        tiers: [
          { tier: "batch", regions: [{ region: "global", prices: [a] }] },
        ],
      },
    ],
  });
  assert.equal(v[0].tarifa, "batch");
  assert.equal(v[0].preço, "BRL 0");
});
test("Estimativa da fonte: 1M × 2 + 0,25M × 8 = 4, sem imputar a dimensão ausente", () => {
  const usage = { input: 1000000, output: 250000 },
    result = {
      total_cost: 4,
      breakdown: [
        { dimension: "input", unit_price: 2, cost: 2 },
        { dimension: "output", unit_price: 8, cost: 2 },
      ],
    };
  assert.equal(certifiedCost(result, usage, "USD"), "USD 4");
  assert.match(
    certifiedCost(
      { ...result, breakdown: [result.breakdown[0]] },
      usage,
      "USD",
    ),
    /Indeterminado/,
  );
  assert.equal(certifiedCost(null, usage, "USD"), "Indeterminado");
  assert.equal(
    certifiedCost(
      {
        total_cost: 0,
        breakdown: [{ dimension: "input", cost: 0, unit_price: 0 }],
      },
      { input: 100 },
      "USD",
    ),
    "USD 0",
  );
});
test("Protege caminhos; caracteres reservados não alteram a rota", () => {
  const path = buildRequest(op("/models/{id}"), { id: "x/y?z" }).url.pathname;
  assert.ok(path.endsWith("x%2Fy%3Fz"));
  assert.throws(() => endpoint("//outro"));
  assert.throws(() => buildRequest(op("/models/{id}"), { id: ".." }));
  assert.throws(() => endpoint("/../externo"));
});
test("Respostas HTTP e falhas de conexão ou de contrato distinguíveis", async () => {
  for (const status of [400, 401, 403, 404, 429, 503])
    await assert.rejects(
      request(
        { url: "https://example.invalid" },
        {
          fetcher: async () =>
            new Response("{}", { status, headers: { "Retry-After": "60" } }),
        },
      ),
      new RegExp("HTTP " + status),
    );
  await assert.rejects(
    request(
      { url: "https://example.invalid" },
      {
        fetcher: async () => {
          throw Error("offline");
        },
      },
    ),
    /conexão/,
  );
  await assert.rejects(
    request(
      { url: "https://example.invalid" },
      { fetcher: async () => new Response("<html>") },
    ),
    /JSON/,
  );
  await assert.rejects(
    request(
      { url: "https://example.invalid" },
      { fetcher: async () => new Response("{}") },
    ),
    /Formato/,
  );
});
test("Leitura sem credenciais: cabeçalhos e corpo apenas para POST", async () => {
  const req = buildRequest(op("/calculate", "POST"), { models: "a" });
  const out = await request(req, {
    fetcher: async (url, options) => {
      assert.equal(options.credentials, "omit");
      assert.equal(options.method, "POST");
      assert.deepEqual(JSON.parse(options.body), { models: ["a"] });
      return new Response('{"data":{}}');
    },
  });
  assert.equal(out.method, "POST");
  assert.ok(out.at);
});

test("Resumo de preços da API atual e formato compacto", () => {
  const model = {
    provider_count: 9,
    pricing: {
      currency: "USD",
      summary: { currency: "USD", min_input_per_1m: 4, min_output_per_1m: 20, provider_count: 9 },
    },
  };
  assert.equal(pricingSummary(model).min_input_per_1m, 4);
  assert.equal(providerCount(model), 9);
  assert.equal(pricingSummary({ pricing: { min_input_per_1m: 1 } }).min_input_per_1m, 1);
  assert.match(compact(1000000), /mi/);
  assert.equal(compact(null), "Não informado");
});

test("Menor oferta usa preço bruto, não texto arredondado", () => {
  // Regressão: USD 100,10 e USD 100,40 exibem ambos USD 100, mas só o
  // menor bruto pode ser destacado nas mesmas condições.
  const offer = (price) => ({
    provider_name: "X",
    region: "br",
    prices: [
      {
        provider_model_id: "v",
        dimension: "input",
        price,
        unit: "tokens / 1M",
        above_tokens: 0,
        pricing_mode: null,
      },
    ],
  });
  const rows = comparisonRows({
    currency: "USD",
    models: [
      { model_id: "a", display_name: "A", prices_by_provider: [offer(100.1)] },
      { model_id: "b", display_name: "B", prices_by_provider: [offer(100.4)] },
    ],
  });
  assert.equal(rows[0].preço, "USD 100");
  assert.equal(rows[1].preço, "USD 100");
  assert.equal(rows[0]._preco_bruto, 100.1);
  assert.equal(rows[1]._preco_bruto, 100.4);
  assert.equal(rows[0]._preco_exato, "USD 100,1");
  assert.deepEqual([...bestOfferIndexes(rows)], [0]);
  // Condições diferentes não destacam nada.
  const other = comparisonRows({
    currency: "USD",
    models: [
      { model_id: "a", prices_by_provider: [offer(100.1)] },
      {
        model_id: "b",
        prices_by_provider: [{ ...offer(90), region: "eu" }],
      },
    ],
  });
  assert.equal(bestOfferIndexes(other).size, 0);
});

test("Régua logarítmica fixa e razão de preço", () => {
  assert.equal(logScalePos(0.01), 0);
  assert.equal(logScalePos(100), 1);
  assert.equal(logScalePos(1), 0.5);
  assert.equal(logScalePos(0.000011), 0);
  assert.equal(logScalePos(200), 1);
  assert.equal(logScalePos(null), null);
  assert.equal(logScalePos(0), null);
  assert.ok(logScalePos(0.7) > 0.44 && logScalePos(0.7) < 0.47);
  assert.equal(priceRatio(2, 10), 5);
  assert.equal(priceRatio(null, 10), null);
  assert.equal(priceRatio(0, 10), null);
  assert.equal(CHANNEL_COLORS.length, 5);
});
