// Garrafeira — alertas.js: Alertas e lista de vinhos para comprar.
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
/* ---------- Alertas ---------- */
// O que pede atenção: sem preço atual (pôr à mão), janela a fechar ou passada, variações fortes de preço, preços à mão antigos.
function alertas(){
  const a=ativos(),out=[],dias=t=>t?Math.floor((Date.now()-Date.parse(t))/864e5):null;
  for(const v of a){
    if(atual(v)==null)out.push({g:'preco',v,t:(v.pem?'A pesquisa não encontrou preço':'Ainda sem preço')+' — põe o valor atual à mão'});
    const j=janela(v)[0],ate=+v.ate;
    if(j==='past')out.push({g:'janela',v,t:'Passou da janela (até '+ate+'): beber já'});
    else if(ate&&ate===Y)out.push({g:'janela',v,t:'Último ano da janela ('+ate+')'});
    const h=(HIST[v.id]||[]).filter(x=>x.med>0);
    if(h.length>=2){const pc=(h[h.length-1].med/h[h.length-2].med-1)*100;if(Math.abs(pc)>=20)out.push({g:'variacao',v,t:'Preço '+(pc>0?'subiu':'desceu')+' '+Math.abs(pc).toFixed(0)+'% na última pesquisa ('+eur(h[h.length-2].med)+' → '+eur(h[h.length-1].med)+')',bom:pc>0})}
    if(atualManual(v)&&dias(v.pmanem)>180)out.push({g:'antigo',v,t:'Preço à mão de há '+Math.round(dias(v.pmanem)/30)+' meses — confirma'});
  }
  return out;
}
const nAlertas=()=>alertas().length+(U.quota&&U.quota.restam!=null&&U.quota.restam<30?1:0);
const GRUPOS_AL={preco:'Sem preço atual',janela:'Beber',variacao:'Preço mudou muito',antigo:'Preços à mão antigos'};
/* ---------- Lista de vinhos para comprar ---------- */
let COMPRAS=[];
async function carregarCompras(){try{const {data,error}=await sb.from('compras').select('*').order('created_at');if(!error){COMPRAS=data||[];render()}}catch(e){}}
async function addCompra(){
  const t=document.getElementById('cmp-txt'),p=document.getElementById('cmp-preco'),texto=(t&&t.value||'').trim();if(!texto)return;
  const m=texto.match(/\b(19|20)\d{2}\b/),alvo=p&&p.value?parseFloat(String(p.value).replace(',','.'))||null:null;
  const row={texto,ano:m?+m[0]:null,preco_alvo:alvo};
  const {data,error}=await sb.from('compras').insert(row).select().single();
  if(error){U.aviso='Não consegui guardar na lista: '+error.message;return render()}
  COMPRAS.push(data||{...row,id:uid()});render();const n=document.getElementById('cmp-txt');if(n)n.focus();
}
async function delCompra(id){COMPRAS=COMPRAS.filter(c=>c.id!==id);render();try{await sb.from('compras').delete().eq('id',id)}catch(e){}}
