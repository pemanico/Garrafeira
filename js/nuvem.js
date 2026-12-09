// Garrafeira — nuvem.js: Supabase: sessão, linhas ↔ vinhos, carregar/gravar, login, utilitários (esc, eur), estado da interface (U), janela de consumo, preço atual.
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
/* ---------- Supabase ---------- */
const CFG=window.GARRAFEIRA_CONFIG||{};
const CLOUD=!!(CFG.url&&CFG.anonKey&&window.supabase&&window.supabase.createClient);
let sb=null,sess=null,cloudReady=false,authMsg='',authModo='entrar',authEmail='';
let migrado=false;try{migrado=!!localStorage.getItem('garrafeira-migrado')}catch(e){}
const LOCAL=CLOUD&&!migrado?S.vinhos.filter(v=>!v.ex):[];
/* Links de email expirados deixam "#error=…" no endereço. Se ficar lá, a Supabase volta a lê-lo em cada refresh
   e apaga a sessão guardada. Tira-se do endereço ANTES de criar o cliente e mostra-se uma mensagem. */
const limparURL=()=>{try{history.replaceState(null,'',location.pathname)}catch(e){}};
(function(){const h=new URLSearchParams(location.hash.slice(1)),q=new URLSearchParams(location.search);
  const e=h.get('error_description')||q.get('error_description')||h.get('error')||q.get('error');
  if(e){authMsg=/expired|invalid|not found/i.test(e)?'O link do email expirou ou já foi usado. Entra com a palavra-passe, ou pede um link novo em "Esqueci-me".':'Erro no link de acesso: '+e.replace(/\+/g,' ');limparURL()}})();
