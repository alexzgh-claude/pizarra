// Cuotas prepartido de Bet365 a través de OddsPapi. Plan gratis: 250 peticiones al mes (aquí ~6 al día)
import fs from 'node:fs';
const KEY=process.env.ODDS_KEY, TORNEOS={'Premier League':17,'LaLiga':8,'Serie A':23,'Bundesliga':35,'Ligue 1':34,'Champions League':7};
const espera=ms=>new Promise(ok=>setTimeout(ok,ms));
const get=async(ruta,q)=>{
  for(let intento=1;;intento++){
    const r=await fetch(`https://api.oddspapi.io/v4/${ruta}?${new URLSearchParams({...q,apiKey:KEY})}`);
    if(r.ok){const d=await r.json();await espera(2500);return d}
    const texto=(await r.text()).slice(0,200);await espera(3000);
    if(r.status!==429||intento>=3) throw new Error(`${ruta} HTTP ${r.status} ${texto}`); // 429: esperar y repetir
  }
};
const limpia=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>2&&!['club','real','deportivo','sporting','sad'].includes(w));
const parecido=(a,b)=>limpia(a).some(x=>limpia(b).some(y=>x.startsWith(y.slice(0,5))||y.startsWith(x.slice(0,5))));

// Control: partidos y goles deben coincidir entre football-data.org y football-data.co.uk
{
  const D=JSON.parse(fs.readFileSync('docs/data.json')), vistos=new Map();
  for(const p of D.partidos) for(const q of [p.local,p.visitante]){
    const e=q.est; if(!e?.gf||p.liga==='Champions League') continue;
    const df=q.gf-Math.round(e.gf[0]*e.j), dc=q.gc-Math.round(e.gf[1]*e.j);
    const ok=(q.j===e.j&&!df&&!dc)||(q.j===e.j+1&&df>=0&&dc>=0); // un partido de retraso
    q.fiable=ok; vistos.set(q.nombre,ok?null:`${q.nombre}: ${q.j} partidos y ${q.gf}-${q.gc} frente a ${e.j} y ${Math.round(e.gf[0]*e.j)}-${Math.round(e.gf[1]*e.j)}`);
  }
  D.control={revisados:vistos.size,errores:[...vistos.values()].filter(Boolean)};
  console.log('Control de datos:',D.control.revisados,'equipos,',D.control.errores.length,'discrepancias',D.control.errores);
  fs.writeFileSync('docs/data.json',JSON.stringify(D));
}
// Segunda fuente: medias por equipo sumando las estadísticas de jugadores de ESPN
if(fs.existsSync('docs/jugadores-cache.json')){
  const D=JSON.parse(fs.readFileSync('docs/data.json')), C=JSON.parse(fs.readFileSync('docs/jugadores-cache.json')), E={};
  // columnas tras id, nombre, equipo: faltas, recibidas, fueras de juego, tiros, a puerta, goles, asist., amarillas
  const col={faltas:3,fueras:5,tiros:6,puerta:7,amarillas:10};
  for(const [ev,{liga,filas}] of Object.entries(C)) for(const f of filas){
    const t=(E[liga]??={})[f[2]]??={partidos:new Set(),suma:{}};
    t.partidos.add(ev); for(const [k,i] of Object.entries(col)) t.suma[k]=(t.suma[k]||0)+f[i];
  }
  let n=0;
  for(const p of D.partidos) for(const q of [p.local,p.visitante]){
    const puntos=nom=>limpia(q.nombre).filter(x=>limpia(nom).some(y=>x.startsWith(y.slice(0,5))||y.startsWith(x.slice(0,5)))).length;
    const [a,b]=Object.entries(E[p.liga]||{}).map(([nom,t])=>[puntos(nom),t]).sort((x,y)=>y[0]-x[0]);
    if(!a?.[0]||a[0]===b?.[0]) continue; // sin coincidencia clara, no se compara
    const t=a[1], j=t.partidos.size;
    q.espn={j,...Object.fromEntries(Object.entries(t.suma).map(([k,v])=>[k,+(v/j).toFixed(2)]))}; n++;
  }
  console.log('Contraste con ESPN: equipos emparejados',n);
  fs.writeFileSync('docs/data.json',JSON.stringify(D));
}
  function leer(p,m,M,total){
    const precio=(mk,out)=>{const x=m[mk]?.outcomes?.[out]?.players?.['0'];return x&&x.active!==false?x.price:null};
    const sale=nombre=>total?.outcomes?.find(x=>new RegExp(nombre,'i').test(x.outcomeName))?.outcomeId;
    const extra=[];
    for(const mk of Object.keys(m)){
      const info=M.find(x=>String(x.marketId)===mk); if(!info) continue;
      const nom=info.marketName;
      const g={'over under full time':'gf','corners - over under full time':'corners','bookings - over under full time':'amarillas','shots - over under full time':'tiros'}[nom.toLowerCase()]
        ||(/^both teams to score( full time)?$/i.test(nom)?'btts':null);
      if(!g) continue; 
      for(const o of info.outcomes||[]){
        const cuota=precio(mk,o.outcomeId), tipo=(o.outcomeName.match(/over|under|yes|no/i)||[])[0]?.toLowerCase();
        if(cuota&&tipo) extra.push({g,tipo,linea:+info.handicap,cuota});
      }
    }
    return {1:precio(101,101),X:precio(101,102),2:precio(101,103),mas:precio(total?.marketId,sale('over')),menos:precio(total?.marketId,sale('under')),extra};
  };

