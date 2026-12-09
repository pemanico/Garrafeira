// Garrafeira — vistas.js: Páginas: menu de baixo, inventário, cabeçalho, início, lista, todas as VISTAS e a ficha (vSheet).
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
/* ---------- Menu de baixo (telemóvel) ---------- */
const ICON={
  lista:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 3h6M10 3v4.5c0 1-2.5 2.5-2.5 6V20a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-6.5c0-3.5-2.5-5-2.5-6V3"/><path d="M7.5 14h9"/></svg>',
  beber:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 3h10l-.6 6.2a4.4 4.4 0 0 1-8.8 0z"/><path d="M12 13.5V21M8.5 21h7M7.4 7.5h9.2"/></svg>',
  mais:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  doc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
  conta:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>'
};
function vNav(){
  if(!CLOUD||!sess||U.inv)return '';
  const emLista=!U.vista&&!U.sp&&!U.menu,beber=U.vista==='urgencia'&&!U.menu;
  const b=(act,ic,txt,cur,cls)=>'<button type="button" data-act="'+act+'"'+(cls?' class="'+cls+'"':'')+' aria-label="'+txt+'"'+(cur?' aria-current="true"':'')+'>'+ICON[ic]+(cls?'':'<span>'+txt+'</span>')+'</button>';
  return (U.menu?'<div class="menu" role="menu"><div class="who">'+esc(sess.user.email)+(U.quota&&U.quota.restam!=null?'<br>Pesquisas Google: '+U.quota.restam+' restantes'+(U.quota.mes?' (plano de '+U.quota.mes+'/mês)':''):'')+'</div><button role="menuitem" data-act="rapido">📷 Catalogar várias seguidas</button><button role="menuitem" data-act="nav-semprec">Sem preço</button>'+(paraPrecos().length&&!U.lote?'<button role="menuitem" data-act="lote-precos">Atualizar preços com +30 dias ('+Math.min(LOTE,paraPrecos().length)+(paraPrecos().length>LOTE?' de '+paraPrecos().length:'')+')</button>':'')+(semJanela().length?'<button role="menuitem" data-act="sugjanelas">Sugerir janelas em falta ('+semJanela().length+')</button>':'')+'<button role="menuitem" data-act="nav-export">Exportar / importar</button><button role="menuitem" data-act="tema">'+ICTEMA[temaAtual()]+' Tema: '+TEMAS[temaAtual()]+'</button><button role="menuitem" data-act="mudarpw">Mudar palavra-passe</button><button role="menuitem" data-act="sair">Sair</button></div>':'')+
    '<nav class="nav" aria-label="Menu">'+b('nav-lista','lista','Garrafeira',emLista)+b('nav-beber','beber','Beber',beber)+b('nav-add','mais','Adicionar vinho',false,'add')+b('inventario','doc','Inventário',false)+b('nav-conta','conta','Conta',!!U.menu)+'</nav>';
}
function vInventario(){
  const F=U.invf,l=ativos().filter(v=>(!F.tipo||v.tipo===F.tipo)&&(!F.jan||janela(v)[0]===F.jan)&&(!F.sp||semPreco(v))).sort((a,b)=>valorUnit(b)*b.qtd-valorUnit(a)*a.qtd),vm=valorMercado(l),gar=l.reduce((s,v)=>s+(+v.qtd||0),0);
  const usados=new Set(ativos().map(v=>v.tipo));
  const filtros='<div class="noprint invf"><div class="chips">'+[['','Todos']].concat(TIPOS.filter(t=>usados.has(t[0])).map(t=>[t[0],t[1]])).map(([k,n])=>'<button class="chip" data-itipo="'+k+'" aria-pressed="'+(F.tipo===k)+'">'+n+'</button>').join('')+'</div>'+
    '<div class="chips">'+[['','Qualquer janela']].concat(Object.entries(NOMEJAN)).map(([k,n])=>'<button class="chip" data-ijan="'+k+'" aria-pressed="'+(F.jan===k)+'">'+n+'</button>').join('')+'<button class="chip" data-act="isp" aria-pressed="'+!!F.sp+'">Sem preço</button></div></div>';
  const desc=[F.tipo&&nomeTipo(F.tipo),F.jan&&NOMEJAN[F.jan],F.sp&&'sem preço'].filter(Boolean).join(' · ');
  const hoje=new Date().toLocaleDateString('pt-PT',{day:'numeric',month:'long',year:'numeric'});
  const linhas=l.map((v,i)=>{
    const m=temMercado(v),pu=valorUnit(v),inc=(v.pfontes||[]).filter(o=>o.incluido),f=inc.slice(0,3);
    const foto=v.rotulo&&U.inv.fotos[v.rotulo];
    return '<tr><td>'+(i+1)+'</td><td class="ft">'+(foto?'<img src="'+esc(foto)+'" alt="">':'')+'</td><td><b>'+titulo(v)+'</b><br>'+esc([v.ano||'NV',v.formato,v.regiao,nomeTipo(v.tipo)].filter(Boolean).join(' · '))+'</td><td class="n" data-l="Garrafas">'+esc(v.qtd)+'</td><td class="n" data-l="Preço/garrafa">'+(pu?eur2(pu):'—')+'</td><td class="n" data-l="Total"><b>'+(pu?eur2(pu*v.qtd):'—')+'</b></td><td class="src">'+
      (m?'Mercado, '+dataPT(v.pem)+' — média de '+inc.length+' loja(s)'+(f.length?':<br>'+f.map(o=>esc(o.loja)+' '+eur2(o.preco)).join('<br>'):''):(+v.preco?'Preço de compra indicado':'Sem preço'))+'</td></tr>'}).join('');
  return '<div class="inv"><div class="noprint invtop"><button class="ghost" data-act="fecharinv">‹ Voltar</button><button class="pdf" data-act="imprimir"'+(U.inv.pronto?'':' disabled')+' aria-label="Imprimir ou guardar em PDF" title="Imprimir ou guardar em PDF"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg><span>PDF</span></button></div>'+
    filtros+'<h1>Inventário da garrafeira</h1><p>'+esc(sess&&sess.user.email||'')+' · '+hoje+(desc?' · <b>Só: '+esc(desc)+'</b>':'')+'</p>'+
    '<div class="invres"><div><b>'+eur2(vm.total)+'</b><span>valor total</span></div><div><b>'+gar+'</b><span>garrafas</span></div><div><b>'+l.length+'</b><span>vinhos</span></div></div>'+
    (l.length?'':'<p class="note">Nenhum vinho com estes filtros.</p>')+'<table><thead><tr><th>#</th><th>Rótulo</th><th>Vinho</th><th class="n">Garrafas</th><th class="n">Preço/garrafa</th><th class="n">Total</th><th>Origem do preço</th></tr></thead><tbody>'+linhas+'</tbody>'+
    '<tfoot><tr><td colspan="3">Total</td><td class="n" data-l="Garrafas">'+gar+'</td><td class="vazio"></td><td class="n" data-l="Valor"><b>'+eur2(vm.total)+'</b></td><td class="vazio"></td></tr></tfoot></table>'+
    '<p class="note">Preço de mercado: média dos preços publicados em lojas online portuguesas para a mesma colheita e formato, lidos nas páginas das lojas na data indicada. '+(vm.semMercado?vm.semMercado+' vinho(s) sem preço de mercado: usado o preço de compra indicado'+(vm.semNada?'; '+vm.semNada+' sem preço nenhum (não somado)':'')+'.':'')+'</p></div>';
}
const valorUnit=v=>atual(v)??(+v.preco||0);
function valorMercado(l){let total=0,comMercado=0,semMercado=0,semNada=0;
  for(const v of l){const q=+v.qtd||0,a=atual(v);if(a!=null){total+=q*a;comMercado++}else{semMercado++;if(+v.preco)total+=q*v.preco;else semNada++}}
  return{total,comMercado,semMercado,semNada}}
