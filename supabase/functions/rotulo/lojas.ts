// Ler o preço publicado numa página de produto de uma loja online, sem scrapers por loja.
// Usa os dados estruturados que as lojas publicam para o Google (JSON-LD schema.org Product/Offer),
// e, em alternativa, as meta tags product:price e a microdata itemprop="price".
// Lógica pura (sem rede): testável fora do Deno.

export type LeituraPagina = {
  preco: number | null;
  moeda: string | null;
  nome: string | null;     // nome do produto (JSON-LD/og:title/<title>)
  fonte: string | null;    // "json-ld" | "meta" | "microdata"
  disponivel: boolean | null;
  produto: boolean;        // a página é de um produto (e não blog, listagem ou marca)
};

// Sinais de falta de stock no HTML, para lojas que não o dizem nos dados estruturados.
// Só padrões do bloco do produto: "stock unavailable" (Magento), "stock out-of-stock" (WooCommerce),
// a 1.ª itemprop="availability" (microdata) e a meta product:availability.
// (Não se usa o texto "esgotado" solto: aparece nos produtos relacionados.)
export function esgotadoNoHTML(html: string): boolean | null {
  if (/class=["'][^"']*\bstock\b[^"']*\b(unavailable|out-of-stock|outofstock|sold-out)\b/i.test(html)) return true;
  const av = html.match(/<(?:link|meta)[^>]*itemprop=["']availability["'][^>]*>/i);
  if (av) {
    const v = (av[0].match(/(?:href|content)=["']([^"']+)["']/i) || [])[1] || "";
    if (/outofstock|soldout|discontinued/i.test(v)) return true;
    if (/instock|limitedavailability|onlineonly|preorder/i.test(v)) return false;
  }
  const pa = meta(html, "product:availability") || meta(html, "og:availability");
  if (pa) return /out.?of.?stock|\boos\b|sold.?out|indispon|esgotad/i.test(pa) ? true : /in.?stock|instock|dispon/i.test(pa) ? false : null;
  if (/class=["'][^"']*\bstock\b[^"']*\b(available|in-stock|instock)\b/i.test(html)) return false;
  return null;
}

const decodeEnt = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&nbsp;/g, " ");

export const numero = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[^\d,.\-]/g, "");
  if (!s) return null;
  const norm = /,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const n = parseFloat(norm);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const tipos = (o: any): string[] => {
  const t = o?.["@type"];
  return (Array.isArray(t) ? t : [t]).filter(Boolean).map((x: string) => String(x).toLowerCase().replace(/^.*[/#]/, ""));
};

// Percorre qualquer estrutura JSON-LD (arrays, @graph, aninhados) e devolve os objetos Product.
function produtos(no: any, out: any[] = [], prof = 0): any[] {
  if (!no || typeof no !== "object" || prof > 8) return out;
  if (Array.isArray(no)) { for (const x of no) produtos(x, out, prof + 1); return out; }
  const t = tipos(no);
  if (t.includes("product") || t.includes("productgroup") || t.includes("individualproduct")) out.push(no);
  for (const k of Object.keys(no)) if (k !== "offers" && typeof no[k] === "object") produtos(no[k], out, prof + 1);
  return out;
}

function ofertas(p: any): { preco: number | null; moeda: string | null; disponivel: boolean | null }[] {
  const r: { preco: number | null; moeda: string | null; disponivel: boolean | null }[] = [];
  const visita = (o: any) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach(visita); return; }
    const spec = Array.isArray(o.priceSpecification) ? o.priceSpecification[0] : o.priceSpecification;
    const preco = numero(o.price ?? o.lowPrice ?? spec?.price);
    const moeda = (o.priceCurrency ?? spec?.priceCurrency ?? null) as string | null;
    const av = String(o.availability || "").toLowerCase();
    const disponivel = av ? !/outofstock|soldout|discontinued/.test(av) : null;
    if (preco != null) r.push({ preco, moeda: moeda ? String(moeda).toUpperCase() : null, disponivel });
    if (o.offers) visita(o.offers);
  };
  visita(p.offers);
  if (!r.length && Array.isArray(p.hasVariant)) for (const v of p.hasVariant) visita(v.offers);
  return r;
}

function meta(html: string, nome: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${nome}["'][^>]*>`, "i");
  const m = html.match(re);
  if (!m) return null;
  const c = m[0].match(/content=["']([^"']*)["']/i);
  return c ? decodeEnt(c[1]).trim() : null;
}

export function lerPagina(html: string): LeituraPagina {
  const vazio: LeituraPagina = { preco: null, moeda: null, nome: null, fonte: null, disponivel: null, produto: false };
  if (!html) return vazio;
  const titulo = (() => {
    const og = meta(html, "og:title");
    if (og) return og;
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return t ? decodeEnt(t[1]).replace(/\s+/g, " ").trim() : null;
  })();

  // 1) JSON-LD
  const blocos = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const b of blocos) {
    let j: any;
    try { j = JSON.parse(b[1].trim()); } catch {
      try { j = JSON.parse(b[1].trim().replace(/[\u0000-\u001f]+/g, " ")); } catch { continue; }
    }
    for (const p of produtos(j)) {
      const of = ofertas(p);
      if (!of.length) continue;
      // Várias ofertas: prefere EUR e disponível, depois a mais barata.
      of.sort((a, b) => Number(b.moeda === "EUR") - Number(a.moeda === "EUR") || Number(b.disponivel !== false) - Number(a.disponivel !== false) || (a.preco! - b.preco!));
      const o = of[0];
      return { preco: o.preco, moeda: o.moeda || null, nome: p.name ? decodeEnt(String(p.name)) : titulo, fonte: "json-ld", disponivel: o.disponivel !== null ? o.disponivel : (esgotadoNoHTML(html) === true ? false : null), produto: true };
    }
  }

  const ogProduto = /^product/i.test(meta(html, "og:type") || "");
  const esgotado = esgotadoNoHTML(html);
  const disp = esgotado === null ? null : !esgotado;

  // 2) Meta tags (Open Graph / Facebook product)
  const pm = numero(meta(html, "product:price:amount") || meta(html, "og:price:amount") || "");
  if (pm != null) {
    const moeda = meta(html, "product:price:currency") || meta(html, "og:price:currency");
    return { preco: pm, moeda: moeda ? moeda.toUpperCase() : null, nome: titulo, fonte: "meta", disponivel: disp, produto: true };
  }

  // 3) Microdata itemprop="price" — só numa página de produto (numa listagem há um preço por artigo).
  const nPrecos = (html.match(/itemprop=["']price["']/gi) || []).length;
  const itemProduto = /itemtype=["'][^"']*schema\.org\/Product["']/i.test(html);
  if (nPrecos === 1 || (nPrecos > 0 && ogProduto)) {
    const mi = html.match(/itemprop=["']price["'][^>]*content=["']([^"']+)["']|content=["']([^"']+)["'][^>]*itemprop=["']price["']/i);
    const pmi = mi ? numero(mi[1] || mi[2]) : null;
    if (pmi != null) {
      const mc = html.match(/itemprop=["']priceCurrency["'][^>]*content=["']([A-Za-z]{3})["']|content=["']([A-Za-z]{3})["'][^>]*itemprop=["']priceCurrency["']/i);
      return { preco: pmi, moeda: mc && (mc[1] || mc[2]) ? (mc[1] || mc[2]).toUpperCase() : null, nome: titulo, fonte: "microdata", disponivel: disp, produto: true };
    }
  }
  return { ...vazio, nome: titulo, produto: ogProduto || (itemProduto && nPrecos <= 1), disponivel: disp };
}

// Moeda quando a página não a declara: pelo domínio e pelos símbolos no texto. null = não se sabe.
export function moedaProvavel(html: string, host: string): string | null {
  const h = String(host || "").toLowerCase();
  if (/\.br$/.test(h)) return "BRL";
  if (/\.uk$/.test(h)) return "GBP";
  if (/\.ch$/.test(h)) return "CHF";
  const euro = /€|&euro;|&#8364;|\bEUR\b/.test(html);
  const outra = /R\$|US\$|£|&pound;|\bBRL\b|\bUSD\b|\bGBP\b/.test(html);
  if (euro && !outra) return "EUR";
  if (!euro && /R\$|\bBRL\b/.test(html)) return "BRL";
  if (!euro && /£|&pound;|\bGBP\b/.test(html)) return "GBP";
  if (!euro && /US\$|\bUSD\b/.test(html)) return "USD";
  // Lojas .pt sem nenhuma outra moeda à vista vendem em euros.
  return euro || /\.pt$/.test(h) ? "EUR" : null;
}

/* ---------- O produto da página é o nosso vinho? ---------- */

const semAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "o", "a", "the", "vinho", "wine", "tinto", "branco", "rose",
  "red", "white", "doc", "doc.", "igp", "vr", "regional", "quinta", "herdade", "casa", "75cl", "cl", "garrafa"]);
const fichas = (s: string) => semAcentos(s).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !PALAVRAS_VAZIAS.has(w) && !/^(19|20)\d\d$/.test(w));

export const anosNoTexto = (s: string): number[] => [...new Set((s.match(/\b(19[5-9]\d|20[0-4]\d)\b/g) || []).map(Number))];

// "1,5 L", "150cl", "Magnum", "37,5 cl", "0.375l", "3L" → cl. Nada → null.
export function formatoNoTexto(s: string): number | null {
  const t = semAcentos(s);
  if (/\bmagnum\b/.test(t)) return 150;
  if (/\bjeroboam\b|\bdouble magnum\b/.test(t)) return 300;
  if (/\bmeia garrafa\b|\bhalf bottle\b/.test(t)) return 37.5;
  const m = t.match(/\b(\d+(?:[.,]\d+)?)\s*(cl|ml|l|lt|litros?)\b/);
  if (!m) return null;
  const v = parseFloat(m[1].replace(",", "."));
  const u = m[2];
  const cl = u === "ml" ? v / 10 : u.startsWith("l") ? v * 100 : v;
  return Math.round(cl * 10) / 10;
}

// Nome comercial do produtor, sem a firma legal: "Tapada do Chaves — Sociedade Agrícola …, Lda." → "Tapada do Chaves".
const FIRMA = /\b(sociedade|soc\.?|agr[ií]cola|comercial|unipessoal|limitada|lda\.?|l\.?da|s\.?\s?a\.?|sgps|c\.?r\.?l\.?|vinhos e derivados)(?=\s|,|\.|$)/gi;
export function limparProdutor(p: string): string {
  let s = String(p || "").trim();
  if (!s) return s;
  // Corta no primeiro separador forte (— – - , |) se a parte seguinte tiver ar de firma.
  const m = s.match(/^(.+?)\s*(?:\s[—–-]\s|,|\|)\s*(.+)$/);
  if (m && (m[2].match(FIRMA) || []).length) s = m[1];
  const limpo = s.replace(FIRMA, " ").replace(/\s+/g, " ").replace(/[\s,.—–-]+$/, "").trim();
  return limpo || s.trim();
}

const GENERICAS = new Set(["reserva", "grande", "vinhas", "velhas", "escolha", "colheita", "selecionada", "seleccionada", "selecao",
  "superior", "especial", "private", "selection", "premium", "garrafeira", "limited", "edition", "edicao", "old", "vines", "classico",
  "touriga", "nacional", "franca", "syrah", "alicante", "bouschet", "aragonez", "tinta", "roriz", "baga", "alvarinho", "encruzado",
  "arinto", "antao", "vaz", "loureiro", "field", "blend", "single", "vineyard", "vinha", "lote", "estagiado", "barrica", "talha"]);

// Palavras que as lojas juntam ao nome do produto e que não o distinguem (regiões, cor, formato).
const IGNORAR_PAGINA = new Set(["douro", "alentejo", "dao", "bairrada", "verde", "verdes", "lisboa", "tejo", "setubal", "peninsula",
  "minho", "moncao", "melgaco", "algarve", "beira", "interior", "tras", "montes", "acores", "madeira", "portugal", "rosado",
  "ml", "lt", "magnum", "reserve", "estate", "cx", "caixa", "un", "unid", "garrafas", "tinta", "red", "blanc"]);

/**
 * Compara o nome do produto na página com o vinho procurado.
 * Devolve null se corresponde, ou o motivo da exclusão.
 */
export function confere(nomePagina: string, alvo: { produtor?: string; nome?: string; ano?: number | null; cl?: number }): string | null {
  const np = nomePagina || "";
  const tem = new Set(fichas(np));
  const prod = [...new Set(fichas(limparProdutor(alvo.produtor || "")))];
  const nome = [...new Set(fichas(alvo.nome || ""))].filter((w) => !prod.includes(w));
  const ha = (l: string[]) => l.filter((w) => tem.has(w)).length;
  const bate = (() => {
    // O nome do vinho conta mais: ≥ 60% das palavras do nome e pelo menos uma do produtor.
    // Sem nome, ≥ 60% das palavras do produtor.
    if (nome.length) {
      if (ha(nome) < Math.max(1, Math.ceil(nome.length * 0.6))) return false;
      // Muitas lojas omitem o produtor no nome do produto ("Cem Reis 2017"): aceita-se se o nome tiver
      // palavras próprias e estiverem todas lá. Nomes genéricos ("Vinhas Velhas", "Reserva") exigem o produtor.
      const proprias = nome.filter((w) => !GENERICAS.has(w));
      if (prod.length && !ha(prod) && !(proprias.length && ha(proprias) === proprias.length)) return false;
    } else if (prod.length && ha(prod) < Math.max(1, Math.ceil(prod.length * 0.6))) return false;
    return true;
  })();
  // Também serve se todas as palavras do produto na página forem nossas e houver pelo menos uma própria:
  // "Legado Tinto 2015" para Sogrape · Legado Ferreirinha (a loja omite a casa e o grupo).
  const pagina = [...tem].filter((w) => !IGNORAR_PAGINA.has(w) && !/^\d+(cl|ml|l|lt)?$/.test(w));
  const nossas = new Set([...prod, ...nome]);
  const subconjunto = pagina.length > 0 && pagina.every((w) => nossas.has(w)) && pagina.some((w) => !GENERICAS.has(w));
  if (!bate && !subconjunto) return "outro produto na página";
  const anos = anosNoTexto(np);
  if (alvo.ano && anos.length && !anos.includes(alvo.ano)) return "colheita " + anos.join("/");
  const f = formatoNoTexto(np);
  if (f && alvo.cl && Math.abs(f - alvo.cl) > 1) return "formato " + f + "cl";
  return null;
}

/* ---------- Resultados de pesquisa: só lojas ---------- */

// Sites que aparecem nas pesquisas de vinhos mas não vendem (ou não têm preço comparável).
const NAO_LOJAS = [
  "vivino.com", "wine-searcher.com", "cellartracker.com", "wikipedia.org", "facebook.com", "instagram.com",
  "youtube.com", "tiktok.com", "x.com", "twitter.com", "pinterest.", "linkedin.com", "reddit.com",
  "tripadvisor.", "decanter.com", "winespectator.com", "jancisrobinson.com", "robertparker.com",
  "vinhosdoporto.", "revistadevinhos.pt", "essenciadovinho.", "google.", "ebay.", "olx.pt",
  "idealo.", "kuantokusta.pt", "wikidata.org",
  // Comparadores de preços: mostram o preço de outra loja (e muitas vezes de outra colheita).
  "radar.wine",
];
export const eLoja = (url: string): boolean => {
  let h = "";
  try { h = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return !NAO_LOJAS.some((d) => h === d || h.endsWith("." + d) || (d.endsWith(".") && (h.includes("." + d) || h.startsWith(d))));
};
