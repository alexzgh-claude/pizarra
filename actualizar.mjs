import fs from 'node:fs';
const TOKEN=process.env.FOOTBALL_TOKEN;
if(!TOKEN) throw new Error('Falta FOOTBALL_TOKEN');
const LIGAS={PL:'Premier League',PD:'LaLiga',SA:'Serie A',BL1:'Bundesliga',FL1:'Ligue 1',CL:'Champions League'};
const read=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d;
const hist=read('docs/historial.json',{}), partidos=[], ahora=Date.now();
const pois=(l,k)=>{let p=Math.exp(-l);for(let i=1;i<=k;i++)p*=l/i;return p};

// Pondera más lo reciente (vida media 90 días), separa casa y fuera y corrige marcadores bajos (Dixon-Coles).
function predecir(previas,hid,aid,cuando,cfg){
  let W=0,L=0,V=0;const h={j:0,f:0,c:0},a={j:0,f:0,c:0};
  for(const m of previas){
    const w=.5**((cuando-Date.parse(m.utcDate))/(cfg.vida*864e5)),x=m.score.fullTime.home,y=m.score.fullTime.away;
    W+=w;L+=w*x;V+=w*y;
    if(m.homeTeam.id===hid){h.j+=w;h.f+=w*x;h.c+=w*y}
    if(m.awayTeam.id===aid){a.j+=w;a.f+=w*y;a.c+=w*x}
  }
  const mL=W?L/W:1.5,mV=W?V/W:1.2,k=cfg.k,fz=(g,j,med)=>(g+k*med)/(j+k)/med;
  const lh=mL*fz(h.f,h.j,mL)*fz(a.c,a.j,mL), la=mV*fz(a.f,a.j,mV)*fz(h.c,h.j,mV),rho=cfg.rho;
  const P=[0,0,0];let o15=0,o25=0,o35=0,btts=0,tot=0;const s=[];
  for(let i=0;i<11;i++)for(let j=0;j<11;j++){
    const tau=i+j===0?1-lh*la*rho:i===0&&j===1?1+lh*rho:i===1&&j===0?1+la*rho:i===1&&j===1?1-rho:1;
    const p=pois(lh,i)*pois(la,j)*tau;tot+=p;P[i>j?0:i===j?1:2]+=p;
    if(i+j>1)o15+=p;if(i+j>2)o25+=p;if(i+j>3)o35+=p;if(i&&j)btts+=p;s.push([p,`${i}-${j}`]);
  }
  const pc=v=>Math.round(v/tot*100);
  return {p:P.map(pc),o15:pc(o15),o25:pc(o25),o35:pc(o35),btts:pc(btts),xg:[+lh.toFixed(2),+la.toFixed(2)],
    marcadores:s.sort((x,y)=>y[0]-x[0]).slice(0,3).map(x=>x[1])};
}
const prueba={n:0,modelo:0,base:0};

const DATOS={}, casos=[];
const res=q=>{const {home:x,away:y}=q.score.fullTime;return x>y?0:x===y?1:2};
const brier=(p,m)=>p.reduce((t,v,i)=>t+(v-(i===res(m)))**2,0);
for(const code of Object.keys(LIGAS)){
  let r=await fetch(`https://api.football-data.org/v4/competitions/${code}/matches`,{headers:{'X-Auth-Token':TOKEN}});
  if(r.status>=500){await new Promise(ok=>setTimeout(ok,15000));r=await fetch(`https://api.football-data.org/v4/competitions/${code}/matches`,{headers:{'X-Auth-Token':TOKEN}});} // fallo pasajero del servidor: reintentar
  if(!r.ok){console.log('Liga omitida:',code,'HTTP',r.status);DATOS[code]=[];await new Promise(ok=>setTimeout(ok,7000));continue}
  DATOS[code]=(await r.json()).matches;
  const fin=DATOS[code].filter(m=>m.status==='FINISHED');
  for(const m of fin){
    const prev=fin.filter(q=>Date.parse(q.utcDate)<Date.parse(m.utcDate));
    if(prev.length>=40) casos.push({m,prev});
  }
  await new Promise(ok=>setTimeout(ok,7000));
}
casos.sort((a,b)=>a.m.utcDate.localeCompare(b.m.utcDate));
const corte=Math.floor(casos.length*.7), ajustar=casos.slice(0,corte), validar=casos.slice(corte);
const probs=(c,cfg)=>predecir(c.prev,c.m.homeTeam.id,c.m.awayTeam.id,Date.parse(c.m.utcDate),cfg).p.map(v=>v/100);
const error=(lista,cfg)=>lista.reduce((t,c)=>t+brier(probs(c,cfg),c.m),0)/lista.length;
let CFG={vida:90,k:5,rho:-.1}, mejor=Infinity;
if(ajustar.length>=100) for(const vida of [45,90,180,1e5]) for(const k of [3,6,10,15]) for(const rho of [0,-.05,-.1]){
  const e=error(ajustar,{vida,k,rho}); if(e<mejor){mejor=e;CFG={vida,k,rho};}
}
if(validar.length){
  prueba.n=validar.length;
  for(const c of validar){
    const ref=[0,1,2].map(i=>c.prev.filter(q=>res(q)===i).length/c.prev.length);
    prueba.modelo+=brier(probs(c,CFG),c.m); prueba.base+=brier(ref,c.m);
  }
}
console.log('Parámetros',CFG);

