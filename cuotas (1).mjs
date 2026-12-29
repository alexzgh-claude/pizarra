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
if(!KEY) console.log('Bet365: falta el secreto ODDS_KEY');
else try{
  const D=JSON.parse(fs.readFileSync('docs/data.json'));
  const F='docs/mercados.json';
  let M=fs.existsSync(F)?JSON.parse(fs.readFileSync(F)):null;
  if(!M){M=await get('markets',{sportId:10});fs.writeFileSync(F,JSON.stringify(M))}
  const total=M.find(m=>+m.handicap===2.5&&/over.?under|total/i.test(m.marketName)&&!/corner|card|book|half|team|asian|player/i.test(m.marketName));
  console.log('Mercado de goles:',total?.marketName||'no encontrado');
  const dia=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
  const fx=await get('fixtures',{sportId:10,from:dia(0),to:dia(8)});
  // Winamax: el identificador exacto se consulta una vez y se guarda
  const FB='docs/casa.json';
  let wina=fs.existsSync(FB)?JSON.parse(fs.readFileSync(FB)):null;
  if(!wina) try{
    const slugs=(await get('bookmakers',{})).map(x=>x.slug).filter(x=>/winamax/i.test(x));
    wina=['winamax.es','winamax.fr','winamax'].find(x=>slugs.includes(x))||slugs[0];
    if(wina) fs.writeFileSync(FB,JSON.stringify(wina)); else console.log('Winamax no está en OddsPapi');
  }catch(e){console.log('Winamax:',e.message)}
  // las cuotas ya capturadas no se pierden si la casa retira el mercado en una consulta posterior
  const clave=x=>[x.g,x.lado||'',x.tipo,x.linea].join('|');
  const unir=(antes,nuevas)=>[...new Map([...(antes||[]),...nuevas].map(x=>[clave(x),x])).values()];
  const usados=new Set(), ids=Object.values(TORNEOS).join(',');
  const leer=(p,m)=>{
    const precio=(mk,out)=>{const x=m[mk]?.outcomes?.[out]?.players?.['0'];return x&&x.active!==false?x.price:null};
    const sale=nombre=>total?.outcomes?.find(x=>new RegExp(nombre,'i').test(x.outcomeName))?.outcomeId;
    const extra=new Map();
    // totales del partido y de cada equipo (Team 1 = local, Team 2 = visitante)
    const GRUPO={corners:'corners',bookings:'amarillas','yellow cards':'amarillas',shots:'tiros'};
    // las tarjetas amarillas van al final para que manden sobre "bookings": el resultado se liquida con amarillas
    const orden=Object.keys(m).map(mk=>[mk,M.find(x=>String(x.marketId)===mk)]).filter(x=>x[1]).sort((a,b)=>/^yellow/i.test(a[1].marketName)-/^yellow/i.test(b[1].marketName));
    for(const [mk,info] of orden){
      const nom=info.marketName;
      const t=nom.match(/^(?:(corners|bookings|yellow cards|shots) - )?over under(?: team ([12]))?( full time| \(incl\. overtime(?: and penalties)?\))?$/i);
      let g=null,lado=null;
      if(t){
        g=t[1]?GRUPO[t[1].toLowerCase()]:'gf'; lado=t[2]?(t[2]==='1'?'l':'v'):null;
        // con prórroga solo vale en ligas (no la hay) o si no existe la versión de 90 minutos
        if(/incl/i.test(t[3]||'')&&(p.liga==='Champions League'||(!lado&&g!=='amarillas'))) g=null;
      } else if(/^both teams to score( full time)?$/i.test(nom)) g='btts';
      if(!g) continue; usados.add(nom);
      for(const o of info.outcomes||[]){
        const cuota=precio(mk,o.outcomeId), tipo=(o.outcomeName.match(/over|under|yes|no/i)||[])[0]?.toLowerCase();
        if(cuota&&tipo){const x={g,tipo,linea:+info.handicap,cuota,...(lado&&{lado})};extra.set(clave(x),x)}
      }
    }
    return {1:precio(101,101),X:precio(101,102),2:precio(101,103),mas:precio(total?.marketId,sale('over')),menos:precio(total?.marketId,sale('under')),extra:[...extra.values()]};
  };
  const deJugador=new Set();
  // la Champions se juega a más de 8 días vista: sus partidos se piden aparte
  try{fx.push(...await get('fixtures',{tournamentId:7,from:dia(0),to:dia(40)}))}catch(e){console.log('Champions:',e.message)}
  for(const casa of ['bet365',wina].filter(Boolean)){
    let n=0; const asignados=new Set();
    try{
      // una sola petición para las cinco ligas
      const pedir=t=>get('odds-by-tournaments',{tournamentIds:t,bookmaker:casa});
      // máximo 5 ligas por petición
      const t=Object.values(TORNEOS), odds=[];
      for(let i=0;i<t.length;i+=5) try{odds.push(...await pedir(t.slice(i,i+5).join(',')))}catch(e){console.log(casa,e.message)}
      for(const o of odds){
        const f=fx.find(f=>f.fixtureId===o.fixtureId), m=o.bookmakerOdds?.[casa]?.markets;
        if(!f||!m) continue;
        const liga=Object.keys(TORNEOS).find(k=>TORNEOS[k]===o.tournamentId);
        // se elige el partido que más coincide; si hay empate no se asigna ninguno
        const cand=D.partidos.filter(p=>(!liga||p.liga===liga)&&Math.abs(Date.parse(p.fecha)-Date.parse(f.startTime))<72e5)
          .map(p=>[+parecido(p.local.nombre,f.participant1Name)+ +parecido(p.visitante.nombre,f.participant2Name),p]).sort((x,y)=>y[0]-x[0]);
        const p=cand[0]?.[0]&&cand[0][0]!==cand[1]?.[0]?cand[0][1]:null;
        if(!p) continue;
        // solo para saber qué mercados de jugador devuelve la casa
        for(const mk of Object.keys(m)){const i=M.find(x=>String(x.marketId)===mk);if(i&&(/player|scorer/i.test(i.marketName)||Object.values(m[mk].outcomes||{}).some(o=>Object.keys(o.players||{}).some(k=>k!=='0'))))deJugador.add(i.marketName)}
        // cuotas de faltas por jugador, si la casa las devuelve
        if(casa==='bet365') for(const mk of Object.keys(m)){
          const info=M.find(x=>String(x.marketId)===mk); if(!info||!/foul/i.test(info.marketName)) continue;
          for(const [oid,o] of Object.entries(m[mk].outcomes||{})){
            const nombre=info.outcomes?.find(x=>String(x.outcomeId)===oid)?.outcomeName||'';
            for(const [k,j] of Object.entries(o.players||{})){
              if(k==='0'||!j.playerName||!j.price||j.active===false||/under|^no$/i.test(nombre)) continue;
              const mas=nombre.match(/(\d)\s*\+/), linea=+info.handicap||(mas?+mas[1]-.5:.5);
              (p.jug??=[]).push({n:j.playerName,t:/drawn|won|suffered|be fouled/i.test(info.marketName)?1:0,linea,cuota:j.price});
            }
          }
        }
        const {extra,...c}=leer(p,m);
        asignados.add(f.fixtureId);
        // un mercado que no venga esta vez conserva su última cuota
        const viejas=casa==='bet365'?(p.cuotas?.bet365?p.cuotas:{}):p.winamax||{};
        for(const k of Object.keys(c)) c[k]??=viejas[k]??null;
        if(casa==='bet365'){p.cuotas={...c,bet365:true};p.extra=unir(p.extra,extra)}
        else p.winamax={...c,extra:unir(p.winamax?.extra,extra)};
        n++;
      }
    }catch(e){console.log(casa,e.message)}
    console.log('Partidos con cuota de',casa+':',n,Object.fromEntries(Object.keys(TORNEOS).map(l=>[l,D.partidos.filter(p=>p.liga===l&&(casa==='bet365'?p.cuotas?.bet365:p.winamax)).length])));
  }
  console.log('Mercados de jugador:',[...deJugador].join(' | ')||'ninguno');
  fs.writeFileSync('docs/data.json',JSON.stringify(D));
  console.log('Mercados de faltas que existen:',M.filter(x=>/foul/i.test(x.marketName)).map(x=>x.marketName).slice(0,12).join(' | ')||'ninguno');
  console.log('Cuotas de faltas por jugador:',D.partidos.reduce((s,p)=>s+(p.jug?.length||0),0));
  console.log('Mercados comparados:',[...usados].join(' | '));
}catch(e){console.log('Bet365:',e.message)}

