// Garrafeira — servicos.js: Inventário (fotos), janela sugerida por IA, outras colheitas, valorização, três preços, vender e recomprar, pesquisas em lote.
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
/* ---------- Inventário para o seguro (vista de impressão → PDF) ---------- */
U.invf={tipo:'',jan:'',sp:false};
const NOMEJAN={now:'Beber agora',past:'Passou da janela',keep:'A guardar'};
async function abrirInventario(){
  U.inv={fotos:{},pronto:false};render();
  const paths=ativos().map(v=>v.rotulo).filter(Boolean);
  if(paths.length){try{const {data}=await sb.storage.from('rotulos').createSignedUrls(paths,3600);for(const x of data||[])if(x.signedUrl)U.inv.fotos[x.path]=x.signedUrl}catch(e){}}
  U.inv.pronto=true;render();
}
const nomeTipo=t=>(TIPOS.find(x=>x[0]===t)||[])[1]||'';
/* ---------- Janela de consumo sugerida (IA, sem pesquisa) ---------- */
const semJanela=()=>ativos().filter(v=>!v.de&&!v.ate&&(v.produtor||v.nome));
async function pedirJanela(v){
  const r=await chamar({acao:'janela',vinho:{produtor:v.produtor,nome:v.nome,ano:v.ano,tipo:v.tipo,regiao:v.regiao,castas:v.castas,formato:v.formato}});
  return {de:r.de,ate:r.ate,jauto:(r.base?r.base.replace(/\.?$/,'.'):'')+' (confiança '+r.confianca+', '+(MN[r.motor]||r.motor)+')'};
}
async function sugerirJanela(d){
  U.jan_busy=true;render();
  try{const j=await pedirJanela(d);if(U.draft===d){Object.assign(d,j)}}
  catch(e){if(U.draft===d)U.ia={msg:'Não consegui estimar a janela: '+String(e.message).slice(0,140)}}
  U.jan_busy=false;render();
}
// Todos os vinhos em stock sem janela, um de cada vez; cada um fica gravado com a marca "estimada".
async function sugerirJanelas(){
  const l=semJanela();if(!l.length)return;
  U.jlote={feitos:0,total:l.length,falhas:0};render();
  for(const v of l){
    if(!U.jlote)break;
    try{const j=await pedirJanela(v);const n=Object.assign(JSON.parse(JSON.stringify(v)),j);const i=S.vinhos.findIndex(x=>x.id===v.id);if(i>=0){S.vinhos[i]=n;save();cloud(()=>pushWine(n,[]))}}
    catch(e){U.jlote.falhas++}
    U.jlote.feitos++;render();
  }
  const r=U.jlote;U.jlote=null;U.aviso=r?'Janela sugerida para '+(r.feitos-r.falhas)+' de '+r.total+' vinhos'+(r.falhas?' ('+r.falhas+' falharam)':'')+'. Ficam marcadas como estimadas na ficha.':'';render();
}
/* ---------- Outras colheitas do mesmo vinho e "vender e recomprar" ---------- */
const clF=f=>{const m=String(f||'').replace(',','.').match(/([\d.]+)\s*cl/i);return m?+m[1]:null};
// Preços de outras colheitas: da pesquisa própria (sem colheita) e das lojas que a pesquisa normal pôs de lado por serem de outra colheita.
function outrasColheitas(v){
  const clA=clF(v.formato)||75,m={};
  const add=o=>{const a=+o.ano,p=+o.preco;if(!a||a===+v.ano||!(p>0)||(o.moeda&&o.moeda!=='EUR'))return;const c=clF(o.formato);if(c&&c!==clA)return;const h=o.loja||o.url||'?';(m[a]=m[a]||{})[h]=Math.min(m[a][h]??Infinity,p)};
  (v.cfontes||[]).filter(o=>o.incluido!==false).forEach(add);
  (v.pfontes||[]).filter(o=>!o.incluido&&/^colheita \d{4}$/.test(o.motivo||'')).forEach(add);
  return Object.entries(m).map(([a,l])=>{const ps=Object.values(l).sort((x,y)=>x-y),k=ps.length>>1;return {ano:+a,med:ps.length%2?ps[k]:(ps[k-1]+ps[k])/2,min:ps[0],max:ps[ps.length-1],n:ps.length}}).sort((x,y)=>y.ano-x.ano);
}
// Valorização desde o lançamento: preço de mercado de hoje vs. preço de saída (taxa anual contada desde a colheita + 2 anos, a idade típica de saída).
// Base: o que pagaste; sem preço pago, o de lançamento.
function valoriza(v){
  const h=atual(v)||0,p=+v.preco,l=+v.plan,b=p>0?p:l;if(!(h>0)||!(b>0))return null;
  const anos=Math.max(1,Y-((+v.ano||Y)+2)),tot=h/b-1;
  return {tot,ano:Math.pow(h/b,1/anos)-1,anos,base:b,pago:p>0,h,l:l>0?l:null};
}
const pc=x=>(x>0?'+':'')+(x*100).toFixed(0).replace('-','−')+'%';
function vValoriza(d){const z=valoriza(d);if(!z)return '';
  return '<p class="note full"><b>Valorização:</b> '+(z.pago?'pagaste ':'lançamento ')+eur2(z.base)+' → hoje '+eur2(z.h)+' = <span class="'+(z.tot>0?'bom':'mau')+'">'+pc(z.tot)+'</span> (≈ '+pc(z.ano)+'/ano em ~'+z.anos+' anos)'+
    (z.pago&&z.l&&z.l!==z.base?' · desde o lançamento ('+eur2(z.l)+'): '+pc(z.h/z.l-1):'')+(z.pago?'':' · sem preço pago, conta o de lançamento')+'</p>'}
