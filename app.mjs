import {
  arr,
  rowsOf,
  modelName,
  buildRequest,
  request,
  nextCursor,
  nfmt,
  number,
} from "./core.mjs";
import { $, el, btn, raw, modelCard, meta, renderResult } from "./render.mjs";
const panels = ["catalog", "compare", "work"];
const slots = new Map(),
  selected = new Map();
let ops = [],
  filters = {},
  cursor = null,
  items = [],
  catalogFailure = false,
  facetLoaded = false;
const labels = {
  id: "Identificador",
  slug: "Slug do benchmark",
  q: "Busca",
  type: "Tipo",
  creator: "Criador",
  family: "Família",
  tier: "Tarifa",
  capability: "Capacidades",
  provider: "Provedor",
  has_pricing: "Tem preço",
  deprecated: "Incluir descontinuados",
  min_context: "Contexto mínimo",
  max_context: "Contexto máximo",
  sort: "Ordenação",
  include: "Incluir (pricing, benchmarks)",
  currency: "Moeda ISO",
  page_size: "Registros por página",
  next_token: "Cursor da página",
  ids: "IDs separados por vírgulas",
  models: "Modelos separados por vírgulas",
  with: "Outros IDs (1 a 4)",
  dimensions: "Dimensões de preço",
  dimension: "Dimensão",
  region: "Região",
  provider_model_id: "Variante no provedor",
  input_tokens: "Tokens de entrada",
  output_tokens: "Tokens de saída",
  reasoning_tokens: "Tokens de raciocínio",
  cache_read_tokens: "Tokens lidos do cache",
  cache_write_tokens: "Tokens gravados em cache",
  images: "Imagens",
  audio_seconds: "Segundos de áudio",
  calls: "Chamadas",
  instance: "Instância",
  gpu_memory_mb: "Memória GPU (MB)",
  quant: "Quantização",
  limit: "Limite de resultados",
  strategy: "Estratégia",
  cloud: "Nuvem",
  tags: "Tags",
  has_models: "Com modelos",
  hosts_platform: "Hospeda modelos",
  own_models: "Modelos próprios",
  mode: "Modo LiteLLM",
  debug: "Metadados de depuração",
};
const groups = [
  ["types", "type", "Tipo"],
  ["creators", "creator", "Criadores"],
  ["providers", "provider", "Provedores"],
  ["families", "family", "Famílias"],
  ["capabilities", "capability", "Capacidades"],
  ["tiers", "tier", "Tarifas"],
];
function area(view) {
  for (const name of panels) {
    $("#" + name).hidden = name !== view;
    $("#" + name + "Tab").setAttribute("aria-pressed", String(name === view));
  }
  if (view === "compare") picks();
}
function stop(k) {
  slots.get(k)?.abort();
  slots.delete(k);
}
async function run(k, req, onGood, onBad) {
  stop(k);
  const c = new AbortController();
  slots.set(k, c);
  let timed = false;
  const timer = setTimeout(() => {
    timed = true;
    c.abort();
  }, 20000);
  try {
    const p = await request(req, { signal: c.signal });
    if (slots.get(k) === c) onGood(p);
  } catch (e) {
    if (slots.get(k) === c && (!c.signal.aborted || timed))
      onBad(timed ? Error("A CloudPrice não respondeu em 20 segundos.") : e);
  } finally {
    clearTimeout(timer);
    if (slots.get(k) === c) slots.delete(k);
  }
}
const op = (path, method = "GET") =>
  ops.find((x) => x.path === path && x.method === method);
