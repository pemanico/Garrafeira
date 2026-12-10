# Garrafeira — contexto para continuar o trabalho

App **pessoal** do Pedro (Ordep) para catalogar os seus vinhos. Não é uma loja. Fala-se em **português de Portugal**; o Pedro quer respostas diretas, que lhe questionem as ideias e apontem falhas, sem validações desnecessárias.

- Produção: https://garrafeira-seven.vercel.app (Vercel, push para `main` publica)
- Repo: `pemanico/garrafeira` (branch `main`)
- Supabase: projeto `wybudgeuubkfjvotdhoi` (eu-west-3, plano gratuito)
- Utilizador único (registos desligados); ~21 vinhos / ~37 garrafas (dez. 2026)

## Arquitetura

| Peça | O quê |
|---|---|
| `index.html` | Só a casca: head, `#root`, e os `<script>` por ordem. supabase-js 2.45.4 UMD por jsdelivr. PWA (`manifest.webmanifest`, `icons/`). |
| `css/app.css` | Todo o CSS. |
| `js/*.js` | A app, em scripts clássicos (sem módulos nem build) que partilham o âmbito global; **a ordem importa** e está no `index.html`: `estado` (tipos, `W`, `S`) → `nuvem` (Supabase, linhas↔vinhos, login, `esc`/`eur`, `U`, janela, `atual`) → `servicos` (inventário, janela IA, colheitas, valorização, trio, troca, lotes) → `regioes` (mapa) → `alertas` (alertas + compras) → `tema` (tema + "Que garrafa abrir?") → `vistas` (menu, cabeçalho, início, lista, `VISTAS`, `vSheet`) → `ficha` (capitalizar, repetidos, foto, ler rótulo, preços) → `app` (render, navegação/histórico, `commit`, eventos, sessão — corre por último). Código que corre ao carregar só pode usar o que já foi carregado antes. Não usar nomes globais que existam em `window`. |
| `config.js` | URL da Supabase + anon key (pública por desenho; a proteção é o RLS). |
| `supabase/schema.sql` | Esquema completo e idempotente (tabelas, RLS, Storage, histórico, cron). |
| `supabase/functions/rotulo/` | Edge Function (Deno): `index.ts` (HTTP + motores), `precos.ts` (filtros/médias, lógica pura), `lojas.ts` (ler preço/stock/moeda de páginas de lojas, corresponder nome, lógica pura). |

### Base de dados
- `vinhos` (RLS "vinhos do próprio"): campos do vinho + `preco` (pago, à mão), `preco_min/medio/max`, `precos_fontes` (jsonb, lojas), `precos_em`, `precos_motores`, `precos_auto_em`, `rotulo` (caminho da foto), `beber_de/ate`, `janela_auto` (texto da estimativa IA; vazio = à mão), `nota` 0–5, `colheitas_fontes`/`colheitas_em` (ofertas de outras colheitas do mesmo vinho), `preco_lanc`/`lanc_fonte`/`lanc_info`/`lanc_em` (preço de lançamento; `lanc_info` vazio = à mão), `preco_manual`/`preco_manual_em` (preço atual à mão; ganha ao de mercado), `lojas_fora` (lojas tiradas à mão da média deste vinho). Colunas antigas `localizacao`, `compra`, `loja` existem mas já não aparecem na app.
- `aberturas`: garrafas abertas (data, nota de prova).
- `compras` (RLS "compras do próprio"): lista de vinhos para comprar (`texto`, `ano` tirado do texto, `preco_alvo`).
- `precos_hist`: um ponto por pesquisa com resultado; escrito por trigger `registar_preco` (só quando `precos_em` avança). RLS só select.
- Storage: bucket privado `rotulos`, caminho `<user_id>/<vinho_id>.jpg`, URLs assinadas.
- `pg_cron` job `garrafeira-precos` às 04:17 UTC: `net.http_post` para a função com `x-cron-token` (segredo `garrafeira_cron` no Vault; validado pela RPC `cron_token_ok`, só service_role). Atualiza até 5 vinhos/dia com preço > 30 dias.

