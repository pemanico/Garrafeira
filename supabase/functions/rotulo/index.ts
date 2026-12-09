// Edge Function "rotulo": lê o rótulo a partir de uma foto e pesquisa preços em lojas portuguesas,
// com três motores possíveis — Claude (Anthropic), Gemini (Google) e Grok (xAI), todos com pesquisa web — ou todos.
//
// Secrets (Supabase → Edge Functions → Secrets), pelo menos um:
//   ANTHROPIC_API_KEY   chave da Anthropic
//   GEMINI_API_KEY      chave do Google AI Studio
//   XAI_API_KEY         chave da xAI (console.x.ai)
//   SERPER_API_KEY      chave do serper.dev (resultados do Google) — motor "google": visita as 10 primeiras lojas
//   SERPAPI_API_KEY     alternativa ao Serper: chave do serpapi.com (se existir, tem prioridade)
// Opcionais:
//   MODELO_CLAUDE       (por omissão claude-sonnet-5-5)
//   MODELO_GEMINI       (por omissão gemini-3.6-flash)
//   MODELO_GROK         (por omissão grok-4.7)
//   ORIGENS             origens permitidas no CORS, separadas por vírgula
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { extrairJSON, juntar, porColheita, resumir, type Oferta } from "./precos.ts";
import { confere, eLoja, lerPagina, anosNoTexto, formatoNoTexto, limparProdutor, moedaProvavel } from "./lojas.ts";

const MODELO_CLAUDE = Deno.env.get("MODELO_CLAUDE") || Deno.env.get("MODELO") || "claude-sonnet-5-5";
const MODELO_GEMINI = Deno.env.get("MODELO_GEMINI") || "gemini-3.6-flash";
const MODELO_GROK = Deno.env.get("MODELO_GROK") || "grok-4.7";
const ORIGENS = (Deno.env.get("ORIGENS") ||
  "https://garrafeira-seven.vercel.app,http://localhost:8000").split(",").map((s) => s.trim());
const MAX_IMG = 6_000_000; // caracteres base64 (~4,5 MB)
type Motor = "claude" | "gemini" | "grok" | "google";
const MOTORES: Motor[] = ["claude", "gemini", "grok", "google"];
const LLMS: Motor[] = ["claude", "gemini", "grok"]; // os que leem rótulos
const CHAVE: Record<Motor, string> = { claude: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", grok: "XAI_API_KEY", google: "SERPER_API_KEY" };

const cors = (req: Request) => {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGENS.includes(o) ? o : ORIGENS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
};
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

// A verificação de JWT do gateway também aceita a anon key (pública).
// Aqui exige-se uma sessão de utilizador real.
async function utilizador(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") || "" },
  });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && u.id && u.role === "authenticated" ? u.id : null;
}

// Chaves coladas no painel trazem muitas vezes espaços, mudanças de linha ou aspas a mais.
const segredo = (n: string) => (Deno.env.get(n) || "").trim().replace(/^["'](.*)["']$/, "$1").trim();
const disponiveis = (): Motor[] => MOTORES.filter((m) => segredo(CHAVE[m]) || (m === "google" && segredo("SERPAPI_API_KEY")));

/* ---------------- Claude ---------------- */
async function claude(body: Record<string, unknown>) {
  const key = segredo("ANTHROPIC_API_KEY");
  if (!key) throw new Error("Falta o secret ANTHROPIC_API_KEY na Supabase.");
  let messages = body.messages as unknown[];
  const conteudo: any[] = [];
  // pause_turn: a API pode pausar turnos longos com pesquisa; continua até 3 vezes.
  for (let i = 0; i < 4; i++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ ...body, model: MODELO_CLAUDE, messages }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error("Claude " + r.status + ": " + (j?.error?.message || JSON.stringify(j)));
    conteudo.push(...j.content);
    if (j.stop_reason !== "pause_turn") break;
    messages = [...messages, { role: "assistant", content: j.content }];
  }
  return conteudo;
}
const textoClaude = (c: any[]) => c.filter((b) => b.type === "text").map((b) => b.text).join("\n");

/* ---------------- Gemini ---------------- */
// pensar: nível de raciocínio do Gemini 3 ("low" para tarefas simples como ler um rótulo; null = por omissão)
async function gemini(parts: unknown[], comPesquisa: boolean, pensar: string | null = null) {
  const key = segredo("GEMINI_API_KEY");
  if (!key) throw new Error("Falta o secret GEMINI_API_KEY na Supabase.");
  const pedir = (comPensar: boolean) => fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" + MODELO_GEMINI + ":generateContent",
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        ...(comPesquisa ? { tools: [{ google_search: {} }] } : {}),
        ...(comPensar && pensar ? { generationConfig: { thinkingConfig: { thinkingLevel: pensar } } } : {}),
      }),
    },
  );
  let r = await pedir(true);
  let j = await r.json();
  // Se este modelo não aceitar o nível de raciocínio, repete sem ele.
  if (r.status === 400 && pensar && /think/i.test(j?.error?.message || "")) {
    r = await pedir(false);
    j = await r.json();
  }
  if (!r.ok) throw new Error("Gemini " + r.status + ": " + (j?.error?.message || JSON.stringify(j)));
  const cand = (j.candidates || [])[0] || {};
  const texto = (cand.content?.parts || []).map((p: any) => p.text || "").join("\n");
  const chunks = (cand.groundingMetadata?.groundingChunks || []).map((c: any) => c.web).filter(Boolean);
  return { texto, chunks: chunks as { uri?: string; title?: string }[] };
}

/* ---------------- Grok (xAI, Responses API) ---------------- */
// esforco: nível de raciocínio ("low" para ler rótulos; null = por omissão do modelo)
async function grok(content: unknown[], comPesquisa: boolean, esforco: string | null = null) {
  const key = segredo("XAI_API_KEY");
  if (!key) throw new Error("Falta o secret XAI_API_KEY na Supabase.");
  const pedir = (comEsforco: boolean) => fetch("https://api.x.ai/v1/responses", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODELO_GROK,
      input: [{ role: "user", content }],
      // Sem citações inline: estragavam o JSON pedido. As fontes vêm à parte em 'citations'.
      ...(comPesquisa ? { tools: [{ type: "web_search" }], include: ["no_inline_citations"] } : {}),
      ...(comEsforco && esforco ? { reasoning: { effort: esforco } } : {}),
    }),
  });
  let r = await pedir(true);
  let j = await r.json().catch(() => ({}));
  if (r.status === 400 && esforco && /reason|effort/i.test(JSON.stringify(j))) {
    r = await pedir(false);
    j = await r.json().catch(() => ({}));
  }
  if (!r.ok) throw new Error("Grok " + r.status + ": " + (j?.error?.message || j?.error || JSON.stringify(j)));
  let texto = typeof j.output_text === "string" ? j.output_text : "";
  const urls: string[] = [];
  for (const it of j.output || []) {
    if (it.type === "message") {
      for (const c of it.content || []) {
        if (c.type === "output_text") {
          if (!j.output_text) texto += (texto ? "\n" : "") + (c.text || "");
          for (const a of c.annotations || []) if (a.url) urls.push(a.url);
        }
      }
    }
    if (it.type === "web_search_call") for (const s of it.action?.sources || []) if (s.url) urls.push(s.url);
  }
  for (const c of j.citations || []) urls.push(typeof c === "string" ? c : c?.url || "");
  return { texto, urls: urls.filter(Boolean) };
}