function formValues(form) {
  const q = {};
  for (const [k, v] of new FormData(form)) {
    const s = String(v).trim();
    if (s) q[k] = q[k] ? q[k] + "," + s : s;
  }
  return q;
}
function catalogParams() {
  const q = formValues($("#filters"));
  return {
    ...q,
    currency: (q.currency || "USD").toUpperCase(),
    page_size: 24,
    include: "pricing",
  };
}
function card(m) {
  return modelCard(m, toggle, details, selected.has(m.id));
}
function toggle(m) {
  if (selected.has(m.id)) selected.delete(m.id);
  else if (selected.size < 5) selected.set(m.id, m);
  else {
    $("#catalogStatus").textContent = "Selecione no máximo cinco modelos.";
    return;
  }
  stop("compare");
  $("#compareData").replaceChildren();
  for (const b of document.querySelectorAll("button[data-model]")) {
    const yes = selected.has(b.dataset.model);
    b.textContent = yes ? "Remover da comparação" : "Comparar";
    b.setAttribute("aria-pressed", String(yes));
  }
  picks();
}
function picks() {
  $("#compareTab").textContent = "Comparar (" + selected.size + ")";
  const dest = $("#picks");
  dest.replaceChildren(
    ...[...selected.values()].map((m) =>
      btn(modelName(m) + " ×", () => toggle(m)),
    ),
  );
  if (!selected.size)
    dest.append(el("p", "Nenhum modelo selecionado.", "muted"));
  $("#runCompare").disabled = selected.size < 2;
  $("#calcSelection").disabled = !selected.size;
}
function fail(host, e) {
  host.replaceChildren(el("p", e.message, "error"));
}
async function catalog(append = false) {
  if (!append) {
    filters = catalogParams();
    cursor = null;
    items = [];
    $("#cards").replaceChildren();
  }
  $("#more").hidden = true;
  $("#retry").hidden = true;
  $("#catalogStatus").textContent = "Consultando CloudPrice…";
  let req;
  try {
    req = buildRequest(op("/models"), {
      ...filters,
      next_token: append ? cursor : "",
    });
  } catch (e) {
    $("#catalogStatus").textContent = e.message;
    return;
  }
  await run(
    "catalog",
    req,
    (p) => {
      if (!Array.isArray(p.data.data))
        throw Error("A CloudPrice não retornou uma lista de modelos.");
      const existing = new Set(items.map((m) => m.id));
      for (const m of rowsOf(p.data.data))
        if (typeof m.id === "string" && !existing.has(m.id)) {
          existing.add(m.id);
          items.push(m);
          $("#cards").append(card(m));
        }
      const previous = cursor;
      cursor = nextCursor(p.data);
      if (cursor === previous) cursor = null;
      $("#more").hidden = !cursor;
      const total = p.data.pagination?.total_count;
      $("#catalogStatus").textContent = items.length
        ? items.length +
          " exibidos" +
          (number(total) ? " de " + nfmt(total) : "") +
          " · CloudPrice · " +
          new Date(p.at).toLocaleTimeString("pt-BR")
        : "Nenhum modelo para estes filtros.";
      catalogFailure = false;
    },
    (e) => {
      $("#catalogStatus").textContent = e.message;
      catalogFailure = append;
      $("#retry").hidden = false;
    },
  );
}
function options() {
  if (facetLoaded || slots.has("facets")) return;
  $("#facetStatus").textContent = "Carregando opções…";
  run(
    "facets",
    buildRequest(op("/models/options"), {}),
    (p) => {
      const d = p.data.data;
      $("#facetFields").replaceChildren();
      for (const [group, k, title] of groups) {
        const field = el("label", title),
          s = el("select");
        s.name = k;
        s.multiple = k !== "type";
        if (!s.multiple) s.add(new Option("Todos", ""));
        for (const x of arr(d[group])) {
          const value = x.value ?? x.key ?? x.id;
          if (value == null) continue;
          s.add(
            new Option(
              (x.label || x.name || value) +
                (number(x.count) ? " (" + nfmt(x.count) + ")" : ""),
              value,
            ),
          );
        }
        field.append(s);
        $("#facetFields").append(field);
      }
      $("#facetStatus").textContent =
        "Combine grupos para refinar. Nos campos de seleção múltipla, use Ctrl/Cmd no computador.";
      facetLoaded = true;
    },
    (e) => {
      $("#facetStatus").replaceChildren(
        document.createTextNode(e.message + " "),
        btn("Recarregar filtros", options),
      );
    },
  );
}
function details(m) {
  const d = $("#detail");
  $("#dialogTitle").textContent = modelName(m);
  const body = $("#detailContent");
  body.replaceChildren();
  const actions = el("div", undefined, "controls");
  for (const [path, name] of [
    ["/models/{id}/pricing", "Preços"],
    ["/models/{id}/pricing/calculate", "Estimar custo"],
    ["/models/{id}/benchmarks", "Benchmarks"],
    ["/models/{id}/similar", "Similares"],
    ["/models/{id}/instances", "Infraestrutura"],
  ])
    actions.append(
      btn(name, () => {
        d.close();
        openOp(
          path,
          { id: m.id, currency: filters.currency || "USD" },
          !path.endsWith("/calculate"),
        );
      }),
    );
  const out = el("div", "Carregando ficha…");
  body.append(actions, out);
  d.showModal();
  const o = op("/models/{id}");
  run(
    "detail",
    buildRequest(o, { id: m.id, currency: filters.currency }),
    (p) => renderResult(out, p, o, openOp),
    (e) => fail(out, e),
  );
}
function field(p, value) {
  const wrap = el("label", (labels[p.k] || p.k) + (p.req ? " *" : ""));
  let n;
  if (p.enum || p.type === "boolean") {
    n = el("select");
    n.add(new Option("Padrão da API", ""));
    for (const v of p.enum || ["true", "false"])
      n.add(new Option(v === "true" ? "Sim" : v === "false" ? "Não" : v, v));
  } else {
    n = el("input");
    n.type = ["number", "integer"].includes(p.type) ? "number" : "text";
    if (n.type === "number") {
      n.step = p.type === "integer" ? "1" : "any";
      if (p.minimum != null) n.min = p.minimum;
      if (p.maximum != null) n.max = p.maximum;
    }
    if (p.maxLength) n.maxLength = p.maxLength;
    n.placeholder = p.default != null ? "Padrão: " + p.default : p.k;
  }
  n.name = p.k;
  n.required = p.req;
  if (value != null) n.value = value;
  wrap.append(n);
  return wrap;
}
function openOp(path, values = {}, auto = false, method = "GET") {
  const o = op(path, method);
  if (!o) return;
  area("work");
  $("#operation").value = String(ops.indexOf(o));
  stop("op");
  $("#opResult").replaceChildren();
  const els = $("#opFields");
  els.replaceChildren();
  const feed = path === "/litellm_model_prices.json";
  const def = {};
  if (path === "/models/{id}/instances" || path === "/instances/gpu-fit") {
    def.quant = "fp16";
    def.limit = "3";
  }
  for (const p of o.params) els.append(field(p, values[p.k] ?? def[p.k]));
  $("#opHelp").textContent =
    o.method +
    " " +
    path +
    (feed
      ? " · Feed integral. O link abre diretamente na fonte, sem copiar os dados para este app."
      : path.includes("instances")
        ? " · Resultados gratuitos podem ser limitados a três exemplos FP16."
        : " · Campos com * são obrigatórios.");
  $("#opForm button").textContent = feed
    ? "Abrir feed na CloudPrice"
    : "Consultar CloudPrice";
  if (auto) execute();
}
function execute(patch = {}) {
  const o = ops[Number($("#operation").value)],
    values = { ...formValues($("#opForm")), ...patch },
    out = $("#opResult");
  let req;
  try {
    req = buildRequest(o, values);
  } catch (e) {
    fail(out, e);
    return;
  }
  if (o.path === "/litellm_model_prices.json") {
    window.open(String(req.url), "_blank", "noopener,noreferrer");
    return;
  }
  out.replaceChildren(el("p", "Consultando CloudPrice…", "muted"));
  run(
    "op",
    req,
    (p) =>
      renderResult(
        out,
        p,
        o,
        (path, v) => openOp(path, v, true),
        nextCursor(p.data)
          ? () => {
              const token = nextCursor(p.data);
              $("#opForm [name=next_token]").value = token;
              execute({ next_token: token });
            }
          : null,
      ),
    (e) => {
      fail(out, e);
      out.append(btn("Tentar novamente", () => execute(patch)));
    },
  );
}
function compare() {
  const ids = [...selected.keys()];
  if (ids.length < 2) return;
  const o = op("/models/{id}/compare"),
    out = $("#compareData");
  out.replaceChildren(el("p", "Consultando ofertas comparáveis…"));
  run(
    "compare",
    buildRequest(o, {
      id: ids[0],
      with: ids.slice(1).join(","),
      currency: filters.currency || "USD",
    }),
    (p) => renderResult(out, p, o, openOp),
    (e) => fail(out, e),
  );
}
async function init() {
  const l = await fetch("./operations.json");
  if (!l.ok) throw Error("Não foi possível carregar as operações.");
  ops = await l.json();
  for (const [i, o] of ops.entries())
    $("#operation").add(new Option(o.name, i));
  $("#catalogTab").onclick = () => area("catalog");
  $("#compareTab").onclick = () => area("compare");
  $("#workTab").onclick = () => area("work");
  $("#runCompare").onclick = compare;
  $("#calcSelection").onclick = () =>
    openOp("/calculate", {
      models: [...selected.keys()].join(","),
      input_tokens: 1000,
      output_tokens: 500,
      currency: filters.currency,
    });
  $("#operation").onchange = () => {
    const o = ops[Number($("#operation").value)];
    openOp(o.path, {}, false, o.method);
  };
  $("#opForm").onsubmit = (e) => {
    e.preventDefault();
    execute();
  };
  $("#filters").onsubmit = (e) => {
    e.preventDefault();
    catalog();
  };
  $("#clear").onclick = () => {
    $("#filters").reset();
    catalog();
  };
  $("#facets").ontoggle = () => {
    if ($("#facets").open) options();
  };
  $("#more").onclick = () => catalog(true);
  $("#retry").onclick = () => catalog(catalogFailure);
  $("#close").onclick = () => $("#detail").close();
  $("#detail").onclose = () => stop("detail");
  let timer;
  $("#query").oninput = () => {
    clearTimeout(timer);
    stop("suggest");
    $("#suggestions").replaceChildren();
    const q = $("#query").value.trim();
    if (q.length < 2) return;
    timer = setTimeout(
      () =>
        run(
          "suggest",
          buildRequest(op("/models/typeahead"), { q, limit: 5 }),
          (p) => {
            for (const x of rowsOf(p.data.data)) {
              const v = el("option");
              v.value = x.label || x.id;
              $("#suggestions").append(v);
            }
          },
          () => {},
        ),
      600,
    );
  };
  openOp("/models");
  area("catalog");
  picks();
  catalog();
}
init().catch((e) => {
  $("#catalogStatus").textContent = "Falha ao abrir o aplicativo: " + e.message;
});