### Edge Function `rotulo` (verify_jwt = true; a função valida o utilizador em `/auth/v1/user`)
Ações (`acao`):
- `identificar`: lê o rótulo (Gemini → Claude → Grok, o primeiro com chave; se falhar passa ao seguinte, devolve `falharam`). Limpa a firma do produtor (`limparProdutor`).
- `precos` (motor `google`): SerpApi/Serper → até 15 resultados → lê as 10 primeiras páginas de produto (JSON-LD, meta, microdata). Só EUR (moeda da página, senão domínio/símbolos), mesma colheita (ano no nome do produto ou, se não, no endereço da página; **com colheita pedida, página sem ano = excluída "sem colheita na página"** — antes contava e trazia o preço da colheita nova para as antigas), lojas em `lojas_fora` excluídas ("tirada por ti"), mesmo formato, uma por loja, aberrantes fora (≥4 preços, 2,5× mediana). Esgotado conta, marcado. Correspondência de nome em `confere()` (inclui caso "a página só tem palavras nossas", ex.: "Legado Tinto 2015").
- `colheitas`: pesquisa Google sem colheita → ofertas com o ano lido em cada página (`porColheita` em precos.ts agrupa). Alimenta "Vender e recomprar".
- `lancamento`: pergunta ao Google AI Mode (SerpApi `engine=google_ai_mode`, 1 pesquisa) o PVP de lançamento; um LLM extrai o preço; só aceita se o número estiver no texto (`precoNoTexto`) **e** houver fonte citada (sem fonte o AI Mode deu 59,90 € para o Cem Reis 2017, que saiu a 39 €). Cron `{"acao":"lancamento","max":5}` faz uma vez por vinho ≥30 €; `ids` + `gravar:false` = teste.
- `janela`: estima beber de/até (IA sem pesquisa, limites de bom senso).
- `harmonizar`: escolhe até 3 garrafas da garrafeira para um prato (só ids existentes).
- Cron (`x-cron-token`): corpo `{"acao":"atualizar"}` → `atualizar()` (5 vinhos/dia; com `ids` pesquisa já esses e, sem preços válidos, apaga os antigos); `{"acao":"colheitas","max":4}` → `atualizarColheitas()` (outras colheitas no servidor); `{"acao":"quota"}`. Tarefas automáticas param quando restam `RESERVA` (10) pesquisas.
- Correr à mão a partir da base de dados: `select net.http_post(url, headers com x-cron-token do Vault, body)` (copiar do `cron.job`) e ler `net._http_response`.

Secrets: `SERPAPI_API_KEY` (ativo), `GEMINI_API_KEY` (lê rótulos; a pesquisa de preços dá 429 sem faturação), `XAI_API_KEY` (Grok: 429 "at capacity" na pesquisa), `ANTHROPIC_API_KEY` (não criado), `SERPER_API_KEY` (antigo, recusado).