// OddsPapi con presupuesto: /account es gratis; cada otra llamada (también las fallidas) cuenta
if(!KEY) console.log('Falta el secreto ODDS_KEY');
else try{
  const leerF=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d;
  const D=leerF('docs/data.json'), ahora=Date.now(), hoy=new Date().toISOString().slice(0,10);
  const C=leerF('docs/consumo.json',{}); if(C.dia!==hoy){C.dia=hoy;C.n=0;C.wina=false} C.ultima??={};
  const FX=leerF('docs/fx.json',{lista:{},t:0,cl:0}), M=leerF('docs/mercados.json',null);
  const get=async(ruta,q={})=>{
    for(let intento=1;;intento++){
      const r=await fetch(`https://api.oddspapi.io/v4/${ruta}?${new URLSearchParams({...q,apiKey:KEY})}`);
      if(ruta!=='account')C.n++;
      if(r.ok){const d=await r.json();await espera(2500);return d}
      const e=(await r.json().catch(()=>({}))).error||{};
      if(e.code!=='RATE_LIMITED'||intento>=3) throw new Error(`${ruta} HTTP ${r.status} ${e.code||''}`);
      await espera((e.retryMs||1000)*intento+500);
    }
  };
  const cuenta=await get('account');
  const s=cuenta.subscriptions?.find(x=>x.is_active)||cuenta.subscriptions?.[0];
  const d=new Date(), dias=Math.max(1,Math.ceil((Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)-ahora)/864e5));
  const libres=s.request_limit-s.request_count, reserva=Math.max(5,Math.ceil(s.request_limit*.02));
  const cupo=Math.max(0,Math.floor((libres-reserva)/dias)), quedan=()=>Math.max(0,cupo-C.n);
  console.log(`Plan: ${s.request_count} de ${s.request_limit} usadas. Cupo de hoy: ${cupo} (gastadas ${C.n}).`);
  // grupos de máximo 5 ligas; se refresca el que más lo necesite según la cercanía de su próximo partido
  const grupos={ligas:[17,8,23,35,34],champions:[7]};
  const horas=g=>Math.min(1e4,...D.partidos.filter(p=>(p.liga==='Champions League')===(g==='champions')).map(p=>(Date.parse(p.fecha)-ahora)/36e5).filter(h=>h>0));
  const base=cupo?24/cupo:Infinity; // horas entre consultas si se repartieran por igual
  const pendientes=Object.keys(grupos).map(g=>{const h=horas(g),f=h<6?.5:h<24?1:h<72?2:4;return {g,h,u:(ahora-(C.ultima[g]||0))/36e5/(base*f)}})
    .filter(x=>x.h<1e4&&x.u>=1).sort((a,b)=>b.u-a.u);
  let cambios=false;
  if(!M) console.log('Falta docs/mercados.json: se pedirá una vez');
  const mercados=M||(quedan()>2?await get('markets',{sportId:10}):null);
  if(mercados&&!M) fs.writeFileSync('docs/mercados.json',JSON.stringify(mercados));
  const elegido=pendientes[0];
  if(elegido&&quedan()>0&&mercados){
    const total=mercados.find(m=>+m.handicap===2.5&&/over.?under|total/i.test(m.marketName)&&!/corner|card|book|half|team|asian|player/i.test(m.marketName));
    const dia=n=>new Date(ahora+n*864e5).toISOString().slice(0,10);
    const guardar=l=>{for(const f of l)FX.lista[f.fixtureId]={h:f.participant1Name,a:f.participant2Name,t:f.startTime,tid:f.tournamentId}};
    // nombres de partidos: en caché; como mucho una consulta al día (cada 3 en Champions)
    if(elegido.g==='ligas'&&ahora-FX.t>864e5&&quedan()>1){guardar(await get('fixtures',{sportId:10,from:dia(0),to:dia(9)}));FX.t=ahora}
    if(elegido.g==='champions'&&ahora-FX.cl>3*864e5&&quedan()>1){guardar(await get('fixtures',{tournamentId:7,from:dia(0),to:dia(40)}));FX.cl=ahora}
    for(const [id,f] of Object.entries(FX.lista)) if(Date.parse(f.t)<ahora-864e5) delete FX.lista[id];
    const casas=['bet365'];
    const wina=leerF('docs/casa.json',null);
    if(wina&&!C.wina&&cupo>=6&&elegido.g==='ligas') casas.push(wina);
    const buscar=f=>{const c=D.partidos.filter(p=>Math.abs(Date.parse(p.fecha)-Date.parse(f.t))<72e5)
      .map(p=>[+parecido(p.local.nombre,f.h)+ +parecido(p.visitante.nombre,f.a),p]).sort((x,y)=>y[0]-x[0]);
      return c[0]?.[0]&&c[0][0]!==c[1]?.[0]?c[0][1]:null};
    for(const f of Object.values(FX.lista)){const p=buscar(f);if(p)p.op=true}
    const recibidos=new Set();
    for(const casa of casas){
      if(!quedan())break;
      try{
        const odds=await get('odds-by-tournaments',{tournamentIds:grupos[elegido.g].join(','),bookmaker:casa});
        let n=0;
        for(const o of odds){
          const f=FX.lista[o.fixtureId], B=o.bookmakerOdds?.[casa];
          if(!f||!B?.markets||B.suspended||B.bookmakerIsActive===false) continue;
          const p=buscar(f); if(!p) continue;
          if(casa==='bet365') for(const mk of Object.keys(B.markets)){const i=mercados.find(x=>String(x.marketId)===mk);if(i&&/corner|card|booking|shot|foul|team|home|away/i.test(i.marketName))recibidos.add(i.marketName)}
          const {extra,...c}=leer(p,B.markets,mercados,total);
          if(!c[1]&&!extra.length) continue;
          if(casa==='bet365'){
            const v=p.cuotas?.bet365?p.cuotas:null, valido=v&&(!v.od||v.odv>=4)&&Date.now()-Date.parse(v.hora||0)<864e5;
            const nuevos=Object.fromEntries(Object.entries(c).filter(([,q])=>q));
            p.cuotas={...(valido?v:{}),...nuevos,bet365:true,hora:new Date().toISOString()};
            p.extra=[...extra,...(valido&&p.extra||[]).filter(x=>!extra.some(y=>y.g===x.g&&y.tipo===x.tipo&&y.linea===x.linea))];
          }
          else p.winamax={...c,extra,hora:new Date().toISOString()};
          n++;
        }
        cambios=true; console.log('Partidos con cuota de',casa+':',n);
        if(casa==='bet365') console.log('Mercados de estadísticas que envía Bet365:',[...recibidos].sort().join(' | ')||'ninguno');
        if(casa==='bet365')C.ultima[elegido.g]=ahora; else C.wina=true;
      }catch(e){console.log(casa,e.message)}
    }
  } else console.log('No toca consultar cuotas todavía');
  // solo Bet365 en la columna principal: se quitan las de la fuente secundaria
  for(const p of D.partidos) if(p.cuotas&&!p.cuotas.bet365){delete p.cuotas;cambios=true}
  if(cambios) fs.writeFileSync('docs/data.json',JSON.stringify(D));
  fs.writeFileSync('docs/consumo.json',JSON.stringify(C)); fs.writeFileSync('docs/fx.json',JSON.stringify(FX));
  if(cambios&&process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT,'cambios=si\n');
}catch(e){console.log('OddsPapi:',e.message)}