/* ---------------- Rótulo ---------------- */
const CAMPOS = `{"produtor": "", "nome": "", "ano": null, "tipo": "tinto|branco|rose|espumante|porto|madeira|moscatel|outro",
"regiao": "", "pais": "", "castas": "", "formato": "75cl", "confianca": "alta|media|baixa", "duvidas": ""}`;
const PEDIDO_ROTULO = "Isto é o rótulo de uma garrafa de vinho. Lê o que está escrito e devolve SÓ este JSON, sem mais texto:\n" +
  CAMPOS +
  "\nRegras: copia nomes tal como aparecem no rótulo; 'produtor' é a marca ou casa em destaque (ex.: 'Tapada do Chaves'), NUNCA a firma legal do contrarrótulo (sem 'Sociedade…', 'Lda.', 'S.A.'); 'nome' é o nome do vinho sem o produtor; " +
  "'ano' é a colheita em número, ou null se não estiver visível ou for não-datado (NV) — NÃO adivinhes; " +
  "'formato' só se estiver escrito (ex.: 75cl, 1,5L), senão 75cl; " +
  "em 'duvidas' explica em português o que não conseguiste ler ou inferiste.";

async function identificar(motor: Motor, imagem: string, mediaType: string) {
  if (motor === "grok") {
    const g = await grok([
      { type: "input_image", image_url: "data:" + mediaType + ";base64," + imagem, detail: "high" },
      { type: "input_text", text: PEDIDO_ROTULO },
    ], false, "low");
    return { ...extrairJSON(g.texto), motor };
  }
  if (motor === "gemini") {
    const g = await gemini([{ inline_data: { mime_type: mediaType, data: imagem } }, { text: PEDIDO_ROTULO }], false, "low");
    return { ...extrairJSON(g.texto), motor };
  }
  const c = await claude({
    max_tokens: 800,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: imagem } },
        { type: "text", text: PEDIDO_ROTULO },
      ],
    }],
  });
  return { ...extrairJSON(textoClaude(c)), motor };
}

/* ---------------- Janela de consumo (estimativa) ---------------- */
const pedidoJanela = (v: Record<string, unknown>) =>
  "Vinho: " + [v.produtor, v.nome].filter(Boolean).join(" · ") + ", colheita " + (v.ano || "não datada (NV)") +
  (v.tipo ? ", " + v.tipo : "") + (v.regiao ? ", " + v.regiao : "") + (v.castas ? ", castas " + v.castas : "") + (v.formato ? ", " + v.formato : "") + ".\n" +
  "Estima a janela de consumo ideal (ano a partir do qual está bom para beber e ano até ao qual se mantém no auge), " +
  "com base no que sabes deste vinho e do que críticos e produtor recomendam para esta colheita ou colheitas parecidas. " +
  "Se não conheces o vinho, estima pelo estilo, região, castas e gama de preço, e baixa a confiança.\n" +
  'Responde SÓ com este JSON: {"de": 2024, "ate": 2035, "confianca": "alta|media|baixa", "base": "uma frase curta em português de Portugal a explicar"}';

async function estimarJanela(v: Record<string, unknown>) {
  const falharam: string[] = [];
  for (const m of disponiveis().filter((x) => LLMS.includes(x)).sort((a, b) => ["gemini", "claude", "grok"].indexOf(a) - ["gemini", "claude", "grok"].indexOf(b))) {
    try {
      const txt = m === "gemini" ? (await gemini([{ text: pedidoJanela(v) }], false, "low")).texto
        : m === "grok" ? (await grok([{ type: "input_text", text: pedidoJanela(v) }], false, "low")).texto
        : textoClaude(await claude({ max_tokens: 400, messages: [{ role: "user", content: pedidoJanela(v) }] }));
      const j = extrairJSON(txt);
      const ano = v.ano ? parseInt(String(v.ano)) : null;
      const agora = new Date().getFullYear();
      let de = parseInt(j.de), ate = parseInt(j.ate);
      if (!Number.isFinite(de) || !Number.isFinite(ate)) throw new Error("resposta sem anos");
      // Limites de bom senso: não antes da colheita, não mais de 80 anos depois, 'até' ≥ 'de'.
      const min = ano || agora - 2, max = (ano || agora) + 80;
      de = Math.min(Math.max(de, min), max); ate = Math.min(Math.max(ate, de), max);
      return { de, ate, confianca: String(j.confianca || "media"), base: String(j.base || "").slice(0, 300), motor: m, falharam };
    } catch (e) {
      falharam.push(m + ": " + String((e as Error).message || e).slice(0, 120));
    }
  }
  throw new Error("Nenhum motor conseguiu estimar a janela. " + falharam.join(" · "));
}

/* ---------------- Que garrafa abrir para esta refeição ---------------- */
type VinhoCave = { id: string; produtor?: string; nome?: string; ano?: number | string | null; tipo?: string; regiao?: string; castas?: string; formato?: string; qtd?: number; de?: number | null; ate?: number | null; valor?: number | null };