// Estadísticas por equipo (córners, tiros, faltas, tarjetas) de football-data.co.uk
const GLOBAL={}; // estadísticas de liga, para reutilizarlas en la Champions
const CSV={PL:'E0',PD:'SP1',SA:'I1',BL1:'D1',FL1:'F1'}, equipos=[];
const hoy=new Date(), y0=(hoy.getUTCMonth()>=6?hoy.getUTCFullYear():hoy.getUTCFullYear()-1)%100;
async function estadisticas(code){
  const r=await fetch(`https://www.football-data.co.uk/mmz4281/${y0}${y0+1}/${CSV[code]}.csv`);
  if(!r.ok) throw new Error('HTTP '+r.status);
  const [cab,...lin]=(await r.text()).replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(l=>l.split(','));
  const filas=lin.map(l=>Object.fromEntries(cab.map((c,i)=>[c,l[i]]))).filter(f=>f.HomeTeam);
  // Los nombres difieren entre fuentes: se emparejan por fecha y resultado
  const votos={}, voto=(id,n,w)=>{votos[id]??={};votos[id][n]=(votos[id][n]||0)+w};
  for(const m of DATOS[code].filter(m=>m.status==='FINISHED')){
    const dia=m.utcDate.slice(0,10).split('-').reverse().join('/');
    const c=filas.filter(f=>f.Date===dia&&+f.FTHG===m.score.fullTime.home&&+f.FTAG===m.score.fullTime.away);
    for(const f of c){voto(m.homeTeam.id,f.HomeTeam,1/c.length);voto(m.awayTeam.id,f.AwayTeam,1/c.length)}
  }
  const col={gf:['FTHG','FTAG'],tiros:['HS','AS'],puerta:['HST','AST'],corners:['HC','AC'],faltas:['HF','AF'],amarillas:['HY','AY'],rojas:['HR','AR']};
  const out={};
  for(const [id,v] of Object.entries(votos)){
    const nom=Object.entries(v).sort((a,b)=>b[1]-a[1])[0][0];
    const jug=filas.filter(f=>f.HomeTeam===nom||f.AwayTeam===nom);
    const media=lista=>{const e={};
    for(const [k,[h,a]] of Object.entries(col)){
      let favor=0,contra=0,n=0;
      for(const f of lista){
        const local=f.HomeTeam===nom, x=f[local?h:a], z=f[local?a:h];
        if(x!==''&&x!=null&&z!==''&&z!=null){favor+=+x;contra+=+z;n++}
      }
      e[k]=n?[+(favor/n).toFixed(2),+(contra/n).toFixed(2)]:null;
    }
    return e};
    const e={j:jug.length,nom,...media(jug),u10:media(jug.slice(-10))};
    // partido a partido (últimos 20) para el gráfico
    e.hist=jug.slice(-20).map(f=>{const l=f.HomeTeam===nom,h={f:f.Date.slice(0,5),r:l?f.AwayTeam:f.HomeTeam,c:l?1:0};
      for(const [k,[x,y]] of Object.entries(col)) {h[k]=f[x]!==''&&f[x]!=null?+f[l?x:y]:null;h[k+'C']=f[x]!==''&&f[x]!=null?+f[l?y:x]:null} return h});
    out[id]=e;
  }
  return out;
}

