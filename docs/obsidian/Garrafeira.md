---
title: Garrafeira — app pessoal de vinhos
aliases: [Garrafeira online, A minha garrafeira]
tags: [projeto/garrafeira, vinho, supabase, vercel, pwa, ia]
estado: em uso
criado: 2026-11-27
atualizado: 2026-12-05
links:
  app: https://garrafeira-seven.vercel.app
  repo: https://github.com/pemanico/garrafeira
  supabase: https://supabase.com/dashboard/project/wybudgeuubkfjvotdhoi
---

# 🍷 Garrafeira

> [!summary] O que é
> Catálogo **pessoal** dos meus vinhos (não é loja). Diz o que tenho, quanto vale a preços de mercado, o que devo beber primeiro e que garrafa abrir para cada refeição.

- **App:** [garrafeira-seven.vercel.app](https://garrafeira-seven.vercel.app) — instalada no ecrã do telemóvel
- **Código:** [pemanico/garrafeira](https://github.com/pemanico/garrafeira) · contexto técnico completo em `CLAUDE.md`
- **Dados:** Supabase `wybudgeuubkfjvotdhoi` (plano gratuito)

## Funcionalidades
- [x] Login email + palavra-passe, só eu (registos desligados)
- [x] Ler rótulo por foto (Gemini → Claude → Grok); foto guardada
- [x] Preços de mercado em lojas portuguesas (Google via SerpApi, preço lido na página da loja)
- [x] Histórico de preços + atualização automática (cron diário, cada vinho ~1×/mês)
- [x] Valor da garrafeira a preços de mercado, com variação a 30 dias
- [x] Janela de consumo sugerida por IA (marcada como estimativa)
- [x] **Que garrafa abrir?** — escrevo o prato, escolhe entre as minhas garrafas
- [x] Início com cartões: urgência, colheita, produtor, pontuação, valor
- [x] Inventário para o seguro em PDF (com filtros)
- [x] Aviso de vinho repetido → somar garrafas
- [x] PWA, menu de baixo, tema claro/escuro

## Como funciona (resumo)
```mermaid
flowchart LR
  A[📱 App<br/>index.html + js/ + css/ na Vercel] -->|dados + login| B[(Supabase<br/>Postgres + RLS)]
  A -->|foto, preços, janela, prato| C[Edge Function<br/>rotulo]
  C -->|ler rótulo, janela, harmonizar| D[Gemini / Claude / Grok]
  C -->|resultados Google PT| E[SerpApi]
  C -->|lê preço| F[Páginas das lojas]
  G[pg_cron 04:17] -->|até 5 vinhos/dia| C
  B --> H[(precos_hist)]
```

## Custos e chaves
| Serviço | Para quê | Estado |
|---|---|---|
| Supabase | base de dados, login, fotos, função | gratuito (pausa se ficar ~1 semana sem uso) |
| Vercel | alojamento | gratuito |
| SerpApi | pesquisa Google dos preços | ativo — ~21 pesquisas/mês com a atualização automática |
| Gemini | rótulos, janelas, harmonização | ativo; pesquisa de preços precisa de faturação |
| xAI (Grok) | alternativa | chave ativa, pesquisa "at capacity" |
| Anthropic | alternativa | sem chave |

## A fazer
- [ ] Rodar as chaves SerpApi e Serper que colei no chat; apagar `SERPER_API_KEY`
- [ ] Rever as janelas de consumo sugeridas (muitas "prontas")
- [ ] Dar estrelas aos vinhos (o cartão Pontuação depende disso)
- [ ] Completar vinhos sem preço antes de enviar o inventário ao seguro
- [ ] Ativar *leaked password protection* na Supabase (opcional)
- [ ] Ideias: botão "Ver no Wine-Searcher"; "pesquisar preços de todos" com limite

## Decisões
- Preços só pelo motor **Google (lojas)**: é o único que lê o preço na própria página; Gemini/Grok com pesquisa falhavam (quota/capacidade) e davam preços não verificados.
- Só **euros** e lojas **portuguesas**; preço de loja esgotada conta (marcado).
- Inventário sempre em fundo branco, para imprimir.
- Campos *Localização*, *Data de compra* e *Onde comprei* retirados da app (dados antigos ficam na base de dados).

## Para retomar com o Claude
Abrir conversa no projeto "Garrafeira online" e dizer: *"Lê o CLAUDE.md do repo pemanico/garrafeira e continua."*
