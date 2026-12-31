import {
  arr,
  rowsOf,
  number,
  nfmt,
  money,
  exactMoney,
  modelName,
  comparisonRows,
  pricingRows,
  certifiedCost,
  compact,
  pricingSummary,
  providerCount,
  CHANNEL_COLORS,
  logScalePos,
  priceRatio,
  RULER_MEDIAN,
  offerSignature,
  bestOfferIndexes,
} from "./core.mjs";
export const $ = (s) => document.querySelector(s);
export function el(tag, txt, cls) {
  const n = document.createElement(tag);
  if (txt !== undefined) n.textContent = txt;
  if (cls) n.className = cls;
  return n;
}
export function btn(text, action) {
  const n = el("button", text);
  n.type = "button";
  n.addEventListener("click", action);
  return n;
}
export const txt = (v) =>
  v === null || v === undefined || v === ""
    ? "Não informado"
    : typeof v === "boolean"
      ? v
        ? "Sim"
        : "Não"
      : number(v)
        ? nfmt(v)
        : String(v);
export function raw(title, obj) {
  const d = el("details");
  d.append(el("summary", title));
  d.addEventListener("toggle", () => {
    if (d.open && d.childElementCount === 1)
      d.append(el("pre", JSON.stringify(obj, null, 2)));
  });
  return d;
}
export function table(rows) {
  if (!rows.length) return el("p", "Nenhum registro retornado.", "muted");
  // Campos internos com sublinhado, como o preço bruto, não viram coluna.
  const cols = [...new Set(rows.flatMap(Object.keys))].filter(
    (k) => !k.startsWith("_"),
  );
  const t = el("table"),
    thead = t.createTHead(),
    hr = thead.insertRow();
  for (const k of cols) {
    const th = el("th", k.replaceAll("_", " "));
    th.scope = "col";
    hr.append(th);
  }
  const body = t.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const c of cols) {
      const td = tr.insertCell(),
        v = row[c];
      if (v && typeof v === "object") td.append(raw("Detalhes", v));
      else {
        td.textContent = txt(v);
        if (number(v)) td.dataset.numeric = "true";
        // Valor exato acessível sem hover: título e texto para leitor de tela.
        if (c === "preço" && row._preco_exato && row._preco_exato !== v) {
          td.title = "Valor exato da fonte: " + row._preco_exato;
          td.append(el("span", " (valor exato: " + row._preco_exato + ")", "srOnly"));
        }
      }
    }
  }
  const sc = el("div", undefined, "scroll");
  sc.tabIndex = 0;
  sc.setAttribute("role", "region");
  sc.setAttribute("aria-label", "Tabela de resultados, role horizontalmente para ver todas as colunas");
  sc.append(t);
  return sc;
}
export function meta(p) {
  const n = el("p", undefined, "muted"),
    a = el(
      "a",
      "CloudPrice · " +
        p.method +
        " " +
        new URL(p.url).pathname.replace("/api/v1", ""),
    );
  a.href = p.method === "POST" ? "https://cloudprice.net/models/api" : p.url;
  a.rel = "noopener noreferrer";
  a.target = "_blank";
  n.append(
    a,
    document.createTextNode(
      " · Consulta: " +
        new Date(p.at).toLocaleString("pt-BR") +
        " · Atualização da fonte: " +
        (p.data?.meta?.updated_at || "não informada"),
    ),
  );
  return n;
}

