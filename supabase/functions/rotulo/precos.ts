// Lógica pura (sem rede): filtrar ofertas e calcular mínimo, máximo e média.
// Testável fora do Deno.

export type Oferta = {
  loja: string;
  url: string;
  preco: number | string | null;
  moeda?: string;
  ano?: number | string | null;
  formato?: string | null;
  incluido?: boolean;
  motivo?: string;
  motor?: string;    // claude | gemini | grok | google | ambos
  verificado?: boolean; // preço lido na própria página da loja
  dominio?: string;  // domínio confirmado (quando o url é um redirect da pesquisa)
  esgotado?: boolean; // a loja mostra o vinho como esgotado (o preço conta na mesma)
};

export type Resumo = {
  min: number | null;
  max: number | null;
  medio: number | null;
  n: number;
  ofertas: Oferta[];
};

// Aceita URLs completos ou só domínios ("continente.pt").
export const host = (u: string): string => {
  const s = String(u || "").trim();
  if (!s) return "";
  try {
    return new URL(/^[a-z]+:\/\//i.test(s) ? s : "https://" + s).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[^\d,.\-]/g, "");
  // "1.234,56" → 1234.56 ; "12,90" → 12.90 ; "12.90" → 12.90
  const norm = /,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const n = parseFloat(norm);
  return Number.isFinite(n) ? n : null;
};

// "75cl", "0,75 L", "750ml", "75 cl" → 75 (em cl). Desconhecido → null.
export const cl = (f: unknown): number | null => {
  if (f == null || f === "") return null;
  const s = String(f).toLowerCase().replace(",", ".").replace(/\s+/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)(ml|cl|l|lt|litro|litros)?$/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  const u = m[2] || (v >= 100 ? "ml" : v < 10 ? "l" : "cl");
  return Math.round(u === "ml" ? v / 10 : u.startsWith("l") ? v * 100 : v);
};

const r2 = (n: number) => Math.round(n * 100) / 100;

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * @param ofertas     o que o modelo devolveu
 * @param urlsVistos  URLs que apareceram de facto nos resultados da pesquisa
 * @param alvo        colheita e formato da garrafa que temos
 */
export function resumir(
  ofertas: Oferta[],
  urlsVistos: string[],
  alvo: { ano?: number | string | null; formato?: string | null },
): Resumo {
  const vistos = new Set(urlsVistos.map(host).filter(Boolean));
  const anoAlvo = alvo.ano ? parseInt(String(alvo.ano)) : null;
  const clAlvo = cl(alvo.formato || "75cl") ?? 75;
  const porLoja = new Set<string>();

  const out: Oferta[] = (Array.isArray(ofertas) ? ofertas : []).map((o) => {
    const p = num(o.preco);
    const h = host(o.dominio || o.url || "");
    const moeda = (o.moeda || "EUR").toUpperCase();
    const anoO = o.ano ? parseInt(String(o.ano)) : null;
    const clO = cl(o.formato);
    const base: Oferta = { loja: String(o.loja || h || "?"), url: String(o.url || ""), preco: p, moeda, ano: anoO, formato: o.formato ?? null, ...(o.motor ? { motor: o.motor } : {}), ...(o.dominio ? { dominio: o.dominio } : {}), ...(o.verificado ? { verificado: true } : {}), ...(o.esgotado ? { esgotado: true } : {}) };
    const fora = (motivo: string): Oferta => ({ ...base, incluido: false, motivo });
    // Exclusão já decidida a montante (ex.: página não é deste vinho, página bloqueou).
    if (o.incluido === false && o.motivo) return fora(o.motivo);
    if (!h) return fora("sem link");
    if (!vistos.has(h)) return fora("link não confirmado pela pesquisa");
    if (p == null || p <= 0) return fora("sem preço");
    if (moeda !== "EUR") return fora("moeda " + moeda);
    if (anoAlvo && anoO && anoO !== anoAlvo) return fora("colheita " + anoO);
    if (clO && clO !== clAlvo) return fora("formato " + o.formato);
    if (porLoja.has(h)) return fora("loja repetida");
    porLoja.add(h);
    return { ...base, incluido: true };
  });

  // Valores aberrantes: com 4+ preços, fora de [mediana/2.5, mediana*2.5] sai.
  const dentro = out.filter((o) => o.incluido);
  if (dentro.length >= 4) {
    const med = mediana(dentro.map((o) => o.preco as number));
    for (const o of dentro) {
      const p = o.preco as number;
      if (p > med * 2.5 || p < med / 2.5) {
        o.incluido = false;
        o.motivo = "valor aberrante (mediana " + r2(med) + " €)";
      }
    }
  }

  const ps = out.filter((o) => o.incluido).map((o) => o.preco as number);
  out.sort((a, b) => Number(!!b.incluido) - Number(!!a.incluido) || ((a.preco as number) ?? 1e9) - ((b.preco as number) ?? 1e9));
  return {
    min: ps.length ? r2(Math.min(...ps)) : null,
    max: ps.length ? r2(Math.max(...ps)) : null,
    medio: ps.length ? r2(ps.reduce((s, x) => s + x, 0) / ps.length) : null,
    n: ps.length,
    ofertas: out,
  };
}

/**
 * Junta as ofertas de vários motores (já com o campo motor) numa só lista.
 * A mesma loja encontrada por dois motores fica uma vez, com motor "ambos"; ganha o preço lido na página,
 * e entre preços do mesmo tipo o mais baixo.
 */
export function juntar(listas: Oferta[][]): Oferta[] {
  const porLoja = new Map<string, Oferta>();
  const semDominio: Oferta[] = [];
  for (const l of listas) {
    for (const o of l || []) {
      const h = host(o.dominio || o.url || "");
      if (!h) { semDominio.push(o); continue; }
      const ja = porLoja.get(h);
      if (!ja) { porLoja.set(h, { ...o }); continue; }
      if (ja.motor !== o.motor) ja.motor = "ambos";
      const pa = num(ja.preco), po = num(o.preco);
      // Um preço lido na página da loja ganha sempre a um preço dito por um modelo; entre iguais, o mais baixo.
      const melhor = po != null && (pa == null || (!!o.verificado !== !!ja.verificado ? !!o.verificado : po < pa));
      if (melhor) { ja.preco = o.preco; ja.url = o.url; ja.dominio = o.dominio; ja.verificado = o.verificado; ja.esgotado = o.esgotado; ja.ano = o.ano ?? ja.ano; ja.formato = o.formato ?? ja.formato; }
    }
  }
  return [...porLoja.values(), ...semDominio];
}

// Extrai o primeiro objeto JSON de um texto (o modelo às vezes junta prosa).
export function extrairJSON(txt: string): any {
  const a = txt.indexOf("{"), b = txt.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("resposta sem JSON");
  return JSON.parse(txt.slice(a, b + 1));
}

/**
 * Agrupa ofertas por colheita: só preços em euros, colheita conhecida, formato compatível, uma por loja e colheita.
 * Serve para comparar a colheita que temos com as que estão à venda.
 */
export function porColheita(ofertas: Oferta[], formato: string | null): { ano: number; min: number; med: number; max: number; n: number }[] {
  const clAlvo = cl(formato || "75cl") ?? 75;
  const por = new Map<number, Map<string, number>>();
  for (const o of ofertas || []) {
    if (o.incluido === false) continue;
    const p = num(o.preco), a = o.ano ? parseInt(String(o.ano)) : NaN, c = cl(o.formato);
    if (p == null || p <= 0 || !Number.isFinite(a) || (o.moeda || "EUR").toUpperCase() !== "EUR" || (c && c !== clAlvo)) continue;
    const h = host(o.dominio || o.url || "") || o.loja;
    if (!por.has(a)) por.set(a, new Map());
    const m = por.get(a)!;
    if (!m.has(h) || p < m.get(h)!) m.set(h, p);
  }
  return [...por.entries()].map(([ano, m]) => {
    const ps = [...m.values()];
    return { ano, min: r2(Math.min(...ps)), med: r2(mediana(ps)), max: r2(Math.max(...ps)), n: ps.length };
  }).sort((a, b) => b.ano - a.ano);
}
