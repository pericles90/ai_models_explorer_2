# Contrato da API CloudPrice

Este projeto consulta a API de modelos de IA da CloudPrice, sem conta, sem chave e sem fazer chamadas de inferência. O catálogo reúne modelos de linguagem, imagem, áudio, vídeo, embeddings e outros tipos; nem todo modelo tem informação de preço. Criador do modelo e provedor que o hospeda não são necessariamente a mesma entidade.

**Base:** `https://ai.cloudprice.net/api/v1`. [Guia de uso](https://cloudprice.net/models/api) · [OpenAPI JSON](https://cloudprice.net/models/api/openapi.json) · [Planos](https://cloudprice.net/pricing) · [Termos de uso](https://cloudprice.net/content/terms).

## Superfície documentada

Conferência em 27 de dezembro de 2026 (horário de São Paulo): a especificação oficial servida pelo host lista **20 caminhos e 21 operações**. A página de apresentação cita 17 endpoints; para implementar as rotas, prevalece o contrato legível por máquina. Todos os caminhos abaixo são relativos à base. Um `id` de provedor ou modelo deve ser codificado como um único segmento de URL.

| Operação | Entrada principal | Resultado / particularidade |
|---|---|---|
| GET /models | `q, type, creator, family, tier, capability, provider, has_pricing, deprecated, min_context, max_context, sort, include, currency, page_size, next_token` | Lista paginada de modelos. `include=pricing,benchmarks` pede dados adicionais quando necessário. |
| GET /models/options | Filtros de tipo, criador, família, tier, capacidades, provedor, disponibilidade de preço e depreciação | Facetas com contagens; moedas usam `code, symbol, name`. Na resposta observada também vieram `provider_regions` e `total_all_models`. |
| GET /models/typeahead | `q`; `limit` até 20 | Sugestões com tipo, ID e rótulo. Não confundir sugestão de provedor com modelo. |
| GET /models/resolve | `ids`, 1–50 separados por vírgula | IDs canônicos, correspondências e não resolvidos. Aceita diferentes esquemas de identificação. |
| GET /models/bulk | `ids`, 1–5; `include, currency` | Dados de vários modelos com ambiguidades e não resolvidos separados da lista principal. |
| GET /models/{id} | `include, currency` | Ficha: `display_name, creator, type, modalities, context_window, max_output_tokens, capabilities, deprecated`, entre outros. |
| GET /models/{id}/pricing | `currency, provider, tier, dimension, region` | `summary` e `providers[].tiers[].regions[].prices[]`. Cada linha preserva unidade, dimensão, preço, variante, limiar, modo de cobrança e fonte quando disponíveis. |
| GET /models/{id}/pricing/calculate | Volumes de entrada, saída, raciocínio, cache, imagens, segundos de áudio e chamadas; seletores de provedor, tier, variante, região e moeda | `result` é a opção selecionada; `options` contém as combinações, não apenas as que correspondem ao seletor. Não soma tarifas de unidades distintas por conta própria. |
| GET /calculate | `models` separados por vírgula e o mesmo cenário de uso | `results, unresolved, no_pricing`. Até 50 IDs na especificação; a receita publicada demonstra até 5. |
| POST /calculate | Mesmo cálculo, JSON, `models` como string ou array; corpo de até 64 KiB | Variante de transporte documentada; não contrata nem executa os modelos. |
| GET /models/{id}/compare | `with` com 1–4 modelos adicionais; `currency, dimensions, tier, provider` | Comparação de preços sem apagar contexto de tier, unidade, região, limite e variante. |
| GET /models/{id}/similar | `strategy` = balanced, capability, price ou performance; `limit` até 50; `currency` | Alternativas similares segundo os dados e a estratégia do provedor. |
| GET /providers | `has_models, has_pricing, hosts_platform, own_models, tags, sort` | Catálogo de provedores. `self_hosted` é um agrupamento sintético, não um revendedor. |
| GET /providers/{id} | ID de provedor | Metadados, links de documentação, cobertura e capacidades. |
| GET /providers/{id}/models | `type, creator, q, sort, include, currency, page_size, next_token` | Catálogo paginado daquele provedor. |
| GET /benchmarks | Sem parâmetros | Métricas com descrição, fonte, cobertura e direção (`higher_is_better`). |
| GET /benchmarks/{slug}/leaderboard | `type, creator, page_size, next_token` | Ranking paginado: modelo, posição, valor e valor formatado. Use slugs descobertos pela API. |
| GET /models/{id}/benchmarks | ID do modelo | Pontuações agrupadas por fonte em `data.sources[].scores[]`; nem toda fonte cobre todos os modelos. |
| GET /instances/gpu-fit | `instance` (AWS EC2) ou `gpu_memory_mb`; `type, quant, limit` | Estimativa de quais modelos de pesos abertos caberiam na VRAM. No acesso gratuito, no máximo três, FP16. Uma lista vazia é válida. |
| GET /models/{id}/instances | `cloud=all/aws/azure/gcp`, `quant, limit` | Ranking de máquinas compatíveis com o modelo de pesos abertos; acesso gratuito: até três, FP16. Modelos somente por API/peso desconhecido podem dar 404. |
| GET /litellm_model_prices.json | `mode` opcional; `debug=1` troca o formato | Feed no formato de mapa do LiteLLM. Por padrão não usa o envelope `data/meta`. Preferir o link direto da fonte; não baixar automaticamente ao abrir o app. |

## Transporte, integridade e limites

* O envelope usual é `{data, meta, pagination?}`. Em `/models`, `/providers/{id}/models` e nos rankings, seguir somente o `pagination.next_token` opaco fornecido pela resposta, preservando os filtros. `page_size` máximo de 1.000 para modelos e 200 nos rankings. Não paginar o catálogo inteiro em background.
* Foi observado `Access-Control-Allow-Origin: *`, métodos GET/POST/OPTIONS e `X-RateLimit-Limit: 20` em GET de catálogo. A janela não apareceu nesse cabeçalho; 20 não deve ser tratado como taxa garantida por segundo ou por minuto. Debounce nas buscas; respeitar 429, `Retry-After` se presente e falhas temporárias. O header observado em /models foi `Cache-Control: public, s-maxage=300, stale-while-revalidate=1500`; outros recursos podem diferir.
* Distinguir não resolvido, ambíguo, indisponível, gratuito e zero de fato. Não substituir ausências por zero. Nos cálculos a moeda pode variar: mostrar a resposta do provedor, não presumir USD nem apresentar câmbio ou preço como garantia de cobrança.
* Teste consultivo real: em 27/12/2026, `/models?page_size=1` e `/models/options` retornaram 200; a lista padrão tinha **3.957** itens, dos quais o contador de precificados era **2.056**; a API informou separadamente **4.473** em `total_all_models`. Os três números são distintos, dinâmicos e não devem virar constantes. As facetas incluem BRL.
* Teste consultivo real: o cálculo para `anthropic-claude-5-6-opus`, 1.500 tokens de entrada e 500 de saída, retornou `total_cost=0.016` USD. É **estimativa naquele instante**, não preço fixo nem nota fiscal. Sem inferência e sem gasto. Catálogo, pricing, cálculo, GPQA, fornecedor OpenAI e GPU-fit retornaram HTTP 200. `meta.updated_at` às vezes é vazio; não inferir atualização naquela hora.
* Os campos e os limites podem mudar. A coleta de QA usa parâmetros mínimos sob demanda, não guarda respostas em massa e não deve ser usada para testes de carga.

## Escopo, credenciais e reuso

Além desta API, a CloudPrice tem um [portal de infraestrutura](https://developer.cloudprice.net/) para AWS, Azure e GCP; [MCP](https://cloudprice.net/mcp) oferece ferramentas sobre parte dos mesmos dados. Preços de máquinas que cabem os modelos já vêm dos dois endpoints de GPU desta especificação. Os produtos de infraestrutura, exportação paga e planos com assinatura não são indexadores extras de modelos e não são necessários para rodar o explorador. Nenhum token premium deve ser inserido no navegador. Não inicie testes ou assinaturas para ativar a aplicação.

A publicidade de API gratuita para integrações não equivale a uma licença para republicar um espelho. Os [termos](https://cloudprice.net/content/terms) restringem cópia/espelhamento, e separam consultas interativas de replicação ou histórico em massa nos planos de API. O repositório é da **aplicação**, não uma redistribuição do banco da CloudPrice nem de seus dados de terceiros. Use testes sintéticos, consulte dados sob demanda, atribua a fonte e não faça snapshots do dataset. Para redistribuição, arquivamento ou uso comercial que dependa de licença específica, valide as condições diretamente com o fornecedor.

### Resultado da verificação HTTP

Em 27/12/2026 (BRT), uma requisição GET representativa para cada um dos **20 caminhos** acima retornou HTTP 200 a partir do ambiente de desenvolvimento, sem autenticação. Para não baixar o feed inteiro, o teste do LiteLLM usou somente `mode=ocr`. No teste de infraestrutura de um modelo, o ID foi `meta-llama-3-1-8b-instruct`, com `cloud=aws`. O catálogo de benchmarks continha 18 métricas e a listagem de provedores, 112 entradas (incluindo agrupamentos). Essas verificações testam acesso à API; não são testes da interface. O POST alternativo está documentado no contrato e não foi disparado nesta rodada de GETs.

O campo `data.usage` observado no cálculo em lote usava chaves `input` e `output` (parâmetros da requisição: `input_tokens` e `output_tokens`). O valor computado se encontra em `data.results[].result.total_cost`; os modelos desconhecidos aparecem em `data.unresolved`, e os sem dados de preço em `data.no_pricing`. A comparação retorna `data.models[].prices_by_provider[].prices`, preservando provedor e região. No lookup em lote de fichas, por outro lado, `unresolved` e `ambiguous` ficam no topo da resposta.