const modalityLabels = {
  text: "Texto", image: "Visão", audio: "Áudio", video: "Vídeo",
  pdf: "PDF", file: "Arquivos", embedding: "Embeddings",
};
const capabilityLabels = {
  reasoning: "Raciocínio", function_calling: "Ferramentas",
  structured_outputs: "Saída estruturada", prompt_caching: "Cache de prompt",
  web_search: "Busca web", computer_use: "Uso de computador",
  code_execution: "Execução de código", file_search: "Busca em arquivos",
  parallel_function_calling: "Ferramentas paralelas",
};
export function modelChips(m) {
  const wrap = el("div", undefined, "chips");
  const seen = new Set();
  const add = (label, cls) => {
    if (!label || seen.has(label) || wrap.childElementCount >= 6) return;
    seen.add(label);
    wrap.append(el("span", label, cls));
  };
  for (const x of arr(m.modalities?.input)) add(modalityLabels[x] || x, "chip");
  for (const [k, v] of Object.entries(m.capabilities || {}))
    if (v === true) add(capabilityLabels[k] || k.replaceAll("_", " "), "chip capability");
  if (!wrap.childElementCount) wrap.append(el("span", "Capacidades não informadas", "chip"));
  return wrap;
}
export function modelMetrics(m) {
  const price = pricingSummary(m);
  const currency = price.currency || m.pricing?.currency;
  const providers = providerCount(m);
  const dl = el("dl", undefined, "metrics");
  for (const [key, v, cls, title] of [
    ["Entrada / 1M", money(price.min_input_per_1m, currency), "price", "Menor preço de entrada retornado, por 1 milhão de tokens. Valor exato da fonte: " + exactMoney(price.min_input_per_1m, currency)],
    ["Saída / 1M", money(price.min_output_per_1m, currency), "price", "Menor preço de saída retornado, por 1 milhão de tokens. Valor exato da fonte: " + exactMoney(price.min_output_per_1m, currency)],
    ["Contexto", number(m.context_window) ? compact(m.context_window) : "Não informado", "", number(m.context_window) ? nfmt(m.context_window) + " tokens" : ""],
    ["Saída máxima", number(m.max_output_tokens) ? compact(m.max_output_tokens) : "Não informado", "", number(m.max_output_tokens) ? nfmt(m.max_output_tokens) + " tokens" : ""],
    ["Provedores", providers === null ? "Não informado" : nfmt(providers), "", ""],
    ["Lançamento", m.release_date ? String(m.release_date).slice(0, 7) : "Não informado", "", m.release_date || ""],
  ]) {
    const r = el("div", undefined, cls || undefined);
    const dd = el("dd", v);
    if (title) {
      dd.title = title;
      dd.append(el("span", " (" + title + ")", "srOnly"));
    }
    r.append(el("dt", key), dd);
    dl.append(r);
  }
  return dl;
}
// Dumbbell de entrada e saída sobre a régua logarítmica fixa. Círculo cheio
// é entrada, anel é saída, para não depender só de cor. A distância entre os
// pontos é a razão de preço, também escrita ao lado.
export function priceDumbbell(m, large = false) {
  const price = pricingSummary(m);
  const currency = price.currency || m.pricing?.currency;
  const input = price.min_input_per_1m;
  const output = price.min_output_per_1m;
  const inPos = logScalePos(input);
  const outPos = logScalePos(output);
  const ratio = priceRatio(input, output);
  const wrap = el("div", undefined, "dumbbell" + (large ? " dumbbellLarge" : ""));
  const track = el("div", undefined, "dumbbellTrack");
  track.setAttribute("aria-hidden", "true");
  for (const decade of [0.01, 0.1, 1, 10, 100]) {
    const tick = el("i", undefined, "dumbbellTick");
    tick.style.left = logScalePos(decade) * 100 + "%";
    track.append(tick);
  }
  const median = el("i", undefined, "dumbbellMedian");
  median.style.left = logScalePos(RULER_MEDIAN) * 100 + "%";
  median.title = "Mediana do catálogo";
  track.append(median);
  if (inPos !== null && outPos !== null) {
    const bar = el("i", undefined, "dumbbellBar");
    bar.style.left = Math.min(inPos, outPos) * 100 + "%";
    bar.style.width = Math.abs(outPos - inPos) * 100 + "%";
    track.append(bar);
  }
  if (inPos !== null) {
    const dot = el("i", undefined, "dumbbellDot in");
    dot.style.left = inPos * 100 + "%";
    track.append(dot);
  }
  if (outPos !== null) {
    const dot = el("i", undefined, "dumbbellDot out");
    dot.style.left = outPos * 100 + "%";
    track.append(dot);
  }
  const caption = el("p", undefined, "dumbbellCaption");
  if (inPos === null && outPos === null) {
    caption.textContent = "Sem preço mínimo retornado para posicionar na régua.";
  } else {
    const parts = [];
    if (inPos !== null) parts.push("entrada " + money(input, currency));
    if (outPos !== null) parts.push("saída " + money(output, currency));
    caption.textContent =
      parts.join(" · ") +
      (ratio !== null
        ? " · saída " + nfmt(Math.round(ratio * 10) / 10) + "× a entrada"
        : "") +
      " por 1M, na régua de 0,01 a 100";
  }
  wrap.setAttribute("role", "img");
  wrap.setAttribute(
    "aria-label",
    "Posição de preço de " + modelName(m) + " na régua logarítmica. " + caption.textContent +
      ". Menores valores retornados, podem vir de provedores ou regiões diferentes.",
  );
  wrap.append(track, caption);
  return wrap;
}
export function modelCard(m, compare, detail, selected, notify, channel = -1) {
  const name = modelName(m);
  const n = el("article", undefined, "card" + (selected ? " selected" : ""));
  n.dataset.cardId = m.id;
  if (selected && channel >= 0) {
    n.style.setProperty("--channel", CHANNEL_COLORS[channel % CHANNEL_COLORS.length]);
    n.dataset.channel = String(channel);
  }
  const top = el("div", undefined, "cardTop");
  const mark = el("span", String(m.creator || "?").slice(0, 1), "creatorMark");
  mark.setAttribute("aria-hidden", "true");
  top.append(
    mark,
    el("span", [m.creator, m.family, m.type].filter(Boolean).join(" · ") || "Criador não informado", "cardEyebrow"),
  );
  const idRow = el("div", undefined, "modelIdRow");
  const copy = btn("Copiar ID", async () => {
    try {
      await navigator.clipboard.writeText(m.id);
      copy.textContent = "Copiado";
      notify?.("Identificador copiado: " + m.id);
    } catch {
      notify?.("Não foi possível copiar automaticamente. ID: " + m.id);
    }
    setTimeout(() => (copy.textContent = "Copiar ID"), 1800);
  });
  copy.className = "copyId";
  copy.setAttribute("aria-label", "Copiar identificador de " + name);
  idRow.append(el("span", m.id, "modelId"), copy);
  const ctr = el("div", undefined, "controls");
  const detailBtn = btn("Abrir ficha", () => detail(m));
  detailBtn.setAttribute("aria-label", "Abrir ficha de " + name);
  const pick = btn(selected ? "Remover da comparação" : "Comparar", () => compare(m));
  pick.setAttribute("aria-pressed", String(selected));
  pick.setAttribute("aria-label", (selected ? "Remover " : "Adicionar ") + name + (selected ? " da comparação" : " à comparação"));
  pick.dataset.model = m.id;
  ctr.append(detailBtn, pick);
  n.append(
    top,
    el("h3", name),
    idRow,
    el("p", m.description || "Descrição não informada pela fonte.", "description"),
    modelChips(m),
    priceDumbbell(m),
    modelMetrics(m),
    ctr,
  );
  return n;
}
export function modelSummary(m) {
  const box = el("div", undefined, "modelSummary");
  box.append(
    el("p", m.description || "Descrição não informada pela fonte.", "description"),
    modelChips(m),
    priceDumbbell(m, true),
    modelMetrics(m),
    el(
      "p",
      "Preços mínimos retornados por 1 milhão de tokens. Entrada e saída podem vir de provedores ou regiões diferentes, então a posição na régua é triagem, não oferta fechada.",
      "muted cautionNote",
    ),
  );
  return box;
}