try{await import('./oddsdirect.mjs')}catch(e){console.log('OddsDirect:',e.message)}

// Predicción combinada: mitad modelo propio, mitad mercado (cuotas sin el margen de la casa)
{
  const D=JSON.parse(fs.readFileSync('docs/data.json'));
  const H=fs.existsSync('docs/historial.json')?JSON.parse(fs.readFileSync('docs/historial.json')):{};
  let n=0;
  for(const p of D.partidos){
    const c=p.cuotas; if(!p.p||!(c?.[1]>1&&c.X>1&&c[2]>1)) continue;
    const inv=[1/c[1],1/c.X,1/c[2]], s=inv[0]+inv[1]+inv[2];
    if(p.puro){p.p=p.puro.p;p.o25=p.puro.o25} p.puro={p:p.p,o25:p.o25};
    p.p=p.p.map((v,i)=>Math.round((v+100*inv[i]/s)/2));
    if(c.mas>1&&c.menos>1) p.o25=Math.round((p.o25+100*(1/c.mas)/(1/c.mas+1/c.menos))/2);
    if(H[p.id]) H[p.id].mez=p.p;
    n++;
  }
  console.log('Predicciones combinadas con el mercado:',n);
  fs.writeFileSync('docs/data.json',JSON.stringify(D)); fs.writeFileSync('docs/historial.json',JSON.stringify(H));
}