if(CLOUD){S={v:1,ts:0,vinhos:[]};sb=window.supabase.createClient(CFG.url,CFG.anonKey)}
const nul=v=>v===''||v==null?null:v;
const toRow=v=>({janela_auto:v.jauto||null,rotulo:v.rotulo||null,id:v.id,nome:v.nome,produtor:v.produtor,tipo:v.tipo,regiao:v.regiao,pais:v.pais,castas:v.castas,ano:nul(v.ano),formato:v.formato,qtd:+v.qtd||0,localizacao:v.local,preco:nul(v.preco),compra:nul(v.compra),loja:v.loja,beber_de:nul(v.de),beber_ate:nul(v.ate),nota:+v.nota||0,notas:v.notas,preco_min:nul(v.pmin),preco_max:nul(v.pmax),preco_medio:nul(v.pmed),precos_fontes:v.pfontes||[],precos_em:nul(v.pem),precos_motores:v.pmot||{},colheitas_fontes:v.cfontes||[],colheitas_em:nul(v.cem),preco_lanc:nul(v.plan),lanc_info:v.plinfo||null,lanc_fonte:v.plfonte||null,preco_manual:nul(v.pman),preco_manual_em:nul(v.pmanem),lojas_fora:v.lfora||[]});
const fromRow=r=>W({jauto:r.janela_auto||'',rotulo:r.rotulo||'',id:r.id,nome:r.nome||'',produtor:r.produtor||'',tipo:r.tipo,regiao:r.regiao||'',pais:r.pais||'',castas:r.castas||'',ano:r.ano??'',formato:r.formato||'75cl',qtd:r.qtd,local:r.localizacao||'',preco:r.preco==null?'':+r.preco,compra:r.compra||'',loja:r.loja||'',de:r.beber_de??'',ate:r.beber_ate??'',nota:r.nota||0,notas:r.notas||'',pmin:r.preco_min==null?'':+r.preco_min,pmax:r.preco_max==null?'':+r.preco_max,pmed:r.preco_medio==null?'':+r.preco_medio,pfontes:r.precos_fontes||[],pem:r.precos_em||'',pmot:r.precos_motores||{},cfontes:r.colheitas_fontes||[],cem:r.colheitas_em||'',plan:r.preco_lanc==null?'':+r.preco_lanc,plinfo:r.lanc_info||'',plfonte:r.lanc_fonte||'',pman:r.preco_manual==null?'':+r.preco_manual,pmanem:r.preco_manual_em||'',lfora:r.lojas_fora||[],log:(r.aberturas||[]).slice().sort((a,b)=>a.data.localeCompare(b.data)).map(a=>({id:a.id,t:'beber',d:a.data,q:1,txt:a.notas||''}))});
const q=async p=>{const {error}=await p;if(error)throw error};
async function cloud(fn){if(!CLOUD)return;saveMsg='A sincronizar…';render();try{await fn();saveMsg='Sincronizado'}catch(e){saveMsg='Erro ao sincronizar: '+(e.message||e)}render()}
async function cloudLoad(){const {data,error}=await sb.from('vinhos').select('*,aberturas(*)').order('created_at');if(error){saveMsg='Erro ao carregar: '+error.message}else{S.vinhos=data.map(fromRow);saveMsg='Sincronizado'}cloudReady=true;render();carregarHist();carregarQuota();carregarCompras()}
// Pesquisas Google (SerpApi) que restam este mês. Consultar a conta não gasta pesquisas.
async function carregarQuota(){try{const r=await chamar({acao:'quota'});U.quota=r.quota||null;render()}catch(e){}}
const restam=()=>U.quota&&U.quota.restam!=null?U.quota.restam:Infinity;
// Histórico de preços (uma linha por pesquisa com resultado; gravado pela base de dados).
const HIST={};
async function carregarHist(){const {data,error}=await sb.from('precos_hist').select('vinho_id,em,preco_min,preco_medio,preco_max,n,auto').order('em');if(error)return;for(const k in HIST)delete HIST[k];for(const h of data)(HIST[h.vinho_id]=HIST[h.vinho_id]||[]).push({em:h.em,med:+h.preco_medio,min:+h.preco_min,max:+h.preco_max,n:h.n,auto:h.auto});render()}
async function pushWine(v,novas){await q(sb.from('vinhos').upsert(toRow(v)));if(novas&&novas.length)await q(sb.from('aberturas').insert(novas.map(a=>({vinho_id:v.id,data:a.d,notas:a.txt||''}))))}
async function migrar(){
  let n=0;for(const v of LOCAL){const w=W(JSON.parse(JSON.stringify(v)));w.id=uid();await pushWine(w,w.log);n++}
  try{localStorage.setItem('garrafeira-migrado',String(Date.now()))}catch(e){}
  LOCAL.length=0;await cloudLoad();saveMsg=n+' vinhos enviados para a Supabase';
}
const box=h=>'<div class="wrap" style="padding-top:20px;padding-bottom:60px"><div class="authbox">'+h+(authMsg?'<p class="note" role="status">'+esc(authMsg)+'</p>':'')+'</div></div>';
const campo=(id,l,t,ac,extra)=>'<label>'+l+'<input type="'+t+'" id="'+id+'" required autocomplete="'+ac+'"'+(extra||'')+'></label>';
function vLogin(){
  if(authModo==='recuperar')return box('<h2>Definir palavra-passe</h2><p class="note">Envio-te um link por email para definires uma palavra-passe nova. Serve também para a primeira vez.</p><form id="recuperar" class="authf">'+campo('email','Email','email','email',' value="'+esc(authEmail)+'"')+'<div class="acts"><button type="submit">Enviar link</button><button type="button" class="ghost" data-act="modoentrar">Voltar</button></div></form>');
  return box('<h2>Entrar</h2><form id="login" class="authf">'+campo('email','Email','email','username',' value="'+esc(authEmail)+'"')+campo('pw','Palavra-passe','password','current-password')+'<div class="acts"><button type="submit">Entrar</button><button type="button" class="ghost" data-act="modorecuperar">Esqueci-me / ainda não tenho</button></div></form>');
}
function vNovaPw(){
  if(!U.pw)return '';
  return '<div class="wrap" style="padding-top:18px"><div class="authbox"><h2>Nova palavra-passe</h2><form id="novapw" class="authf">'+campo('pw1','Nova palavra-passe (mínimo 8 caracteres)','password','new-password',' minlength="8"')+campo('pw2','Repetir','password','new-password',' minlength="8"')+'<div class="acts"><button type="submit">Guardar palavra-passe</button><button type="button" class="ghost" data-act="cancpw">Cancelar</button></div></form>'+(authMsg?'<p class="note" role="status">'+esc(authMsg)+'</p>':'')+'</div></div>';
}

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur=n=>Number(n||0).toLocaleString('pt-PT',{style:'currency',currency:'EUR',maximumFractionDigits:0});
let saveMsg='Guardado neste browser';
const U={q:'',tipo:'',jan:'',ord:'janela',open:null,draft:null,del:false,beber:null};