// Otras ligas europeas (football-data.co.uk) para los equipos de Champions de fuera de las cinco grandes
const ALIAS={'Sporting CP':'Sp Lisbon','PSV':'PSV Eindhoven','Union SG':'St. Gilloise','Olympiacos':'Olympiakos'};
let otras=null;
async function deOtraLiga(nombre){
  if(!otras){
    otras=[];const y=(new Date().getUTCMonth()>=6?new Date().getUTCFullYear():new Date().getUTCFullYear()-1)%100;
    for(const c of ['N1','B1','P1','T1','G1','SC0']) try{
      const r=await fetch(`https://www.football-data.co.uk/mmz4281/${y}${y+1}/${c}.csv`);if(!r.ok)continue;
      const [cab,...l]=(await r.text()).replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(x=>x.split(','));
      otras.push(...l.map(x=>Object.fromEntries(cab.map((k,i)=>[k,x[i]]))).filter(f=>f.HomeTeam&&f.FTHG));
    }catch(e){console.log('Otras ligas',c,e.message)}
  }
  const pal=x=>x.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>2&&!['club','sporting','united','city'].includes(w));
  const buscado=pal(nombre);
  const cand=[...new Set(otras.map(f=>f.HomeTeam))].map(n=>[n===ALIAS[nombre]||n===nombre?9:pal(n).filter(a=>buscado.some(b=>a.startsWith(b.slice(0,5))||b.startsWith(a.slice(0,5)))).length,n]).sort((a,b)=>b[0]-a[0]);
  if(!cand[0]?.[0]||cand[0][0]===cand[1]?.[0]) return null;
  const nom=cand[0][1], jug=otras.filter(f=>f.HomeTeam===nom||f.AwayTeam===nom);
  const COL={gf:['FTHG','FTAG'],tiros:['HS','AS'],puerta:['HST','AST'],corners:['HC','AC'],faltas:['HF','AF'],amarillas:['HY','AY'],rojas:['HR','AR']};
  const media=lista=>Object.fromEntries(Object.entries(COL).map(([k,[h,a]])=>{let x=0,z=0,n=0;for(const f of lista){const l=f.HomeTeam===nom;if(f[h]&&f[a]){x+=+f[l?h:a];z+=+f[l?a:h];n++}}return [k,n?[+(x/n).toFixed(2),+(z/n).toFixed(2)]:null]}));
  const hist=jug.slice(-20).map(f=>{const l=f.HomeTeam===nom,o={f:f.Date.slice(0,5),r:l?f.AwayTeam:f.HomeTeam,c:l?1:0};for(const [k,[h,a]] of Object.entries(COL)){o[k]=f[h]?+f[l?h:a]:null;o[k+'C']=f[h]?+f[l?a:h]:null}return o});
  return {j:jug.length,nom,...media(jug),u10:media(jug.slice(-10)),hist};
}
for(const [code,liga] of Object.entries(LIGAS)){
  const matches=DATOS[code];
  let EST={};
  try{if(CSV[code])EST=await estadisticas(code)}catch(e){console.log('Sin estadísticas de',code,e.message)}
  Object.assign(GLOBAL,EST);
  const nombres={}, escudos={};
  for(const m of matches) for(const q of [m.homeTeam,m.awayTeam]) if(q.id){nombres[q.id]=q.shortName||q.name;escudos[q.id]=q.crest}
  for(const [id,e] of Object.entries(EST)) equipos.push({liga,nombre:nombres[id],escudo:escudos[id],...e});
  // Champions: datos de liga si el equipo juega en las cinco grandes; si no, solo goles en Champions
  if(code==='CL') for(const id of Object.keys(nombres)){
    let g=GLOBAL[id]||await deOtraLiga(nombres[id]);
    if(!g){
      const L=matches.filter(m=>m.status==='FINISHED'&&(m.homeTeam.id==id||m.awayTeam.id==id));
      const media=k=>+(L.reduce((s,m)=>s+((m.homeTeam.id==id)===(k===0)?m.score.fullTime.home:m.score.fullTime.away),0)/(L.length||1)).toFixed(2);
      g={j:L.length,gf:[media(0),media(1)]};
    }
    equipos.push({liga,nombre:nombres[id],escudo:escudos[id],...g});
  }
  const fin=matches.filter(m=>m.status==='FINISHED').sort((a,b)=>a.utcDate.localeCompare(b.utcDate));
  const T={}, team=id=>T[id]??={j:0,gf:0,gc:0,pts:0,btts:0,cero:0,o25:0,forma:[],elo:1500};
  let gl=0,gv=0;
  for(const m of fin){
    const x=m.score.fullTime.home,y=m.score.fullTime.away,h=team(m.homeTeam.id),a=team(m.awayTeam.id);
    gl+=x;gv+=y;
    for(const [t,f,c] of [[h,x,y],[a,y,x]]){
      t.j++;t.gf+=f;t.gc+=c;t.pts+=f>c?3:f===c?1:0;
      if(f&&c)t.btts++; if(!c)t.cero++; if(f+c>2)t.o25++;
      t.forma=[...t.forma,f>c?'V':f===c?'E':'D'].slice(-5);
    }
    const esp=1/(1+10**((a.elo-h.elo-60)/400)), res=x>y?1:x===y?.5:0, d=20*(res-esp);
    h.elo+=d;a.elo-=d;
    const p=hist[m.id]; if(p){p.real=x>y?0:x===y?1:2;p.marcador=`${x}-${y}`;}
  }
  for(const m of matches){
    const t=Date.parse(m.utcDate);
    if(!['SCHEDULED','TIMED'].includes(m.status)||t<ahora||t>ahora+(code==='CL'?40:21)*864e5) continue;
    const h=team(m.homeTeam.id),a=team(m.awayTeam.id);
    const pred=predecir(fin,m.homeTeam.id,m.awayTeam.id,t,CFG);
    const ficha=(q,info)=>({...info,nombre:q.shortName||q.name,elo:Math.round(info.elo),est:EST[q.id]||GLOBAL[q.id]||null,escudo:q.crest||null});
    const base={id:m.id,liga,fecha:m.utcDate,local:ficha(m.homeTeam,h),visitante:ficha(m.awayTeam,a),...pred};
    partidos.push(base);
    hist[m.id]={liga,fecha:m.utcDate,partido:`${base.local.nombre} - ${base.visitante.nombre}`,p:pred.p};
  }
}
// Cuotas de Bet365 de los próximos partidos (foto de football-data.co.uk, no en directo)
try{
  const r=await fetch('https://www.football-data.co.uk/fixtures.csv');
  if(!r.ok) throw new Error('HTTP '+r.status);
  const [cab,...lin]=(await r.text()).replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(l=>l.split(','));
  const filas=lin.map(l=>Object.fromEntries(cab.map((c,i)=>[c,l[i]])));
  for(const p of partidos){
    const f=filas.find(f=>f.HomeTeam===p.local.est?.nom&&f.AwayTeam===p.visitante.est?.nom);
    if(f) p.cuotas={1:+f.B365H,X:+f.B365D,2:+f.B365A,mas:+f['B365>2.5'],menos:+f['B365<2.5']};
  }
  console.log('Partidos con cuota:',partidos.filter(p=>p.cuotas).length);
}catch(e){console.log('Sin cuotas',e.message)}
// H2H y últimos 10: cuatro temporadas de liga de football-data.co.uk
for(const [code,liga] of Object.entries(LIGAS)){
  const filas=[];
  for(let y=y0-3;y<=y0;y++) try{
    const r=await fetch(`https://www.football-data.co.uk/mmz4281/${y}${y+1}/${CSV[code]}.csv`); if(!r.ok) continue;
    const [cab,...lin]=(await r.text()).replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(l=>l.split(','));
    for(const l of lin){
      const f=Object.fromEntries(cab.map((c,i)=>[c,l[i]])); if(!f.HomeTeam||!f.FTHG) continue;
      const [d,m,a]=f.Date.split('/');
      filas.push({f:`${a.length===2?'20'+a:a}-${m}-${d}`,l:f.HomeTeam,v:f.AwayTeam,gl:+f.FTHG,gv:+f.FTAG});
    }
  }catch(e){console.log('H2H',code,y,e.message)}
  filas.sort((a,b)=>b.f.localeCompare(a.f));
  for(const p of partidos.filter(p=>p.liga===liga)){
    const a=p.local.est?.nom,b=p.visitante.est?.nom; if(!a||!b) continue;
    p.h2h=filas.filter(x=>(x.l===a&&x.v===b)||(x.l===b&&x.v===a)).slice(0,8);
    for(const [q,n] of [[p.local,a],[p.visitante,b]]) q.ultimos=filas.filter(x=>x.l===n||x.v===n).slice(0,10);
  }
}
for(const p of partidos.filter(p=>p.liga==='Champions League')) for(const q of [p.local,p.visitante]) if(!q.est){
  const e=equipos.find(e=>e.liga===p.liga&&e.nombre===q.nombre); if(e?.tiros) q.est=e;
}
partidos.sort((a,b)=>a.fecha.localeCompare(b.fecha));
// conservar las últimas cuotas de Bet365 y Winamax: si OddsPapi falla, no desaparecen
for(const p of partidos){
  const v=read('docs/data.json',{}).partidos?.find(x=>x.id===p.id); if(!v) continue;
  if(v.cuotas?.bet365){p.cuotas=v.cuotas;p.extra=v.extra;p.porEquipo=v.porEquipo;p.op=v.op}
  if(v.winamax&&Date.now()-Date.parse(v.winamax.hora||0)<864e5) p.winamax=v.winamax; // caducan a las 24 h
}
fs.writeFileSync('docs/data.json',JSON.stringify({actualizado:new Date().toISOString(),partidos,equipos,prueba:prueba.n?{n:prueba.n,modelo:prueba.modelo/prueba.n,base:prueba.base/prueba.n}:null}));
fs.writeFileSync('docs/historial.json',JSON.stringify(hist));
console.log(`${partidos.length} partidos`);
try{await import('./jugadores.mjs')}catch(e){console.log('Sin datos de jugadores',e.message)}
await import('./cuotas.mjs');