// Registro de picks: se apunta uno por partido antes de jugarse (no se cambia después) y se liquida con el resultado
{
  const leer=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d;
  const D=leer('docs/data.json'), H=leer('docs/historial.json',{}), P=leer('docs/picks.json',{});
  for(const p of D.partidos){
    const c=p.cuotas; if(!p.p||P[p.id]||!c?.bet365||Date.parse(p.fecha)<Date.now()) continue;
    const m=[['1',p.p[0],c[1]],['X',p.p[1],c.X],['2',p.p[2],c[2]],['mas',p.o25,c.mas],['menos',100-p.o25,c.menos]]
      .map(([k,pr,q])=>({k,pr,q,v:pr/100*q-1})).filter(x=>x.q&&x.pr>=40&&x.v>=.05&&x.v<=.25).sort((a,b)=>b.v-a.v)[0];
    if(m) P[p.id]={fecha:p.fecha,partido:`${p.local.nombre} - ${p.visitante.nombre}`,k:m.k,cuota:m.q};
  }
  for(const [id,x] of Object.entries(P)){
    const r=H[id]?.marcador; if(x.ok!=null||!r) continue;
    const [a,b]=r.split('-').map(Number);
    x.ok={1:a>b,X:a===b,2:a<b,mas:a+b>2,menos:a+b<3}[x.k];
  }
  fs.writeFileSync('docs/picks.json',JSON.stringify(P));
}