const pedidoHarmonizar = (refeicao: string, l: VinhoCave[], ano: number) =>
  "És um escanção. O dono desta garrafeira vai comer: \"" + refeicao + "\".\n" +
  "Garrafas que tem (id | vinho | colheita | tipo | região | castas | janela de consumo | valor por garrafa):\n" +
  l.map((v) => [v.id, [v.produtor, v.nome].filter(Boolean).join(" · "), v.ano || "NV", v.tipo || "", v.regiao || "", v.castas || "",
    (v.de || v.ate) ? (v.de || "?") + "–" + (v.ate || "?") : "sem janela", v.valor ? Math.round(v.valor) + " €" : "?"].join(" | ")).join("\n") +
  "\n\nEstamos em " + ano + ". Escolhe até 3 garrafas DESTA LISTA para esta refeição, da melhor para a pior. " +
  "Critérios: harmonização com o prato (peso, acidez, taninos, intensidade); preferir vinhos dentro da janela ou que já passaram dela " +
  "(beber antes que piorem); evitar vinhos ainda muito novos para a janela; não gastar um vinho caro num prato simples se houver alternativa boa. " +
  "Se nenhuma servir bem, diz isso em 'nota' e sugere que estilo comprar.\n" +
  'Responde SÓ com este JSON: {"sugestoes":[{"id":"<id da lista>","porque":"1–2 frases em português de Portugal","servir":"temperatura e se decantar, curto"}],"nota":""}';

async function harmonizar(refeicao: string, l: VinhoCave[]) {
  const falharam: string[] = [];
  const ids = new Set(l.map((v) => v.id));
  const txtP = pedidoHarmonizar(refeicao, l, new Date().getFullYear());
  for (const m of disponiveis().filter((x) => LLMS.includes(x)).sort((a, b) => ["gemini", "claude", "grok"].indexOf(a) - ["gemini", "claude", "grok"].indexOf(b))) {
    try {
      const txt = m === "gemini" ? (await gemini([{ text: txtP }], false, "low")).texto
        : m === "grok" ? (await grok([{ type: "input_text", text: txtP }], false, "low")).texto
        : textoClaude(await claude({ max_tokens: 900, messages: [{ role: "user", content: txtP }] }));
      const j = extrairJSON(txt);
      // Só garrafas que existem mesmo na garrafeira, sem repetir, no máximo 3.
      const vistos = new Set<string>();
      const sugestoes = (Array.isArray(j.sugestoes) ? j.sugestoes : []).filter((x: any) => x && ids.has(String(x.id)) && !vistos.has(String(x.id)) && vistos.add(String(x.id)))
        .slice(0, 3).map((x: any) => ({ id: String(x.id), porque: String(x.porque || "").slice(0, 400), servir: String(x.servir || "").slice(0, 160) }));
      return { sugestoes, nota: String(j.nota || "").slice(0, 400), motor: m, falharam };
    } catch (e) {
      falharam.push(m + ": " + String((e as Error).message || e).slice(0, 120));
    }
  }
  throw new Error("Nenhum motor conseguiu sugerir. " + falharam.join(" · "));
}

/* ---------------- Preços ---------------- */
const pedidoPrecos = (v: Record<string, unknown>, desc: string) =>
  "Procura o preço de venda atual deste vinho em lojas online PORTUGUESAS (garrafeiras, supermercados, " +
  "lojas de vinho com envio em Portugal): " + desc +
  (v.regiao ? " (região: " + v.regiao + ")" : "") +
  ".\nRegras:\n- Só ofertas da MESMA colheita e do MESMO formato. Se a loja não indicar a colheita, põe ano null.\n" +
  "- Preço por garrafa em euros, com IVA, sem portes. Ignora leilões, packs e preços de outros países.\n" +
  "- 'url' tem de ser o link da página do produto que encontraste na pesquisa. Não inventes lojas, links nem preços.\n" +
  "- 'dominio' é o domínio da loja (ex.: continente.pt).\n" +
  "- No máximo uma oferta por loja.\n" +
  'Responde SÓ com este JSON: {"ofertas":[{"loja":"","url":"","dominio":"","preco":0,"moeda":"EUR","ano":null,"formato":"75cl"}],"notas":""}';

type Bruto = { ofertas: Oferta[]; vistos: string[]; notas: string };

async function precosClaude(v: Record<string, unknown>, desc: string): Promise<Bruto> {
  const c = await claude({
    max_tokens: 3000,
    tools: [{
      type: "web_search_20250305",
      name: "web_search",
      max_uses: 6,
      user_location: { type: "approximate", city: "Lisboa", country: "PT", timezone: "Europe/Lisbon" },
    }],
    messages: [{ role: "user", content: pedidoPrecos(v, desc) }],
  });
  const vistos: string[] = [];
  for (const b of c) {
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (r.url) vistos.push(r.url);
    if (b.type === "text" && Array.isArray(b.citations)) for (const ci of b.citations) if (ci.url) vistos.push(ci.url);
  }
  let j: any = {};
  try { j = extrairJSON(textoClaude(c)); } catch { j = { notas: "Resposta sem lista de preços legível." }; }
  // No Claude o url é verificado pelo próprio url (o modelo também devolve 'dominio', mas não conta).
  const ofertas = (j.ofertas || []).map((o: Oferta) => ({ ...o, dominio: undefined, motor: "claude" }));
  return { ofertas, vistos, notas: j.notas || "" };
}

async function precosGemini(v: Record<string, unknown>, desc: string): Promise<Bruto> {
  const g = await gemini([{ text: pedidoPrecos(v, desc) }], true);
  // Os links do Gemini vêm como redirects da Google; o domínio real está no título do chunk.
  const vistos = g.chunks.map((c) => c.title || "").filter(Boolean);
  const redir = new Map(g.chunks.filter((c) => c.uri).map((c) => [c.uri as string, c.title || ""]));
  let j: any = {};
  try { j = extrairJSON(g.texto); } catch { j = { notas: "Resposta sem lista de preços legível." }; }
  const ofertas = (j.ofertas || []).map((o: Oferta) => {
    const viaRedirect = o.url && redir.get(o.url);
    // Só aceitamos 'dominio' quando o url é um redirect da pesquisa; senão verifica-se o próprio url.
    return { ...o, dominio: viaRedirect || undefined, motor: "gemini" };
  });
  return { ofertas, vistos, notas: j.notas || "" };
}

async function precosGrok(v: Record<string, unknown>, desc: string): Promise<Bruto> {
  const g = await grok([{ type: "input_text", text: pedidoPrecos(v, desc) }], true);
  let j: any = {};
  try { j = extrairJSON(g.texto); } catch { j = { notas: "Resposta sem lista de preços legível." }; }
  // Verificado pelo próprio url, contra as fontes que a pesquisa citou.
  const ofertas = (j.ofertas || []).map((o: Oferta) => ({ ...o, dominio: undefined, motor: "grok" }));
  return { ofertas, vistos: g.urls, notas: j.notas || "" };
}

