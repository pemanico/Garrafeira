# A minha garrafeira

Catálogo pessoal de vinhos — não é uma loja. Uma página HTML estática, com dados na Supabase e publicada na Vercel.

## Funcionalidades

- **Início com acessos rápidos**: números clicáveis (garrafas, prontas a beber, a guardar/passaram, valor) e cartões *Que garrafa abrir?*, *Urgência de beber*, *Colheita* (gráfico por ano), *Produtor*, *Pontuação* e *Valor de mercado* (ranking com barras). A pesquisa no topo mostra resultados por cima.
- **Ficha do vinho**: produtor, vinho, tipo, colheita (ou NV), região, país, castas, garrafas, formato, preço por garrafa, janela de consumo, pontuação (1–5), notas e foto do rótulo.
- **Ler rótulo** (📷 ou ＋ no menu): a IA preenche a ficha; a foto fica guardada (Storage privado). Texto todo em maiúsculas passa a Nome Próprio; a firma legal do produtor é retirada.
- **Vinho repetido**: ao guardar um vinho igual a um que já existe, pergunta se soma as garrafas.
- **Preços de mercado**: pesquisa Google em Portugal (SerpApi), lê o preço nas páginas das lojas e guarda mínimo, média e máximo, com as lojas. Só euros, mesma colheita e formato, uma por loja; esgotados contam (marcados); aberrantes ficam de fora.
- **Histórico e atualização automática**: cada pesquisa fica no histórico (gráfico na ficha, variação no topo); todos os dias às 04:17 UTC a app volta a pesquisar até 5 vinhos com preço há mais de 30 dias.
- **Janela de consumo sugerida** por IA (marcada como estimativa) e "Sugerir janelas em falta" para todos.
- **Que garrafa abrir?**: escreves o prato e a IA escolhe até 3 garrafas tuas, com o porquê e como servir.
- **Inventário para o seguro**: vista de impressão/PDF com fotos, quantidades, preços e origem do preço; filtros por tipo, janela e sem preço.
- **Abrir uma garrafa**: retira 1 do stock e regista data e nota de prova.
- **Telemóvel**: instalável no ecrã principal (PWA), menu de baixo, tema automático/claro/escuro.
- **Login com email e palavra-passe** (Supabase Auth). **Exportar** CSV/JSON; **importar** JSON.

## Dois modos

| `config.js` | Onde ficam os dados |
|---|---|
| vazio | só no browser (`localStorage`) |
| `url` + `anonKey` preenchidos | na Supabase, por utilizador, protegidos por RLS |

Ao entrar pela primeira vez com a Supabase ligada, se houver vinhos guardados no browser aparece o botão **Enviar para a Supabase** para os migrar (incluindo o histórico de garrafas abertas).

## Configuração (uma vez, ~10 minutos)

### 1. Supabase
1. Cria um projeto em [supabase.com](https://supabase.com) (o plano gratuito chega).
2. **SQL Editor** → cola e corre [`supabase/schema.sql`](supabase/schema.sql). Cria as tabelas `vinhos`, `aberturas` e `precos_hist`, o bucket `rotulos`, o histórico de preços e a tarefa agendada, com RLS: cada utilizador só vê os seus dados. (O agendamento `cron.schedule` está comentado no fim: preenche o projeto e a anon key.)
3. **Authentication → Sign In / Providers → Email**: confirma que está ativo.
4. **Authentication → URL Configuration**:
   - *Site URL*: `https://garrafeira-seven.vercel.app/` (URL de produção da Vercel)
   - *Redirect URLs*: acrescenta o mesmo URL (e `http://localhost:8000/` se fores testar localmente).
5. Para seres o único utilizador: depois de entrares a primeira vez, em **Authentication → Sign In / Providers** desliga *Allow new users to sign up*.
6. **Project Settings → API**: copia o *Project URL* e a *anon public key*.

### 1b. Leitura de rótulos e preços (opcional)
A Edge Function [`supabase/functions/rotulo`](supabase/functions/rotulo) usa a Claude API, a Gemini API e/ou a xAI API (visão + pesquisa web). Basta uma das chaves; com mais de uma, podes comparar.
1. **Claude**: chave em [console.anthropic.com](https://console.anthropic.com), com a **pesquisa web ativa** na organização.
2. **Gemini**: chave em [aistudio.google.com](https://aistudio.google.com/apikey). A pesquisa Google (*grounding*) é paga à parte por pesquisa.
3. **Grok**: chave em [console.x.ai](https://console.x.ai). A pesquisa web é paga à parte por chamada.
3b. **Google (lojas)**: chave em [serpapi.com](https://serpapi.com/manage-api-key) (`SERPAPI_API_KEY`, tem prioridade) ou em [serper.dev](https://serper.dev) (`SERPER_API_KEY`). Não lê rótulos; só preços.
4. Supabase → **Edge Functions → Secrets**: `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY` e/ou `SERPER_API_KEY`. Opcionais: `MODELO_CLAUDE` (por omissão `claude-sonnet-5-5`), `MODELO_GEMINI` (por omissão `gemini-3.6-flash`), `MODELO_GROK` (por omissão `grok-4.7`), `ORIGENS` (CORS).
5. Publicar/atualizar a função: `supabase functions deploy rotulo`.

Os links do Gemini chegam como redirects da Google; a loja é confirmada pelo domínio que a pesquisa devolveu. A função exige uma sessão de utilizador (não basta a anon key) e as chaves nunca chegam ao browser. Custo indicativo: alguns cêntimos por pesquisa de preços.

### 2. `config.js`
Preenche `url` e `anonKey`. A *anon key* é pública por desenho — a proteção está nas políticas RLS. **Nunca** coloques a `service_role` key neste ficheiro.

### 3. Vercel
[vercel.com/new](https://vercel.com/new) → importa o repo do GitHub → *Framework Preset*: **Other**, sem build command nem output directory (é HTML estático). Cada push para `main` publica em produção em `https://garrafeira-seven.vercel.app/`; os outros branches geram previews.

## Testar localmente

```bash
python3 -m http.server 8000
# abre http://localhost:8000/
```
(O login por email precisa de `http://localhost:8000/` nos Redirect URLs.)

## Modelo de dados

- `vinhos` — um registo por vinho/colheita, com `qtd` em stock. Restrições: `qtd >= 0`, `nota` 0–5, `beber_de <= beber_ate`, `tipo` numa lista fixa.
- `aberturas` — uma linha por garrafa aberta (`vinho_id`, `data`, `notas`); apagar um vinho apaga o seu histórico.

## Limitações conhecidas

- O valor da garrafeira usa o preço de mercado; sem ele, o preço pago.
- Janelas de consumo e sugestões de garrafa vêm de IA sem pesquisa: confirmar.
- Os preços de mercado são uma fotografia do dia da pesquisa e dependem do que as lojas publicam; confirma nos links.
- *Google (lojas)*: algumas lojas bloqueiam leituras automáticas ou não publicam o preço em dados estruturados; aparecem como excluídas com o motivo. Uma página só conta se o nome do produto corresponder ao vinho (produtor/nome, colheita e formato).
- Sem modo offline: com a Supabase ligada, é preciso rede.
- A última gravação ganha: editar o mesmo vinho em dois dispositivos ao mesmo tempo não é tratado.