// Apuestas de interés: 5 mejores entre totales del partido y de cada equipo. Se guardan y se comprueban después
try{
  const F='docs/interes.json', leer=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d;
  const D=leer('docs/data.json'), H=leer(F,{});
  const COL={gf:['FTHG','FTAG','goles'],corners:['HC','AC','córners'],tiros:['HS','AS','remates'],puerta:['HST','AST','remates a puerta'],amarillas:['HY','AY','amarillas'],faltas:['HF','AF','faltas']};
  const masDe=(L,lin)=>{let t=Math.exp(-L),x=t;for(let i=1;i<=Math.floor(lin);i++){t*=L/i;x+=t}return 1-x};
  for(const p of D.partidos){
    const a=p.local.est,b=p.visitante.est; if(!a||!b) continue;
    const c=p.cuotas?.bet365?p.cuotas:null, ops=[];
    for(const k of Object.keys(COL)){
      if(!a[k]||!b[k]) continue;
      const l=k==='gf'&&p.xg?p.xg[0]:(a[k][0]+b[k][1])/2, v=k==='gf'&&p.xg?p.xg[1]:(b[k][0]+a[k][1])/2;
      for(const [lado,L,quien] of [[null,l+v,''],['l',l,p.local.nombre],['v',v,p.visitante.nombre]])
        for(let lin=.5;lin<=Math.ceil(L)+6;lin++) for(const tipo of ['over','under']){
          const pr=tipo==='over'?masDe(L,lin):1-masDe(L,lin);
          let cuota=null;
          if(!lado&&c) cuota=k==='gf'&&lin===2.5?c[tipo==='over'?'mas':'menos']:p.extra?.find(x=>x.g===k&&x.tipo===tipo&&x.linea===lin)?.cuota;
          // sin cuota solo valen líneas exigentes (55-75 %); con cuota, desde 55 %
          if(lado&&c) cuota=p.porEquipo?.find(x=>x.g===k&&x.lado===lado&&x.tipo===tipo&&x.linea===lin)?.cuota;
          if(!cuota||cuota<1.2||cuota>3||pr<.55||pr>.9) continue;
          // frecuencia en los últimos 10 de cada equipo implicado
          const frec=(est,total)=>{const v=(est.hist||[]).slice(-10).map(h=>total?(h[k]==null||h[k+'C']==null?null:h[k]+h[k+'C']):h[k]).filter(x=>x!=null);return v.length>=5?v.filter(x=>tipo==='over'?x>lin:x<lin).length/v.length:null};
          const fr=(lado==='l'?[frec(a)]:lado==='v'?[frec(b)]:[frec(a,1),frec(b,1)]).filter(x=>x!=null);
          const media=fr.length?fr.reduce((s,x)=>s+x,0)/fr.length:null;
          if(media!=null&&media<.6) continue;
          if((media==null?pr:(pr+media)/2)*cuota<=1) continue;
          const nota=media==null?pr:(pr+media)/2;
          ops.push({k,lado,tipo,lin,pr:Math.round(pr*100),cuota:cuota||undefined,nota,valor:cuota?nota*cuota-1:null,
            fr:media==null?undefined:Math.round(media*100),
            txt:`${quien?quien+': ':''}${tipo==='over'?'más':'menos'} de ${lin} ${COL[k][2]}`});
        }
    }
    // hasta 5: primero una por estadística y equipo; si faltan, una segunda línea de la misma
    ops.sort((x,y)=>y.nota-x.nota||y.valor-x.valor);
    const veces={}, elegidas=[];
    for(const max of [1,2]) for(const x of ops){
      const id=x.k+x.lado;
      if(elegidas.length<5&&!elegidas.includes(x)&&(veces[id]||0)<max){elegidas.push(x);veces[id]=(veces[id]||0)+1}
    }
    p.top5=elegidas.map(({nota,valor,...x})=>x);
    if(Date.parse(p.fecha)>Date.now()&&!p.top5.length) delete H[p.id];
    if(Date.parse(p.fecha)>Date.now()&&p.top5.length) H[p.id]={liga:p.liga,fecha:p.fecha,partido:`${p.local.nombre} - ${p.visitante.nombre}`,l:a.nom,v:b.nom,ap:p.top5.map(x=>({...x}))};
  }
  console.log('Apuestas de interés con cuota de Bet365:',D.partidos.reduce((n,p)=>n+(p.top5?.filter(x=>x.cuota).length||0),0));
  fs.writeFileSync('docs/data.json',JSON.stringify(D));
  const CSV={'Premier League':'E0','LaLiga':'SP1','Serie A':'I1','Bundesliga':'D1','Ligue 1':'F1'};
  const hoy=new Date(), y=(hoy.getUTCMonth()>=6?hoy.getUTCFullYear():hoy.getUTCFullYear()-1)%100;
  const pendientes=Object.values(H).filter(x=>!x.hecho&&Date.parse(x.fecha)<Date.now());
  for(const liga of new Set(pendientes.map(x=>x.liga))){
    const r=await fetch(`https://www.football-data.co.uk/mmz4281/${y}${y+1}/${CSV[liga]}.csv`); if(!r.ok) continue;
    const [cab,...lin]=(await r.text()).replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(l=>l.split(','));
    const filas=lin.map(l=>Object.fromEntries(cab.map((c,i)=>[c,l[i]])));
    for(const x of pendientes.filter(x=>x.liga===liga)){
      const dia=x.fecha.slice(0,10).split('-').reverse().join('/');
      const f=filas.find(f=>f.HomeTeam===x.l&&f.AwayTeam===x.v&&f.Date===dia); if(!f) continue;
      for(const s of x.ap){
        const [h,v]=COL[s.k]; if(!f[h]||!f[v]) continue;
        s.total=s.lado==='l'?+f[h]:s.lado==='v'?+f[v]:+f[h]+ +f[v];
        s.ok=s.tipo==='over'?s.total>s.lin:s.total<s.lin;
      }
      x.hecho=true;
    }
  }
  fs.writeFileSync(F,JSON.stringify(H));
}catch(e){console.log('Historial de interés:',e.message)}