// Os três preços lado a lado: pago e lançamento editáveis, atual = média de mercado.
function vTrio(d){
  const n=(k,l)=>'<label>'+l+'<input data-d="'+k+'" type="number" inputmode="decimal" value="'+esc(d[k])+'"></label>';
  const vAt=+d.pman>0?d.pman:(temMercado(d)?d.pmed:'');
  return '<div class="full trio">'+n('preco','Pago (€)')+n('plan','Lançamento (€)')+
    '<label>Atual (€)<input data-d="pman" type="number" inputmode="decimal" value="'+esc(vAt)+'"></label></div>'+
    '<p class="note full" style="margin:-4px 0 6px">'+(+d.pman>0
      ?'Valor posto por ti'+(d.pmanem?' em '+dataPT(d.pmanem):'')+'.'+(temMercado(d)?' A pesquisa deu '+eur2(d.pmed)+'. <button type="button" class="ghost" data-act="usarmercado" style="min-height:30px;padding:2px 10px">Usar o da pesquisa</button>':'')
      :temMercado(d)?'Média da pesquisa'+(d.pem?' de '+dataPT(d.pem):'')+'. Se não estiver certo, muda o valor.'
      :(d.pem?'A pesquisa não encontrou preço desta colheita: põe o valor atual à mão (ex.: Wine-Searcher ou uma garrafeira).':'Sem preço de mercado: pesquisa ou põe o valor à mão.'))+'</p>'+
    (+d.plan>0&&!(+d.preco>0)?'<p class="full" style="margin:-4px 0 6px"><button type="button" class="ghost" data-act="pagolanc" style="min-height:34px;padding:4px 12px">Paguei o preço de lançamento ('+eur2(d.plan)+')</button></p>':'')}
