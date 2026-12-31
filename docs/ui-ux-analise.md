# Análise UI/UX e redesign do front-end

Data da análise: 31/12/2026.

## Conclusão da auditoria

A versão anterior era limpa, rápida e visualmente coerente, mas funcionava mais
como um cliente genérico da API do que como uma ferramenta de decisão para
comparar modelos e preços. Nota geral da auditoria: **5,2/10**.

O problema mais grave era funcional: a API passou a retornar o resumo de
preços em `pricing.summary`, enquanto os cards liam
`pricing.min_input_per_1m` e `pricing.min_output_per_1m`. Com isso, a principal
promessa da tela inicial aparecia como “Não informado” mesmo quando havia
preço.

## Notas por dimensão antes do redesign

| Dimensão | Nota | Leitura |
|---|---:|---|
| Arquitetura de informação | 5,0 | Três áreas claras, mas a API misturava tarefas e operações internas. |
| Hierarquia visual | 6,0 | Identidade consistente, hero grande demais para uma ferramenta. |
| Busca e filtros | 4,5 | Filtros escondidos e seleção múltipla nativa pouco amigável. |
| Cards e densidade | 3,5 | Cards esparsos, preços quebrados e dados úteis ignorados. |
| Comparação | 5,0 | Seleção simples, sem bandeja persistente nem matriz de especificações. |
| Ficha do modelo | 3,5 | Tabela genérica de campos, com saída para a área de consultas. |
| Consultas da API | 4,0 | Vinte e uma operações no mesmo nível, sem agrupamento por tarefa. |
| Loading, erro e vazio | 5,0 | Mensagens existentes, sem skeleton nem recuperação guiada. |
| Mobile | 6,0 | Não quebrava, mas era adaptação do desktop. |
| Acessibilidade | 6,5 | Boa semântica e contraste, falhas em foco, nomes e alvos de toque. |
| Performance percebida | 6,0 | Código leve, espera sem skeleton. |
| Confiança nos dados | 7,0 | Boas ressalvas comerciais, prejudicadas pelo preço quebrado. |

## Problemas priorizados

### P0. Preço e informação decisória nos cards

Os cards mostravam apenas criador, tipo, nome, identificador, contexto e dois
preços. Descrição, modalidades, capacidades, número de provedores, saída
máxima e lançamento já vinham na resposta e eram ignorados. Para triagem, o
usuário precisava abrir a ficha de quase todos os modelos.

Correção aplicada:

- adaptador único `pricingSummary` em `core.mjs`, aceitando o formato atual
  `pricing.summary` e o formato anterior;
- cards com descrição em duas linhas, chips de modalidades e capacidades,
  entrada e saída mínimas por 1M, contexto compacto, saída máxima,
  provedores e lançamento;
- aviso explícito de que os menores preços podem vir de provedores ou regiões
  diferentes;
- copiar identificador com confirmação visual;
- estado selecionado no card inteiro;
- alternância entre cards e tabela densa.

### P1. Hero, busca e filtros

O título ocupava a primeira tela e empurrava a tarefa principal para baixo.
Ordenação, moeda e disponibilidade de preço ficavam dentro de um bloco
recolhido. Criadores, provedores, famílias, capacidades e tarifas usavam
`<select multiple>`, que exige Ctrl/Cmd no desktop e é lento no celular.

Correção aplicada:

- hero compacto com indicadores da consulta: exibidos, total e selecionados;
- busca ampla com autocomplete próprio, navegação por setas, Enter e Esc,
  botão de limpar, buscas rápidas e atalho Ctrl/Cmd + K;
- ordenação, moeda e preço disponível na barra principal, com aplicação
  imediata;
- filtros por grupos com checkboxes ou radios pesquisáveis, contagens e
  contador de filtros ativos;
- chips removíveis dos filtros ativos;
- limpar filtros preserva ordenação e moeda;
- estado compartilhável por URL: busca, filtros, ordenação, moeda, visão,
  aba e modelos selecionados para comparação.

### P1. Comparação

A seleção só aparecia dentro da aba Comparar. Ao rolar o catálogo, o usuário
perdia a noção de quantos modelos já tinha escolhido. A comparação mostrava
ofertas, mas não especificações dos modelos lado a lado.

Correção aplicada:

- bandeja fixa inferior com selecionados, remoção individual, estimativa de
  custo e ação de comparar;
- limite de cinco modelos comunicado por toast próximo ao fluxo;
- matriz de especificações antes das ofertas;
- destaque do menor preço apenas dentro da mesma assinatura de condições:
  provedor, região, dimensão, unidade e faixa;
