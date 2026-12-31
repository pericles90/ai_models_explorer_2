export const BASE = "https://ai.cloudprice.net/api/v1";
export const arr = (v) => (Array.isArray(v) ? v : []);
export const number = (v) => typeof v === "number" && Number.isFinite(v);
export const nfmt = (v) =>
  number(v)
    ? v.toLocaleString("pt-BR", { maximumFractionDigits: 12 })
    : "Não informado";
// Categorias de arredondamento por magnitude, definidas a partir da
// distribuição real dos preços do catálogo: a maioria fica abaixo de 1 e
// poucos valores carregam resíduo de conversão, como 19,99998. Casas
// decimais fixas distorceriam os preços pequenos, então a precisão exibida
// acompanha a faixa do valor. Ordenação, comparação e cálculo seguem com
// o valor exato da fonte.
export const priceDecimals = (v) => {
  const a = Math.abs(v);
  if (!a) return 0;
  if (a >= 100) return 0;
  if (a >= 10) return 2;
  if (a >= 0.1) return 3;
  if (a >= 0.01) return 4;
  if (a >= 0.001) return 5;
  return Math.max(6, 3 - Math.floor(Math.log10(a)));
};
export const pricefmt = (v) =>
  number(v)
    ? v.toLocaleString("pt-BR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: priceDecimals(v),
      })
    : "Não informado";
export const money = (v, unit) =>
  number(v) && typeof unit === "string" && unit.trim()
    ? unit + " " + pricefmt(v)
    : "Não informado";
export const exactMoney = (v, unit) =>
  number(v) && typeof unit === "string" && unit.trim()
    ? unit + " " + nfmt(v)
    : "Não informado";
export const compact = (v) =>
  number(v)
    ? new Intl.NumberFormat("pt-BR", {
        notation: "compact",
        maximumFractionDigits: v >= 1000000 ? 2 : 1,
      }).format(v)
    : "Não informado";
export const pricingSummary = (m) => m?.pricing?.summary || m?.pricing || {};
export const providerCount = (m) =>
  number(m?.provider_count)
    ? m.provider_count
    : number(pricingSummary(m).provider_count)
      ? pricingSummary(m).provider_count
      : null;
export const modelName = (m) =>
  m?.display_name || m?.name || m?.id || "Modelo sem nome";
