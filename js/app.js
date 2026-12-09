// Garrafeira — app.js: Arranque: render, navegação/histórico, gravar, eventos e sessão. Carrega por último.
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
function render(){
  const fid=document.activeElement&&document.activeElement.id;
  // Sem sessão, a página mostra só o login (nada da garrafeira: estante, números, ferramentas).
  if(CLOUD&&!sess){root.innerHTML='<div class="wrap login"><h1>A minha garrafeira</h1></div>'+vLogin();}
  else if(CLOUD&&!cloudReady){root.innerHTML='<div class="wrap login"><h1>A minha garrafeira</h1></div>'+vList();}
  else if(U.inv)root.innerHTML=vInventario();
  else root.innerHTML=(emInicio()?vTop():'')+vList()+vSheet()+vNav();
  if(CLOUD&&sess&&cloudReady)syncHist();
  document.body.classList.toggle('comnav',!!(CLOUD&&sess&&!U.inv));
  document.body.classList.toggle('inv-on',!!U.inv);
  const o=document.getElementById('ord');if(o)o.value=U.ord;
  if(fid){const el=document.getElementById(fid);if(el){el.focus();if(fid==='q')el.setSelectionRange(el.value.length,el.value.length)}}
}
/* ---------- Navegação: cada página interna e a ficha aberta têm uma entrada no histórico do browser,
   para o "voltar" do telemóvel (e o botão ‹) voltarem à página anterior em vez de saírem da app. ---------- */
let VOLTANDO=false;
const chavePag=()=>U.inv?'inventario':emInicio()?null:(U.vista||'todos');
function syncHist(){
  if(VOLTANDO)return;
  const st=history.state||{},v=chavePag();
  const recuar=f=>{VOLTANDO=true;setTimeout(()=>{VOLTANDO=false},800);f()};
  if(!U.draft&&st.sheet){recuar(()=>history.back());return}          // a ficha fechou por um botão: tira a entrada dela
  if(!st.sheet&&(st.v||null)!==v){
    if(v)history.pushState({v,d:(st.d||0)+1},'','#'+v);
    else if(st.d>0){recuar(()=>history.go(-st.d));return}               // voltou ao início por um botão: recua até lá
    else history.replaceState({v:null,d:0},'',location.pathname+location.search);
  }
  const s2=history.state||{};
  if(U.draft&&!s2.sheet)history.pushState({v,d:(s2.d||0)+1,sheet:true},'',location.hash||location.pathname);
}
addEventListener('popstate',e=>{
  VOLTANDO=false;const st=e.state||{v:null,d:0};
  if(!st.sheet&&U.draft){U.draft=null;U.dup=null;U.dupOk=false;U.beber=null;U.ia=null;if(U.rapido)fimRapido()}
  if(st.v!=='inventario'&&U.inv)U.inv=null;
  if(!st.sheet&&chavePag()!==(st.v||null)){
    if(!st.v||st.v==='inventario'){U.tipo='';U.jan='';U.sp=false;U.q='';U.vista=null}else{U.vista=st.v;if(st.v!=='todos'){U.tipo='';U.jan='';U.sp=false}}
    U.sel=null;U.menu=false;
  }
  render();if(!st.sheet)scrollTo({top:0});
});
function voltar(){const st=history.state||{};if(st.d>0)history.back();else irInicio()}
function irInicio(){U.jan='';U.sp=false;U.tipo='';U.q='';U.vista=null;U.sel=null;U.menu=false;render();scrollTo({top:0})}
history.replaceState({v:null,d:0},'',location.pathname+location.search);
// Modo rápido: depois de guardar abre logo a câmara para a garrafa seguinte (tem de ser no mesmo toque, senão o telemóvel bloqueia).
function proxima(fim){
  if(!U.rapido||fim){if(U.rapido)fimRapido();return render()}
  U.dup=null;U.dupOk=false;U.dupFim=false;U.draft=W({});U.del=false;U.beber=null;U.ia=null;render();
  const f=document.getElementById('foto');if(f)f.click();
}
function fimRapido(){const n=U.rapido?U.rapido.n:0;U.rapido=null;U.draft=null;U.aviso=n?plural(n,'garrafa catalogada','garrafas catalogadas')+'. Falta: preços (Conta → Atualizar preços) e janelas (Conta → Sugerir janelas).':''}
function openW(id){const v=S.vinhos.find(x=>x.id===id);if(!v)return;U.dup=null;U.dupOk=false;U.draft=JSON.parse(JSON.stringify(v));U.del=false;U.beber=null;U.ia=null;render()}
function commit(d=U.draft){for(const k of CAMPOS_TXT)d[k]=capitalizar(d[k]);d.qtd=Math.max(0,parseInt(d.qtd)||0);for(const k of ['ano','de','ate'])d[k]=d[k]===''?'':parseInt(d[k])||'';d.preco=d.preco===''?'':Math.max(0,parseFloat(String(d.preco).replace(',','.'))||0);d.pman=d.pman===''||d.pman==null?'':Math.max(0,parseFloat(String(d.pman).replace(',','.'))||0)||'';d.plan=d.plan===''||d.plan==null?'':Math.max(0,parseFloat(String(d.plan).replace(',','.'))||0)||'';d.ex=false;const i=S.vinhos.findIndex(v=>v.id===d.id),ant=i<0?null:S.vinhos[i];if(d.pem&&d.pmed!==''&&d.pmed!=null&&(!ant||!ant.pem||d.pem>ant.pem)){const l=HIST[d.id]=HIST[d.id]||[];if(!l.some(h=>h.em===d.pem))l.push({em:d.pem,med:+d.pmed,min:+d.pmin,max:+d.pmax,n:(d.pfontes||[]).filter(o=>o.incluido).length})}if(i<0)S.vinhos.push(d);else S.vinhos[i]=d;save();const novas=d.log.filter(a=>!a.id);d.log.forEach(a=>{if(!a.id)a.id='pend'});cloud(async()=>{await gravarFoto(d);await pushWine(d,novas)})}

