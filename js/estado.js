// Garrafeira — estado.js: Tipos, modelo de vinho (W), exemplos e estado local (S).
// Scripts clássicos (sem módulos nem build), partilham o âmbito global; a ordem de carregamento está no index.html.
const TIPOS=[['tinto','Tinto','#7a1027'],['branco','Branco','#e3d27a'],['rose','Rosé','#e88f9a'],['espumante','Espumante','#f2e6b0'],['porto','Porto','#4a0e1c'],['madeira','Madeira','#a35a22'],['moscatel','Moscatel','#c98a2e'],['outro','Outro','#8a8a8a']];
const TC=Object.fromEntries(TIPOS.map(t=>[t[0],t[2]])),TN=Object.fromEntries(TIPOS.map(t=>[t[0],t[1]]));
const Y=new Date().getFullYear(),today=()=>new Date().toISOString().slice(0,10);
const uid=()=>(crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g,()=>(Math.random()*16|0).toString(16)));
const W=(o)=>Object.assign({id:uid(),nome:'',produtor:'',tipo:'tinto',regiao:'',pais:'Portugal',castas:'',ano:'',formato:'75cl',qtd:1,local:'',preco:'',compra:'',loja:'',de:'',ate:'',nota:0,notas:'',log:[],ex:false,pmin:'',pmax:'',pmed:'',pfontes:[],pem:'',pmot:{},rotulo:'',jauto:'',cfontes:[],cem:'',plan:'',plinfo:'',plfonte:'',pman:'',pmanem:'',lfora:[]},o);
const SEED=()=>[
W({nome:'Reserva Vinhas Velhas',produtor:'Quinta do Crasto',regiao:'Douro',castas:'Vinhas velhas misturadas',ano:2019,qtd:3,local:'Estante A · prateleira 2',preco:42,de:2024,ate:2034,ex:true}),
W({nome:'Alvarinho',produtor:'Soalheiro',tipo:'branco',regiao:'Vinho Verde · Monção e Melgaço',castas:'Alvarinho',ano:2023,qtd:6,local:'Frigorífico de vinhos',preco:16,de:2024,ate:2027,ex:true}),
W({nome:'Vintage',produtor:"Taylor's",tipo:'porto',regiao:'Douro',ano:2017,qtd:2,local:'Estante B · fundo',preco:95,de:2035,ate:2070,ex:true}),
W({nome:'Reserva',produtor:'Herdade do Esporão',regiao:'Alentejo',castas:'Aragonez, Trincadeira, Cabernet Sauvignon',ano:2016,qtd:1,local:'Estante A · prateleira 1',preco:22,de:2019,ate:2024,nota:4,ex:true,log:[{t:'beber',d:'2025-12-24',q:1,txt:'Consoada. Fruta já a evoluir, taninos macios — beber a última depressa.'}]}),
W({nome:'Bruto Reserva',produtor:'Murganheira',tipo:'espumante',regiao:'Távora-Varosa',ano:'',qtd:4,local:'Frigorífico de vinhos',preco:14,de:'',ate:'',ex:true})];
const blank=()=>({v:1,ts:0,vinhos:SEED()});
let S;try{S=JSON.parse(document.getElementById('state').textContent)}catch(e){}
if(!S)S=blank();
try{const l=JSON.parse(localStorage.getItem('garrafeira-state')||'null');if(l&&l.ts>(S.ts||0))S=l}catch(e){}
S.vinhos=(S.vinhos||[]).map(v=>W(v));