// Cores de canal dos cinco selecionados, fixas por posição na bancada.
// A cor acompanha o modelo em card, pino da régua, dock, matriz e ofertas,
// sempre com o nome junto, nunca como único sinal.
export const CHANNEL_COLORS = ["#ff7a59", "#2ec4b6", "#e9c46a", "#6cb2f5", "#b79cff"];
// Régua logarítmica fixa de preço, assinatura Atlas. O domínio é sempre o
// mesmo, de 0,01 a 100 por 1M de tokens, para a posição ter significado
// estável entre catálogo, card, dock e ficha. Valores fora do domínio são
// presos às bordas e o número exato continua escrito ao lado.
export const RULER_MIN = 0.01;
export const RULER_MAX = 100;
export const RULER_MEDIAN = 0.7;
export function logScalePos(v) {
  if (!number(v) || v <= 0) return null;
  const lo = Math.log10(RULER_MIN);
  const hi = Math.log10(RULER_MAX);
  const pos = (Math.log10(v) - lo) / (hi - lo);
  return Math.min(1, Math.max(0, pos));
}
export function priceRatio(input, output) {
  if (!number(input) || !number(output) || input <= 0 || output < 0) return null;
  return output / input;
}
export const itemId = (v) => (typeof v === "string" ? v.trim() : "");
export function endpoint(path, params = {}) {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[?#\\]|(?:^|\/)\.\.(?:\/|$)/.test(path)
  )
    throw Error("Rota inválida");
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params))
    if (v !== "" && v !== null && v !== undefined) u.searchParams.set(k, v);
  return u;
}
export function buildRequest(op, raw = {}) {
  let path = op.path,
    q = {},
    body = {};
  for (const p of op.params) {
    let v = String(raw[p.k] ?? "").trim();
    if (v === "") {
      if (p.req) throw Error("Campo obrigatório: " + p.k);
      continue;
    }
    if (p.k === "currency") {
      v = v.toUpperCase();
      if (!/^[A-Z]{3}$/.test(v))
        throw Error("Informe uma moeda com três letras (ex.: USD).");
    }
    if (p.type === "integer" || p.type === "number") {
      const nv = Number(v);
      if (
        !Number.isFinite(nv) ||
        (p.type === "integer" && !Number.isSafeInteger(nv)) ||
        (p.minimum != null && nv < p.minimum) ||
        (p.maximum != null && nv > p.maximum)
      )
        throw Error("Valor fora da faixa: " + p.k);
      v = nv;
    }
    if (p.type === "boolean") {
      if (v !== "true" && v !== "false") throw Error("Booleano inválido.");
      v = v === "true";
    }
    if (p.enum && !p.enum.includes(v)) throw Error("Opção inválida: " + p.k);
    if (
      (p.maxLength && String(v).length > p.maxLength) ||
      (p.minLength && String(v).length < p.minLength)
    )
      throw Error("Tamanho inválido: " + p.k);
    if (["models", "ids", "with"].includes(p.k)) {
      const ids = v.split(",").map((x) => x.trim());
      const max = p.k === "with" ? 4 : op.path === "/models/resolve" ? 50 : 5;
      if (
        ids.some((x) => !x) ||
        new Set(ids).size !== ids.length ||
        ids.length > max
      )
        throw Error(
          "Informe de 1 a " + max + " IDs distintos separados por vírgulas.",
        );
      v = op.method === "POST" ? ids : ids.join(",");
    }
    if (p.loc === "path") {
      if (v === "." || v === "..") throw Error("Identificador inválido.");
      path = path.replace("{" + p.k + "}", encodeURIComponent(v));
    } else if (op.method === "POST") body[p.k] = v;
    else q[p.k] = v;
  }
  if (op.path === "/instances/gpu-fit" && !q.instance && !q.gpu_memory_mb)
    throw Error("Informe uma instância ou a memória da GPU em MB.");
  if (
    q.min_context !== undefined &&
    q.max_context !== undefined &&
    q.min_context > q.max_context
  )
    throw Error("O contexto máximo deve ser maior que o mínimo.");
  return {
    url: endpoint(path, q),
    method: op.method,
    body: op.method === "POST" ? body : null,
  };
}
export async function request(req, { signal, fetcher = fetch } = {}) {
  const options = {
    method: req.method || "GET",
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { Accept: "application/json" },
  };
  if (req.body) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(req.body);
  }
  let r;
  try {
    r = await fetcher(req.url, options);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw Error(
      "Falha de conexão com a CloudPrice. Verifique a rede e tente novamente.",
    );
  }
  if (!r.ok) {
    const msgs = {
      401: "A fonte exige autenticação para esta consulta.",
      403: "Acesso restrito pela CloudPrice; nenhum plano foi contratado.",
      404: "Recurso não encontrado.",
      429: "Limite de consultas atingido. Aguarde antes de tentar novamente.",
    };
    let m = msgs[r.status] || "A fonte recusou a consulta.";
    const retry = r.headers?.get("Retry-After");
    if (retry && r.status === 429) m += " Retry-After: " + retry;
    throw Error("HTTP " + r.status + " · " + m);
  }
  let data;
  try {
    data = await r.json();
  } catch {
    throw Error("Resposta inválida: a fonte não retornou JSON.");
  }
  if (!data || typeof data !== "object" || !Object.hasOwn(data, "data"))
    throw Error("Formato inesperado na resposta da fonte.");
  return {
    data,
    url: String(req.url),
    method: options.method,
    at: new Date().toISOString(),
  };
}
export const rowsOf = (v) =>
  arr(v).filter((x) => x && typeof x === "object" && !Array.isArray(x));
export const nextCursor = (data) =>
  data?.pagination?.has_next !== false &&
  typeof data?.pagination?.next_token === "string" &&
  data.pagination.next_token
    ? data.pagination.next_token
    : null;
