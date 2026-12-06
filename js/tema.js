// Garrafeira — tema.js: Tema claro/escuro e "Que garrafa abrir?".
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
/* ---------- Tema: automático (segue o telemóvel/PC), claro ou escuro ---------- */
const TEMAS={auto:'Automático',light:'Claro',dark:'Escuro'};
const temaAtual=()=>{try{return localStorage.getItem('garrafeira-tema')||'auto'}catch(e){return 'auto'}};
function mudarTema(){
  const seg={auto:'light',light:'dark',dark:'auto'}[temaAtual()]||'auto';
  try{if(seg==='auto')localStorage.removeItem('garrafeira-tema');else localStorage.setItem('garrafeira-tema',seg)}catch(e){}
  if(seg==='auto')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=seg;
  render();
}
const ICTEMA={auto:'◐',light:'☀',dark:'☾'};
/* ---------- Que garrafa abrir para esta refeição ---------- */
function vHarm(forcar){
  if(!CLOUD||!sess)return '';
  const h=U.harm||{},aberto=forcar||(U.harmOpen!==undefined?U.harmOpen:(h.res||h.busy||h.erro));
  let corpo='';
  if(h.busy)corpo='<p class="note" role="status">A escolher na tua garrafeira…</p>';
  else if(h.erro)corpo='<p class="note" role="alert">'+esc(h.erro)+'</p>';
  else if(h.res){
    const l=h.res.sugestoes.map((x,i)=>{const v=S.vinhos.find(w=>w.id===x.id);if(!v)return '';const j=janela(v);
      return '<button class="sug" data-open="'+v.id+'"><span class="n1">'+(i+1)+'</span><span><b>'+titulo(v)+' '+esc(v.ano||'NV')+'</b>'+(j[1]&&j[0]?' <span class="pill '+j[2]+'">'+esc(j[1])+'</span>':'')+
        '<br>'+esc(x.porque)+(x.servir?'<br><span class="note">Servir: '+esc(x.servir)+'</span>':'')+'</span><span class="qtd">'+esc(v.qtd)+' gf.</span></button>'}).join('');
    corpo=(l||'<p class="note">Nenhuma garrafa da tua garrafeira serve bem para isto.</p>')+(h.res.nota?'<p class="note">'+esc(h.res.nota)+'</p>':'')+
      '<p class="note">Sugestão de '+esc(MN[h.res.motor]||h.res.motor)+(semJanela().length?' · '+semJanela().length+(semJanela().length===1?' vinho':' vinhos')+' sem janela de consumo: a escolha é melhor com a janela preenchida.':'')+'</p>';
  }
  return '<details class="harm"'+(aberto?' open':'')+'><summary>🍽 Que garrafa abrir?</summary><div class="hrow"><input id="refeicao" enterkeyhint="go" placeholder="O que vais comer? Ex.: cabrito assado" value="'+esc(h.refeicao||'')+'"><button data-act="harmonizar"'+(h.busy?' disabled':'')+'>Sugerir</button></div>'+corpo+'</details>';
}
async function sugerirGarrafa(){
  const el=document.getElementById('refeicao'),refeicao=(el&&el.value||'').trim();
  if(!refeicao){U.harm={erro:'Escreve o que vais comer.'};return render()}
  const l=ativos();if(!l.length){U.harm={refeicao,erro:'Não tens garrafas em stock.'};return render()}
  U.harm={refeicao,busy:true};render();
  try{
    const r=await chamar({acao:'harmonizar',refeicao,vinhos:l.map(v=>({id:v.id,produtor:v.produtor,nome:v.nome,ano:v.ano||null,tipo:nomeTipo(v.tipo)||v.tipo,regiao:v.regiao,castas:v.castas,formato:v.formato,qtd:+v.qtd,de:+v.de||null,ate:+v.ate||null,valor:valorUnit(v)||null}))});
    U.harm={refeicao,res:r};
  }catch(e){U.harm={refeicao,erro:'Não consegui sugerir: '+String(e.message).slice(0,140)}}
  render();
}