### App (index.html)
- Navegação: o **início** (`emInicio()`: sem vista nem filtros) é o único com o cabeçalho (`vTop`: sino + 4 números), pesquisa e cartões. Todas as outras vistas são páginas internas sem cabeçalho, com barra fixa `cabV` (botão voltar `data-act="voltar"` + título). `syncHist()` (chamado no `render`) mete cada página e a ficha aberta no histórico do browser (`#vista`, estado `{v,d,sheet}`), e o `popstate` repõe o estado: o "voltar" do telemóvel fecha a ficha / volta à página anterior. `voltar()` = history.back() (ou início), `irInicio()` limpa tudo. Navegar por `data-vista` limpa filtros; filtros (`U.sp`…) vivem na vista `todos`.
- Início: 4 números clicáveis (garrafas, prontas, a guardar/passaram, valor) + cartões: Que garrafa abrir?, Urgência de beber, Colheita, Produtor, Pontuação, Valor de mercado; "Ver todos". Estado: `U.vista`, `U.sel`, `U.vmodo`.
- Ficha: foto do rótulo (miniatura), ler rótulo, pesquisar preços (Google), histórico de preços (gráfico), janela sugerida, aviso de vinho repetido (produtor+nome+colheita+formato) com "somar garrafas".
- Preço atual: `atual(v)` = `preco_manual` se existir (o teu valor ganha sempre), senão a média de mercado; usado no valor, valorização e troca. No trio, "Atual" é sempre editável (vem preenchido com a média de mercado); com valor à mão e mercado diferente aparece "Usar o da pesquisa" (`usarmercado` apaga o manual).
- "Por região" (vista `regioes`, abre no número "garrafas em X vinhos"): mapa SVG simplificado de Portugal (contorno `PT`, lon/lat → `px`/`py`), um círculo por região vinícola (`REGIOES`: centro + regex sobre o texto da região; porto→Douro, madeira→Madeira; país ≠ Portugal → "Fora de Portugal"), Açores e Madeira em caixas; lista acordeão por região por baixo. Sem região reconhecida → "Sem região".
- Alertas (sino no canto superior direito do cabeçalho com contador, `nAlertas()`; abre a vista `alertas`; `alertas()`): sem preço atual, janela passada/último ano, variação ≥20% entre as duas últimas pesquisas, preço à mão com +6 meses, quota SerpApi <30.
- "Para comprar" (cartão `compras`, 2.º no início): adicionar texto + "pagar até", link de preços (Wine-Searcher), "Comprei" tira da lista e abre uma ficha nova já preenchida (nome, colheita, preço pago = preço alvo). Estado em `COMPRAS`.
- Inventário para o seguro (vista de impressão → PDF, ícone PDF), com filtros próprios (`U.invf`).
- Menu de baixo no telemóvel (≤760px): Garrafeira, Beber, ＋ (câmara), Inventário, Conta (sem preço, janelas em falta, exportar, tema, palavra-passe, sair).
- Tema automático/claro/escuro em `localStorage` (`garrafeira-tema`); o inventário é sempre claro.
- "Vender e recomprar" (cartão `troca`): preço de mercado da colheita × % que um particular recebe ao vender (chips 40–80%, `localStorage` `garrafeira-venda`, 60% por defeito) − mediana da colheita mais recente à venda. Outras colheitas vêm de `colheitas_fontes` + ofertas que a pesquisa normal rejeitou por "colheita AAAA" (`outrasColheitas`).
- Lotes (`lote()`): "Atualizar preços com +30 dias" (menu Conta) e "Procurar colheitas recentes" (vista troca), até 10 vinhos de cada vez, sequencial, com Parar e resumo. Ficha: link "Ver no Wine-Searcher" e "Outras colheitas à venda".
- Modo rápido (Conta → "Catalogar várias seguidas", `U.rapido`): foto → rótulo lido → confirmar (passo −/+ de garrafas, barra de guardar fixa em baixo) → "Guardar e próxima" abre logo a câmara (`proxima()`, tem de ser no mesmo toque). Repetidos somam e seguem. Sem janela nem preços automáticos nesse modo.
- Quota SerpApi: ação `quota` (account.json, não gasta pesquisas) mostrada no menu Conta; os lotes da app não passam do que resta.
- Listas (`linha()`): por baixo das garrafas, o preço por garrafa que entra no valor (`precoLinha`) e a origem: "N lojas" (1 loja a laranja), "à mão", "pago" ou "sem preço" (vermelho).
- Ficha, lista de lojas: "não é esta colheita" tira a loja da média (`marcarLoja` → `lojas_fora`, recalcula sem nova pesquisa), "repor" desfaz.
- Ficha: três preços lado a lado (`vTrio`: Pago | Lançamento | Atual = média de mercado), botão "Paguei o preço de lançamento". Editar o lançamento apaga a estimativa. "Valorização" (`valoriza()`): base = preço pago, senão o de lançamento; total e %/ano desde colheita+2; também na vista Valor. No modo rápido o trio aparece logo a seguir às garrafas.
- Texto todo em MAIÚSCULAS do rótulo passa a Nome Próprio (`capitalizar`).

Arquitetura genérica, reutilizável noutros projetos: `docs/ARQUITETURA.md`.

## Como trabalhar aqui
- Commits: `git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit` com os trailers pedidos na sessão; push `git -c push.negotiate=true push origin main`.
- Deploy da função pelo conector Supabase (`deploy_edge_function`, nome `rotulo`, entrypoint `index.ts`, verify_jwt true) **com os 3 ficheiros** (index.ts, precos.ts, lojas.ts) — o deploy substitui tudo.
- Migrações pelo conector (`apply_migration`) e acrescentar o SQL a `supabase/schema.sql`.
- Testes sem rede: lógica TS com `node --experimental-strip-types` (mocks de `Deno` e `fetch`); JS da app com `node --check js/*.js`; UI com Playwright + Chrome a servir os ficheiros do repo e um mock de supabase-js no lugar do CDN.
- Depois de mudar a app, o Pedro tem de fechar/reabrir a PWA para ver a versão nova.

## Pendentes / ideias
- Rodar as chaves SerpApi e Serper que foram coladas no chat; apagar `SERPER_API_KEY`.
- Gemini: ativar faturação se quiser voltar a comparar preços com IA.
- Ativar "leaked password protection" na Auth (aviso de segurança, baixo risco).
- O plano gratuito da Supabase pausa projetos inativos ~1 semana; não está garantido que o cron evite isso.
- Janelas revistas (dez. 2026): as 28 "prontas" batem certo — a garrafeira é sobretudo tintos de 2011–2019. Não mudou nada.
- radar.wine é um comparador de preços: está em `NAO_LOJAS`. Desde dez. 2026 ofertas sem colheita na página já não contam.
- A pesquisa só vê as lojas que o Google põe no topo (ex.: Abandonado 2015 na Socalcos a 155 € não apareceu): o valor à mão continua necessário em alguns vinhos.
- "Cem Reis Reserva" e "Cem Reis Syrah Reserva" parecem o mesmo vinho com nomes diferentes nas fichas.
