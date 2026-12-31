# AI Models Explorer 2

Explorador de modelos de inteligência artificial generativa, inspirado no [AI Models Explorer original](https://github.com/pericles90/ai_models_explorer) e agora baseado na **API de modelos de IA da CloudPrice**.

A proposta é ajudar a localizar, comparar e avaliar modelos, incluindo as ofertas comerciais de diferentes provedores, os limites de contexto, benchmarks disponíveis e infraestrutura de GPU. A CloudPrice é a fonte dos dados; este projeto é independente e não representa a CloudPrice nem os provedores listados.

## Como executar

A aplicação é estática, em HTML, CSS e JavaScript (ES Modules). Não requer instalação de dependências JavaScript nem backend próprio. É necessário um navegador moderno, acesso à internet e um servidor HTTP estático.

```bash
git clone https://github.com/pericles90/ai_models_explorer_2.git
cd ai_models_explorer_2
python -m http.server 8000
```

Abra [http://localhost:8000](http://localhost:8000). Em sistemas nos quais o interpretador é chamado `python3`, substitua `python` por `python3`.

A abertura direta de `index.html` por `file://` não é recomendada, devido às restrições do navegador para módulos JavaScript. Também é possível hospedar a aplicação em um servidor estático compatível, como GitHub Pages, observados os termos de uso da fonte.

## Explorar

- Catálogo paginado (24 registros por consulta) com busca por nome, família e identificador, autocomplete, buscas rápidas, filtros pesquisáveis por grupo, chips de filtros ativos, ordenação, moeda e alternância entre cards e tabela densa. A próxima página é solicitada pelo usuário.
- Cards de triagem com descrição, modalidades, capacidades, contexto, saída máxima, provedores, lançamento e menores preços de entrada e saída por 1 milhão de tokens. Esses mínimos podem vir de provedores ou regiões diferentes e não substituem a comparação de ofertas.
- Ficha individual de cada modelo com resumo, métricas, campos completos recolhidos e atalhos para preços, benchmarks, similares e infraestrutura.
- Comparação de dois a cinco modelos com bandeja fixa de seleção, matriz de especificações e ofertas agrupadas por condições comerciais equivalentes. O menor valor só é destacado dentro da mesma assinatura de provedor, região, dimensão, unidade e faixa.
- Estado compartilhável por URL: busca, filtros, ordenação, moeda, visão, aba e seleção de comparação podem ser restaurados por link.
- Consultas especializadas à API agrupadas por tarefa, inclusive cálculo de custos, provedores, benchmarks, modelos similares e infraestrutura. O feed LiteLLM tem acesso pelo link oficial, sem download ou armazenamento de uma cópia pelo explorador. Os cálculos são estimativas; o explorador não envia prompts para inferência, não contrata servidores e não realiza compras.
- A auditoria que motivou o redesign e os próximos passos de UX estão em [docs/ui-ux-analise.md](docs/ui-ux-analise.md).

O catálogo não é um ranking absoluto de todos os modelos existentes. A cobertura depende do que a CloudPrice disponibiliza. A presença de um modelo no catálogo não garante sua disponibilidade em todas as regiões ou provedores.

## Fonte e operações

- [CloudPrice: catálogo de IA](https://cloudprice.net/models)
- [Documentação da API](https://cloudprice.net/models/api)
- [OpenAPI oficial](https://cloudprice.net/models/api/openapi.json)
- Base: `https://ai.cloudprice.net/api/v1`

A especificação consultada descreve 20 caminhos e 21 operações HTTP para dados de modelos de IA. A aplicação disponibiliza operações de consulta por formulário e encaminha o acesso ao feed LiteLLM diretamente à fonte. A presença de uma operação na especificação não é garantia de que todos os resultados sejam oferecidos sem autenticação ou assinatura.

| Área | Caminhos |
|---|---|
| Catálogo e identificadores | `GET /models`, `GET /models/options`, `GET /models/typeahead`, `GET /models/resolve`, `GET /models/bulk`, `GET /models/{id}` |
| Ofertas e estimativas | `GET /models/{id}/pricing`, `GET /models/{id}/pricing/calculate`, `GET /calculate`, `POST /calculate` |
| Comparações e similares | `GET /models/{id}/compare`, `GET /models/{id}/similar` |
| Benchmarks | `GET /models/{id}/benchmarks`, `GET /benchmarks`, `GET /benchmarks/{slug}/leaderboard` |
| Provedores | `GET /providers`, `GET /providers/{id}`, `GET /providers/{id}/models` |
| Infraestrutura para IA | `GET /instances/gpu-fit`, `GET /models/{id}/instances` |
| Feed de preços | `GET /litellm_model_prices.json` |

Outros produtos da CloudPrice, como exportação de bases, API de preços legada do Azure e catálogos gerais de IaaS, não fazem parte desta API de modelos. Não são coletados nem espelhados pelo explorador.

## Preços e dados faltantes

A comparação de ofertas exige atenção à moeda, unidade de cobrança, provedor, região, operação, modalidade e faixa de volume ou contexto. Preços de entrada, saída, cache e outros itens não são intercambiáveis. Um número não informado é diferente de zero; preço positivo ou zero também não é, isoladamente, prova do custo total de uma operação.

Consulte as condições de uso e a tabela de preços vigente do provedor antes de contratar. Benchmarks ausentes não significam desempenho zero. Os índices e rankings mantêm a interpretação definida pela fonte e não representam uma garantia de qualidade.

## Autenticação, disponibilidade e termos

- Os endpoints públicos são consultados diretamente pelo navegador e não exigem que o usuário forneça uma chave neste explorador.
- Recursos restritos, ofertas pagas ou resultados adicionais podem depender de uma assinatura da CloudPrice. O retorno `subscription_required` não significa que o modelo não tenha ofertas. Se o endpoint disponibilizar uma seleção pública limitada de instâncias GPU, ela não deve ser interpretada como a lista completa.
- Falhas de rede, restrições de acesso (HTTP 401/403), limites de requisições (HTTP 429), indisponibilidade de dados e respostas parciais podem reduzir os resultados. Tente novamente respeitando o intervalo indicado pelo serviço; não interprete erros como uma lista vazia ou um catálogo completo.
- Não há catálogo de demonstração apresentado como real, credenciais, solicitação de inferência ou espelhamento de dados. Consultas, sugestões, filtros e paginação são solicitados sob demanda; respostas não são armazenadas em cache persistente.
- Os dados são atribuídos à CloudPrice. Os [termos da CloudPrice](https://cloudprice.net/content/terms) restringem redistribuição, espelhamento e coleta em massa. O código do explorador não estende direitos sobre as bases e dados da fonte; consulte os termos vigentes e obtenha autorização quando necessário antes de republicar ou explorar comercialmente os dados.

## Estrutura do projeto

| Arquivo | Responsabilidade |
|---|---|
| `index.html` | Estrutura, navegação e controles |
| `styles.css` | Identidade visual e layout responsivo |
| `core.mjs` | Cliente HTTP e utilitários de formatação |
| `operations.json` | Manifesto das operações e parâmetros da API |
| `app.mjs` | Interação, catálogo, filtros, seleção e consultas |
| `render.mjs` | Apresentação dos resultados, metadados e resposta JSON |
| `tests/` | Testes automatizados |

## Testes

As regressões automatizadas podem ser executadas com Node.js moderno:

```bash
node --test tests/*.test.mjs
```

Os testes locais não substituem a validação de disponibilidade da fonte, do comportamento em navegadores reais e da cobertura dos dados no momento da consulta.

## Créditos

- Projeto de referência: [pericles90/ai_models_explorer](https://github.com/pericles90/ai_models_explorer).
- Dados e especificação: [CloudPrice](https://cloudprice.net/).