export function comparisonRows(data) {
  return rowsOf(data?.models).flatMap((m) =>
    rowsOf(m.prices_by_provider).flatMap((p) =>
      rowsOf(p.prices).map((r) => ({
        modelo: m.display_name || m.model_id,
        id: m.model_id,
        provedor: p.provider_name || p.provider_id,
        região: p.region,
        variante: r.provider_model_id,
        dimensão: r.dimension,
        preço: money(r.price, data.currency),
        // Preço bruto numérico da fonte. A lógica de menor oferta usa este
        // valor, nunca o texto já arredondado para exibição. Campos com
        // sublinhado são internos e não viram coluna nas tabelas.
        _preco_bruto: number(r.price) ? r.price : null,
        _preco_exato: exactMoney(r.price, data.currency),
        unidade: r.unit,
        acima_de_tokens: r.above_tokens,
        modo: r.pricing_mode,
        vigência: r.effective_date,
        fonte: r.source_id,
      })),
    ),
  );
}
// Assinatura de condições de uma oferta. Só ofertas com a mesma assinatura
// são comparáveis entre si.
export const offerSignature = (r) =>
  JSON.stringify([r.provedor, r.região, r.dimensão, r.unidade, r.acima_de_tokens, r.modo]);
// Índices das ofertas com o menor preço bruto dentro da própria assinatura,
// apenas quando há outro modelo nas mesmas condições. Comparar pelo texto
// arredondado destacaria USD 100,10 e USD 100,40, ambos exibidos como
// USD 100, como se fossem empate.
export function bestOfferIndexes(rows) {
  const groups = new Map();
  rows.forEach((r, i) => {
    const key = offerSignature(r);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  const best = new Set();
  for (const indexes of groups.values()) {
    const models = new Set(indexes.map((i) => rows[i].id));
    if (models.size < 2) continue;
    const prices = indexes
      .map((i) => rows[i]._preco_bruto)
      .filter((v) => number(v));
    if (!prices.length) continue;
    const min = Math.min(...prices);
    for (const i of indexes) if (rows[i]._preco_bruto === min) best.add(i);
  }
  return best;
}
export function pricingRows(data) {
  return rowsOf(data?.providers).flatMap((p) =>
    rowsOf(p.tiers).flatMap((t) =>
      rowsOf(t.regions).flatMap((z) =>
        rowsOf(z.prices).map((r) => ({
          provedor: p.provider_name || p.provider_id,
          região: z.region,
          tarifa: t.tier,
          variante: r.provider_model_id,
          dimensão: r.dimension,
          preço: money(r.price, data.currency),
          _preco_bruto: number(r.price) ? r.price : null,
          _preco_exato: exactMoney(r.price, data.currency),
          unidade: r.unit,
          acima_de_tokens: r.above_tokens,
          modo: r.pricing_mode,
          vigência: r.effective_date,
          fonte: r.source_id,
        })),
      ),
    ),
  );
}
const usageAliases = {
  input_tokens: ["input", "input_tokens"],
  output_tokens: ["output", "output_tokens"],
  reasoning_tokens: ["reasoning", "reasoning_output", "reasoning_tokens"],
  cache_read_tokens: ["cache_read", "cache_read_tokens"],
  cache_write_tokens: [
    "cache_write",
    "cache_write_tokens",
    "cache_write_5m",
    "cache_write_1h",
  ],
  images: ["image", "images", "image_output", "output_image"],
  audio_seconds: ["audio", "audio_seconds", "audio_input", "audio_output"],
};
export function certifiedCost(result, usage, currency) {
  if (!result || !number(result.total_cost)) return "Indeterminado";
  const breakdown = rowsOf(result.breakdown);
  for (const [key, n] of Object.entries(usage || {})) {
    const family =
      usageAliases[key] ||
      Object.values(usageAliases).find((a) => a.includes(key));
    if (
      n > 0 &&
      family &&
      !breakdown.some(
        (x) =>
          family.includes(x.dimension) &&
          number(x.cost) &&
          number(x.unit_price),
      )
    )
      return "Indeterminado (tarifa ausente)";
  }
  return money(result.total_cost, currency);
}