root.addEventListener('input',e=>{const t=e.target;
  if(t.id==='q'){U.q=t.value;render();return}
  if(t.dataset.d!==undefined&&U.draft){U.draft[t.dataset.d]=t.value}
  if(t.dataset.b!==undefined&&U.beber){U.beber[t.dataset.b]=t.value}});
root.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.target.id==='cmp-txt'||e.target.id==='cmp-preco')){e.preventDefault();addCompra()}});
root.addEventListener('change',e=>{const t=e.target;
  if(t.id==='foto'&&t.files&&t.files[0]){lerRotulo(t.files[0]);return}
  if(t.id==='ord'){U.ord=t.value;render()}
  if(t.dataset.d!==undefined&&U.draft){U.draft[t.dataset.d]=t.value;if(['de','ate'].includes(t.dataset.d))U.draft.jauto='';if(t.dataset.d==='plan'){U.draft.plinfo='';U.draft.plfonte=''}if(t.dataset.d==='pman')U.draft.pmanem=new Date().toISOString();if(['preco','plan','pman'].includes(t.dataset.d))render();if(['de','ate','tipo'].includes(t.dataset.d))render()}});
root.addEventListener('click',async e=>{
  if(U.menu&&!e.target.closest('.menu,.nav')){U.menu=false;render();return}
  const t=e.target.closest('button,[data-act]');if(!t)return;const d=t.dataset;
  if(d.act==='fechar'&&t.classList.contains('sheet')&&e.target!==t)return;
  if(d.open)return openW(d.open);
  if(d.tipo!==undefined){U.tipo=d.tipo;if(!U.vista&&U.tipo)U.vista='todos';return render()}
  if(d.vista!==undefined){U.vista=d.vista;U.tipo='';U.jan='';U.sp=false;U.sel=null;U.q='';render();irVista();return}
  if(d.sel!==undefined){U.sel=String(U.sel)===d.sel?null:d.sel;render();if(d.act==='regiao'&&U.sel){const el=document.getElementById('reg-'+U.sel);if(el)el.scrollIntoView({behavior:'smooth',block:'start'})}return}
  if(d.vmodo!==undefined){U.vmodo=d.vmodo;return render()}
  if(d.pct!==undefined){try{localStorage.setItem('garrafeira-venda',d.pct)}catch(e){}return render()}
  if(d.itipo!==undefined){U.invf.tipo=d.itipo;return render()}
  if(d.ijan!==undefined){U.invf.jan=d.ijan;return render()}
  if(d.jan!==undefined){U.jan=d.jan;if(!U.vista&&U.jan)U.vista='todos';return render()}
  if(d.star){U.draft.nota=U.draft.nota===+d.star?0:+d.star;return render()}
  const a=d.act;
  if(a&&!['nav-conta','tema'].includes(a)&&U.menu){U.menu=false}
  if(a==='voltar'){voltar();return}
  if(a==='nav-lista'||a==='inicio'){irInicio();return}
  if(a==='nav-beber'){U.jan='';U.sp=false;U.q='';U.vista='urgencia';U.sel=null;render();irVista();return}
  if(a==='nav-semprec'){U.sp=true;U.jan='';U.vista='todos';render();irVista();return}
  if(a==='nav-export'){if(!emInicio()){U.vista=null;U.jan='';U.sp=false;U.tipo=''}render();const d=[...document.querySelectorAll('details')].find(x=>/Exportar/.test(x.textContent));if(d){d.open=true;d.scrollIntoView({behavior:'smooth'})}return}
  if(a==='tema'){mudarTema();return}
  if(a==='harmonizar'){sugerirGarrafa();return}
  if(a==='sugjanela'){if(U.draft)sugerirJanela(U.draft);return}
  if(a==='sugjanelas'){if(!U.jlote)sugerirJanelas();return}
  if(a==='pararjanelas'){U.jlote=null;return render()}
  if(a==='lote-precos'){lote('precos');return}
  if(a==='lote-colheitas'){lote('colheitas');return}
  if(a==='pararlote'){U.lote=null;return render()}
  if(a==='okaviso'){U.aviso='';return render()}
  if(a==='nav-conta'){U.menu=!U.menu;return render()}
  // Adicionar: abre a ficha nova e logo a câmara (ainda dentro do toque do utilizador).
  if(a==='nav-add'){U.dup=null;U.dupOk=false;U.draft=W({});U.del=false;U.beber=null;U.ia=null;render();const f=document.getElementById('foto');if(f)f.click();return}
  if(a==='inventario'){abrirInventario();return}
  if(a==='fecharinv'){U.inv=null;return render()}
  if(a==='imprimir'){window.print();return}
  if(a==='limparfiltros'){U.tipo='';U.jan='';U.sp=false;return render()}
  if(a==='isp'){U.invf.sp=!U.invf.sp;return render()}
  if(a==='semprec'){U.sp=!U.sp;return render()}
  if(a==='novo'){U.dup=null;U.dupOk=false;U.draft=W({});U.del=false;U.beber=null;U.ia=null;return render()}
  if(a==='fechar'){U.draft=null;U.dup=null;U.dupOk=false;if(U.rapido&&t.dataset.act==='fechar'&&t.tagName==='BUTTON')return proxima(false);if(U.rapido)fimRapido();return render()}
  if(a==='guardar'||a==='fimrapido'){if(U.rapido&&!(U.draft.produtor||'').trim()&&!(U.draft.nome||'').trim()){U.draft=null;return proxima(a==='fimrapido')}const d=U.draft,novo=!S.vinhos.some(v=>v.id===d.id),r=novo&&!U.dupOk?repetido(d):null;if(r){U.dup=r.id;U.dupFim=a==='fimrapido';return render()}commit();if(U.rapido)U.rapido.n+=Math.max(0,parseInt(d.qtd)||0);U.draft=null;U.dup=null;U.dupOk=false;return proxima(a==='fimrapido')}
  if(a==='rapido'){U.rapido={n:0};U.menu=false;return proxima(false)}
  if(a==='addcompra'){addCompra();return}
  if(a==='delcompra'){delCompra(t.dataset.id);return}
  if(a==='comprei'){const c=COMPRAS.find(x=>x.id===t.dataset.id);if(!c)return;delCompra(c.id);
    U.dup=null;U.dupOk=false;U.del=false;U.beber=null;U.ia=null;
    U.draft=W({nome:String(c.texto).replace(/\b(19|20)\d{2}\b/,'').replace(/\s+/g,' ').trim(),ano:c.ano||'',preco:c.preco_alvo??''});return render()}
  if(a==='tiraloja'||a==='porloja'){marcarLoja(U.draft,t.dataset.host,a==='tiraloja');return render()}
  if(a==='usarmercado'){U.draft.pman='';U.draft.pmanem='';return render()}
  if(a==='pagolanc'){U.draft.preco=U.draft.plan;return render()}
  if(a==='qmais'||a==='qmenos'){U.draft.qtd=Math.max(1,(parseInt(U.draft.qtd)||0)+(a==='qmais'?1:-1));return render()}
  if(a==='dupnovo'){U.dupOk=true;U.dup=null;return render()}
  if(a==='dupcanc'){U.dup=null;return render()}
  if(a==='dupsomar'){const d=U.draft,e=S.vinhos.find(v=>v.id===U.dup);if(!e)return;const n=JSON.parse(JSON.stringify(e));n.qtd=(+n.qtd||0)+Math.max(1,parseInt(d.qtd)||1);
    // A foto e os preços novos passam para o vinho existente se ele não os tiver (ou se forem mais recentes).
    if(d._foto&&!n.rotulo){n._foto=d._foto;n._fotoURL=d._fotoURL}
    if(d.pem&&(!n.pem||d.pem>n.pem)){for(const k of ['pmin','pmax','pmed','pfontes','pem','pmot'])n[k]=d[k]}
    U.draft=n;U.dup=null;commit();U.draft=null;if(U.rapido)U.rapido.n+=Math.max(1,parseInt(d.qtd)||1);return proxima(!!U.dupFim)}
  if(a==='pedirapagar'){U.del=true;return render()}
  if(a==='apagar'){const id=U.draft.id,foto=(S.vinhos.find(v=>v.id===id)||{}).rotulo;S.vinhos=S.vinhos.filter(v=>v.id!==id);U.draft=null;save();cloud(async()=>{await q(sb.from('vinhos').delete().eq('id',id));if(foto)await sb.storage.from('rotulos').remove([foto])});return render()}
  if(a==='mais'){U.draft.qtd=(parseInt(U.draft.qtd)||0)+1;commit();return render()}
  if(a==='beber'){U.beber={d:today(),txt:''};return render()}
  if(a==='cancbeber'){U.beber=null;return render()}
  if(a==='confbeber'){U.draft.log.push({t:'beber',d:U.beber.d,q:1,txt:U.beber.txt.trim()});U.draft.qtd=Math.max(0,(parseInt(U.draft.qtd)||0)-1);U.beber=null;commit();return render()}
  if(a==='migrar'){cloud(migrar);return}
  if(a==='sair'){sb.auth.signOut();return}
  if(a==='foto'){const i=document.getElementById('foto');if(i)i.click();return}
  if(a==='precos'){pesquisarPrecos();return}
  if(a==='mudarpw'){U.pw=true;authMsg='';return render()}
  if(a==='cancpw'){U.pw=false;authMsg='';return render()}
  if(a==='modorecuperar'||a==='modoentrar'){const el=document.getElementById('email');if(el)authEmail=el.value.trim();authModo=a==='modorecuperar'?'recuperar':'entrar';authMsg='';return render()}
  if(a==='limpar'){S.vinhos=S.vinhos.filter(v=>!v.ex);save();return render()}
  if(a==='csv'||a==='json'){const m=document.getElementById('cpmsg');let txt;
    if(a==='json')txt=JSON.stringify(S.vinhos,null,1);
    else{const cols=['produtor','nome','tipo','ano','regiao','pais','castas','formato','qtd','local','preco','compra','loja','de','ate','nota','notas','pmin','pmed','pmax','pem'];const q=x=>'"'+String(x??'').replace(/"/g,'""')+'"';txt=[cols.join(';')].concat(S.vinhos.map(v=>cols.map(c=>q(c==='tipo'?TN[v.tipo]:v[c])).join(';'))).join('\n')}
    try{await navigator.clipboard.writeText(txt);m.textContent='Copiado.'}catch(err){m.textContent='O browser recusou copiar.'}return}
  if(a==='imp'){const m=document.getElementById('cpmsg');try{const arr=JSON.parse(document.getElementById('imp').value);if(!Array.isArray(arr))throw 0;const ids=new Set(S.vinhos.map(v=>v.id));let n=0;const novos=[];arr.forEach(x=>{const w=W(x);w.ex=false;if(CLOUD||ids.has(w.id))w.id=uid();S.vinhos.push(w);novos.push(w);n++});save();cloud(async()=>{for(const w of novos)await pushWine(w,w.log)});render();document.getElementById('cpmsg').textContent=n+' vinhos importados.'}catch(err){m.textContent='JSON inválido.'}return}
});
addEventListener('input',e=>{if(e.target.id==='refeicao'){U.harm=U.harm||{};U.harm.refeicao=e.target.value}});
addEventListener('toggle',e=>{if(e.target.classList&&e.target.classList.contains('harm'))U.harmOpen=e.target.open},true);
addEventListener('keydown',e=>{if(e.key==='Escape'&&U.draft){U.draft=null;render()}if(e.key==='Enter'&&e.target.id==='refeicao'){e.preventDefault();sugerirGarrafa()}});
const ERRS={'Invalid login credentials':'Email ou palavra-passe errados.','Email not confirmed':'Email ainda não confirmado.','New password should be different from the old password.':'A nova palavra-passe tem de ser diferente da antiga.','email rate limit exceeded':'A Supabase limita os emails a poucos por hora e o limite foi atingido. Tenta daqui a cerca de uma hora — ou, se tiveres sessão aberta noutro browser, muda a palavra-passe lá (botão "Palavra-passe").'};
const errPT=m=>ERRS[m]||ERRS[String(m||'').toLowerCase()]||m;
root.addEventListener('submit',async e=>{const id=e.target.id;if(!['login','recuperar','novapw'].includes(id))return;e.preventDefault();const val=k=>(document.getElementById(k)||{}).value||'';
  if(id==='login'){authEmail=val('email').trim();const pw=val('pw');authMsg='A entrar…';render();const {error}=await sb.auth.signInWithPassword({email:authEmail,password:pw});authMsg=error?errPT(error.message)+' Se ainda não definiste palavra-passe, usa "Esqueci-me".':'';render();return}
  if(id==='recuperar'){authEmail=val('email').trim();authMsg='A enviar…';render();const {error}=await sb.auth.resetPasswordForEmail(authEmail,{redirectTo:location.origin+location.pathname});authMsg=error?'Erro: '+errPT(error.message):'Se '+authEmail+' tiver conta, recebes um link. Abre-o neste dispositivo e neste browser.';render();return}
  if(id==='novapw'){const a=val('pw1'),b=val('pw2');if(a.length<8){authMsg='Mínimo 8 caracteres.';return render()}if(a!==b){authMsg='As duas palavras-passe não coincidem.';return render()}authMsg='A guardar…';render();const {error}=await sb.auth.updateUser({password:a});if(error){authMsg='Erro: '+errPT(error.message)}else{authMsg='';U.pw=false;saveMsg='Palavra-passe guardada'}render()}});
if(CLOUD){saveMsg='Supabase';sb.auth.onAuthStateChange((ev,s)=>{if(ev==='PASSWORD_RECOVERY'){U.pw=true;authMsg=''}
  if(s&&/access_token|refresh_token|type=|error/.test(location.hash+location.search))setTimeout(limparURL,0);const was=sess&&sess.user.id;sess=s;if(!s){cloudReady=false;S.vinhos=[];U.pw=false;render();return}if(s)authMsg=U.pw?authMsg:'';if(was!==s.user.id){cloudReady=false;render();setTimeout(cloudLoad,0)}else render()});}
render();
