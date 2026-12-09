// Garrafeira — ficha.js: Ficha: nomes próprios, repetidos, foto do rótulo, ler rótulo e pesquisar preços (Edge Function).
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
/* ---------- Texto: MAIÚSCULAS do rótulo → Nome Próprio ---------- */
const MIN_PT=new Set(['de','da','do','das','dos','e','d','em','na','no','a','o','y','del','la','le','du','di']);
function capitalizar(t){
  t=String(t||'').trim();
  if(!/\p{Lu}/u.test(t)||/\p{Ll}/u.test(t))return t;// só mexe em texto todo em maiúsculas
  return t.toLocaleLowerCase('pt-PT').replace(/[\p{L}\p{N}]+/gu,(w,i)=>{
    if(i>0&&MIN_PT.has(w))return w;
    if(/^(doc|igp|vr|doc\.|lda|sa)$/.test(w))return w.toUpperCase();
    if(/^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(w)&&i>0)return w.toUpperCase();
    return w.charAt(0).toLocaleUpperCase('pt-PT')+w.slice(1);
  });
}
const CAMPOS_TXT=['produtor','nome','regiao','pais','castas'];
/* ---------- Vinho repetido ---------- */
const chaveTxt=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function repetido(d){
  const k=[chaveTxt(d.produtor),chaveTxt(d.nome),String(d.ano||''),d.formato||'75cl'].join('|');
  if(!chaveTxt(d.produtor)&&!chaveTxt(d.nome))return null;
  return S.vinhos.find(v=>v.id!==d.id&&[chaveTxt(v.produtor),chaveTxt(v.nome),String(v.ano||''),v.formato||'75cl'].join('|')===k)||null;
}
/* ---------- Foto do rótulo (Supabase Storage, bucket privado "rotulos") ---------- */
const FOTOS={};// id do vinho → {path, url, ate}
function vFoto(d){
  const u=d._fotoURL||urlFoto(d);
  return u?'<a class="thumb" href="'+esc(u)+'" target="_blank" rel="noopener" title="Ver o rótulo"><img src="'+esc(u)+'" alt="Rótulo"></a>':'';
}
function urlFoto(v){
  if(!v.rotulo||!CLOUD)return '';
  const c=FOTOS[v.id];
  if(c&&c.path===v.rotulo&&(c.pend||c.ate>Date.now()))return c.url||'';
  FOTOS[v.id]={path:v.rotulo,pend:true};
  sb.storage.from('rotulos').createSignedUrl(v.rotulo,3600).then(({data})=>{FOTOS[v.id]={path:v.rotulo,url:data&&data.signedUrl||'',ate:Date.now()+50*60e3};if(U.draft&&U.draft.id===v.id)render()}).catch(()=>{});
  return '';
}
const b64Blob=b=>{const s=atob(b),a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return new Blob([a],{type:'image/jpeg'})};
async function gravarFoto(d){
  if(!d._foto)return;
  const path=sess.user.id+'/'+d.id+'.jpg';
  await q(sb.storage.from('rotulos').upload(path,d._foto,{upsert:true,contentType:'image/jpeg'}));
  d.rotulo=path;FOTOS[d.id]={path,url:d._fotoURL,ate:Date.now()+50*60e3};delete d._foto;
}
/* ---------- Rótulo e preços de mercado (Edge Function "rotulo") ---------- */
const eur2=n=>Number(n).toLocaleString('pt-PT',{style:'currency',currency:'EUR'});
const dataPT=s=>{try{return new Date(s).toLocaleDateString('pt-PT',{day:'numeric',month:'short',year:'numeric'})}catch(e){return s}};
function vIA(d,novo){
  if(!CLOUD||!sess)return '';
  const busy=U.ia&&U.ia.busy;
  let h='<div class="lbl'+(busy?' busy':'')+'"><input type="file" id="foto" accept="image/*" capture="environment" hidden><button type="button" data-act="foto">📷 Ler rótulo</button><button type="button" class="ghost" data-act="precos">Pesquisar preços</button></div>'+((d.produtor||d.nome)?'<p class="note" style="margin:-6px 0 10px"><a href="'+esc(wsURL(d))+'" target="_blank" rel="noopener noreferrer">Ver no Wine-Searcher ↗</a></p>':'');
  if(U.ia&&U.ia.msg)h+='<p class="note" role="status" style="margin-top:-6px">'+esc(U.ia.msg)+'</p>'+(U.ia.acao&&!busy&&!U.rapido?'<div class="acts" style="margin:-4px 0 14px"><button type="button" data-act="precos">Confirmar e pesquisar preços</button></div>':'');
  if(d.pem){
    const tem=d.pmed!==''&&d.pmed!=null,pago=+d.preco||0;
    let cmp='';if(tem&&pago){const dif=Math.round((pago/d.pmed-1)*100);cmp='<p class="note">Pagaste '+eur2(pago)+' — '+(dif===0?'igual à média':Math.abs(dif)+'% '+(dif<0?'abaixo':'acima')+' da média')+'.</p>'}
    const fontes=(d.pfontes||[]);
    h+='<div class="mkt"><b>Preços em lojas portuguesas</b><span class="note"> · '+dataPT(d.pem)+'</span>'+
      vCmp(d)+(tem?'<div class="nums"><div><span class="note">Mais barato</span><b>'+eur2(d.pmin)+'</b></div><div><span class="note">Média</span><b>'+eur2(d.pmed)+'</b></div><div><span class="note">Mais caro</span><b>'+eur2(d.pmax)+'</b></div></div><p class="note">'+fontes.filter(o=>o.incluido).length+' loja(s) da mesma colheita e formato.</p>'+cmp+(()=>{const oc=outrasColheitas(d).slice(0,4);return oc.length?'<p class="note">Outras colheitas à venda: '+oc.map(c=>c.ano+' — '+eur2(c.med)+(c.n>1?' ('+c.n+' lojas)':'')).join(' · ')+'</p>':''})()
        :'<p class="note">Não encontrei preços comparáveis (mesma colheita e formato) em lojas portuguesas.</p>')+
      (fontes.length?'<details><summary class="note">Ver lojas ('+fontes.length+')'+(fontes.some(o=>o.verificado)?' · ✓ = preço lido na página da loja':'')+'</summary><ul class="note">'+fontes.map(o=>'<li'+(o.incluido?'':' class="out"')+'>'+(/^https?:\/\//.test(o.url)?'<a href="'+esc(o.url)+'" target="_blank" rel="noopener noreferrer">'+esc(o.loja)+'</a>':esc(o.loja))+' — '+(o.preco!=null?(o.moeda&&o.moeda!=='EUR'?esc(Number(o.preco).toLocaleString('pt-PT',{minimumFractionDigits:2})+' '+o.moeda):eur2(o.preco))+(o.verificado?' <span title="Preço lido na página da loja">✓</span>':''):'s/ preço')+(o.ano?' · '+esc(o.ano):'')+(o.esgotado?' <span class="tag esg">esgotado</span>':'')+(o.motor?' <span class="tag">'+esc(MN[o.motor]||o.motor)+'</span>':'')+(o.incluido?'':' · <i>excluído: '+esc(o.motivo||'')+'</i>')+(o.incluido&&o.preco!=null?' <button type="button" class="ghost mini" data-act="tiraloja" data-host="'+esc(o.loja)+'" title="Tirar esta loja da média">não é esta colheita</button>':o.motivo==='tirada por ti'?' <button type="button" class="ghost mini" data-act="porloja" data-host="'+esc(o.loja)+'">repor</button>':'')+'</li>').join('')+'</ul></details>':'')+
      vHist(d)+(novo?'<p class="note">Guarda a ficha para manter estes preços.</p>':'')+'</div>';
  }
  return h;
}
function vCmp(d){
  const m=d.pmot||{},ks=Object.keys(m);if(ks.length<2)return '';
  const c=v=>v==null||v===''?'—':eur2(v);
  const row=(n,x,b)=>'<tr'+(b?' class="tot"':'')+'><th scope="row">'+n+'</th><td>'+c(x.min)+'</td><td>'+c(x.medio)+'</td><td>'+c(x.max)+'</td><td>'+(x.erro?'<span class="note" title="'+esc(x.erro)+'">'+(/429|quota/i.test(x.erro)?'sem quota':'sem resposta')+'</span>':esc(x.n))+'</td></tr>';
  let dif='';const com=ks.filter(k=>m[k].medio!=null);
  if(com.length>=2){const ms=com.map(k=>+m[k].medio),lo=Math.min(...ms),hi=Math.max(...ms),avg=ms.reduce((x,y)=>x+y,0)/ms.length,pc=Math.round((hi-lo)/avg*100);
    const kHi=com[ms.indexOf(hi)],kLo=com[ms.indexOf(lo)];
    dif='<p class="note">Diferença entre médias: '+eur2(hi-lo)+' ('+pc+'%) — '+(pc<=10?'os motores concordam.':esc(MN[kHi])+' encontrou preços mais altos e '+esc(MN[kLo])+' mais baixos; vê as lojas.')+(com.length<ks.length?' '+(ks.length-com.length)+' motor(es) sem preços comparáveis.':'')+'</p>'}
  else dif='<p class="note">Só '+(com.length?'um motor encontrou':'nenhum motor encontrou')+' preços comparáveis.</p>';
  return '<table class="cmp"><thead><tr><th></th><th>Mín.</th><th>Média</th><th>Máx.</th><th>Lojas</th></tr></thead><tbody>'+ks.map(k=>row(esc(MN[k]||k),m[k])).join('')+row('Combinado',{min:d.pmin,medio:d.pmed,max:d.pmax,n:(d.pfontes||[]).filter(o=>o.incluido).length},true)+'</tbody></table>'+dif;
}
async function chamar(body){
  const {data,error}=await sb.functions.invoke('rotulo',{body});
  if(error){let m=error.message;try{const j=await error.context.json();if(j&&j.erro)m=j.erro}catch(e){}throw new Error(m)}
  if(data&&data.erro)throw new Error(data.erro);
  return data;
}
async function reduzir(file){
  const max=1600;let bmp;
  try{bmp=await createImageBitmap(file,{imageOrientation:'from-image'})}catch(e){bmp=await new Promise((ok,ko)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=ko;i.src=URL.createObjectURL(file)})}
  const w=bmp.width,h=bmp.height,k=Math.min(1,max/Math.max(w,h));
  const c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',.85).split(',')[1];
}
const FORMATOS=['37,5cl','50cl','75cl','150cl','300cl'];
const MN={claude:'Claude',gemini:'Gemini',grok:'Grok',google:'Google',ambos:'Vários'};
// Rótulo: o servidor usa o primeiro modelo com chave e passa aos outros se falhar. Preços: só o Google (preços lidos nas lojas).
async function lerRotulo(file){
  const d=U.draft;if(!d)return;U.ia={busy:true,msg:'A ler o rótulo… (até um minuto)'};render();
  try{
    const img=await reduzir(file);
    // A foto fica no rascunho e é gravada quando a ficha for guardada.
    d._foto=b64Blob(img);d._fotoURL=URL.createObjectURL(d._foto);render();
    const r=await chamar({acao:'identificar',imagem:img,tipo:'image/jpeg',motor:'todos'});
    if(U.draft!==d)return;
    if(!U.rapido)setTimeout(()=>{if(U.draft===d&&!d.de&&!d.ate&&(d.produtor||d.nome)&&!U.jan_busy)sugerirJanela(d)},0);
    for(const k of CAMPOS_TXT)if(r[k])d[k]=capitalizar(r[k]);
    // Sem nome próprio no rótulo (o vinho tem o nome da casa): "Quinta do Vale Meão" → "Vale Meão".
    if(!String(r.nome||'').trim()&&d.produtor&&!d.nome)d.nome=d.produtor.replace(/^(quinta|herdade|casa|monte|solar|paço|adega)\s+(d[aoe]s?\s+)?/i,'').trim()||d.produtor;
    if(r.ano&&+r.ano>1800)d.ano=parseInt(r.ano);
    if(TIPOS.some(t=>t[0]===r.tipo))d.tipo=r.tipo;
    const fm=String(r.formato||'').replace(/\s/g,'').replace(/^1,5l$/i,'150cl').replace(/^3l$/i,'300cl').replace(/^0,375l$/i,'37,5cl').toLowerCase();if(FORMATOS.includes(fm))d.formato=fm;
    const alt=(r.falharam||[]).length?(r.falharam.map(f=>MN[f.motor]||f.motor).join(' e ')+' não '+(r.falharam.length>1?'responderam':'respondeu')+'. '):'';
    U.ia={msg:alt+'Lido do rótulo'+(r.motor?' por '+MN[r.motor]:'')+(r.confianca?' (confiança '+({media:'média'}[r.confianca]||r.confianca)+')':'')+'. '+(r.duvidas?'Dúvidas: '+r.duvidas+' ':'')+'Confirma a colheita ('+(d.ano||'sem colheita = NV')+') e o formato antes de pesquisar.',acao:true};
  }catch(e){U.ia={msg:'Não consegui ler o rótulo: '+e.message}}
  render();
}
// Tirar/repor uma loja da média à mão (fica guardado em lojas_fora e a pesquisa seguinte respeita-o).
function recalcPrecos(d){
  const ps=(d.pfontes||[]).filter(o=>o.incluido&&o.preco!=null).map(o=>+o.preco);
  d.pmin=ps.length?Math.min(...ps):'';d.pmax=ps.length?Math.max(...ps):'';d.pmed=ps.length?Math.round(ps.reduce((a,b)=>a+b,0)/ps.length*100)/100:'';
}
function marcarLoja(d,host,tirar){
  d.lfora=(d.lfora||[]).filter(h=>h!==host);if(tirar)d.lfora.push(host);
  for(const o of d.pfontes||[])if(o.loja===host){if(tirar&&o.incluido){o.incluido=false;o.motivo='tirada por ti'}else if(!tirar&&o.motivo==='tirada por ti'){o.incluido=true;delete o.motivo}}
  recalcPrecos(d);
}
function aplicarPrecos(d,r){
  d.pmin=r.min??'';d.pmax=r.max??'';d.pmed=r.medio??'';d.pfontes=r.ofertas||[];d.pem=r.pesquisado_em;
  d.pmot={};for(const [m,x] of Object.entries(r.motores||{}))d.pmot[m]={min:x.min,medio:x.medio,max:x.max,n:x.n,ms:x.ms,erro:x.erro||''};
}
async function pesquisarPrecos(){
  const d=U.draft;if(!d)return;if(!(d.produtor||'').trim()&&!(d.nome||'').trim()){U.ia={msg:'Preenche o produtor ou o nome do vinho (ou lê o rótulo) antes de pesquisar.'};return render()}U.ia={busy:true,msg:'A pesquisar preços em lojas portuguesas… pode demorar 1 a 2 minutos; não feches a ficha.'};render();
  try{
    const r=await chamar({acao:'precos',motor:'google',vinho:{produtor:d.produtor,nome:d.nome,ano:d.ano||null,formato:d.formato,regiao:d.regiao,tipo:d.tipo,lojas_fora:d.lfora||[]}});
    if(U.draft!==d)return;
    aplicarPrecos(d,r);
    const razao=e=>/falta o secret/i.test(e)?'sem chave':/429|quota|rate.?limit/i.test(e)?'sem quota':/401|403|api.?key|unauthori|permission/i.test(e)?'chave recusada':/402|billing|credit|saldo/i.test(e)?'sem saldo':/5\d\d|overload|unavailable|timeout/i.test(e)?'serviço em baixo':'erro';
    const mot=Object.entries(r.motores||{}),falhou=mot.filter(([,x])=>x.erro).map(([m,x])=>(MN[m]||m)+' ('+razao(x.erro)+')'),ok=mot.filter(([,x])=>!x.erro).map(([m])=>MN[m]||m);
    // Se pelo menos um motor respondeu, os que falharam ficam só como nota (sem erro).
    const nota=!falhou.length?'':ok.length?(falhou.join(' e ')+' não '+(falhou.length>1?'responderam':'respondeu')+' desta vez; os preços vêm de '+ok.join(' e ')+'.'):'Nenhum motor respondeu. Tenta outra vez daqui a pouco. (Detalhe: '+(r.erros||[]).join(' · ')+')';
    if(falhou.length&&ok.length)console.warn('Motores com erro:',r.erros);
    U.ia={msg:[nota,r.n?'':(r.notas||'')].filter(Boolean).join(' ')};
    if(S.vinhos.some(v=>v.id===d.id))commit();
  }catch(e){U.ia={msg:'Falhou a pesquisa de preços: '+e.message}}
  render();
}