function save(){
  if(CLOUD)return;
  S.ts=Date.now();
  try{localStorage.setItem('garrafeira-state',JSON.stringify(S))}catch(e){}
}

function janela(v){
  const de=+v.de||0,ate=+v.ate||0;
  if(!de&&!ate)return ['','Sem janela',''];
  if(ate&&Y>ate)return ['past','Passou da janela (até '+ate+')','p-past'];
  if(de&&Y<de)return ['keep','Guardar até '+de,'p-keep'];
  return ['now','Beber agora'+(ate?' · até '+ate:''),'p-now'];
}
const ativos=()=>S.vinhos.filter(v=>+v.qtd>0);
const temMercado=v=>v.pmed!==''&&v.pmed!=null;
// Preço atual: o de mercado (pesquisa); sem ele, o que puseste à mão. null se nenhum.
// Preço atual: o que puseste à mão ganha sempre (corrige pesquisas erradas); sem ele, a média de mercado. null se nenhum.
const atual=v=>+v.pman>0?+v.pman:(temMercado(v)?+v.pmed:null);
const atualManual=v=>+v.pman>0;
// Sem preço = nem preço de mercado nem preço por garrafa introduzido à mão.
const semPreco=v=>atual(v)==null&&!(+v.preco>0);
// Preço médio de mercado de um vinho numa data (último ponto do histórico até essa data); null se não houver.
function precoEm(id,t){const l=HIST[id];if(!l)return null;let r=null;for(const h of l){if(Date.parse(h.em)<=t)r=h.med;else break}return r}
// Valor há N dias, com as garrafas de hoje, só com os vinhos que já tinham preço nessa data.
function evolucao(l,dias){
  const t=Date.now()-dias*864e5;let antes=0,agora=0,usados=0;
  for(const v of l){const q=+v.qtd||0,p0=precoEm(v.id,t);if(p0==null||!temMercado(v))continue;antes+=q*p0;agora+=q*(+v.pmed);usados++}
  return usados&&antes?{pct:(agora/antes-1)*100,dif:agora-antes,usados}:null;
}
function vHist(d){
  const l=(HIST[d.id]||[]).filter(h=>h.med>0);if(l.length<2)return l.length===1?'<p class="note">Histórico desde '+dataPT(l[0].em)+'. A app volta a pesquisar este vinho todos os meses.</p>':'';
  const W=260,H=54,P=4,xs=l.map(h=>Date.parse(h.em)),ys=l.map(h=>h.med),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const X=x=>P+(x1===x0?0:(x-x0)/(x1-x0))*(W-2*P),Y=y=>H-P-(y1===y0?.5:(y-y0)/(y1-y0))*(H-2*P);
  const pts=l.map((h,i)=>X(xs[i]).toFixed(1)+','+Y(ys[i]).toFixed(1)).join(' ');
  const pct=(ys[ys.length-1]/ys[0]-1)*100;
  return '<div class="hist"><p class="note"><b>Evolução</b> · '+(Math.abs(pct)<0.5?'estável':(pct>0?'▲ ':'▼ ')+Math.abs(pct).toFixed(0)+'%')+' desde '+dataPT(l[0].em)+'</p>'+
    '<svg viewBox="0 0 '+W+' '+H+'" width="100%" height="'+H+'" role="img" aria-label="Evolução do preço médio"><polyline fill="none" stroke="currentColor" stroke-width="2" points="'+pts+'"/>'+l.map((h,i)=>'<circle cx="'+X(xs[i]).toFixed(1)+'" cy="'+Y(ys[i]).toFixed(1)+'" r="2.5" fill="currentColor"><title>'+dataPT(h.em)+': '+eur2(h.med)+'</title></circle>').join('')+'</svg>'+
    '<ul class="note">'+l.slice(-6).reverse().map(h=>'<li>'+dataPT(h.em)+' — '+eur2(h.med)+(h.n?' ('+h.n+' loja'+(h.n>1?'s':'')+')':'')+(h.auto?' · automática':'')+'</li>').join('')+'</ul></div>';
}
