// Edge Function "rotulo": lê o rótulo a partir de uma foto e pesquisa preços em lojas portuguesas,
// com dois motores possíveis — Claude (Anthropic, web search) e Gemini (Google, Google Search) — ou ambos.
//
// Secrets (Supabase → Edge Functions → Secrets), pelo menos um dos dois:
//   ANTHROPIC_API_KEY   chave da Anthropic
//   GEMINI_API_KEY      chave do Google AI Studio
// Opcionais:
//   MODELO_CLAUDE       (por omissão claude-sonnet-5-5)
//   MODELO_GEMINI       (por omissão gemini-3.6-flash)
//   ORIGENS             origens permitidas no CORS, separadas por vírgula
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { extrairJSON, juntar, resumir, type Oferta } from "./precos.ts";

const MODELO_CLAUDE = Deno.env.get("MODELO_CLAUDE") || Deno.env.get("MODELO") || "claude-sonnet-5-5";
const MODELO_GEMINI = Deno.env.get("MODELO_GEMINI") || "gemini-3.6-flash";
const ORIGENS = (Deno.env.get("ORIGENS") ||
  "https://garrafeira-seven.vercel.app,http://localhost:8000").split(",").map((s) => s.trim());
const MAX_IMG = 6_000_000; // caracteres base64 (~4,5 MB)
type Motor = "claude" | "gemini";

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

const disponiveis = (): Motor[] =>
  (["claude", "gemini"] as Motor[]).filter((m) => Deno.env.get(m === "claude" ? "ANTHROPIC_API_KEY" : "GEMINI_API_KEY"));

/* ---------------- Claude ---------------- */
async function claude(body: Record<string, unknown>) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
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
  const key = Deno.env.get("GEMINI_API_KEY");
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

/* ---------------- Rótulo ---------------- */
const CAMPOS = `{"produtor": "", "nome": "", "ano": null, "tipo": "tinto|branco|rose|espumante|porto|madeira|moscatel|outro",
"regiao": "", "pais": "", "castas": "", "formato": "75cl", "confianca": "alta|media|baixa", "duvidas": ""}`;
const PEDIDO_ROTULO = "Isto é o rótulo de uma garrafa de vinho. Lê o que está escrito e devolve SÓ este JSON, sem mais texto:\n" +
  CAMPOS +
  "\nRegras: copia nomes tal como aparecem no rótulo; 'nome' é o nome do vinho sem o produtor; " +
  "'ano' é a colheita em número, ou null se não estiver visível ou for não-datado (NV) — NÃO adivinhes; " +
  "'formato' só se estiver escrito (ex.: 75cl, 1,5L), senão 75cl; " +
  "em 'duvidas' explica em português o que não conseguiste ler ou inferiste.";

async function identificar(motor: Motor, imagem: string, mediaType: string) {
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

async function precos(v: Record<string, unknown>, motores: Motor[]) {
  const desc = [v.produtor, v.nome, v.ano || "NV", v.formato || "75cl"].filter(Boolean).join(" · ");
  const alvo = { ano: v.ano as any, formato: v.formato as any };
  const corre = async (m: Motor) => {
    const t0 = Date.now();
    try {
      const b = m === "claude" ? await precosClaude(v, desc) : await precosGemini(v, desc);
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

/* ---------------- HTTP ---------------- */
function escolher(pedido: unknown, ambosPermitido: boolean): Motor[] {
  const disp = disponiveis();
  if (!disp.length) throw new Error("Nenhuma chave configurada: cria ANTHROPIC_API_KEY e/ou GEMINI_API_KEY nos secrets da Supabase.");
  if (pedido === "ambos") return ambosPermitido ? disp : [disp[0]];
  if (pedido === "claude" || pedido === "gemini") {
    if (!disp.includes(pedido)) throw new Error("Falta o secret " + (pedido === "claude" ? "ANTHROPIC_API_KEY" : "GEMINI_API_KEY") + " na Supabase.");
    return [pedido];
  }
  return [disp[0]];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { erro: "Só POST" }, 405);
  try {
    if (!(await utilizador(req))) return json(req, { erro: "Sessão inválida. Entra na app outra vez." }, 401);
    const b = await req.json();
    if (b.acao === "motores") return json(req, { disponiveis: disponiveis(), claude: MODELO_CLAUDE, gemini: MODELO_GEMINI });
    if (b.acao === "identificar") {
      const img = String(b.imagem || "");
      const mt = String(b.tipo || "image/jpeg");
      if (!img || img.length > MAX_IMG) return json(req, { erro: "Imagem em falta ou demasiado grande." }, 400);
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mt)) return json(req, { erro: "Formato de imagem não suportado." }, 400);
      const [m] = escolher(b.motor, false);
      const t0 = Date.now();
      const out = await identificar(m, img, mt);
      console.log(JSON.stringify({ acao: "identificar", motor: m, ms: Date.now() - t0, confianca: out.confianca, ano: out.ano ?? null }));
      return json(req, out);
    }
    if (b.acao === "precos") {
      const v = b.vinho || {};
      if (!v.produtor && !v.nome) return json(req, { erro: "Preciso pelo menos do produtor ou do nome do vinho." }, 400);
      const t0 = Date.now();
      const out = await precos(v, escolher(b.motor, true));
      console.log(JSON.stringify({ acao: "precos", ms: Date.now() - t0, n: out.n, motores: Object.fromEntries(Object.entries(out.motores).map(([k, x]: [string, any]) => [k, { n: x.n, ms: x.ms, ofertas: x.ofertas.length, erro: x.erro || undefined, excl: x.ofertas.filter((o: any) => !o.incluido).map((o: any) => o.motivo) }])) }));
      return json(req, out);
    }
    return json(req, { erro: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error(e);
    return json(req, { erro: String((e as Error).message || e) }, 500);
  }
});