// Parte do preço das lojas que um particular recebe ao vender (leilão, garrafeira, venda direta). À escolha; 60% por defeito.
const pctVenda=()=>{try{return +localStorage.getItem('garrafeira-venda')||60}catch(e){return 60}};
function troca(v){
  if(!+v.ano||atual(v)==null)return null;
  const nova=outrasColheitas(v).find(c=>c.ano>+v.ano);if(!nova)return null;
  const venda=atual(v)*pctVenda()/100,ganho=venda-nova.med;
  return {nova,venda,ganho,total:ganho*(+v.qtd||0)};
}
const wsURL=v=>'https://www.wine-searcher.com/find/'+encodeURIComponent([v.produtor,v.nome].filter(Boolean).join(' ').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,' ').trim()).replace(/(%20)+/g,'+')+(+v.ano?'/'+v.ano:'')+'/portugal';
/* ---------- Pesquisas em lote: preços desatualizados e outras colheitas (até LOTE de cada vez, para poupar a quota) ---------- */
const LOTE=10,velho=t=>!t||Date.now()-Date.parse(t)>30*864e5,TENTADOS=new Set();
const paraPrecos=()=>ativos().filter(v=>(v.produtor||v.nome)&&velho(v.pem)&&!TENTADOS.has('p'+v.id)).sort((x,y)=>(Date.parse(x.pem)||0)-(Date.parse(y.pem)||0));
const paraColheitas=()=>ativos().filter(v=>(v.produtor||v.nome)&&+v.ano&&velho(v.cem)&&!TENTADOS.has('c'+v.id)).sort((x,y)=>(Date.parse(x.cem)||0)-(Date.parse(y.cem)||0));
async function lote(tipo){
  const l=(tipo==='precos'?paraPrecos():paraColheitas()).slice(0,Math.min(LOTE,restam()));if(!l.length||U.lote){if(!restam()){U.aviso='Não restam pesquisas Google este mês.';render()}return}
  const antes=valorMercado(ativos()).total;
  U.lote={tipo,feitos:0,total:l.length,falhas:0,com:0,erro:''};render();
  for(const v of l){
    if(!U.lote)break;
    TENTADOS.add(tipo[0]+v.id);
    try{
      const vin={produtor:v.produtor,nome:v.nome,ano:v.ano||null,formato:v.formato,regiao:v.regiao,tipo:v.tipo,lojas_fora:v.lfora||[]};
      const reg=S.vinhos.find(x=>x.id===v.id);if(!reg||(U.draft&&U.draft.id===v.id))throw new Error('ficha aberta');
      const n=JSON.parse(JSON.stringify(reg));
      if(U.quota&&U.quota.restam>0)U.quota.restam--;
      if(tipo==='precos'){const r=await chamar({acao:'precos',motor:'google',vinho:vin});if(r.n){aplicarPrecos(n,r);U.lote&&U.lote.com++;commit(n)}}
      else{const r=await chamar({acao:'colheitas',vinho:vin});n.cfontes=r.ofertas||[];n.cem=r.pesquisado_em;if(outrasColheitas(n).some(c=>c.ano>+n.ano))U.lote&&U.lote.com++;commit(n)}
    }catch(e){if(U.lote){U.lote.falhas++;U.lote.erro=String(e.message||e).slice(0,140)}}
    if(U.lote)U.lote.feitos++;render();
  }
  const r=U.lote;U.lote=null;if(!r)return render();
  const depois=valorMercado(ativos()).total,sem=r.feitos-r.falhas-r.com;
  carregarQuota();
  U.aviso=tipo==='precos'
    ?'Preços: '+r.com+' de '+r.total+' vinhos atualizados'+(sem?', '+sem+' sem preços comparáveis (ficam os antigos)':'')+(r.falhas?', '+r.falhas+' falharam ('+r.erro+')':'')+'. Valor da garrafeira: '+eur(antes)+' → '+eur(depois)+'.'
    :'Colheitas: '+r.com+' de '+r.total+' vinhos com uma colheita mais recente à venda'+(r.falhas?'; '+r.falhas+' falharam ('+r.erro+')':'')+'.';
  render();
}
