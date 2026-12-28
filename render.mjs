import {
  arr,
  rowsOf,
  number,
  nfmt,
  money,
  modelName,
  comparisonRows,
  pricingRows,
  certifiedCost,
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
  const cols = [...new Set(rows.flatMap(Object.keys))];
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
      else td.textContent = txt(v);
    }
  }
  const sc = el("div", undefined, "scroll");
  sc.tabIndex = 0;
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
export function modelCard(m, compare, detail, selected) {
  const n = el("article", undefined, "card");
  n.append(
    el(
      "div",
      (m.creator || "Criador não informado") +
        " / " +
        (m.type || "Tipo não informado"),
      "mono",
    ),
    el("h3", modelName(m)),
    el("div", m.id, "mono"),
  );
  const dl = el("dl");
  for (const [key, v] of [
    [
      "Contexto",
      number(m.context_window)
        ? nfmt(m.context_window) + " tokens"
        : "Não informado",
    ],
    [
      "Entrada mín. / 1M tokens",
      money(m.pricing?.min_input_per_1m, m.pricing?.currency),
    ],
    [
      "Saída mín. / 1M tokens",
      money(m.pricing?.min_output_per_1m, m.pricing?.currency),
    ],
  ]) {
    const r = el("div");
    r.append(el("dt", key), el("dd", v));
    dl.append(r);
  }
  const ctr = el("div", undefined, "controls");
  const pick = btn(selected ? "Remover da comparação" : "Comparar", () =>
    compare(m),
  );
  pick.setAttribute("aria-pressed", String(selected));
  pick.dataset.model = m.id;
  ctr.append(
    btn("Abrir ficha", () => detail(m)),
    pick,
  );
  n.append(dl, ctr);
  return n;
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
    for (const r of rows) {
      const sig = [
        r.provedor,
        r.região,
        r.dimensão,
        r.unidade,
        r.acima_de_tokens,
        r.modo,
      ];
      const key = JSON.stringify(sig);
      if (!offers.has(key)) offers.set(key, { sig, values: new Map() });
      const v = offers.get(key).values;
      if (!v.has(r.id)) v.set(r.id, []);
      v.get(r.id).push(r.preço + (r.variante ? " (" + r.variante + ")" : ""));
    }
    if (offers.size) {
      const t = el("table"),
        head = t.createTHead().insertRow();
      for (const key of ["Condições da oferta", ...byId.values()])
        head.append(el("th", key));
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
        for (const id of byId.keys())
          tr.insertCell().textContent =
            o.values.get(id)?.join("; ") || "Sem oferta correspondente";
      }
      const sc = el("div", undefined, "scroll");
      sc.tabIndex = 0;
      sc.append(t);
      host.append(sc, el("h3", "Tarifas e fontes por modelo"), table(rows));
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
    for (const k of [...Object.keys(rows[0] || {}), "ação"])
      hr.append(el("th", k.replaceAll("_", " ")));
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
      host.append(pairs(d));
      for (const [k, v] of Object.entries(d))
        if (v && typeof v === "object") host.append(raw(k, v));
    }
  } else host.append(el("p", txt(d)));
  if (more) host.append(btn("Próxima página", more));
  host.append(raw("Resposta JSON desta consulta", p.data));
}