/* ---------------- Google + lojas (SerpApi/Serper + leitura das páginas) ---------------- */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
async function buscarPagina(url: string, ms = 9000): Promise<{ html: string; status: number }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "user-agent": UA, "accept": "text/html,application/xhtml+xml", "accept-language": "pt-PT,pt;q=0.9" } });
    if (!r.ok) return { html: "", status: r.status };
    const txt = await r.text();
    return { html: txt.slice(0, 2_500_000), status: r.status };
  } catch (e) {
    return { html: "", status: (e as Error).name === "AbortError" ? 408 : 0 };
  } finally {
    clearTimeout(t);
  }
}

// Resultados orgânicos do Google em Portugal: SerpApi (se houver chave) ou Serper.
async function pesquisaGoogle(q: string): Promise<{ link: string; title: string }[]> {
  const kSerpApi = segredo("SERPAPI_API_KEY");
  if (kSerpApi) {
    const u = "https://serpapi.com/search.json?" + new URLSearchParams({ engine: "google", q, gl: "pt", hl: "pt", google_domain: "google.pt", num: "20", api_key: kSerpApi });
    const r = await fetch(u);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error("Google/SerpApi " + r.status + ": " + (j?.error || JSON.stringify(j)));
    return (j.organic_results || []).map((o: any) => ({ link: o.link, title: o.title || "" }));
  }
  const key = segredo("SERPER_API_KEY");
  if (!key) throw new Error("Falta o secret SERPER_API_KEY (ou SERPAPI_API_KEY) na Supabase.");
  const r = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: { "X-API-KEY": key, "content-type": "application/json" },
    body: JSON.stringify({ q, gl: "pt", hl: "pt-pt", num: 20 }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Google/Serper " + r.status + ": " + (j?.message || JSON.stringify(j)));
  return (j.organic || []).map((o: any) => ({ link: o.link, title: o.title || "" }));
}

async function precosGoogle(v: Record<string, unknown>): Promise<Bruto> {
  const q = [v.produtor, v.nome, v.ano || "", "preço"].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  const resultados = await pesquisaGoogle(q);
  // Até 15 candidatos (sem repetir domínio; sem sites que não vendem). Visitam-se todos e
  // ficam as 10 primeiras páginas de produto — blogs, listagens e páginas de marca não contam.
  const vistos = new Set<string>();
  const lojas: { url: string; titulo: string; host: string }[] = [];
  for (const o of resultados) {
    if (!o.link || !eLoja(o.link)) continue;
    const host = new URL(o.link).hostname.replace(/^www\./, "");
    if (vistos.has(host)) continue;
    vistos.add(host);
    lojas.push({ url: o.link, titulo: o.title || "", host });
    if (lojas.length >= 15) break;
  }
  const anoAlvo = v.ano ? parseInt(String(v.ano)) : null;
  const clAlvo = formatoNoTexto(String(v.formato || "75cl")) ?? 75;
  // Lojas que o utilizador tirou à mão deste vinho ("não é esta colheita").
  const foraUser = new Set((Array.isArray(v.lojas_fora) ? v.lojas_fora : []).map((x: unknown) => String(x).replace(/^www\./, "").toLowerCase()));
  const ofertas: Oferta[] = await Promise.all(lojas.map(async (l) => {
    const base = { loja: l.host, url: l.url, motor: "google" } as Oferta;
    const pg = await buscarPagina(l.url);
    if (!pg.html) {
      const motivo = pg.status === 403 || pg.status === 429 ? "a loja bloqueou a leitura" : pg.status === 408 ? "a página não respondeu a tempo" : "página indisponível" + (pg.status ? " (" + pg.status + ")" : "");
      return { ...base, preco: null, incluido: false, motivo };
    }
    const lp = lerPagina(pg.html);
    if (!lp.produto && lp.preco == null) return { ...base, preco: null, incluido: false, motivo: "não é página de produto (blog, listagem ou marca)", naoProduto: true } as Oferta;
    const nome = lp.nome || l.titulo;
    // Colheita: no nome do produto; se lá não estiver, no endereço da página (muitas lojas usam "…-2011-75cl").
    let anosPag = anosNoTexto(nome);
    if (!anosPag.length) { try { anosPag = anosNoTexto(decodeURIComponent(new URL(l.url).pathname).replace(/[-_/.]+/g, " ")); } catch { /* endereço estranho */ } }
    const fPag = formatoNoTexto(nome);
    const fora = confere(nome, { produtor: String(v.produtor || ""), nome: String(v.nome || ""), ano: anoAlvo, cl: clAlvo });
    const o: Oferta = {
      ...base,
      preco: lp.preco,
      // Só euros: a moeda vem da página; se ela não a disser, deduz-se do domínio e dos símbolos.
      moeda: lp.moeda || moedaProvavel(pg.html, l.host) || "?",
      ano: anosPag.length === 1 ? anosPag[0] : null,
      formato: fPag ? fPag + "cl" : null,
      verificado: lp.preco != null,
    };
    if (lp.preco == null) return { ...o, incluido: false, motivo: "sem preço legível na página" };
    if (fora) return { ...o, incluido: false, motivo: fora };
    if (foraUser.has(l.host)) return { ...o, incluido: false, motivo: "tirada por ti" };
    // Com colheita pedida, a página tem de mostrar esse ano; sem ano, costuma ser o preço da colheita à venda agora.
    if (anoAlvo && anosPag.length && !anosPag.includes(anoAlvo)) return { ...o, incluido: false, motivo: "colheita " + anosPag.join("/") };
    if (anoAlvo && !anosPag.length) return { ...o, incluido: false, motivo: "sem colheita na página" };
    if (o.moeda === "?") return { ...o, incluido: false, motivo: "moeda desconhecida" };
    if (o.moeda !== "EUR") return { ...o, incluido: false, motivo: "preço em " + o.moeda };
    // Esgotado conta na mesma: é o preço a que a loja vende o vinho. Fica marcado.
    return lp.disponivel === false ? { ...o, esgotado: true } : o;
  }));
  // Mantém as 10 primeiras páginas de produto (pela ordem do Google) e as não-produto que vieram antes delas.
  let nProd = 0;
  const finais: Oferta[] = [];
  for (const o of ofertas) {
    const np = (o as any).naoProduto;
    delete (o as any).naoProduto;
    if (np) { if (nProd < 10) finais.push(o); continue; }
    if (nProd >= 10) continue;
    nProd++;
    finais.push(o);
  }
  const notas = lojas.length ? (nProd ? "" : "Nenhum dos resultados do Google é uma página de produto de uma loja.") : "A pesquisa Google não devolveu lojas para este vinho.";
  return { ofertas: finais, vistos: lojas.map((l) => l.url), notas };
}

async function precos(v: Record<string, unknown>, motores: Motor[]) {
  const desc = [v.produtor, v.nome, v.ano || "NV", v.formato || "75cl"].filter(Boolean).join(" · ");
  const alvo = { ano: v.ano as any, formato: v.formato as any };
  const corre = async (m: Motor) => {
    const t0 = Date.now();
    try {
      const b = m === "claude" ? await precosClaude(v, desc) : m === "gemini" ? await precosGemini(v, desc) : m === "grok" ? await precosGrok(v, desc) : await precosGoogle(v);
      return { m, b, res: { ...resumir(b.ofertas, b.vistos, alvo), notas: b.notas, ms: Date.now() - t0 } };
    } catch (e) {
      return { m, b: null, res: { min: null, max: null, medio: null, n: 0, ofertas: [], notas: "", ms: Date.now() - t0, erro: String((e as Error).message || e) } };
    }
  };
  const runs = await Promise.all(motores.map(corre));
  const porMotor: Record<string, unknown> = {};
  for (const r of runs) porMotor[r.m] = r.res;

  // Combinado: junta só as ofertas que cada motor aceitou; as excluídas ficam listadas à parte.
  const aceites = runs.map((r) => r.res.ofertas.filter((o: Oferta) => o.incluido).map((o: Oferta) => ({ ...o, incluido: undefined, motivo: undefined })));
  const vistos = runs.flatMap((r) => r.b ? r.b.vistos : []).concat(aceites.flat().map((o) => o.dominio || o.url));
  const comb = resumir(juntar(aceites), vistos, alvo);
  const excluidas = runs.flatMap((r) => r.res.ofertas.filter((o: Oferta) => !o.incluido));
  const erros = runs.filter((r) => (r.res as any).erro).map((r) => r.m + ": " + (r.res as any).erro);

  return {
    ...comb,
    ofertas: [...comb.ofertas, ...excluidas],
    motores: porMotor,
    erros,
    notas: runs.map((r) => r.res.notas).filter(Boolean).join(" · "),
    pesquisado_em: new Date().toISOString(),
    procurado: desc,
  };
}

/* ---------------- Outras colheitas do mesmo vinho ---------------- */
async function colheitas(v: Record<string, unknown>) {
  const r = await precosGoogle({ ...v, produtor: limparProdutor(String(v.produtor || "")), ano: null });
  const ofertas = r.ofertas.map((o) => ({ loja: o.loja, url: o.url, preco: o.preco, moeda: o.moeda, ano: o.ano ?? null, formato: o.formato ?? null, esgotado: o.esgotado || undefined, incluido: o.incluido !== false, motivo: o.motivo }));
  return { ofertas, anos: porColheita(ofertas, String(v.formato || "75cl")), notas: r.notas, pesquisado_em: new Date().toISOString() };
}

/* ---------------- Preço de lançamento (Google AI Mode pela SerpApi; o preço é extraído por IA e confirmado no texto) ---------------- */
function textoAIMode(j: any): { texto: string; refs: { titulo: string; link: string }[] } {
  const partes: string[] = [];
  const visita = (x: any, prof = 0) => {
    if (x == null || prof > 8) return;
    if (typeof x === "string") { if (prof > 0) partes.push(x); return; }
    if (Array.isArray(x)) { x.forEach((y) => visita(y, prof + 1)); return; }
    if (typeof x === "object") {
      for (const k of ["title", "snippet", "text"]) if (typeof x[k] === "string") partes.push(x[k]);
      for (const k of ["list", "items", "text_blocks", "table", "rows", "cells"]) if (x[k]) visita(x[k], prof + 1);
    }
  };
  visita(j.text_blocks);
  if (!partes.length && typeof j.reconstructed_markdown === "string") partes.push(j.reconstructed_markdown);
  if (!partes.length && j.ai_overview) visita(j.ai_overview.text_blocks);
  const refs = (j.references || []).map((r: any) => ({ titulo: String(r.title || r.source || ""), link: String(r.link || "") })).filter((r: any) => r.link);
  return { texto: partes.join("\n").slice(0, 6000), refs: refs.slice(0, 10) };
}

// O número tem de aparecer no texto da resposta (25 → "25", "25,00", "25.00", "25 €"): trava preços inventados na extração.
export const precoNoTexto = (preco: number, texto: string) => {
  const t = texto.replace(/\s/g, "");
  const inteiro = Math.trunc(preco), cent = Math.round((preco - inteiro) * 100);
  const formas = cent ? [inteiro + "," + String(cent).padStart(2, "0"), inteiro + "." + String(cent).padStart(2, "0")] : [String(inteiro)];
  return formas.some((f) => new RegExp("(^|[^\\d.,])" + f.replace(".", "\\.") + "(?![\\d])").test(t));
};

async function lancamento(v: Record<string, unknown>) {
  const k = segredo("SERPAPI_API_KEY");
  if (!k) throw new Error("Falta o secret SERPAPI_API_KEY na Supabase.");
  const desc = [limparProdutor(String(v.produtor || "")), v.nome].filter(Boolean).join(" ") + (v.ano ? " " + v.ano : "");
  const q = "Qual foi o preço de lançamento (PVP recomendado quando saiu para o mercado) do vinho " + desc + " em Portugal, em euros?";
  const r = await fetch("https://serpapi.com/search.json?" + new URLSearchParams({ engine: "google_ai_mode", q, gl: "pt", hl: "pt", api_key: k }));
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Google AI Mode " + r.status + ": " + (j?.error || ""));
  const { texto, refs } = textoAIMode(j);
  if (!texto) return { preco: null, motivo: "sem resposta do Google AI Mode", texto: "", refs };
  const pedido = "Resposta do Google AI Mode à pergunta \"" + q + "\":\n---\n" + texto + "\n---\nFontes: " +
    refs.map((x, i) => "[" + (i + 1) + "] " + x.titulo + " " + x.link).join(" | ") +
    "\nExtrai o preço de lançamento por garrafa de 75cl DESTA colheita (" + (v.ano || "não datada") + "). Só conta se o texto o disser claramente " +
    "(preço de lançamento, PVP de saída, preço recomendado quando saiu). Preços atuais de lojas NÃO contam. Se o texto falar de outra colheita, " +
    "não tiver o preço ou for vago, devolve preco null. Não inventes nem calcules.\n" +
    'Responde SÓ com JSON: {"preco": null, "moeda": "EUR", "colheita": null, "fonte": 0, "confianca": "alta|media|baixa", "frase": "citação curta do texto que tem o preço"}';
  const falharam: string[] = [];
  for (const m of disponiveis().filter((x) => LLMS.includes(x)).sort((a, b) => ["gemini", "claude", "grok"].indexOf(a) - ["gemini", "claude", "grok"].indexOf(b))) {
    try {
      const txt = m === "gemini" ? (await gemini([{ text: pedido }], false, "low")).texto
        : m === "grok" ? (await grok([{ type: "input_text", text: pedido }], false, "low")).texto
        : textoClaude(await claude({ max_tokens: 400, messages: [{ role: "user", content: pedido }] }));
      const e = extrairJSON(txt);
      const preco = typeof e.preco === "number" ? e.preco : parseFloat(String(e.preco ?? "").replace(",", "."));
      const base = { texto: texto.slice(0, 1500), refs, motor: m };
      if (!Number.isFinite(preco) || preco <= 0) return { ...base, preco: null, motivo: "a resposta não indica o preço de lançamento desta colheita" };
      if (String(e.moeda || "EUR").toUpperCase() !== "EUR") return { ...base, preco: null, motivo: "preço em " + e.moeda };
      if (v.ano && e.colheita && parseInt(String(e.colheita)) !== parseInt(String(v.ano))) return { ...base, preco: null, motivo: "a resposta é da colheita " + e.colheita };
      if (preco > 20000 || !precoNoTexto(preco, texto)) return { ...base, preco: null, motivo: "preço " + preco + " não está no texto da resposta" };
      const fonte = refs[(parseInt(e.fonte) || 0) - 1]?.link || null;
      // Sem fonte citada o AI Mode costuma dar o preço atual de uma loja como se fosse o de lançamento (Cem Reis 2017: disse 59,90 €, foi 39 €).
      if (!fonte) return { ...base, preco: null, motivo: "o Google AI Mode disse " + preco + " € mas sem fonte citada" };
      return { ...base, preco: Math.round(preco * 100) / 100, fonte, confianca: String(e.confianca || "media"), frase: String(e.frase || "").slice(0, 240) };
    } catch (err) {
      falharam.push(m + ": " + String((err as Error).message || err).slice(0, 120));
    }
  }
  throw new Error("Nenhum motor conseguiu ler a resposta. " + falharam.join(" · "));
}

/* ---------------- Quota da SerpApi (a consulta à conta não gasta pesquisas) ---------------- */
// As tarefas automáticas param quando restam RESERVA pesquisas, para sobrar para pesquisas à mão.
const RESERVA = 10;
async function quota(): Promise<{ plano: string; mes: number | null; usadas: number | null; restam: number | null } | null> {
  const k = segredo("SERPAPI_API_KEY");
  if (!k) return null;
  const r = await fetch("https://serpapi.com/account.json?" + new URLSearchParams({ api_key: k }));
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("SerpApi conta " + r.status + ": " + (j?.error || ""));
  const n = (x: unknown) => (typeof x === "number" ? x : null);
  return { plano: String(j.plan_name || j.plan_id || ""), mes: n(j.searches_per_month), usadas: n(j.this_month_usage), restam: n(j.total_searches_left ?? j.plan_searches_left) };
}
// Quantas pesquisas automáticas se podem fazer agora (sem SerpApi, ou sem saber, usa o máximo pedido).
async function podeGastar(max: number): Promise<{ n: number; q: Awaited<ReturnType<typeof quota>> | null }> {
  let q = null;
  try { q = await quota(); } catch { /* sem informação: segue com o máximo */ }
  return { n: q && q.restam != null ? Math.max(0, Math.min(max, q.restam - RESERVA)) : max, q };
}

/* ---------------- Atualização automática (pg_cron, uma vez por dia) ---------------- */
// Cada chamada atualiza no máximo LOTE vinhos em stock cujo preço tem mais de DIAS dias.
// Assim cada vinho é pesquisado cerca de uma vez por mês, sem gastar a quota toda de uma vez.
const LOTE = 5, DIAS = 30;
const SB = () => Deno.env.get("SUPABASE_URL") || "";
const CHAVE_SERVICO = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const rest = (caminho: string, init: RequestInit = {}) => fetch(SB() + "/rest/v1/" + caminho, {
  ...init,
  headers: { apikey: CHAVE_SERVICO(), Authorization: "Bearer " + CHAVE_SERVICO(), "content-type": "application/json", ...(init.headers || {}) },
});

// O código da tarefa agendada está no cofre (Vault); a base de dados diz se o que veio é o certo.
async function pedidoDoCron(req: Request): Promise<boolean> {
  const t = req.headers.get("x-cron-token") || "";
  if (!t || !CHAVE_SERVICO()) return false;
  const r = await rest("rpc/cron_token_ok", { method: "POST", body: JSON.stringify({ t }) });
  return r.ok && (await r.json().catch(() => false)) === true;
}

// Com ids, pesquisa já esses vinhos (ex.: depois de mudar as regras), sem olhar à data.
async function atualizar(ids?: string[]) {
  const filtro = ids && ids.length ? "id=in.(" + ids.map((x) => encodeURIComponent(x)).join(",") + ")" : "qtd=gt.0";
  const r = await rest("vinhos?select=id,produtor,nome,ano,formato,regiao,lojas_fora,precos_em,precos_auto_em&" + filtro + "&order=precos_auto_em.asc.nullsfirst,precos_em.asc.nullsfirst&limit=200");
  if (!r.ok) throw new Error("Ler vinhos: " + r.status + " " + await r.text());
  const limite = Date.now() - DIAS * 864e5;
  const ultimo = (v: any) => Math.max(v.precos_em ? Date.parse(v.precos_em) : 0, v.precos_auto_em ? Date.parse(v.precos_auto_em) : 0);
  const todos = (await r.json() as any[]).filter((v) => (v.produtor || v.nome) && (ids?.length || ultimo(v) < limite));
  todos.sort((a, b) => ultimo(a) - ultimo(b));
  const feitos: string[] = [];
  const pg = await podeGastar(LOTE);
  if (!pg.n && todos.length) feitos.push("parado: quota SerpApi quase esgotada (" + pg.q?.restam + " restantes)");
  for (const v of todos.slice(0, pg.n)) {
    const agora = new Date().toISOString();
    let corpo: Record<string, unknown> = { precos_auto_em: agora };
    try {
      const out = await precos({ ...v, produtor: limparProdutor(String(v.produtor || "")) }, ["google"]);
      // Sem resultados, os preços que já existem ficam; só se regista a tentativa.
      if (out.n > 0) {
        corpo = {
          ...corpo, precos_em: agora, preco_min: out.min, preco_max: out.max, preco_medio: out.medio, precos_fontes: out.ofertas,
          precos_motores: Object.fromEntries(Object.entries(out.motores).map(([m, x]: [string, any]) => [m, { min: x.min, medio: x.medio, max: x.max, n: x.n, ms: x.ms, erro: x.erro || "" }])),
        };
      } else if (ids?.length && !(out as any).erros?.length) {
        // Pesquisa pedida de propósito e sem preços válidos: os antigos estavam errados, saem (fica o valor à mão, se houver).
        corpo = { ...corpo, preco_min: null, preco_max: null, preco_medio: null, precos_fontes: out.ofertas, precos_motores: {} };
      }
      feitos.push((v.nome || v.produtor) + " " + (v.ano || "NV") + ": " + (out.n ? out.medio + " € (" + out.n + ")" : "sem preços") + ((out as any).erros?.length ? " · " + (out as any).erros.join("; ") : ""));
    } catch (e) {
      feitos.push((v.nome || v.produtor) + ": erro " + String((e as Error).message || e).slice(0, 120));
    }
    const u = await rest("vinhos?id=eq." + v.id, { method: "PATCH", body: JSON.stringify(corpo), headers: { Prefer: "return=minimal" } });
    if (!u.ok) feitos.push("gravar " + v.id + ": " + u.status);
  }
  return { pendentes: todos.length, feitos, quota: pg.q };
}

// Outras colheitas, no servidor: vinhos em stock com colheita, nunca pesquisados ou há mais de DIAS dias.
async function atualizarColheitas(max: number) {
  const r = await rest("vinhos?select=id,produtor,nome,ano,formato,colheitas_em&qtd=gt.0&ano=not.is.null&order=colheitas_em.asc.nullsfirst&limit=500");
  if (!r.ok) throw new Error("Ler vinhos: " + r.status + " " + await r.text());
  const limite = Date.now() - DIAS * 864e5;
  const todos = (await r.json() as any[]).filter((v) => (v.produtor || v.nome) && (!v.colheitas_em || Date.parse(v.colheitas_em) < limite));
  const pg = await podeGastar(max);
  const feitos: string[] = [];
  if (!pg.n && todos.length) feitos.push("parado: quota SerpApi quase esgotada (" + pg.q?.restam + " restantes)");
  for (const v of todos.slice(0, pg.n)) {
    try {
      const out = await colheitas(v);
      const u = await rest("vinhos?id=eq." + v.id, { method: "PATCH", body: JSON.stringify({ colheitas_fontes: out.ofertas, colheitas_em: out.pesquisado_em }), headers: { Prefer: "return=minimal" } });
      feitos.push((v.nome || v.produtor) + " " + v.ano + ": " + (out.anos.map((a) => a.ano + "=" + a.med + "€").join(", ") || "nada") + (u.ok ? "" : " · gravar " + u.status));
    } catch (e) {
      feitos.push((v.nome || v.produtor) + ": erro " + String((e as Error).message || e).slice(0, 120));
    }
  }
  return { pendentes: todos.length, feitos, quota: pg.q };
}

// Preços de lançamento, no servidor: uma vez por vinho (em stock, com colheita, sem preço de lançamento, não pesquisado).
// Vinhos que se sabe valerem menos de 30 € ficam de fora. Com ids, corre só esses e (sem gravar=true) não grava: serve de teste.
async function atualizarLancamentos(max: number, ids?: string[], gravar = true) {
  const filtro = ids && ids.length ? "id=in.(" + ids.map((x) => encodeURIComponent(x)).join(",") + ")" : "qtd=gt.0&ano=not.is.null&preco_lanc=is.null&lanc_em=is.null";
  const r = await rest("vinhos?select=id,produtor,nome,ano,formato,preco,preco_medio&" + filtro + "&limit=500");
  if (!r.ok) throw new Error("Ler vinhos: " + r.status + " " + await r.text());
  const valor = (v: any) => v.preco_medio != null ? +v.preco_medio : v.preco != null ? +v.preco : null;
  const todos = (await r.json() as any[]).filter((v) => (v.produtor || v.nome) && (ids?.length || valor(v) == null || valor(v)! >= 30));
  const pg = await podeGastar(max);
  const feitos: unknown[] = [];
  if (!pg.n && todos.length) feitos.push("parado: quota SerpApi quase esgotada (" + pg.q?.restam + " restantes)");
  for (const v of todos.slice(0, pg.n)) {
    try {
      const out: any = await lancamento(v);
      if (gravar) {
        const corpo = { preco_lanc: out.preco, lanc_fonte: out.fonte || null, lanc_em: new Date().toISOString(),
          lanc_info: out.preco != null ? "Google AI Mode: \"" + out.frase + "\" (confiança " + out.confianca + ")" : "não encontrado: " + out.motivo };
        const u = await rest("vinhos?id=eq." + v.id, { method: "PATCH", body: JSON.stringify(corpo), headers: { Prefer: "return=minimal" } });
        if (!u.ok) out.gravar = u.status;
      }
      feitos.push({ vinho: (v.nome || v.produtor) + " " + v.ano, preco: out.preco, motivo: out.motivo, frase: out.frase, confianca: out.confianca, fonte: out.fonte, ...(gravar ? {} : { texto: out.texto }) });
    } catch (e) {
      feitos.push((v.nome || v.produtor) + ": erro " + String((e as Error).message || e).slice(0, 160));
    }
  }
  return { pendentes: todos.length, feitos, quota: pg.q };
}

/* ---------------- HTTP ---------------- */
function escolher(pedido: unknown, ambosPermitido: boolean): Motor[] {
  // Ler rótulos (ambosPermitido=false) só com modelos de IA; o motor "google" só pesquisa preços.
  const disp = disponiveis().filter((m) => ambosPermitido || LLMS.includes(m));
  if (!ambosPermitido && pedido === "google") pedido = "todos";
  if (!disp.length) throw new Error(ambosPermitido
    ? "Nenhuma chave configurada: cria ANTHROPIC_API_KEY, GEMINI_API_KEY, XAI_API_KEY e/ou SERPER_API_KEY nos secrets da Supabase."
    : "Para ler rótulos é preciso uma chave de IA: ANTHROPIC_API_KEY, GEMINI_API_KEY ou XAI_API_KEY.");
  if (pedido === "ambos" || pedido === "todos") return ambosPermitido ? disp : [disp[0]];
  if (MOTORES.includes(pedido as Motor)) {
    const m = pedido as Motor;
    if (!disp.includes(m)) throw new Error("Falta o secret " + (m === "google" ? "SERPER_API_KEY ou SERPAPI_API_KEY" : CHAVE[m]) + " na Supabase.");
    return [m];
  }
  return [disp[0]];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { erro: "Só POST" }, 405);
  try {
    // Tarefa agendada (pg_cron): só com o código do cofre.
    if (req.headers.get("x-cron-token")) {
      if (!(await pedidoDoCron(req))) return json(req, { erro: "Código inválido." }, 401);
      const t0 = Date.now();
      const cb = await req.json().catch(() => ({}));
      if (cb.acao === "quota") return json(req, { quota: await quota() });
      const n = Math.min(6, Math.max(1, parseInt(cb.max) || 4));
      const out = cb.acao === "colheitas" ? await atualizarColheitas(n)
        : cb.acao === "lancamento" ? await atualizarLancamentos(n, Array.isArray(cb.ids) ? cb.ids.map(String) : undefined, cb.gravar !== false)
        : await atualizar(Array.isArray(cb.ids) ? cb.ids.map(String) : undefined);
      console.log(JSON.stringify({ acao: cb.acao === "colheitas" || cb.acao === "lancamento" ? cb.acao + "-auto" : "atualizar", ms: Date.now() - t0, ...out }));
      return json(req, out);
    }
    if (!(await utilizador(req))) return json(req, { erro: "Sessão inválida. Entra na app outra vez." }, 401);
    const b = await req.json();
    if (b.acao === "quota") return json(req, { quota: await quota(), reserva: RESERVA });
    if (b.acao === "motores") return json(req, { disponiveis: disponiveis(), claude: MODELO_CLAUDE, gemini: MODELO_GEMINI, grok: MODELO_GROK, google: "serper.dev + páginas das lojas" });
    if (b.acao === "identificar") {
      const img = String(b.imagem || "");
      const mt = String(b.tipo || "image/jpeg");
      if (!img || img.length > MAX_IMG) return json(req, { erro: "Imagem em falta ou demasiado grande." }, 400);
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mt)) return json(req, { erro: "Formato de imagem não suportado." }, 400);
      // Tenta o motor escolhido; se falhar (sobrecarga, quota, chave…), passa aos outros com chave.
      const [m] = escolher(b.motor, false);
      const ordem = [m, ...disponiveis().filter((x) => LLMS.includes(x) && x !== m)];
      const falharam: { motor: string; erro: string }[] = [];
      const t0 = Date.now();
      for (const x of ordem) {
        try {
          const out: any = await identificar(x, img, mt);
          if (out.produtor) out.produtor = limparProdutor(String(out.produtor));
          console.log(JSON.stringify({ acao: "identificar", motor: x, ms: Date.now() - t0, confianca: out.confianca, ano: out.ano ?? null, falharam: falharam.map((f) => f.motor + ": " + f.erro.slice(0, 120)) }));
          return json(req, { ...out, falharam });
        } catch (e) {
          falharam.push({ motor: x, erro: String((e as Error).message || e) });
        }
      }
      throw new Error("Nenhum motor conseguiu ler o rótulo. " + falharam.map((f) => f.erro).join(" · "));
    }
    if (b.acao === "harmonizar") {
      const refeicao = String(b.refeicao || "").trim().slice(0, 300);
      const l = (Array.isArray(b.vinhos) ? b.vinhos : []).slice(0, 200) as VinhoCave[];
      if (!refeicao) return json(req, { erro: "Diz o que vais comer." }, 400);
      if (!l.length) return json(req, { erro: "Não há garrafas em stock." }, 400);
      const t0 = Date.now();
      const out = await harmonizar(refeicao, l);
      console.log(JSON.stringify({ acao: "harmonizar", ms: Date.now() - t0, motor: out.motor, n: out.sugestoes.length, falharam: out.falharam }));
      return json(req, out);
    }
    if (b.acao === "janela") {
      const v = b.vinho || {};
      if (!v.produtor && !v.nome) return json(req, { erro: "Preciso pelo menos do produtor ou do nome do vinho." }, 400);
      const t0 = Date.now();
      const out = await estimarJanela(v);
      console.log(JSON.stringify({ acao: "janela", ms: Date.now() - t0, motor: out.motor, de: out.de, ate: out.ate, confianca: out.confianca, falharam: out.falharam }));
      return json(req, out);
    }
    if (b.acao === "precos") {
      const v = b.vinho || {};
      if (!v.produtor && !v.nome) return json(req, { erro: "Preciso pelo menos do produtor ou do nome do vinho." }, 400);
      if (v.produtor) v.produtor = limparProdutor(String(v.produtor));
      const t0 = Date.now();
      const out = await precos(v, escolher(b.motor, true));
      console.log(JSON.stringify({ acao: "precos", ms: Date.now() - t0, n: out.n, motores: Object.fromEntries(Object.entries(out.motores).map(([k, x]: [string, any]) => [k, { n: x.n, ms: x.ms, ofertas: x.ofertas.length, erro: x.erro || undefined, excl: x.ofertas.filter((o: any) => !o.incluido).map((o: any) => o.loja + ": " + o.motivo) }])) }));
      return json(req, out);
    }
    if (b.acao === "colheitas") {
      // Preços do mesmo vinho noutras colheitas (para comparar a garrafa que temos com a colheita à venda agora).
      const v = b.vinho || {};
      if (!v.produtor && !v.nome) return json(req, { erro: "Preciso pelo menos do produtor ou do nome do vinho." }, 400);
      const t0 = Date.now();
      const out = await colheitas(v);
      console.log(JSON.stringify({ acao: "colheitas", ms: Date.now() - t0, anos: out.anos.map((a) => a.ano + ":" + a.med + "(" + a.n + ")") }));
      return json(req, out);
    }
    if (b.acao === "lancamento") {
      const v = b.vinho || {};
      if (!v.produtor && !v.nome) return json(req, { erro: "Preciso pelo menos do produtor ou do nome do vinho." }, 400);
      const t0 = Date.now();
      const out: any = await lancamento(v);
      console.log(JSON.stringify({ acao: "lancamento", ms: Date.now() - t0, preco: out.preco, motivo: out.motivo, motor: out.motor }));
      return json(req, out);
    }
    return json(req, { erro: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error(e);
    return json(req, { erro: String((e as Error).message || e) }, 500);
  }
});