// Predicción combinada: mitad modelo propio, mitad mercado (cuotas sin el margen de la casa)
{
  const D=JSON.parse(fs.readFileSync('docs/data.json'));
  const H=fs.existsSync('docs/historial.json')?JSON.parse(fs.readFileSync('docs/historial.json')):{};
  let n=0;
  for(const p of D.partidos){
    const c=p.cuotas; if(!p.p||!(c?.[1]>1&&c.X>1&&c[2]>1)) continue;
    const inv=[1/c[1],1/c.X,1/c[2]], s=inv[0]+inv[1]+inv[2];
    p.puro={p:p.p,o25:p.o25};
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
          if(c) cuota=!lado&&k==='gf'&&lin===2.5?c[tipo==='over'?'mas':'menos']:p.extra?.find(x=>x.g===k&&(x.lado||null)===lado&&x.tipo===tipo&&x.linea===lin)?.cuota;
          // sin cuota solo valen líneas exigentes (55-75 %); con cuota, desde 55 %
          if(pr<.55||pr>(cuota?.9:.75)) continue;
          // frecuencia en los últimos 10 de cada equipo implicado
          const frec=(est,total)=>{const v=(est.hist||[]).slice(-10).map(h=>total?(h[k]==null||h[k+'C']==null?null:h[k]+h[k+'C']):h[k]).filter(x=>x!=null);return v.length>=5?v.filter(x=>tipo==='over'?x>lin:x<lin).length/v.length:null};
          const fr=(lado==='l'?[frec(a)]:lado==='v'?[frec(b)]:[frec(a,1),frec(b,1)]).filter(x=>x!=null);
          const media=fr.length?fr.reduce((s,x)=>s+x,0)/fr.length:null;
          if(media!=null&&media<.6) continue;
          const nota=media==null?pr:(pr+media)/2;
          ops.push({k,lado,tipo,lin,pr:Math.round(pr*100),cuota:cuota||undefined,nota,valor:cuota?nota*cuota-1:null,
            fr:media==null?undefined:Math.round(media*100),
            txt:`${quien?quien+': ':''}${tipo==='over'?'más':'menos'} de ${lin} ${COL[k][2]}`});
        }
    }
    // una por estadística. La de un equipo solo gana a la del partido si es claramente mejor (5 puntos),
    // salvo que la del partido tenga cuota con valor positivo
    const orden=(x,y)=>(y.valor>0)-(x.valor>0)||!!y.cuota-!!x.cuota||y.nota-x.nota;
    p.top5=Object.keys(COL).map(k=>{
      const total=ops.filter(x=>x.k===k&&!x.lado).sort(orden)[0], equipo=ops.filter(x=>x.k===k&&x.lado).sort(orden)[0];
      if(!equipo) return total;
      return !total||(equipo.cuota&&!total.cuota)||(!(total.valor>0)&&!!equipo.cuota===!!total.cuota&&equipo.nota>=total.nota+.05)?equipo:total;
    }).filter(Boolean).sort(orden).slice(0,5).map(({nota,valor,...x})=>x);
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
    for(const x of (p.extra||[]).filter(x=>!x.lado)){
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