// TOP 1 de Bet365: se elige y guarda antes del partido, y se comprueba después (bank aparte)
try{
  const leer=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d;
  const D=leer('docs/data.json'), H=leer('docs/top1.json',{}), M=leer('docs/historial.json',{});
  const masDe=(L,lin)=>{let t=Math.exp(-L),x=t;for(let i=1;i<=Math.floor(lin);i++){t*=L/i;x+=t}return 1-x};
  const NOM={gf:'goles',corners:'córners',amarillas:'tarjetas',tiros:'remates'};
  for(const p of D.partidos){
    const c=p.cuotas; if(!c?.bet365||!p.p) continue;
    const a=p.local.est,b=p.visitante.est;
    const o=[['1','Gana '+p.local.nombre,p.p[0],c[1]],['X','Empate',p.p[1],c.X],['2','Gana '+p.visitante.nombre,p.p[2],c[2]],
      ['gf','Más de 2.5 goles',p.o25,c.mas,'over',2.5],['gf','Menos de 2.5 goles',100-p.o25,c.menos,'under',2.5]].map(([k,t,pr,q,tipo,lin])=>({k,t,pr,q,tipo,lin}));
    for(const x of p.extra||[]){
      if(x.g==='btts'){if(x.tipo==='yes')o.push({k:'btts',t:'Ambos marcan',pr:p.btts,q:x.cuota});continue}
      if(x.linea%1!==.5||(x.g==='gf'&&x.linea===2.5)||(x.tipo!=='over'&&x.tipo!=='under')||!NOM[x.g]) continue;
      let L=p.xg[0]+p.xg[1];
      if(x.g!=='gf'){if(!a?.[x.g]||!b?.[x.g])continue;L=(a[x.g][0]+a[x.g][1]+b[x.g][0]+b[x.g][1])/2}
      o.push({k:x.g,tipo:x.tipo,lin:x.linea,q:x.cuota,pr:Math.round(100*(x.tipo==='over'?masDe(L,x.linea):1-masDe(L,x.linea))),t:`${x.tipo==='over'?'Más':'Menos'} de ${x.linea} ${NOM[x.g]}`});
    }
    const m=o.map(x=>({...x,v:x.pr/100*x.q-1})).filter(x=>x.q&&x.q<=5&&x.pr>=35&&x.v>0).sort((x,y)=>(x.v>.25)-(y.v>.25)||y.v-x.v)[0];
    if(Date.parse(p.fecha)<Date.now()) continue;
    p.top1=m||null;
    if(m) H[p.id]={liga:p.liga,fecha:p.fecha,l:a?.nom,v:b?.nom,partido:`${p.local.nombre} - ${p.visitante.nombre}`,k:m.k,tipo:m.tipo,lin:m.lin,t:m.t,cuota:m.q};
  }
  const CSV={'Premier League':'E0','LaLiga':'SP1','Serie A':'I1','Bundesliga':'D1','Ligue 1':'F1'}, COL={corners:['HC','AC'],amarillas:['HY','AY'],tiros:['HS','AS']};
  const hoy=new Date(), y=(hoy.getUTCMonth()>=6?hoy.getUTCFullYear():hoy.getUTCFullYear()-1)%100, tablas={};
  for(const [id,x] of Object.entries(H)){
    if(x.ok!=null||Date.parse(x.fecha)>Date.now()) continue;
    let gl,gv,f;
    if(COL[x.k]){
      if(!CSV[x.liga]) continue;
      tablas[x.liga]??=await fetch(`https://www.football-data.co.uk/mmz4281/${y}${y+1}/${CSV[x.liga]}.csv`).then(r=>r.ok?r.text():'').then(t=>{const [c,...l]=t.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(z=>z.split(','));return l.map(z=>Object.fromEntries(c.map((k,i)=>[k,z[i]])))});
      f=tablas[x.liga].find(f=>f.HomeTeam===x.l&&f.AwayTeam===x.v&&f.Date===x.fecha.slice(0,10).split('-').reverse().join('/'));
      const [h,v]=COL[x.k]; if(!f?.[h]||!f[v]) continue; gl=+f[h];gv=+f[v];
    } else { if(!M[id]?.marcador) continue; [gl,gv]=M[id].marcador.split('-').map(Number); }
    const total=gl+gv;
    x.ok=x.k==='1'?gl>gv:x.k==='X'?gl===gv:x.k==='2'?gl<gv:x.k==='btts'?gl>0&&gv>0:x.tipo==='over'?total>x.lin:total<x.lin;
  }
  fs.writeFileSync('docs/top1.json',JSON.stringify(H)); fs.writeFileSync('docs/data.json',JSON.stringify(D));
}catch(e){console.log('Top 1:',e.message)}
try{await import('./valor.mjs')}catch(e){console.log('Valor:',e.message)}
try{await import('./resolver.mjs')}catch(e){console.log('Resolver:',e.message)}
