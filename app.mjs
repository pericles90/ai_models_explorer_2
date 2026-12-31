import {
  arr,
  rowsOf,
  modelName,
  buildRequest,
  request,
  nextCursor,
  nfmt,
  number,
  compact,
  money,
  exactMoney,
  pricingSummary,
  providerCount,
  CHANNEL_COLORS,
  logScalePos,
  RULER_MEDIAN,
} from "./core.mjs";
import { $, el, btn, modelCard, renderResult } from "./render.mjs";

const panels = ["catalog", "compare", "work"];
const slots = new Map();
const selected = new Map();
let ops = [];
let filters = {};
let cursor = null;
let items = [];
let catalogFailure = false;
let facetLoaded = false;
let viewMode = "grid";
let currentArea = "catalog";
let pendingFacets = {};
let toastTimer;
let currentDetailId = null;
let restoringHistory = false;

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
const facetKeys = groups.map(([, key]) => key);

function toast(message) {
  const box = $("#toast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 3200);
}

function area(view, focus = false, push = false) {
  const changed = currentArea !== view;
  currentArea = view;
  for (const name of panels) {
    $("#" + name).hidden = name !== view;
    $("#" + name + "Tab").setAttribute("aria-pressed", String(name === view));
  }
  if (view === "compare") {
    picks();
    renderSpecs();
  }
  syncUrl(push && changed);
  if (focus) $("#" + view + "Tab").focus();
}

function stop(key) {
  slots.get(key)?.abort();
  slots.delete(key);
}

async function run(key, req, onGood, onBad) {
  stop(key);
  const controller = new AbortController();
  slots.set(key, controller);
  let timed = false;
  const timer = setTimeout(() => {
    timed = true;
    controller.abort();
  }, 20000);
  try {
    const payload = await request(req, { signal: controller.signal });
    if (slots.get(key) === controller) onGood(payload);
  } catch (error) {
    if (slots.get(key) === controller && (!controller.signal.aborted || timed)) {
      onBad(timed ? Error("A CloudPrice não respondeu em 20 segundos.") : error);
    }
  } finally {
    clearTimeout(timer);
    if (slots.get(key) === controller) slots.delete(key);
  }
}

const op = (path, method = "GET") =>
  ops.find((item) => item.path === path && item.method === method);

function formValues(form) {
  const values = {};
  for (const [key, value] of new FormData(form)) {
    const text = String(value).trim();
    if (text) values[key] = values[key] ? values[key] + "," + text : text;
  }
  return values;
}

function catalogParams() {
  const values = { ...pendingFacets, ...formValues($("#filters")) };
  return {
    ...values,
    currency: (values.currency || "USD").toUpperCase(),
    page_size: 24,
    include: "pricing",
  };
}

function syncUrl(push = false) {
  if (!ops.length) return;
  const values = { ...pendingFacets, ...formValues($("#filters")) };
  const params = new URLSearchParams();
  for (const key of ["q", "sort", "currency", "has_pricing", ...facetKeys]) {
    if (values[key]) params.set(key, values[key]);
  }
  if (viewMode !== "grid") params.set("view", viewMode);
  if (currentArea !== "catalog") params.set("tab", currentArea);
  if (selected.size) params.set("compare", [...selected.keys()].join(","));
  if (currentDetailId) params.set("model", currentDetailId);
  const query = params.toString();
  const url = query ? "?" + query : location.pathname;
  if (push && !restoringHistory) history.pushState(null, "", url);
  else history.replaceState(null, "", url);
}

function activeFilterEntries() {
  const values = { ...pendingFacets, ...formValues($("#filters")) };
  const entries = [];
  if (values.q) entries.push(["q", "Busca", values.q]);
  if (values.has_pricing) {
    entries.push([
      "has_pricing",
      "Preço",
      values.has_pricing === "true" ? "com preço" : "sem preço",
    ]);
  }
  for (const [, key, title] of groups) {
    if (!values[key]) continue;
    for (const value of values[key].split(",")) entries.push([key, title, value]);
  }
  return entries;
}

function renderActiveFilters() {
  const host = $("#activeFilters");
  const entries = activeFilterEntries();
  const facetTotal = entries.filter(([key]) => facetKeys.includes(key)).length;
  const badge = $("#facetCount");
  badge.hidden = !facetTotal;
  badge.textContent = facetTotal + (facetTotal === 1 ? " ativo" : " ativos");
  host.replaceChildren(
    ...entries.map(([key, title, value]) => {
      const chip = btn("", () => removeFilter(key, value));
      chip.className = "filterChip";
      chip.setAttribute("aria-label", "Remover filtro " + title + ": " + value);
      chip.append(el("b", title + ":"), document.createTextNode(value + " ×"));
      return chip;
    }),
  );
  if (entries.length) {
    const clear = btn("Limpar todos", clearFilters);
    clear.className = "filterChip";
    host.append(clear);
  }
}

function removeFilter(key, value) {
  if (key === "q") {
    $("#query").value = "";
    updateClearQuery();
  } else if (key === "has_pricing") {
    $("#filters [name=has_pricing]").value = "";
  } else {
    if (pendingFacets[key]) {
      const rest = pendingFacets[key].split(",").filter((item) => item !== value);
      if (rest.length) pendingFacets[key] = rest.join(",");
      else delete pendingFacets[key];
    }
    for (const input of document.querySelectorAll(
      `#facetFields input[name="${key}"]`,
    )) {
      if (input.value === value) input.checked = false;
    }
  }
  catalog();
}

function clearFilters() {
  const sort = $("#filters [name=sort]").value;
  const currency = $("#filters [name=currency]").value;
  $("#filters").reset();
  $("#filters [name=sort]").value = sort;
  $("#filters [name=currency]").value = currency;
  pendingFacets = {};
  updateClearQuery();
  catalog();
}

const channelIndex = (id) => [...selected.keys()].indexOf(id);
function card(model) {
  return modelCard(model, toggle, details, selected.has(model.id), toast, channelIndex(model.id));
}
function renderRuler() {
  const host = $("#priceRuler");
  if (!host) return;
  host.replaceChildren();
  const axis = el("i", undefined, "rulerAxis");
  host.append(axis);
  const bins = new Map();
  for (const model of items) {
    const pos = logScalePos(pricingSummary(model).min_input_per_1m);
    if (pos === null) continue;
    const bin = Math.round(pos * 40) / 40;
    bins.set(bin, (bins.get(bin) || 0) + 1);
  }
  const max = Math.max(1, ...bins.values());
  for (const [pos, count] of bins) {
    const bar = el("i", undefined, "rulerBar");
    bar.style.left = pos * 100 + "%";
    bar.style.height = 8 + (count / max) * 42 + "px";
    bar.title = count + (count === 1 ? " modelo exibido" : " modelos exibidos") + " nesta faixa";
    host.append(bar);
  }
  const median = el("i", undefined, "rulerMedian");
  median.style.left = logScalePos(RULER_MEDIAN) * 100 + "%";
  host.append(median);
  [...selected.values()].forEach((model, i) => {
    const pos = logScalePos(pricingSummary(model).min_input_per_1m);
    if (pos === null) return;
    const pin = el("i", undefined, "rulerPin");
    pin.style.left = pos * 100 + "%";
    pin.style.setProperty("--channel", CHANNEL_COLORS[i % CHANNEL_COLORS.length]);
    pin.title = modelName(model);
    host.append(pin);
  });
  host.setAttribute(
    "aria-label",
    "Régua logarítmica de preço de 0,01 a 100 por 1M de tokens. " +
      items.length + " modelos exibidos, " + selected.size + " selecionados com pino colorido. " +
      "Mediana do catálogo perto de 0,70.",
  );
}

function renderCatalog() {
  renderRuler();
  const host = $("#cards");
  host.setAttribute("aria-busy", "false");
  if (!items.length) {
    const empty = el("div", undefined, "emptyState");
    empty.append(
      el("h3", "Nenhum modelo encontrado"),
      el(
        "p",
        "Amplie a busca ou remova alguns filtros. A ausência aqui significa apenas que nada combinou com estes critérios na fonte.",
        "muted",
      ),
    );
    const actions = el("div", undefined, "controls");
    actions.style.justifyContent = "center";
    actions.append(btn("Limpar filtros", clearFilters));
    empty.append(actions);
    host.replaceChildren(empty);
    return;
  }
  if (viewMode === "table") {
    host.replaceChildren(catalogTable());
    return;
  }
  host.replaceChildren(...items.map(card));
}

function catalogTable() {
  const wrap = el("div", undefined, "scroll catalogTable");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", "Tabela densa de modelos");
  const table = el("table");
  const head = table.createTHead().insertRow();
  for (const label of [
    "Modelo",
    "Criador",
    "Contexto",
    "Saída máxima",
    "Entrada mín. / 1M",
    "Saída mín. / 1M",
    "Provedores",
    "Ações",
  ]) {
    const th = el("th", label);
    th.scope = "col";
    head.append(th);
  }
  const body = table.createTBody();
  for (const model of items) {
    const price = pricingSummary(model);
    const currency = price.currency || model.pricing?.currency;
    const row = body.insertRow();
    const nameCell = row.insertCell();
    nameCell.append(el("strong", modelName(model)), el("div", model.id, "modelId"));
    row.insertCell().textContent = model.creator || "Não informado";
    row.insertCell().textContent = number(model.context_window)
      ? compact(model.context_window)
      : "Não informado";
    row.insertCell().textContent = number(model.max_output_tokens)
      ? compact(model.max_output_tokens)
      : "Não informado";
    const inputCell = row.insertCell();
    inputCell.textContent = money(price.min_input_per_1m, currency);
    inputCell.title = "Valor exato da fonte: " + exactMoney(price.min_input_per_1m, currency);
    const outputCell = row.insertCell();
    outputCell.textContent = money(price.min_output_per_1m, currency);
    outputCell.title = "Valor exato da fonte: " + exactMoney(price.min_output_per_1m, currency);
    const providers = providerCount(model);
    row.insertCell().textContent = providers === null ? "Não informado" : nfmt(providers);
    const actions = el("div", undefined, "controls");
    const detailBtn = btn("Abrir ficha", () => details(model));
    detailBtn.setAttribute("aria-label", "Abrir ficha de " + modelName(model));
    const pick = btn(selected.has(model.id) ? "Remover da comparação" : "Comparar", () =>
      toggle(model),
    );
    if (selected.has(model.id)) {
      row.style.boxShadow = "inset 4px 0 0 " + CHANNEL_COLORS[channelIndex(model.id) % CHANNEL_COLORS.length];
    }
    pick.dataset.model = model.id;
    pick.setAttribute("aria-pressed", String(selected.has(model.id)));
    pick.setAttribute(
      "aria-label",
      (selected.has(model.id) ? "Remover " : "Adicionar ") +
        modelName(model) +
        (selected.has(model.id) ? " da comparação" : " à comparação"),
    );
    actions.append(detailBtn, pick);
    row.insertCell().append(actions);
  }
  wrap.append(table);
  return wrap;
}

function showSkeleton() {
  const host = $("#cards");
  host.setAttribute("aria-busy", "true");
  host.replaceChildren(
    ...Array.from({ length: 6 }, () => {
      const skeleton = el("article", undefined, "card skeleton");
      skeleton.setAttribute("aria-hidden", "true");
      const lines = el("div", undefined, "skeletonLines");
      lines.append(el("i"), el("i"), el("i"), el("i"));
      skeleton.append(lines);
      return skeleton;
    }),
  );
}

function toggle(model) {
  if (selected.has(model.id)) {
    selected.delete(model.id);
    toast(modelName(model) + " removido da comparação.");
  } else if (selected.size < 5) {
    selected.set(model.id, model);
    toast(
      modelName(model) +
        " adicionado. " +
        selected.size +
        " de 5 selecionados.",
    );
  } else {
    toast("Limite de cinco modelos. Remova um para adicionar outro.");
    return;
  }
  stop("compare");
  $("#compareData").replaceChildren();
  for (const button of document.querySelectorAll("button[data-model]")) {
    const yes = selected.has(button.dataset.model);
    button.textContent = yes ? "Remover da comparação" : "Comparar";
    button.setAttribute("aria-pressed", String(yes));
  }
  for (const cardEl of document.querySelectorAll("[data-card-id]")) {
    const yes = selected.has(cardEl.dataset.cardId);
    cardEl.classList.toggle("selected", yes);
    if (yes) {
      const i = channelIndex(cardEl.dataset.cardId);
      cardEl.dataset.channel = String(i);
      cardEl.style.setProperty("--channel", CHANNEL_COLORS[i % CHANNEL_COLORS.length]);
    } else {
      delete cardEl.dataset.channel;
      cardEl.style.removeProperty("--channel");
    }
  }
  renderRuler();
  picks();
  renderSpecs();
  syncUrl();
}

function picks() {
  $("#compareTab").textContent = "Comparar (" + selected.size + ")";
  $("#statSelected").textContent = selected.size + " de 5";
  const dest = $("#picks");
  dest.replaceChildren(
    ...[...selected.values()].map((model, i) => {
      const button = btn(modelName(model) + " ×", () => toggle(model));
      button.className = "traySlot";
      button.style.setProperty("--channel", CHANNEL_COLORS[i % CHANNEL_COLORS.length]);
      button.setAttribute("aria-label", "Remover " + modelName(model) + " da comparação");
      return button;
    }),
  );
  if (!selected.size) {
    dest.append(
      el(
        "p",
        "Nenhum modelo selecionado. Volte ao catálogo e use o botão Comparar em dois a cinco cards.",
        "muted",
      ),
    );
  }
  $("#runCompare").disabled = selected.size < 2;
  $("#calcSelection").disabled = !selected.size;
  $("#clearSelection").disabled = !selected.size;

  const tray = $("#compareTray");
  tray.hidden = !selected.size;
  $("#trayTitle").textContent =
    selected.size + (selected.size === 1 ? " selecionado" : " selecionados");
  $("#trayHint").textContent =
    selected.size < 2
      ? "Selecione mais um para comparar."
      : "Pronto para comparar ofertas e especificações.";
  const slotsHost = $("#trayPicks");
  slotsHost.replaceChildren();
  [...selected.values()].forEach((model, i) => {
    const button = btn("", () => toggle(model));
    button.className = "traySlot";
    button.style.setProperty("--channel", CHANNEL_COLORS[i % CHANNEL_COLORS.length]);
    button.setAttribute("aria-label", "Remover " + modelName(model) + " da comparação");
    button.append(el("i"), document.createTextNode(modelName(model) + " ×"));
    slotsHost.append(button);
  });
  for (let i = selected.size; i < 5; i++) {
    slotsHost.append(el("span", "Vaga " + (i + 1), "traySlotEmpty"));
  }
  const trayRuler = $("#trayRuler");
  trayRuler.replaceChildren();
  [...selected.values()].forEach((model, i) => {
    const pos = logScalePos(pricingSummary(model).min_input_per_1m);
    if (pos === null) return;
    const pin = el("i");
    pin.style.left = pos * 100 + "%";
    pin.style.setProperty("--channel", CHANNEL_COLORS[i % CHANNEL_COLORS.length]);
    pin.title = modelName(model);
    trayRuler.append(pin);
  });
  $("#trayCompare").disabled = selected.size < 2;
  $("#trayCost").disabled = !selected.size;
}

function specValue(model, key) {
  const price = pricingSummary(model);
  const currency = price.currency || model.pricing?.currency;
  const providers = providerCount(model);
  const values = {
    creator: model.creator || "Não informado",
    type: model.type || "Não informado",
    context: number(model.context_window)
      ? compact(model.context_window) + " (" + nfmt(model.context_window) + ")"
      : "Não informado",
    output: number(model.max_output_tokens)
      ? compact(model.max_output_tokens) + " (" + nfmt(model.max_output_tokens) + ")"
      : "Não informado",
    inputPrice: money(price.min_input_per_1m, currency),
    outputPrice: money(price.min_output_per_1m, currency),
    providers: providers === null ? "Não informado" : nfmt(providers),
    release: model.release_date || "Não informado",
    modalities:
      arr(model.modalities?.input).join(", ") || "Não informado",
    capabilities:
      Object.entries(model.capabilities || {})
        .filter(([, value]) => value === true)
        .map(([key]) => key.replaceAll("_", " "))
        .join(", ") || "Não informado",
  };
  return values[key];
}

function renderSpecs() {
  const host = $("#compareSpecs");
  const models = [...selected.values()];
  if (models.length < 2) {
    host.replaceChildren();
    return;
  }
  const wrap = el("div", undefined, "scroll specMatrix");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", "Matriz de especificações dos modelos selecionados");
  const table = el("table");
  const head = table.createTHead().insertRow();
  const first = el("th", "Especificação");
  first.scope = "col";
  head.append(first);
  models.forEach((model, i) => {
    const th = el("th", modelName(model));
    th.scope = "col";
    th.className = "channelHead";
    th.style.setProperty("--channel", CHANNEL_COLORS[i % CHANNEL_COLORS.length]);
    head.append(th);
  });
  const body = table.createTBody();
  for (const [label, key] of [
    ["Criador", "creator"],
    ["Tipo", "type"],
    ["Contexto", "context"],
    ["Saída máxima", "output"],
    ["Entrada mín. / 1M", "inputPrice"],
    ["Saída mín. / 1M", "outputPrice"],
    ["Provedores", "providers"],
    ["Lançamento", "release"],
    ["Modalidades de entrada", "modalities"],
    ["Capacidades", "capabilities"],
  ]) {
    const row = body.insertRow();
    const th = el("th", label);
    th.scope = "row";
    row.append(th);
    for (const model of models) row.insertCell().textContent = specValue(model, key);
  }
  wrap.append(table);
  host.replaceChildren(el("h3", "Especificações lado a lado"), wrap);
}

function fail(host, error) {
  host.replaceChildren(el("p", error.message, "error"));
}

async function catalog(append = false) {
  if (!append) {
    filters = catalogParams();
    cursor = null;
    items = [];
    showSkeleton();
    renderActiveFilters();
    syncUrl();
  }
  $("#more").hidden = true;
  $("#retry").hidden = true;
  $("#catalogStatus").textContent = append
    ? "Carregando próxima página…"
    : "Consultando CloudPrice…";
  let req;
  try {
    req = buildRequest(op("/models"), {
      ...filters,
      next_token: append ? cursor : "",
    });
  } catch (error) {
    $("#catalogStatus").textContent = error.message;
    $("#cards").setAttribute("aria-busy", "false");
    return;
  }
  await run(
    "catalog",
    req,
    (payload) => {
      if (!Array.isArray(payload.data.data)) {
        throw Error("A CloudPrice não retornou uma lista de modelos.");
      }
      const existing = new Set(items.map((model) => model.id));
      for (const model of rowsOf(payload.data.data)) {
        if (typeof model.id === "string" && !existing.has(model.id)) {
          existing.add(model.id);
          items.push(model);
        }
      }
      const previous = cursor;
      cursor = nextCursor(payload.data);
      if (cursor === previous) cursor = null;
      $("#more").hidden = !cursor;
      const total = payload.data.pagination?.total_count;
      $("#statShown").textContent = nfmt(items.length);
      $("#statTotal").textContent = number(total) ? nfmt(total) : "Não informado";
      $("#catalogStatus").textContent = items.length
        ? items.length +
          " exibidos" +
          (number(total) ? " de " + nfmt(total) : "") +
          " · CloudPrice · " +
          new Date(payload.at).toLocaleTimeString("pt-BR")
        : "Nenhum modelo para estes filtros.";
      renderCatalog();
      catalogFailure = false;
    },
    (error) => {
      $("#catalogStatus").textContent = error.message;
      $("#cards").setAttribute("aria-busy", "false");
      if (!append && !items.length) {
        const empty = el("div", undefined, "emptyState");
        empty.append(
          el("h3", "Não foi possível consultar agora"),
          el("p", error.message, "muted"),
        );
        $("#cards").replaceChildren(empty);
      }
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
    (payload) => {
      const data = payload.data.data;
      $("#facetFields").replaceChildren();
      for (const [group, key, title] of groups) {
        const fieldset = el("fieldset", undefined, "facetGroup");
        fieldset.append(el("legend", title));
        const search = el("input", undefined, "facetSearch");
        search.type = "search";
        search.placeholder = "Filtrar " + title.toLowerCase();
        search.setAttribute("aria-label", "Filtrar opções de " + title);
        const list = el("div", undefined, "checkList");
        const wanted = new Set((pendingFacets[key] || "").split(",").filter(Boolean));
        if (key === "type") {
          const all = el("label", undefined, "checkItem");
          const radio = el("input");
          radio.type = "radio";
          radio.name = key;
          radio.value = "";
          radio.checked = !wanted.size;
          all.append(radio, el("span", "Todos"));
          list.append(all);
        }
        for (const item of arr(data[group])) {
          const value = item.value ?? item.key ?? item.id;
          if (value == null) continue;
          const label = el("label", undefined, "checkItem");
          label.dataset.search = String(item.label || item.name || value).toLowerCase();
          const input = el("input");
          input.type = key === "type" ? "radio" : "checkbox";
          input.name = key;
          input.value = value;
          input.checked = wanted.has(String(value));
          input.addEventListener("change", renderActiveFilters);
          label.append(input, el("span", item.label || item.name || value));
          if (number(item.count)) label.append(el("small", nfmt(item.count)));
          list.append(label);
        }
        search.addEventListener("input", () => {
          const query = search.value.trim().toLowerCase();
          for (const label of list.querySelectorAll(".checkItem")) {
            label.hidden = Boolean(query && !label.dataset.search?.includes(query));
          }
        });
        fieldset.append(search, list);
        $("#facetFields").append(fieldset);
      }
      pendingFacets = {};
      $("#facetStatus").textContent =
        "Marque quantas opções quiser em cada grupo. Depois use Aplicar filtros.";
      facetLoaded = true;
      renderActiveFilters();
    },
    (error) => {
      $("#facetStatus").replaceChildren(
        document.createTextNode(error.message + " "),
        btn("Recarregar filtros", options),
      );
    },
  );
}

function details(model, push = true) {
  const dialog = $("#detail");
  currentDetailId = model.id;
  syncUrl(push);
  $("#dialogTitle").textContent = modelName(model);
  const body = $("#detailContent");
  body.replaceChildren();
  const actions = el("div", undefined, "controls");
  const compareButton = btn(
    selected.has(model.id) ? "Remover da comparação" : "Adicionar à comparação",
    () => {
      toggle(model);
      compareButton.textContent = selected.has(model.id)
        ? "Remover da comparação"
        : "Adicionar à comparação";
    },
  );
  actions.append(compareButton);
  for (const [path, name] of [
    ["/models/{id}/pricing", "Preços"],
    ["/models/{id}/pricing/calculate", "Estimar custo"],
    ["/models/{id}/benchmarks", "Benchmarks"],
    ["/models/{id}/similar", "Similares"],
    ["/models/{id}/instances", "Infraestrutura"],
  ]) {
    actions.append(
      btn(name, () => {
        dialog.close();
        openOp(
          path,
          { id: model.id, currency: filters.currency || "USD" },
          !path.endsWith("/calculate"),
        );
      }),
    );
  }
  const out = el("div", "Carregando ficha…", "muted");
  out.setAttribute("aria-live", "polite");
  body.append(actions, out);
  dialog.showModal();
  const operation = op("/models/{id}");
  run(
    "detail",
    buildRequest(operation, {
      id: model.id,
      include: "pricing",
      currency: filters.currency,
    }),
    (payload) => {
      const data = payload.data.data;
      if (data?.display_name || data?.name) {
        $("#dialogTitle").textContent = modelName(data);
        if (selected.has(model.id)) selected.set(model.id, { ...selected.get(model.id), ...data });
      }
      renderResult(out, payload, operation, openOp);
    },
    (error) => {
      fail(out, error);
      out.append(btn("Tentar novamente", () => details(model)));
    },
  );
}

function field(param, value) {
  const wrap = el("label", (labels[param.k] || param.k) + (param.req ? " *" : ""));
  let input;
  if (param.enum || param.type === "boolean") {
    input = el("select");
    input.add(new Option("Padrão da API", ""));
    for (const optionValue of param.enum || ["true", "false"]) {
      input.add(
        new Option(
          optionValue === "true" ? "Sim" : optionValue === "false" ? "Não" : optionValue,
          optionValue,
        ),
      );
    }
  } else {
    input = el("input");
    input.type = ["number", "integer"].includes(param.type) ? "number" : "text";
    if (input.type === "number") {
      input.step = param.type === "integer" ? "1" : "any";
      if (param.minimum != null) input.min = param.minimum;
      if (param.maximum != null) input.max = param.maximum;
    }
    if (param.maxLength) input.maxLength = param.maxLength;
    input.placeholder =
      param.default != null ? "Padrão: " + param.default : labels[param.k] || param.k;
  }
  input.name = param.k;
  input.required = param.req;
  if (value != null) input.value = value;
  wrap.append(input);
  return wrap;
}

function openOp(path, values = {}, auto = false, method = "GET", navigate = true) {
  const operation = op(path, method);
  if (!operation) return;
  if (navigate) area("work");
  $("#operation").value = String(ops.indexOf(operation));
  stop("op");
  $("#opResult").replaceChildren(
    el("p", "Preencha os campos e consulte. O resultado aparece aqui.", "muted"),
  );
  const fields = $("#opFields");
  fields.replaceChildren();
  const feed = path === "/litellm_model_prices.json";
  const defaults = {};
  if (path === "/models/{id}/instances" || path === "/instances/gpu-fit") {
    defaults.quant = "fp16";
    defaults.limit = "3";
  }
  for (const param of operation.params) {
    fields.append(field(param, values[param.k] ?? defaults[param.k]));
  }
  $("#opHelp").textContent =
    operation.method +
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
  const operation = ops[Number($("#operation").value)];
  const values = { ...formValues($("#opForm")), ...patch };
  const out = $("#opResult");
  let req;
  try {
    req = buildRequest(operation, values);
  } catch (error) {
    fail(out, error);
    return;
  }
  if (operation.path === "/litellm_model_prices.json") {
    window.open(String(req.url), "_blank", "noopener,noreferrer");
    return;
  }
  const submit = $("#opForm button");
  submit.disabled = true;
  out.replaceChildren(el("p", "Consultando CloudPrice…", "muted"));
  run(
    "op",
    req,
    (payload) => {
      submit.disabled = false;
      renderResult(
        out,
        payload,
        operation,
        (path, values) => openOp(path, values, true),
        nextCursor(payload.data)
          ? () => {
              const token = nextCursor(payload.data);
              const input = $("#opForm [name=next_token]");
              if (input) input.value = token;
              execute({ next_token: token });
            }
          : null,
      );
    },
    (error) => {
      submit.disabled = false;
      fail(out, error);
      out.append(btn("Tentar novamente", () => execute(patch)));
    },
  );
}

function compare() {
  const ids = [...selected.keys()];
  if (ids.length < 2) return;
  const operation = op("/models/{id}/compare");
  const out = $("#compareData");
  renderSpecs();
  out.replaceChildren(el("p", "Consultando ofertas comparáveis…", "muted"));
  $("#runCompare").disabled = true;
  run(
    "compare",
    buildRequest(operation, {
      id: ids[0],
      with: ids.slice(1).join(","),
      currency: filters.currency || "USD",
    }),
    (payload) => {
      $("#runCompare").disabled = false;
      renderResult(out, payload, operation, openOp);
    },
    (error) => {
      $("#runCompare").disabled = false;
      fail(out, error);
      out.append(btn("Tentar novamente", compare));
    },
  );
}

function updateClearQuery() {
  $("#clearQuery").hidden = !$("#query").value;
}

function hideSuggestions() {
  const box = $("#suggestions");
  box.hidden = true;
  box.replaceChildren();
  $("#query").setAttribute("aria-expanded", "false");
  $("#query").removeAttribute("aria-activedescendant");
}

function showSuggestions(rows) {
  const box = $("#suggestions");
  if (!rows.length) {
    hideSuggestions();
    return;
  }
  box.replaceChildren(
    ...rows.map((row, index) => {
      const button = btn("", () => {
        $("#query").value = row.label || row.display_name || row.id;
        updateClearQuery();
        hideSuggestions();
        catalog();
      });
      button.className = "suggestion";
      button.id = "suggestion-" + index;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", "false");
      button.append(
        el("strong", row.label || row.display_name || row.id),
        el(
          "small",
          [row.creator, row.type, row.id].filter(Boolean).join(" · "),
          "muted",
        ),
      );
      return button;
    }),
  );
  box.hidden = false;
  $("#query").setAttribute("aria-expanded", "true");
}

function operationGroup(operation) {
  if (operation.path.includes("calculate")) return "Calcular custo";
  if (operation.path.startsWith("/providers")) return "Provedores";
  if (operation.path.startsWith("/benchmarks") || operation.path.endsWith("/benchmarks")) {
    return "Benchmarks";
  }
  if (operation.path.includes("instances") || operation.path.includes("gpu-fit")) {
    return "Infraestrutura";
  }
  if (operation.path.includes("pricing") || operation.path.includes("compare")) {
    return "Preços e comparação";
  }
  if (operation.path === "/litellm_model_prices.json") return "Feed";
  return "Catálogo e identificadores";
}

function populateOperations() {
  const select = $("#operation");
  select.replaceChildren();
  const groupsMap = new Map();
  for (const [index, operation] of ops.entries()) {
    const groupName = operationGroup(operation);
    if (!groupsMap.has(groupName)) {
      const group = document.createElement("optgroup");
      group.label = groupName;
      groupsMap.set(groupName, group);
      select.append(group);
    }
    groupsMap.get(groupName).append(new Option(operation.name, index));
  }
}

// Paleta de comandos: Ctrl K ou Cmd K abre de verdade, com modelos
// exibidos, ações e as 21 operações. Enter executa, setas navegam.
let paletteItems = [];
let paletteActive = 0;
function paletteCommands() {
  const commands = [
    { label: "Ir para o catálogo", hint: "Área", run: () => area("catalog", false, true) },
    { label: "Ir para a comparação", hint: "Área", run: () => area("compare", false, true) },
    { label: "Ir para as consultas da API", hint: "Área", run: () => area("work", false, true) },
    { label: "Ver em cards", hint: "Visão", run: () => { area("catalog", false, true); setView("grid"); } },
    { label: "Ver em tabela densa", hint: "Visão", run: () => { area("catalog", false, true); setView("table"); } },
    { label: "Limpar filtros", hint: "Ação", run: () => { area("catalog", false, true); clearFilters(); } },
    { label: "Comparar ofertas dos selecionados", hint: "Ação", run: () => { area("compare", false, true); compare(); } },
    { label: "Estimar custo dos selecionados", hint: "Ação", run: () => openOp("/calculate", { models: [...selected.keys()].join(","), input_tokens: 1000, output_tokens: 500, currency: filters.currency }) },
  ];
  const seen = new Set();
  for (const model of [...selected.values(), ...items]) {
    if (!model?.id || seen.has(model.id)) continue;
    seen.add(model.id);
    commands.push({
      label: modelName(model),
      hint: "Abrir ficha",
      search: (modelName(model) + " " + model.id + " " + (model.creator || "")).toLowerCase(),
      run: () => details(model),
    });
  }
  for (const operation of ops) {
    commands.push({
      label: operation.name,
      hint: "Operação " + operation.method,
      search: (operation.name + " " + operation.path).toLowerCase(),
      run: () => openOp(operation.path, {}, false, operation.method),
    });
  }
  return commands;
}
function renderPalette() {
  const query = $("#paletteInput").value.trim().toLowerCase();
  const all = paletteCommands();
  paletteItems = (query
    ? all.filter((c) => (c.search || c.label.toLowerCase()).includes(query))
    : all
  ).slice(0, 30);
  paletteActive = Math.min(paletteActive, Math.max(0, paletteItems.length - 1));
  const host = $("#paletteList");
  if (!paletteItems.length) {
    host.replaceChildren(el("p", "Nenhum comando para este texto.", "paletteEmpty"));
    return;
  }
  host.replaceChildren(
    ...paletteItems.map((command, i) => {
      const button = btn("", () => runPalette(i));
      button.className = "paletteItem";
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(i === paletteActive));
      button.append(el("span", command.label), el("small", command.hint));
      return button;
    }),
  );
}
function runPalette(index) {
  const command = paletteItems[index];
  if (!command) return;
  $("#palette").close();
  command.run();
}
function openPalette() {
  const dialog = $("#palette");
  paletteActive = 0;
  $("#paletteInput").value = "";
  renderPalette();
  if (!dialog.open) dialog.showModal();
  $("#paletteInput").focus();
}

function restoreFromUrl() {
  const params = new URLSearchParams(location.search);
  if (params.get("q")) $("#query").value = params.get("q");
  for (const key of ["sort", "currency", "has_pricing"]) {
    if (params.get(key)) {
      const input = $(`#filters [name="${key}"]`);
      if (input) input.value = params.get(key);
    }
  }
  for (const key of facetKeys) {
    if (params.get(key)) pendingFacets[key] = params.get(key);
  }
  if (Object.keys(pendingFacets).length) {
    $("#facets").open = true;
  }
  viewMode = params.get("view") === "table" ? "table" : "grid";
  $("#gridView").setAttribute("aria-pressed", String(viewMode === "grid"));
  $("#tableView").setAttribute("aria-pressed", String(viewMode === "table"));
  const tab = params.get("tab");
  if (panels.includes(tab)) currentArea = tab;
  const compareIds = (params.get("compare") || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 5);
  for (const id of compareIds) selected.set(id, { id, display_name: id });
  updateClearQuery();
  return { compareIds, modelId: params.get("model") };
}

function restoreSelectedModels(ids) {
  if (!ids.length) return;
  run(
    "restoreCompare",
    buildRequest(op("/models/bulk"), {
      ids: ids.join(","),
      include: "pricing",
      currency: filters.currency || "USD",
    }),
    (payload) => {
      for (const model of rowsOf(payload.data.data)) {
        if (selected.has(model.id)) selected.set(model.id, model);
      }
      picks();
      renderSpecs();
      if (items.length) renderCatalog();
    },
    () => {},
  );
}

async function init() {
  const response = await fetch("./operations.json");
  if (!response.ok) throw Error("Não foi possível carregar as operações.");
  ops = await response.json();
  populateOperations();

  const { compareIds, modelId: restoreModelId } = restoreFromUrl();

  $("#catalogTab").onclick = () => area("catalog", false, true);
  $("#compareTab").onclick = () => area("compare", false, true);
  $("#workTab").onclick = () => area("work", false, true);
  $("#runCompare").onclick = compare;
  const estimate = () =>
    openOp("/calculate", {
      models: [...selected.keys()].join(","),
      input_tokens: 1000,
      output_tokens: 500,
      currency: filters.currency,
    });
  $("#calcSelection").onclick = estimate;
  $("#trayCost").onclick = estimate;
  $("#trayCompare").onclick = () => {
    area("compare", false, true);
    compare();
  };
  $("#clearSelection").onclick = () => {
    selected.clear();
    stop("compare");
    $("#compareData").replaceChildren();
    picks();
    renderSpecs();
    renderCatalog();
    syncUrl();
    toast("Seleção de comparação limpa.");
  };
  $("#operation").onchange = () => {
    const operation = ops[Number($("#operation").value)];
    openOp(operation.path, {}, false, operation.method);
  };
  $("#opForm").onsubmit = (event) => {
    event.preventDefault();
    execute();
  };
  $("#filters").onsubmit = (event) => {
    event.preventDefault();
    hideSuggestions();
    catalog();
  };
  $("#filters").addEventListener("change", (event) => {
    if (["sort", "currency", "has_pricing"].includes(event.target.name)) catalog();
    else renderActiveFilters();
  });
  $("#clear").onclick = clearFilters;
  $("#facets").ontoggle = () => {
    if ($("#facets").open) options();
  };
  $("#more").onclick = () => catalog(true);
  $("#retry").onclick = () => catalog(catalogFailure);
  $("#close").onclick = () => $("#detail").close();
  $("#detail").onclose = () => {
    stop("detail");
    if (currentDetailId && !restoringHistory) {
      currentDetailId = null;
      syncUrl();
    }
  };
  $("#mobileSearch").onclick = openPalette;
  $("#paletteInput").addEventListener("input", () => { paletteActive = 0; renderPalette(); });
  $("#paletteInput").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      paletteActive = event.key === "ArrowDown"
        ? Math.min(paletteActive + 1, paletteItems.length - 1)
        : Math.max(paletteActive - 1, 0);
      renderPalette();
    } else if (event.key === "Enter") {
      event.preventDefault();
      runPalette(paletteActive);
    }
  });
  window.addEventListener("scroll", () => {
    document.body.classList.toggle("scrolled", window.scrollY > 120);
  }, { passive: true });
  window.addEventListener("popstate", () => {
    restoringHistory = true;
    const params = new URLSearchParams(location.search);
    const tab = params.get("tab");
    area(panels.includes(tab) ? tab : "catalog");
    const modelId = params.get("model");
    const dialog = $("#detail");
    if (modelId && modelId !== currentDetailId) {
      const known = selected.get(modelId) || items.find((m) => m.id === modelId) || { id: modelId, display_name: modelId };
      details(known, false);
    } else if (!modelId && dialog.open) {
      currentDetailId = null;
      dialog.close();
    }
    restoringHistory = false;
  });
  $("#gridView").onclick = () => setView("grid");
  $("#tableView").onclick = () => setView("table");
  $("#clearQuery").onclick = () => {
    $("#query").value = "";
    updateClearQuery();
    hideSuggestions();
    catalog();
    $("#query").focus();
  };
  for (const button of document.querySelectorAll("[data-quick]")) {
    button.onclick = () => {
      $("#query").value = button.dataset.quick;
      updateClearQuery();
      catalog();
    };
  }
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openPalette();
    }
    if (event.key === "Escape") hideSuggestions();
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search")) hideSuggestions();
  });

  let timer;
  let activeSuggestion = -1;
  $("#query").addEventListener("keydown", (event) => {
    const optionsList = [...$("#suggestions").querySelectorAll(".suggestion")];
    if (!optionsList.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      activeSuggestion =
        event.key === "ArrowDown"
          ? Math.min(activeSuggestion + 1, optionsList.length - 1)
          : Math.max(activeSuggestion - 1, 0);
      optionsList.forEach((option, index) =>
        option.setAttribute("aria-selected", String(index === activeSuggestion)),
      );
      $("#query").setAttribute(
        "aria-activedescendant",
        optionsList[activeSuggestion].id,
      );
    } else if (event.key === "Enter" && activeSuggestion >= 0) {
      event.preventDefault();
      optionsList[activeSuggestion].click();
      activeSuggestion = -1;
    }
  });
  $("#query").oninput = () => {
    updateClearQuery();
    clearTimeout(timer);
    stop("suggest");
    hideSuggestions();
    activeSuggestion = -1;
    const query = $("#query").value.trim();
    if (query.length < 2) return;
    timer = setTimeout(
      () =>
        run(
          "suggest",
          buildRequest(op("/models/typeahead"), { q: query, limit: 6 }),
          (payload) => showSuggestions(rowsOf(payload.data.data)),
          () => hideSuggestions(),
        ),
      350,
    );
  };

  openOp("/models", {}, false, "GET", false);
  area(currentArea);
  picks();
  renderSpecs();
  if (Object.keys(pendingFacets).length) options();
  await catalog();
  restoreSelectedModels(compareIds);
  if (restoreModelId) {
    const known = selected.get(restoreModelId) || items.find((m) => m.id === restoreModelId) || { id: restoreModelId, display_name: restoreModelId };
    details(known, false);
  }
}

function setView(mode) {
  viewMode = mode;
  $("#gridView").setAttribute("aria-pressed", String(mode === "grid"));
  $("#tableView").setAttribute("aria-pressed", String(mode === "table"));
  renderCatalog();
  syncUrl();
}

init().catch((error) => {
  $("#catalogStatus").textContent = "Falha ao abrir o aplicativo: " + error.message;
  $("#cards").setAttribute("aria-busy", "false");
  const empty = el("div", undefined, "emptyState");
  empty.append(
    el("h3", "Falha ao abrir o aplicativo"),
    el("p", error.message, "muted"),
  );
  $("#cards").replaceChildren(empty);
});
