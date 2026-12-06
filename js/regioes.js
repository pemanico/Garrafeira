// Garrafeira — regioes.js: Regiões vinícolas: reconhecer a região e desenhar o mapa de Portugal.
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
/* ---------- Regiões vinícolas (mapa) ---------- */
// Centro aproximado de cada região (lat, lon) e como reconhecê-la no texto da região, produtor ou tipo.
const REGIOES=[
  ['minho','Vinho Verde',41.65,-8.35,/vinho verde|\bminho|moncao|melgaco|vinhos verdes/],
  ['tras','Trás-os-Montes',41.72,-7.05,/tras.os.montes|transmontano|chaves|valpacos|planalto mirandes/],
  ['douro','Douro e Porto',41.16,-7.55,/douro|duriense|\bporto\b/],
  ['tavora','Távora-Varosa',40.95,-7.78,/tavora|varosa|terras de cister/],
  ['beira','Beira Interior',40.45,-7.1,/beira interior|terras da beira|castelo rodrigo|pinhel|cova da beira/],
  ['dao','Dão',40.55,-7.92,/\bdao\b|terras do dao|lafoes/],
  ['bairrada','Bairrada',40.42,-8.48,/bairrada|beira atlantico/],
  ['lisboa','Lisboa',39.12,-9.18,/lisboa|colares|bucelas|carcavelos|alenquer|arruda|torres vedras|obidos|encostas d.aire|estremadura/],
  ['tejo','Tejo',39.3,-8.45,/\btejo\b|ribatej/],
  ['setubal','Península de Setúbal',38.55,-8.85,/setubal|palmela|peninsula/],
  ['alentejo','Alentejo',38.45,-7.7,/alentej|portalegre|borba|evora|redondo|reguengos|vidigueira|moura|granja|amareleja/],
  ['algarve','Algarve',37.15,-8.15,/algarve|lagoa|lagos|portimao|tavira/],
  ['madeira','Madeira',null,null,/madeira/],
  ['acores','Açores',null,null,/acores|azores|\bpico\b|graciosa|biscoitos/]];
const semAc=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function regiaoDe(v){
  const pais=semAc(v.pais);if(pais&&!/portugal/.test(pais))return 'fora';
  const t=semAc(v.regiao);for(const r of REGIOES)if(r[4].test(t))return r[0];
  if(v.tipo==='porto')return 'douro';if(v.tipo==='madeira')return 'madeira';
  return '';
}
// Contorno simplificado de Portugal continental (lon, lat).
const PT=[[-8.87,41.87],[-8.64,42.05],[-8.26,42.15],[-8.08,42.0],[-7.9,41.87],[-7.6,41.86],[-7.2,41.88],[-6.9,41.95],[-6.6,41.96],[-6.55,41.67],[-6.2,41.58],[-6.3,41.4],[-6.65,41.25],[-6.85,41.0],[-6.8,40.85],[-6.85,40.55],[-6.95,40.25],[-6.9,39.95],[-7.0,39.67],[-7.5,39.66],[-7.3,39.45],[-7.2,39.2],[-7.0,39.0],[-7.2,38.75],[-7.3,38.45],[-7.1,38.2],[-6.95,38.2],[-7.25,37.95],[-7.5,37.55],[-7.41,37.18],[-7.9,37.0],[-8.3,37.08],[-8.67,37.1],[-8.95,37.0],[-8.99,37.02],[-8.8,37.4],[-8.8,37.9],[-8.87,37.95],[-8.75,38.3],[-8.9,38.48],[-9.2,38.42],[-9.1,38.65],[-9.5,38.78],[-9.42,39.0],[-9.38,39.36],[-9.07,39.6],[-8.9,40.0],[-8.87,40.15],[-8.75,40.64],[-8.68,41.15],[-8.78,41.5],[-8.84,41.7]];
const px=lon=>(lon+9.75)*100,py=lat=>(42.3-lat)*130;
function mapaRegioes(por){
  const max=Math.max(1,...REGIOES.map(r=>nGar(por[r[0]]||[])));
  const bolha=(k,nome,x,y)=>{const l=por[k]||[],n=nGar(l),sel=U.sel===k,r=n?9+17*Math.sqrt(n/max):5;
    const esq=k==='tavora'||k==='lisboa';
    return '<g class="rg'+(n?' tem':'')+(sel?' sel':'')+'" data-act="regiao" data-sel="'+k+'" role="button" tabindex="0" aria-label="'+esc(nome)+': '+plural(n,'garrafa','garrafas')+'"><circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(1)+'"/>'+(n?'<text x="'+x.toFixed(1)+'" y="'+(y+4).toFixed(1)+'" class="rn">'+n+'</text>':'')+
      '<text x="'+(esq?x-r-4:x+r+4).toFixed(1)+'" y="'+(y+4).toFixed(1)+'" class="rl"'+(esq?' text-anchor="end"':'')+'>'+esc(nome)+'</text></g>'};
  const cont=REGIOES.filter(r=>r[2]!=null).sort((x,y)=>nGar(por[x[0]]||[])-nGar(por[y[0]]||[])).map(r=>bolha(r[0],r[1],px(r[3]),py(r[2]))).join('');
  return '<svg class="mapa" viewBox="0 0 470 700" role="img" aria-label="Mapa de Portugal com as garrafas por região">'+
    '<path class="terra" d="M'+PT.map(([lo,la])=>px(lo).toFixed(1)+','+py(la).toFixed(1)).join('L')+'Z"/>'+
    '<g class="ilhas"><rect x="8" y="560" width="150" height="56" rx="8"/><rect x="8" y="626" width="150" height="56" rx="8"/></g>'+
    bolha('acores','Açores',30,588)+bolha('madeira','Madeira',30,654)+cont+'</svg>';
}