function pairs(obj) {
  const simple = Object.entries(obj || {})
    .filter(([, v]) => v == null || typeof v !== "object")
    .map(([campo, valor]) => ({ campo, valor }));
  return table(simple);
}
function costRows(d) {
  return (Array.isArray(d.results) ? d.results : [d]).flatMap((o) => {
    const vals = (o.options || []).filter(
      (x) =>
        (!d.provider || x.provider_id === d.provider) &&
        (!d.region || x.region === d.region) &&
        (!d.provider_model_id || x.provider_model_id === d.provider_model_id) &&
        (!d.tier || x.tier === d.tier),
    );
    return vals.length
      ? vals.map((x) => ({
          modelo: o.display_name || o.model_id,
          provedor: x.provider_name || x.provider_id,
          variante: x.provider_model_id,
          tarifa: x.tier,
          região: x.region,
          custo: certifiedCost(x, d.usage, d.currency),
          detalhamento: x.breakdown,
        }))
      : [
          {
            modelo: o.display_name || o.model_id,
            custo: certifiedCost(o.result, d.usage, d.currency),
            provedores: o.result?.providers,
            detalhamento: o.result?.breakdown,
          },
        ];
  });
}
export function renderResult(host, p, op, go, more) {
  host.replaceChildren();
  const d = p.data.data;
  host.append(meta(p));
  if (d?.subscription_required)
    host.append(
      el(
        "p",
        "A CloudPrice limitou o resultado anônimo. Não há assinatura ativa nesta ferramenta.",
        "notice",
      ),
    );
  const missing = p.data.unresolved || d?.unresolved;
  if (missing?.length)
    host.append(el("p", "IDs não resolvidos: " + missing.join(", "), "notice"));
  if (Object.keys(p.data.ambiguous || {}).length)
    host.append(raw("IDs ambíguos", p.data.ambiguous));
  const unavailable = arr(d?.no_pricing || p.data.no_pricing);
  if (unavailable.length)
    host.append(
      el(
        "p",
        "Sem tarifa para a estimativa: " +
          unavailable
            .map((x) =>
              typeof x === "string"
                ? x
                : x?.display_name ||
                  x?.model_id ||
                  x?.id ||
                  "modelo não identificado",
            )
            .join(", "),
        "notice",
      ),
    );
  const path = op.path;
  if (path.endsWith("/compare")) {
    const models = rowsOf(d?.models),
      rows = comparisonRows(d),
      offers = new Map(),
      byId = new Map(
        models.map((m) => [m.model_id, m.display_name || m.model_id]),
      );
    const noOffers = models.filter(
      (m) => !rowsOf(m.prices_by_provider).some((x) => rowsOf(x.prices).length),
    );
    if (noOffers.length)
      host.append(
        el(
          "p",
          "Sem tarifas informadas: " +
            noOffers.map((m) => m.display_name || m.model_id).join(", "),
          "notice",
        ),
      );
    const bestIndexes = bestOfferIndexes(rows);
    const channelOf = new Map([...byId.keys()].map((id, i) => [id, i]));
    rows.forEach((r, index) => {
      const sig = [
        r.provedor,
        r.região,
        r.dimensão,
        r.unidade,
        r.acima_de_tokens,
        r.modo,
      ];
      const key = offerSignature(r);
      if (!offers.has(key)) offers.set(key, { sig, values: new Map() });
      const v = offers.get(key).values;
      if (!v.has(r.id)) v.set(r.id, []);
      v.get(r.id).push({
        text: r.preço + (r.variante ? " (" + r.variante + ")" : ""),
        exact: r._preco_exato,
        best: bestIndexes.has(index),
      });
    });
    if (offers.size) {
      const t = el("table"),
        head = t.createTHead().insertRow();
      const firstHead = el("th", "Condições da oferta");
      firstHead.scope = "col";
      head.append(firstHead);
      for (const [id, name] of byId) {
        const th = el("th", name);
        th.scope = "col";
        th.className = "channelHead";
        th.style.setProperty(
          "--channel",
          CHANNEL_COLORS[channelOf.get(id) % CHANNEL_COLORS.length],
        );
        head.append(th);
      }
      const tbody = t.createTBody();
      for (const o of offers.values()) {
        const tr = tbody.insertRow(),
          labels = [
            "Provedor",
            "Região",
            "Dimensão",
            "Unidade",
            "Acima de tokens",
            "Modo",
          ];
        tr.insertCell().textContent = o.sig
          .map((v, i) => labels[i] + ": " + txt(v))
          .join(" · ");
        for (const id of byId.keys()) {
          const cell = tr.insertCell();
          const vals = o.values.get(id) || [];
          if (!vals.length) {
            cell.textContent = "Sem oferta correspondente";
            continue;
          }
          cell.textContent = vals.map((x) => x.text).join("; ");
          const exacts = vals
            .filter((x) => x.exact && !x.text.startsWith(x.exact))
            .map((x) => x.exact);
          if (exacts.length) {
            cell.title = "Valor exato da fonte: " + exacts.join("; ");
            cell.append(
              el("span", " (valor exato: " + exacts.join("; ") + ")", "srOnly"),
            );
          }
          if (vals.some((x) => x.best)) {
            cell.className = "best";
            cell.title =
              "Menor valor nestas mesmas condições de provedor, região, dimensão, unidade e faixa" +
              (exacts.length ? ". Valor exato da fonte: " + exacts.join("; ") : "");
            cell.append(el("span", " Menor nestas condições.", "srOnly"));
          }
        }
      }
      const sc = el("div", undefined, "scroll");
      sc.tabIndex = 0;
      sc.setAttribute("role", "region");
      sc.setAttribute("aria-label", "Matriz de ofertas comparáveis");
      sc.append(t);
      host.append(
        el("p", "Destaque verde apenas quando há outro modelo nas mesmas condições de provedor, região, dimensão, unidade e faixa, calculado sobre o preço bruto da fonte.", "muted"),
        sc,
        el("h3", "Tarifas e fontes por modelo"),
        table(rows),
      );
    } else
      host.append(el("p", "Nenhuma oferta comparável retornada.", "muted"));
  } else if (path.endsWith("/pricing")) host.append(table(pricingRows(d)));
  else if (path.endsWith("/calculate"))
    host.append(
      el(
        "p",
        "Estimativa da fonte para a carga indicada; sem contratação. Não somamos mínimos de ofertas diferentes.",
        "muted",
      ),
      table(costRows(d)),
    );
  else if (path === "/providers" || path === "/benchmarks") {
    const rows = rowsOf(d).map((x) =>
      path === "/providers"
        ? { id: x.id, provedor: x.name, modelos: x.model_count }
        : {
            id: x.slug,
            benchmark: x.label,
            modelos: x.model_count,
            maior_é_melhor: x.higher_is_better,
          },
    );
    const box = el("div", undefined, "scroll");
    const t = el("table");
    const hr = t.createTHead().insertRow();
    for (const k of [...Object.keys(rows[0] || {}), "ação"]) {
      const th = el("th", k.replaceAll("_", " "));
      th.scope = "col";
      hr.append(th);
    }
    const body = t.createTBody();
    for (const r of rows) {
      const tr = body.insertRow();
      for (const v of Object.values(r)) tr.insertCell().textContent = txt(v);
      const cell = tr.insertCell();
      if (path === "/providers") {
        cell.append(
          btn("Ficha", () => go("/providers/{id}", { id: r.id })),
          btn("Modelos", () => go("/providers/{id}/models", { id: r.id })),
        );
      } else
        cell.append(
          btn("Ranking", () =>
            go("/benchmarks/{slug}/leaderboard", { slug: r.id }),
          ),
        );
    }
    box.tabIndex = 0;
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", path === "/providers" ? "Tabela de provedores" : "Tabela de benchmarks");
    box.append(t);
    host.append(rows.length ? box : el("p", "Nenhum registro."));
  } else if (path.endsWith("/benchmarks") && d?.sources)
    host.append(
      table(
        rowsOf(d.sources).flatMap((s) =>
          rowsOf(s.scores).map((x) => ({
            fonte: s.source,
            métrica: x.label || x.metric,
            valor: x.value,
            ranking: x.rank,
            total: x.total,
            maior_é_melhor: x.higher_is_better,
          })),
        ),
      ),
    );
  else if (path.endsWith("/instances") || path.endsWith("/gpu-fit"))
    host.append(table(rowsOf(d?.instances || d?.models)));
  else if (path === "/models/resolve")
    host.append(
      table(
        Object.entries(d?.resolved || {}).map(([entrada, v]) => ({
          entrada,
          ...v,
        })),
      ),
    );
  else if (Array.isArray(d)) {
    const rows = rowsOf(d).map((x) =>
      x.display_name && Object.hasOwn(x, "context_window")
        ? {
            modelo: modelName(x),
            id: x.id,
            criador: x.creator,
            contexto: x.context_window,
            mais: x,
          }
        : x,
    );
    host.append(table(rows));
  } else if (d && typeof d === "object") {
    if (path === "/models/options") {
      for (const [k, v] of Object.entries(d))
        if (Array.isArray(v)) host.append(raw(k + " (" + v.length + ")", v));
        else host.append(el("p", k + ": " + txt(v)));
    } else {
      if (d.display_name && Object.hasOwn(d, "context_window")) host.append(modelSummary(d));
      const allFields = el("details");
      allFields.append(el("summary", "Todos os campos retornados"), pairs(d));
      host.append(allFields);
      for (const [k, v] of Object.entries(d))
        if (v && typeof v === "object") host.append(raw(k, v));
    }
  } else host.append(el("p", txt(d)));
  if (more) host.append(btn("Próxima página", more));
  host.append(raw("Resposta JSON desta consulta", p.data));
}
