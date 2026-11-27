// Edge Function "rotulo": lê o rótulo a partir de uma foto e pesquisa preços em lojas portuguesas.
// Secrets necessários (Supabase → Edge Functions → Secrets):
//   ANTHROPIC_API_KEY   chave da API da Anthropic
// Opcionais:
//   MODELO              (por omissão claude-sonnet-5-5)
//   ORIGENS             origens permitidas, separadas por vírgula
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { extrairJSON, resumir, type Oferta } from "./precos.ts";

const MODELO = Deno.env.get("MODELO") || "claude-sonnet-5-5";
const ORIGENS = (Deno.env.get("ORIGENS") ||
  "https://garrafeira-seven.vercel.app,http://localhost:8000").split(",").map((s) => s.trim());
const MAX_IMG = 6_000_000; // caracteres base64 (~4,5 MB)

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
      body: JSON.stringify({ ...body, model: MODELO, messages }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error("Claude API " + r.status + ": " + (j?.error?.message || JSON.stringify(j)));
    conteudo.push(...j.content);
    if (j.stop_reason !== "pause_turn") break;
    messages = [...messages, { role: "assistant", content: j.content }];
  }
  return conteudo;
}

const texto = (c: any[]) => c.filter((b) => b.type === "text").map((b) => b.text).join("\n");

const CAMPOS = `{"produtor": "", "nome": "", "ano": null, "tipo": "tinto|branco|rose|espumante|porto|madeira|moscatel|outro",
"regiao": "", "pais": "", "castas": "", "formato": "75cl", "confianca": "alta|media|baixa", "duvidas": ""}`;

async function identificar(imagem: string, mediaType: string) {
  const c = await claude({
    max_tokens: 800,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: imagem } },
        {
          type: "text",
          text: "Isto é o rótulo de uma garrafa de vinho. Lê o que está escrito e devolve SÓ este JSON, sem mais texto:\n" +
            CAMPOS +
            "\nRegras: copia nomes tal como aparecem no rótulo; 'nome' é o nome do vinho sem o produtor; " +
            "'ano' é a colheita em número, ou null se não estiver visível ou for não-datado (NV) — NÃO adivinhes; " +
            "'formato' só se estiver escrito (ex.: 75cl, 1,5L), senão 75cl; " +
            "em 'duvidas' explica em português o que não conseguiste ler ou inferiste.",
        },
      ],
    }],
  });
  return extrairJSON(texto(c));
}

async function precos(v: Record<string, unknown>) {
  const desc = [v.produtor, v.nome, v.ano || "NV", v.formato || "75cl"].filter(Boolean).join(" · ");
  const c = await claude({
    max_tokens: 3000,
    tools: [{
      type: "web_search_20250305",
      name: "web_search",
      max_uses: 6,
      user_location: { type: "approximate", city: "Lisboa", country: "PT", timezone: "Europe/Lisbon" },
    }],
    messages: [{
      role: "user",
      content: "Procura o preço de venda atual deste vinho em lojas online PORTUGUESAS (garrafeiras, supermercados, " +
        "lojas de vinho com envio em Portugal): " + desc +
        (v.regiao ? " (região: " + v.regiao + ")" : "") +
        ".\nRegras:\n- Só ofertas da MESMA colheita e do MESMO formato. Se a loja não indicar a colheita, põe ano null.\n" +
        "- Preço por garrafa em euros, com IVA, sem portes. Ignora leilões, packs e preços de outros países.\n" +
        "- 'url' tem de ser o link da página do produto que encontraste na pesquisa. Não inventes lojas, links nem preços.\n" +
        "- No máximo uma oferta por loja.\n" +
        'Responde SÓ com este JSON: {"ofertas":[{"loja":"","url":"","preco":0,"moeda":"EUR","ano":null,"formato":"75cl"}],"notas":""}',
    }],
  });

  const vistos: string[] = [];
  for (const b of c) {
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content) if (r.url) vistos.push(r.url);
    }
    if (b.type === "text" && Array.isArray(b.citations)) {
      for (const ci of b.citations) if (ci.url) vistos.push(ci.url);
    }
  }
  let bruto: { ofertas?: Oferta[]; notas?: string } = {};
  try {
    bruto = extrairJSON(texto(c));
  } catch {
    bruto = { ofertas: [], notas: "O modelo não devolveu uma lista de preços legível." };
  }
  const res = resumir(bruto.ofertas || [], vistos, { ano: v.ano as any, formato: v.formato as any });
  return { ...res, notas: bruto.notas || "", pesquisado_em: new Date().toISOString(), procurado: desc };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { erro: "Só POST" }, 405);
  try {
    if (!(await utilizador(req))) return json(req, { erro: "Sessão inválida. Entra na app outra vez." }, 401);
    const b = await req.json();
    if (b.acao === "identificar") {
      const img = String(b.imagem || "");
      const mt = String(b.tipo || "image/jpeg");
      if (!img || img.length > MAX_IMG) return json(req, { erro: "Imagem em falta ou demasiado grande." }, 400);
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mt)) return json(req, { erro: "Formato de imagem não suportado." }, 400);
      return json(req, await identificar(img, mt));
    }
    if (b.acao === "precos") {
      const v = b.vinho || {};
      if (!v.produtor && !v.nome) return json(req, { erro: "Preciso pelo menos do produtor ou do nome do vinho." }, 400);
      return json(req, await precos(v));
    }
    return json(req, { erro: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error(e);
    return json(req, { erro: String((e as Error).message || e) }, 500);
  }
});