- limpar seleção e seleção restaurável pelo link.

### P1. Ficha e consultas

A ficha era uma tabela genérica e os botões expulsavam o usuário para a área
de consultas. As 21 operações apareciam em uma lista única, sem agrupamento.

Correção aplicada:

- ficha com resumo editorial, chips e métricas antes dos campos brutos;
- campos completos recolhidos em “Todos os campos retornados”;
- adicionar ou remover da comparação sem sair da ficha;
- operações agrupadas por tarefa: catálogo, preços e comparação, calcular
  custo, provedores, benchmarks, infraestrutura e feed;
- formulário e resultado lado a lado no desktop e empilhados no mobile;
- JSON completo continua recolhido ao final.

### P2. Estados, mobile e acessibilidade

Correções aplicadas:

- skeleton com geometria próxima à dos cards;
- estado vazio com ação de limpar filtros;
- erro do catálogo com explicação e tentar novamente;
- botões de consulta desabilitados durante a requisição;
- alvos principais com pelo menos 44 px;
- nomes acessíveis contextuais nos botões repetidos dos cards;
- diálogo rotulado por `aria-labelledby`;
- tabelas com escopo de cabeçalho e região rolável rotulada;
- cabeçalho de tabela fixo e primeira coluna fixa na matriz de especificações;
- ficha em tela cheia no celular;
- respeito a `prefers-reduced-motion`.

## O que foi preservado

- Aplicação estática, sem framework e sem dependências novas.
- Cobertura completa das 21 operações da API.
- Cautela comercial: preços de provedores, regiões, unidades e faixas
  diferentes não são tratados como intercambiáveis.
- Nenhum preço é chamado de melhor sem equivalência de condições.
- Sem chaves, sem inferência, sem contratação e sem espelhamento do catálogo.

## Próximos passos recomendados

1. Calculadora de carga de trabalho integrada à comparação, com presets de
   chat, RAG, código, agente e lote.
2. Filtros de ofertas por dimensão, provedor e região, com diferença
   percentual entre ofertas equivalentes.
3. Ficha com abas internas de preços, benchmarks, similares e
   infraestrutura, sem sair do contexto do modelo.
4. Exportação CSV da comparação e das ofertas.
5. Gráfico opcional de custo por contexto, destacando os selecionados.
6. Recentes, favoritos e visões salvas.
7. Tema claro opcional, mantendo o escuro como padrão do projeto.

## Critérios de aceite atendidos nesta entrega

- Preço, contexto, modalidades e capacidades aparecem sem abrir a ficha.
- Filtros por criador e capacidade funcionam no celular sem seleção múltipla
  nativa.
- A seleção de comparação permanece visível durante a rolagem.
- Dois modelos podem ser comparados em especificações e ofertas.
- Busca, filtros, ordenação, visão e comparação podem ser compartilhados por
  URL.
- Loading, vazio e erro têm recuperação clara.

## Arredondamento de preços por magnitude

Análise feita em 31/12/2026 sobre os 2.068 modelos com preço da CloudPrice, totalizando 2.155 valores mínimos de entrada e saída por 1M de tokens. Mediana de USD 0,70, percentil 90 em USD 10, percentil 99 em USD 60 e máximo de USD 200. Mais da metade dos preços fica abaixo de USD 1, e 87,7% já têm no máximo 2 casas decimais. O ruído visual vem de uma minoria com resíduo de conversão, como 19,99998 e 1,99997, enquanto a outra ponta tem valores como 0,0017 e 0,000011.

Casa decimal fixa não serve: 2 casas distorcem 157 valores em mais de 1% e zeram os preços abaixo de meio centavo. A regra adotada mantém a precisão conforme a faixa:

- 100 ou mais: sem casas.
- De 10 a 99,99: até 2 casas.
- De 1 a 9,99: até 3 casas.
- De 0,10 a 0,999: até 3 casas.
- De 0,010 a 0,0999: até 4 casas.
- De 0,0010 a 0,009999: até 5 casas.
- Abaixo de 0,001: casas suficientes para ler o valor, sem notação científica.

Zeros à direita são cortados. Aplicada aos valores reais, a regra muda a exibição de 66 valores, com maior erro visual de 0,047%. Ordenação, comparação e cálculo de custo continuam com o valor exato da fonte, que também fica no título ao passar o mouse sobre o preço. Por ser relativa à magnitude, a regra vale igual para USD, BRL, EUR e GBP.