function filtrados(){
  const q=U.q.trim().toLowerCase();
  let l=S.vinhos.filter(v=>(U.jan==='zero'?+v.qtd===0:+v.qtd>0)&&(!U.tipo||v.tipo===U.tipo)&&(!U.jan||U.jan==='zero'||janela(v)[0]===U.jan)&&(!U.sp||semPreco(v))&&(!q||[v.nome,v.produtor,v.regiao,v.castas,v.ano,v.local,v.notas].join(' ').toLowerCase().includes(q)));
  const rank={past:0,now:1,'':2,keep:3};
  const ord={janela:(a,b)=>rank[janela(a)[0]]-rank[janela(b)[0]]||(+a.ate||9999)-(+b.ate||9999),ano:(a,b)=>(+a.ano||9999)-(+b.ano||9999),nome:(a,b)=>(a.produtor+a.nome).localeCompare(b.produtor+b.nome,'pt'),valor:(a,b)=>(valorUnit(b)*b.qtd)-(valorUnit(a)*a.qtd),nota:(a,b)=>b.nota-a.nota}[U.ord];
  return l.sort(ord);
}
function titulo(v){return esc(v.produtor)+(v.produtor&&v.nome?' · ':'')+esc(v.nome)}

const root=document.getElementById('root');
function vTop(){
  const a=ativos(),gar=a.reduce((s,v)=>s+(+v.qtd||0),0);
  // Valor da garrafeira a preços de mercado (média das lojas); sem preço de mercado, usa o preço pago.
  const vm=valorMercado(a),val=vm.total;
  const now=a.filter(v=>janela(v)[0]==='now').reduce((s,v)=>s+ +v.qtd,0),past=a.filter(v=>janela(v)[0]==='past').reduce((s,v)=>s+ +v.qtd,0),guardar=a.filter(v=>janela(v)[0]==='keep').reduce((s,v)=>s+ +v.qtd,0);
  const nAl=CLOUD&&sess?nAlertas():0;
  return '<div class="band"><div class="wrap">'+(CLOUD&&sess?'<button class="sino" data-vista="alertas" aria-label="Alertas'+(nAl?' ('+nAl+')':'')+'" title="Alertas"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.3 15.4A1 1 0 0 0 5.2 17h13.6a1 1 0 0 0 .9-1.6L18 12.6V9a6 6 0 0 0-6-6Zm-2.5 15a2.5 2.5 0 0 0 5 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'+(nAl?'<b>'+(nAl>99?'99+':nAl)+'</b>':'')+'</button>':'')+'<h1>A minha garrafeira</h1><span class="save">'+esc(saveMsg)+(CLOUD&&sess?' · '+esc(sess.user.email)+'<span class="hbw"> · <button class="ghost hb" data-act="tema" title="Mudar tema (automático, claro, escuro)">'+ICTEMA[temaAtual()]+' '+TEMAS[temaAtual()]+'</button> <button class="ghost hb" data-act="mudarpw">Palavra-passe</button> <button class="ghost hb" data-act="sair">Sair</button></span>':'')+'</span>'+
  '<div class="top so">'+
  '<div class="stats"><button class="stat" data-vista="regioes"><b>'+gar+'</b><span>garrafas em '+a.length+' vinhos</span></button><button class="stat" data-vista="urgencia"><b>'+now+'</b><span>prontas a beber</span></button>'+
  // Só se mostra "passaram da janela" quando há alguma; senão, as que estão a guardar.
  (past?'<button class="stat" data-vista="urgencia"><b style="color:var(--rose)">'+past+'</b><span>passaram da janela</span></button>':'<button class="stat" data-vista="urgencia"><b>'+guardar+'</b><span>a guardar</span></button>')+
  '<button class="stat" data-vista="valor"><b>'+eur(val)+'</b>'+(()=>{const e=evolucao(a,30);return e&&Math.abs(e.pct)>=0.5?'<small class="evo '+(e.pct>0?'sobe':'desce')+'" title="Comparado com os preços de há 30 dias, com as garrafas de hoje ('+e.usados+' vinhos com histórico)">'+(e.pct>0?'▲ ':'▼ ')+Math.abs(e.pct).toFixed(1).replace('.',',')+'% em 30 dias</small>':''})()+'<span>valor da garrafeira'+(vm.semMercado?' <span title="'+vm.semMercado+' vinho(s) sem preço de mercado: conta o preço pago'+(vm.semNada?'; '+vm.semNada+' sem preço nenhum':'')+'">· '+vm.comMercado+'/'+a.length+' a preço de mercado</span>':' a preços de mercado')+'</span></button></div></div>'+
  '</div></div>';
}
function vList(){
  if(CLOUD&&!sess)return vLogin();
  if(CLOUD&&!cloudReady)return '<div class="wrap"><p class="note" style="padding:28px 0">A carregar a garrafeira…</p></div>';
  const mig=CLOUD&&LOCAL.length?'<div class="wrap" style="padding-top:16px"><p class="note" style="background:var(--panel);border:1px solid var(--rule);border-radius:10px;padding:12px 14px">Tens '+LOCAL.length+' vinho(s) guardados só neste browser. <button data-act="migrar" style="min-height:36px;padding:4px 12px">Enviar para a Supabase</button></p></div>':'';
  return vNovaPw()+mig+vList2();
}
// Há duas formas de página: o início (cabeçalho com os números, pesquisa e cartões) e as páginas internas,
// que têm só uma barra com "voltar" e o título (cabV), sem o cabeçalho. Ver emInicio() e syncHist().
const emInicio=()=>!U.vista&&!(U.tipo||U.jan||U.sp);
function vEstado(){return (U.jlote?'<p class="note" role="status">A sugerir janelas de consumo… '+U.jlote.feitos+'/'+U.jlote.total+' <button class="ghost" data-act="pararjanelas" style="min-height:32px;padding:2px 10px">Parar</button></p>':U.lote?'<p class="note" role="status">'+(U.lote.tipo==='precos'?'A pesquisar preços':'A procurar outras colheitas')+'… '+U.lote.feitos+'/'+U.lote.total+' (1 a 2 minutos por vinho; deixa a app aberta) <button class="ghost" data-act="pararlote" style="min-height:32px;padding:2px 10px">Parar</button></p>':U.aviso?'<p class="note" role="status">'+esc(U.aviso)+' <button class="ghost" data-act="okaviso" style="min-height:32px;padding:2px 10px">OK</button></p>':'')}
function vList2(){
  const hasEx=S.vinhos.some(v=>v.ex),filtro=U.tipo||U.jan||U.sp,q=U.q.trim();
  const pesquisa='<div class="tools"><input type="search" id="q" placeholder="Procurar produtor, região, casta, ano…" value="'+esc(U.q)+'" aria-label="Procurar">'+(emInicio()?'<button data-act="novo">Adicionar vinho</button>':'')+'</div>';
  if(!emInicio()){
    let corpo;
    if(U.vista&&U.vista!=='todos'&&VISTAS[U.vista])corpo=VISTAS[U.vista]();
    else{const l=filtrados();
      corpo=cabV(filtro?'Vinhos filtrados':'Todos os vinhos',plural(l.length,'vinho','vinhos'))+pesquisa+
      (filtro?'<p class="filtro">A mostrar: <b>'+esc([U.tipo&&nomeTipo(U.tipo),U.jan&&({now:'Beber agora',past:'Passou da janela',keep:'A guardar',zero:'Já bebidos'})[U.jan],U.sp&&'Sem preço'].filter(Boolean).join(' · '))+'</b> <button class="ghost" data-act="limparfiltros">Limpar</button></p>':'')+
      (q&&!l.length?'<div class="empty">Nada encontrado para "'+esc(q)+'".</div>':'')+'<div class="list">'+l.map(v=>linha(v)).join('')+'</div>';}
    return '<div class="wrap pagina">'+corpo+vEstado()+'<div style="height:40px"></div></div>';
  }
  const l=q?filtrados():null;
  const corpo=q?(l.length?'':'<div class="empty">Nada encontrado para "'+esc(q)+'".</div>')+'<div class="list">'+l.map(v=>linha(v)).join('')+'</div>':vInicio();
  return '<div class="wrap">'+pesquisa+corpo+vEstado()+
  (hasEx?'<p class="note">Os vinhos marcados como "exemplo" são só para veres como funciona. <button class="ghost" data-act="limpar" style="min-height:36px;padding:4px 12px">Apagar exemplos</button></p>':'')+
  '<details class="note" style="padding-bottom:40px"><summary>Exportar / importar</summary><p>Copia o CSV para Excel, ou guarda o JSON como cópia de segurança.</p><div class="acts">'+(CLOUD&&sess?'<button data-act="inventario">Inventário para o seguro (PDF)</button>'+(semJanela().length?'<button class="ghost" data-act="sugjanelas">Sugerir janelas em falta ('+semJanela().length+')</button>':''):'')+'<button class="ghost" data-act="csv">Copiar CSV</button><button class="ghost" data-act="json">Copiar JSON</button></div><p id="cpmsg"></p><textarea id="imp" placeholder="Cola aqui um JSON exportado para importar"></textarea><div class="acts"><button class="ghost" data-act="imp">Importar JSON</button></div></details></div>';
}
const irVista=()=>scrollTo({top:0});
/* ---------- Página inicial: acessos rápidos ---------- */
const nGar=l=>l.reduce((s,v)=>s+(+v.qtd||0),0);
const plural=(n,a,b)=>n+' '+(n===1?a:b);
// Preço por garrafa que entra no valor da garrafeira (valorUnit) e de onde vem, para validar sem abrir a ficha.
function precoLinha(v){
  const a=atual(v);
  if(a!=null){if(atualManual(v))return [eur(a),'à mão',''];const n=(v.pfontes||[]).filter(o=>o.incluido&&o.preco!=null).length;return [eur(a),n?plural(n,'loja','lojas'):'mercado',n===1?'pouco':'']}
  if(+v.preco>0)return [eur(v.preco),'pago',''];
  return ['—','sem preço','falta'];
}
function linha(v,extra,dir){
  const [pv,fonte,cls]=precoLinha(v);
  return '<button class="wine so" data-open="'+v.id+'"><span class="wl"><h3>'+titulo(v)+' <span style="color:var(--mute)">'+esc(v.ano||'NV')+'</span></h3>'+(extra?'<span class="wx">'+extra+'</span>':'')+'</span><span class="qty">'+(dir!==undefined?dir:'<b>'+esc(v.qtd)+'</b><span class="sub">'+(+v.qtd===1?'garrafa':'garrafas')+'</span><span class="pv'+(cls?' '+cls:'')+'" title="Preço por garrafa usado no valor da garrafeira"><b>'+pv+'</b><span class="sub">'+fonte+'</span></span>')+'</span></button>';
}
function cabV(t,sub){return '<div class="vhead"><button class="ghost voltar" data-act="voltar" aria-label="Voltar"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div><h2>'+t+'</h2>'+(sub?'<p class="note">'+sub+'</p>':'')+'</div></div>'}
function vInicio(){
  const a=ativos();
  if(!S.vinhos.length)return '<div class="empty">A garrafeira está vazia. Toca em ＋ para fotografar o primeiro rótulo.</div>';
  const cont=k=>nGar(a.filter(v=>janela(v)[0]===k));
  const anos=a.map(v=>+v.ano).filter(Boolean),prods=new Set(a.map(v=>(v.produtor||'').trim().toLowerCase()).filter(Boolean));
  const comNota=a.filter(v=>+v.nota>0),media=comNota.length?comNota.reduce((s,v)=>s+ +v.nota,0)/comNota.length:0;
  const top=a.slice().sort((x,y)=>valorUnit(y)*y.qtd-valorUnit(x)*x.qtd)[0];
  const e=evolucao(a,30);
  const T=(id,ic,t,sub,cls)=>'<button class="tile'+(cls?' '+cls:'')+'" data-vista="'+id+'"><span class="ti">'+ic+'</span><b>'+t+'</b><span>'+sub+'</span></button>';
  return '<div class="tiles">'+
    T('abrir','🍽','Que garrafa abrir?','Diz o prato e eu escolho entre as tuas garrafas')+
    T('compras','🛒','Para comprar',COMPRAS.length?plural(COMPRAS.length,'vinho','vinhos')+'<br>'+COMPRAS.slice(-2).reverse().map(c=>esc(c.texto)).join(' · '):'a tua lista de compras')+
    T('urgencia','⏳','Urgência de beber',(cont('past')?'<em class="mau">'+plural(cont('past'),'passou','passaram')+'</em> · ':'')+plural(cont('now'),'pronta','prontas')+(semJanela().length?' · '+semJanela().length+' sem janela':''))+
    T('colheita','📅','Colheita',anos.length?Math.min(...anos)+'–'+Math.max(...anos)+' · '+plural(new Set(anos).size,'colheita','colheitas'):'sem colheitas')+
    T('produtor','🏷','Produtor',plural(prods.size,'produtor','produtores'))+
    T('pontuacao','★','Pontuação',comNota.length?'média '+media.toFixed(1).replace('.',',')+' ★ · '+comNota.length+' com nota':'ainda sem notas')+
    (()=>{const ts=a.map(troca).filter(Boolean),ok=ts.filter(t=>t.ganho>0);return T('troca','⇄','Vender e recomprar',ts.length?(ok.length?plural(ok.length,'troca compensa','trocas compensam')+' a '+pctVenda()+'%':'nenhuma troca compensa a '+pctVenda()+'%'):'a tua colheita vs. a que está à venda')})()+
    T('valor','€','Valor de mercado',eur(valorMercado(a).total)+(e&&Math.abs(e.pct)>=0.5?' · '+(e.pct>0?'▲':'▼')+Math.abs(e.pct).toFixed(1).replace('.',',')+'%':'')+(top&&valorUnit(top)?'<br>topo: '+titulo(top):''))+
  '</div><p class="todos"><button class="ghost" data-vista="todos">Ver todos os vinhos ('+a.length+')</button></p>';
}
const VISTAS={
  abrir(){
    const prontas=ativos().filter(v=>['now','past'].includes(janela(v)[0])).sort((x,y)=>(+x.ate||9999)-(+y.ate||9999)).slice(0,5);
    return cabV('Que garrafa abrir?','Escreve o que vais comer: a escolha é só entre as garrafas que tens.')+vHarm(true)+
      (prontas.length?'<h3 class="sec">Prontas a beber (as que acabam primeiro)</h3><div class="list">'+prontas.map(v=>linha(v,esc(janela(v)[1]))).join('')+'</div>':'');
  },
  urgencia(){
    const a=ativos(),g={past:[],now:[],keep:[],'':[]};a.forEach(v=>g[janela(v)[0]].push(v));
    g.past.sort((x,y)=>(+x.ate||0)-(+y.ate||0));g.now.sort((x,y)=>(+x.ate||9999)-(+y.ate||9999));g.keep.sort((x,y)=>(+x.de||0)-(+y.de||0));
    const barra=v=>{const de=+v.de||+v.ano||Y,ate=+v.ate||de+10,t=Math.max(0,Math.min(1,(Y-de)/Math.max(1,ate-de)));
      return '<span class="jbar" title="'+de+'–'+ate+'"><i style="left:'+(t*100).toFixed(0)+'%"></i></span><small>'+de+' — '+ate+'</small>'};
    const falta=v=>{const k=janela(v)[0];return k==='past'?'passou em '+v.ate:k==='now'?(v.ate?(v.ate-Y<=0?'último ano':'faltam '+plural(v.ate-Y,'ano','anos')):'pronto'):'a partir de '+v.de};
    const sec=(k,t,cls)=>g[k].length?'<h3 class="sec '+cls+'">'+t+' <span>'+plural(nGar(g[k]),'garrafa','garrafas')+'</span></h3><div class="list">'+g[k].map(v=>linha(v,'<span class="'+cls+'">'+esc(falta(v))+'</span> '+barra(v))).join('')+'</div>':'';
    return cabV('Urgência de beber','Ordem: primeiro o que já passou, depois o que acaba mais cedo.')+
      (!g.past.length&&!g.now.length&&!g.keep.length?'<p class="note">Nenhum vinho tem janela de consumo.</p>':'')+
      sec('past','Passou da janela','mau')+sec('now','Beber agora','bom')+sec('keep','A guardar','guarda')+
      (g[''].length?'<h3 class="sec">Sem janela <span>'+plural(g[''].length,'vinho','vinhos')+'</span></h3><p class="note">Sem datas não sei a urgência destes. <button class="ghost" data-act="sugjanelas" style="min-height:34px;padding:4px 12px">✨ Sugerir janelas</button></p><div class="list">'+g[''].map(v=>linha(v)).join('')+'</div>':'');
  },
  colheita(){
    const a=ativos(),por={};a.forEach(v=>{const k=+v.ano||'NV';(por[k]=por[k]||[]).push(v)});
    const ks=Object.keys(por).sort((x,y)=>(x==='NV')-(y==='NV')||x-y),max=Math.max(1,...ks.map(k=>nGar(por[k])));
    const sel=U.sel&&por[U.sel]?String(U.sel):'';
    const hist='<div class="hist-anos" role="group" aria-label="Garrafas por colheita">'+ks.map(k=>'<button data-sel="'+k+'" aria-pressed="'+(sel===String(k))+'" title="'+k+': '+plural(nGar(por[k]),'garrafa','garrafas')+'"><i style="height:'+(8+92*nGar(por[k])/max).toFixed(0)+'%"></i><span>'+(k==='NV'?'NV':"'"+String(k).slice(2))+'</span></button>').join('')+'</div>';
    const mostrar=sel?[sel]:ks.slice().reverse();
    return cabV('Colheita',sel?'Colheita '+sel+' · toca de novo para ver todas':'Toca numa barra para ver só essa colheita')+hist+
      mostrar.map(k=>'<h3 class="sec">'+k+' <span>'+plural(nGar(por[k]),'garrafa','garrafas')+'</span></h3><div class="list">'+por[k].sort((x,y)=>(x.produtor||'').localeCompare(y.produtor||'','pt')).map(v=>linha(v,esc([v.regiao,nomeTipo(v.tipo)].filter(Boolean).join(' · ')))).join('')+'</div>').join('');
  },
  regioes(){
    const a=ativos(),por={};a.forEach(v=>{const k=regiaoDe(v)||'sem';(por[k]=por[k]||[]).push(v)});
    const nome=k=>k==='sem'?'Sem região':k==='fora'?'Fora de Portugal':(REGIOES.find(r=>r[0]===k)||[,k])[1];
    const ks=Object.keys(por).sort((x,y)=>(x==='sem')-(y==='sem')||nGar(por[y])-nGar(por[x]));
    return cabV('Por região',plural(nGar(a),'garrafa','garrafas')+' em '+plural(ks.filter(k=>k!=='sem'&&k!=='fora').length,'região','regiões')+' · toca numa região')+
      '<div class="mapawrap">'+mapaRegioes(por)+'</div>'+
      '<div class="prods">'+ks.map(k=>{const l=por[k],ab=U.sel===k,val=l.reduce((s,v)=>s+valorUnit(v)*v.qtd,0);
        return '<div class="prod'+(ab?' ab':'')+'" id="reg-'+k+'"><button class="ph" data-sel="'+esc(k)+'" aria-expanded="'+ab+'"><b>'+esc(nome(k))+'</b><span>'+plural(nGar(l),'garrafa','garrafas')+' · '+plural(l.length,'vinho','vinhos')+(val?' · '+eur(val):'')+'</span><i>'+(ab?'−':'+')+'</i></button>'+
          (ab?(k==='sem'?'<p class="note">Abre a ficha e preenche a região para aparecerem no mapa.</p>':'')+'<div class="list">'+l.sort((x,y)=>(x.produtor+x.nome).localeCompare(y.produtor+y.nome,'pt')).map(v=>linha(v,esc([v.regiao,janela(v)[1]].filter(Boolean).join(' · ')))).join('')+'</div>':'')+'</div>'}).join('')+'</div>';
  },
  produtor(){
    const a=ativos(),por={};a.forEach(v=>{const k=(v.produtor||'Sem produtor').trim();(por[k]=por[k]||[]).push(v)});
    const ks=Object.keys(por).sort((x,y)=>nGar(por[y])-nGar(por[x])||x.localeCompare(y,'pt'));
    return cabV('Produtor',plural(ks.length,'produtor','produtores')+' · toca para abrir')+'<div class="prods">'+ks.map(k=>{const l=por[k],ab=U.sel===k,val=l.reduce((s,v)=>s+valorUnit(v)*v.qtd,0);
      return '<div class="prod'+(ab?' ab':'')+'"><button class="ph" data-sel="'+esc(k)+'" aria-expanded="'+ab+'"><b>'+esc(k)+'</b><span>'+plural(nGar(l),'garrafa','garrafas')+(l.length>1?' · '+l.length+' vinhos':'')+(val?' · '+eur(val):'')+'</span><i>'+(ab?'−':'+')+'</i></button>'+
        (ab?'<div class="list">'+l.sort((x,y)=>(+x.ano||0)-(+y.ano||0)).map(v=>linha(v,esc(janela(v)[1]))).join('')+'</div>':'')+'</div>'}).join('')+'</div>';
  },
  pontuacao(){
    const a=ativos(),sel=U.sel===undefined||U.sel===null||U.sel===''?'todas':String(U.sel);
    const n=k=>a.filter(v=>k==='0'?!(+v.nota>0):+v.nota===+k).length;
    const chips=[['todas','Todas',a.length],['5','★★★★★',n('5')],['4','★★★★',n('4')],['3','★★★',n('3')],['2','★★ ou menos',n('2')+n('1')],['0','Sem nota',n('0')]].filter(c=>c[0]==='todas'||c[2])
      .map(([k,t,c])=>'<button class="chip" data-sel="'+k+'" aria-pressed="'+(sel===k)+'">'+t+' <small>'+c+'</small></button>').join('');
    const l=a.filter(v=>sel==='todas'||(sel==='0'?!(+v.nota>0):sel==='2'?(+v.nota>0&&+v.nota<=2):+v.nota===+sel)).sort((x,y)=>(+y.nota||0)-(+x.nota||0)||valorUnit(y)-valorUnit(x));
    const est=v=>+v.nota>0?'<span class="est">'+'★'.repeat(+v.nota)+'<span>'+'★'.repeat(5-v.nota)+'</span></span>':'<span class="note">sem nota</span>';
    return cabV('Pontuação','A tua nota, de 1 a 5 estrelas. Dá-a na ficha de cada vinho.')+'<div class="chips wrapc">'+chips+'</div><div class="list">'+l.map(v=>linha(v,est(v))).join('')+'</div>';
  },
  alertas(){
    const al=alertas(),q=U.quota&&U.quota.restam!=null&&U.quota.restam<30;
    const sec=g=>{const l=al.filter(x=>x.g===g);return l.length?'<h3 class="sec">'+GRUPOS_AL[g]+' <span>'+l.length+'</span></h3><div class="list">'+l.map(x=>linha(x.v,'<span class="'+(x.g==='variacao'?(x.bom?'bom':'mau'):x.g==='janela'?'mau':'')+'">'+esc(x.t)+'</span>')).join('')+'</div>':''};
    return cabV('Alertas',al.length||q?'Toca num vinho para abrir a ficha e resolver.':'Nada a resolver por agora.')+
      (q?'<p class="note"><b>Restam '+U.quota.restam+' pesquisas Google este mês.</b> As tarefas automáticas param aos 10.</p>':'')+
      ['preco','janela','variacao','antigo'].map(sec).join('');
  },
  compras(){
    const l=COMPRAS.slice().reverse();
    return cabV('Para comprar','Vinhos que queres comprar. Quando comprares, toca em "Comprei" e passa para a garrafeira.')+
      '<div class="form cmpf"><label class="full">Vinho<input id="cmp-txt" placeholder="ex.: Quinta do Vale Meão 2022" autocomplete="off"></label><label>Pagar até (€)<input id="cmp-preco" type="number" inputmode="decimal"></label><div class="acts" style="align-self:end;margin:0"><button data-act="addcompra">Adicionar</button></div></div>'+
      (l.length?'<div class="list">'+l.map(c=>'<div class="wine cmp"><span class="wl"><h3>'+esc(c.texto)+'</h3><span class="wx">'+(c.preco_alvo!=null?'até '+eur2(c.preco_alvo)+' · ':'')+'<a href="'+esc(wsURL({nome:String(c.texto).replace(/\b(19|20)\d{2}\b/,'').trim(),ano:c.ano}))+'" target="_blank" rel="noopener noreferrer">preços ↗</a></span></span><span class="cmpb"><button class="ghost" data-act="comprei" data-id="'+esc(c.id)+'">Comprei</button><button class="ghost" data-act="delcompra" data-id="'+esc(c.id)+'" aria-label="Tirar da lista">✕</button></span></div>').join('')+'</div>':'<p class="note">A lista está vazia.</p>');
  },
  troca(){
    const a=ativos(),pct=pctVenda(),com=[],sem=[];
    a.forEach(v=>{const t=troca(v);if(t)com.push([v,t]);else sem.push(v)});
    com.sort((x,y)=>y[1].total-x[1].total);
    const sim=com.filter(x=>x[1].ganho>0),nao=com.filter(x=>x[1].ganho<=0),tot=sim.reduce((s,x)=>s+x[1].total,0);
    const sinal=n=>(n>0?'+':n<0?'−':'')+eur(Math.abs(n));
    const lin=([v,t])=>linha(v,'Vendes a ~'+eur(t.venda)+' ('+pct+'% de '+eur(v.pmed)+') · compras a '+t.nova.ano+' a '+eur(t.nova.med)+' ('+plural(t.nova.n,'loja','lojas')+')',
      '<b class="vv '+(t.ganho>0?'bom':'mau')+'">'+sinal(t.ganho)+'</b><span class="sub">por garrafa'+(+v.qtd>1?' · ×'+v.qtd+' = '+sinal(t.total):'')+'</span>');
    const porque=v=>!+v.ano?'sem colheita (NV)':!temMercado(v)?'sem preço de mercado da tua colheita':v.cem?'não encontrei colheitas mais recentes à venda':'ainda não procurei outras colheitas';
    const falta=paraColheitas().length;
    return cabV('Vender e recomprar','Vender a tua colheita e comprar a mais recente do mesmo vinho. Os preços são o que as lojas pedem; tu, a vender, recebes só uma parte.')+
      '<p class="note">Quanto recebes ao vender, em % do preço das lojas (leilão, garrafeira ou venda direta, já sem comissões e portes):</p>'+
      '<div class="chips wrapc">'+[40,50,60,70,80].map(p=>'<button class="chip" data-pct="'+p+'" aria-pressed="'+(pct===p)+'">'+p+'%</button>').join('')+'</div>'+
      (com.length?'<p class="note"><b>'+(sim.length?(sim.length===1?'Se fizesses a troca que compensa':'Se fizesses as '+sim.length+' trocas que compensam')+': '+sinal(tot)+'.':'A '+pct+'%, nenhuma troca dá dinheiro.')+'</b> Atenção: trocas garrafas prontas a beber por colheitas novas que ainda precisam de anos de garrafa.</p>':'')+
      (falta&&!U.lote?'<p class="note"><button class="ghost" data-act="lote-colheitas" style="min-height:34px;padding:4px 12px">Procurar colheitas recentes ('+Math.min(LOTE,falta)+(falta>LOTE?' de '+falta:'')+')</button> Uma pesquisa Google por vinho.</p>':'')+
      (sim.length?'<h3 class="sec">Compensa no papel <span>'+plural(nGar(sim.map(x=>x[0])),'garrafa','garrafas')+'</span></h3><div class="list">'+sim.map(lin).join('')+'</div>':'')+
      (nao.length?'<h3 class="sec">Não compensa <span>'+plural(nGar(nao.map(x=>x[0])),'garrafa','garrafas')+'</span></h3><div class="list">'+nao.map(lin).join('')+'</div>':'')+
      (sem.length?'<h3 class="sec">Sem comparação <span>'+plural(sem.length,'vinho','vinhos')+'</span></h3><div class="list">'+sem.map(v=>linha(v,esc(porque(v)))).join('')+'</div>':'');
  },
  valor(){
    const a=ativos(),modo=U.vmodo||'total',vm=valorMercado(a);
    const val=v=>modo==='total'?valorUnit(v)*v.qtd:valorUnit(v);
    const l=a.filter(v=>valorUnit(v)).sort((x,y)=>val(y)-val(x)),max=Math.max(1,...l.map(val)),sem=a.length-l.length;
    const varp=v=>{const h=(HIST[v.id]||[]).filter(x=>x.med>0);if(h.length<2)return '';const pc=(h[h.length-1].med/h[0].med-1)*100;return Math.abs(pc)<0.5?'':' <span class="'+(pc>0?'bom':'mau')+'">'+(pc>0?'▲':'▼')+Math.abs(pc).toFixed(0)+'%</span>'};
    return cabV('Valor de mercado',eur(vm.total)+' no total · '+vm.comMercado+' de '+a.length+' com preço atual')+
      '<div class="seg" role="group"><button data-vmodo="total" aria-pressed="'+(modo==='total')+'">Total (× garrafas)</button><button data-vmodo="unit" aria-pressed="'+(modo==='unit')+'">Por garrafa</button></div>'+
      '<div class="list">'+l.map(v=>linha(v,'<span class="vbar"><i style="width:'+(100*val(v)/max).toFixed(1)+'%"></i></span>'+(atualManual(v)?'à mão':temMercado(v)?'mercado':'preço pago')+varp(v)+(()=>{const z=valoriza(v);return z?' · <span class="'+(z.tot>0?'bom':'mau')+'">'+pc(z.tot)+(z.pago?' sobre o que pagaste':' desde o lançamento')+'</span>':''})(),'<b class="vv">'+eur(val(v))+'</b><span class="sub">'+(modo==='total'?esc(v.qtd)+' × '+eur(valorUnit(v)):'por garrafa')+'</span>')).join('')+'</div>'+
      (sem?'<p class="note">'+plural(sem,'vinho sem preço','vinhos sem preço')+' (não entram). <button class="ghost" data-act="nav-semprec" style="min-height:34px;padding:4px 12px">Ver</button></p>':'');
  }
};function f(k,l,t,extra){const v=U.draft[k];return '<label'+(extra?' class="'+extra+'"':'')+'>'+l+'<input data-d="'+k+'" '+(t?'type="'+t+'" inputmode="'+(t==='number'?'decimal':'text')+'"':'')+' value="'+esc(v)+'"></label>'}
function vSheet(){
  if(!U.draft)return '<div class="sheet" hidden></div>';
  const d=U.draft,novo=!S.vinhos.some(v=>v.id===d.id);
  const yErr=(d.de&&d.ate&&+d.de>+d.ate)?'<p class="note full" style="color:var(--warn)">"Beber a partir de" é posterior a "beber até".</p>':'';
  const beb=U.beber;
  return '<div class="sheet" data-act="fechar"><div class="drawer'+(U.rapido?' rap':'')+'" role="dialog" aria-modal="true" aria-label="Ficha do vinho">'+
  (U.rapido?'<p class="note rapido">📷 Modo rápido · '+plural(U.rapido.n,'garrafa catalogada','garrafas catalogadas')+'. Confirma produtor, vinho, colheita e garrafas; preços e janelas ficam para depois.</p>':'')+
  '<div class="hd">'+vFoto(d)+'<h2>'+(novo?'Novo vinho':titulo(d)||'Vinho')+'</h2></div>'+vIA(d,novo)+
  (U.rapido?'<div class="qstep" role="group" aria-label="Garrafas"><button type="button" class="ghost" data-act="qmenos" aria-label="Menos uma">−</button><b>'+esc(d.qtd)+'</b><span>'+(+d.qtd===1?'garrafa':'garrafas')+'</span><button type="button" class="ghost" data-act="qmais" aria-label="Mais uma">+</button></div><div class="form">'+vTrio(d)+'</div>':'')+
  (!novo?'<div class="acts" style="margin:6px 0 18px"><button data-act="beber"'+(+d.qtd>0?'':' disabled')+'>Abrir uma garrafa</button><button class="ghost" data-act="mais">+1 garrafa</button></div>':'')+
  (beb?'<div class="form" style="background:var(--panel);border:1px solid var(--rule);border-radius:10px;padding:14px;margin-bottom:16px"><label>Data<input type="date" data-b="d" value="'+esc(beb.d)+'"></label><label class="full">Nota de prova / ocasião<textarea data-b="txt">'+esc(beb.txt)+'</textarea></label><div class="acts full"><button data-act="confbeber">Registar e tirar 1 garrafa</button><button class="ghost" data-act="cancbeber">Cancelar</button></div></div>':'')+
  '<div class="form">'+f('produtor','Produtor','','full')+f('nome','Vinho','','full')+
  '<label>Tipo<select data-d="tipo">'+TIPOS.map(t=>'<option value="'+t[0]+'"'+(d.tipo===t[0]?' selected':'')+'>'+t[1]+'</option>').join('')+'</select></label>'+f('ano','Colheita (vazio = NV)','number')+
  f('regiao','Região')+f('pais','País')+f('castas','Castas','','full')+
  f('qtd','Garrafas','number')+'<label>Formato<select data-d="formato">'+['37,5cl','50cl','75cl','150cl','300cl'].map(x=>'<option'+(d.formato===x?' selected':'')+'>'+x+'</option>').join('')+'</select></label>'+
  f('de','Beber a partir de','number')+f('ate','Beber até','number')+yErr+
  (CLOUD&&sess?'<div class="full jan">'+(d.jauto?'<p class="note">✨ Janela estimada: '+esc(d.jauto)+' Confirma com o produtor ou a crítica.</p>':'')+(U.jan_busy?'<p class="note" role="status">A estimar a janela…</p>':'<button type="button" class="ghost" data-act="sugjanela">✨ '+(d.de||d.ate?'Voltar a sugerir janela':'Sugerir janela de consumo')+'</button>')+'</div>':'')+
  (U.rapido?'':vTrio(d))+
  (d.plinfo?'<p class="note full">'+(/^não encontrado/.test(d.plinfo)?'Lançamento: '+esc(d.plinfo)+'.':'✨ '+esc(d.plinfo)+(d.plfonte&&/^https?:/.test(d.plfonte)?' · <a href="'+esc(d.plfonte)+'" target="_blank" rel="noopener noreferrer">fonte</a>':'')+' Confirma.')+'</p>':'')+vValoriza(d)+
  '<label class="full">A minha pontuação<span class="stars">'+[1,2,3,4,5].map(n=>'<button type="button" class="'+(d.nota>=n?'on':'')+'" data-star="'+n+'" aria-label="'+n+' estrelas">★</button>').join('')+'</span></label>'+
  '<label class="full">Notas<textarea data-d="notas">'+esc(d.notas)+'</textarea></label></div>'+
  '<div class="fimbar">'+(U.dup?(()=>{const e=S.vinhos.find(v=>v.id===U.dup)||{};return '<div class="dup" role="alert"><b>Já tens este vinho:</b> '+titulo(e)+' '+esc(e.ano||'NV')+' · '+esc(e.formato)+' — '+esc(e.qtd)+' '+(+e.qtd===1?'garrafa':'garrafas')+'.<div class="acts"><button data-act="dupsomar">Somar '+esc(Math.max(1,parseInt(d.qtd)||1))+' à existente</button><button class="ghost" data-act="dupnovo">Criar outro na mesma</button><button class="ghost" data-act="dupcanc">Voltar</button></div></div>'})():'')+
  '<div class="acts"><button data-act="guardar"'+(yErr?' disabled':'')+'>'+(U.rapido?'Guardar e próxima 📷':'Guardar')+'</button>'+(U.rapido?'<button class="ghost" data-act="fimrapido">Guardar e terminar</button><button class="ghost" data-act="fechar">Saltar esta</button>':'<button class="ghost" data-act="fechar">Cancelar</button>')+(!novo?(U.del?'<button class="danger" data-act="apagar">Confirmar: apagar de vez</button>':'<button class="danger" data-act="pedirapagar">Apagar vinho</button>'):'')+'</div></div>'+
  (d.log.length?'<div class="log"><h2>Garrafas abertas</h2><ul class="note">'+d.log.slice().reverse().map(e=>'<li><b>'+esc(e.d)+'</b> — '+esc(e.txt||'sem notas')+'</li>').join('')+'</ul></div>':'')+
  '</div></div>';
}
