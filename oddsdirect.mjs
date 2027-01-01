// Cuotas de bet365 desde OddsDirect (en beta). Complemento: si algo falla, no se cambia nada
import fs from 'node:fs';
const KEY=process.env.ODDSDIRECT_KEY, leer=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d;
const LIGAS={'Premier League':/^england premier league$/i,'LaLiga':/^spain (la ?liga|primera (liga|division))$/i,'Serie A':/^italy serie a$/i,
  'Bundesliga':/^germany bundesliga( 1| i)?$/i,'Ligue 1':/^france ligue 1$/i,'Champions League':/^(uefa |europe )?champions league$/i};
const MERCADOS={'goals over/under':'gf','alternative total goals':'gf','corners':'corners','alternative corners':'corners','cards':'amarillas','alternative cards':'amarillas',
  'total shots':'tiros','alternative total shots':'tiros','total shots on target':'puerta','alternative total shots on target':'puerta'};
let gastadas=0;
const get=async ruta=>{
  if(gastadas>=150) throw new Error('límite por ejecución');
  gastadas++; await new Promise(ok=>setTimeout(ok,600));
  const r=await fetch('https://oddsdirect.dev/api/football/'+ruta,{headers:{'X-API-Key':KEY}});
  if(!r.ok) throw new Error(`HTTP ${r.status} en ${ruta.split('?')[0]}`);
  return r.json();
};
const pal=x=>x.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>2&&!['club','real','deportivo','sporting'].includes(w));
const igual=(a,b)=>pal(a).some(x=>pal(b).some(y=>x.startsWith(y.slice(0,5))||y.startsWith(x.slice(0,5))));
if(KEY) try{
  console.log('OddsDirect: versión 7');
  const D=leer('docs/data.json'), C=leer('docs/od.json',{t:0,partidos:[]}), ahora=Date.now();
  if(C.v!==3||ahora-C.t>6*36e5||!C.partidos.some(f=>Date.parse(f.t)>ahora)){ // lista de partidos: cada 6 horas
    const comps=(await get('competitions')).data, lista=[];
    for(const [liga,re] of Object.entries(LIGAS)){
      const c=comps.find(x=>re.test(x.name)); if(!c){const pais=(liga==='Champions League'?'champions':re.source.slice(1).split(' ')[0]);console.log('OddsDirect: no encuentro',liga,'| parecidas:',comps.filter(x=>x.name.toLowerCase().includes(pais)).map(x=>x.name).slice(0,12).join('; ')||'ninguna','| total',comps.length);continue}
      let cursor='';
      for(let pag=0;pag<5;pag++){
        const r=await get(`fixtures?competition_id=${c.id}&status=scheduled&limit=500${cursor?'&cursor='+encodeURIComponent(cursor):''}`);
        for(const f of r.data) if(Date.parse(f.kickoff)>ahora) lista.push({id:f.fixture_id,liga,h:f.home_team.name,a:f.away_team.name,t:f.kickoff});
        cursor=r.meta?.next_cursor; if(!cursor) break;
      }
    }
    C.t=ahora; C.v=3; C.partidos=lista;
  }
  let n=0, equipo=0, totales=0; const nombres=new Set(), muestras={};
  for(const p of [...D.partidos].sort((a,b)=>a.fecha.localeCompare(b.fecha))){
    const h=(Date.parse(p.fecha)-ahora)/36e5; if(h<=0||h>192) continue;
    const edad=p.cuotas?.odv===7?(ahora-Date.parse(p.cuotas.od))/36e5:1e9; if(edad<(h<12?.4:h<24?1:h<96?3:12)) continue;
    const c=C.partidos.filter(f=>f.liga===p.liga&&Math.abs(Date.parse(f.t)-Date.parse(p.fecha))<72e5).map(f=>[+igual(p.local.nombre,f.h)+ +igual(p.visitante.nombre,f.a),f]).sort((x,y)=>y[0]-x[0]);
    if(!c[0]?.[0]||c[0][0]===c[1]?.[0]) continue;
    const f=c[0][1];
    let filas; try{filas=(await get(`fixtures/${f.id}/odds?available=1`)).data}catch(e){console.log('OddsDirect:',e.message);break}
    const q={}, extra=[], porEquipo=[];
    const num=s=>Number(s.line??s.name.match(/\d+(\.\d+)?/)?.[0]);
    const tresVias=new Set(filas.filter(s=>/exact/i.test(s.name)).map(s=>s.market+'|'+num(s)));
    for(const s of filas){
      if(s.suspended||s.period!=='ft'||s.player||!(s.odds>1)) continue;
      s.odds=Math.round(s.odds*100)/100;
      nombres.add(s.market);
      if(s.market_key==='match_result'){q[s.name==='Draw'?'X':s.name===f.h?1:s.name===f.a?2:'?']=s.odds;continue}
      if(s.market_key==='both_teams_to_score'){if(/^(yes|no)$/i.test(s.name))extra.push({g:'btts',tipo:s.name.toLowerCase(),linea:0,cuota:s.odds});continue}
      // el equipo va en el nombre del mercado ("Brighton Corners"); solo se aceptan mercados exactos
      let base=s.market.toLowerCase(), lado=null;
      if(base.startsWith(f.h.toLowerCase()+' ')){lado='l';base=base.slice(f.h.length+1)}
      else if(base.startsWith(f.a.toLowerCase()+' ')){lado='v';base=base.slice(f.a.length+1)}
      if(MERCADOS[base]){const clave=(lado?'equipo ':'partido ')+base;if((muestras[clave]??=[]).length<2)muestras[clave].push(`${s.name} [${s.line}] ${s.odds}`)}
      const g=MERCADOS[base]; let tipo=(s.name.match(/\b(over|under)\b/i)||[])[1]?.toLowerCase(), lin=s.line??s.name.match(/\d+(\.\d+)?/)?.[0];
      const mas=s.name.match(/(\d+)\s*(\+|or more)/i); if(mas){tipo='over';lin=+mas[1]-.5}
      lin=Number(lin);
      if(!g||!tipo||lin==null||!Number.isFinite(lin)) continue;
      if(!mas&&Number.isInteger(lin)){if(!tresVias.has(s.market+'|'+lin))continue; lin+=tipo==='over'?.5:-.5}
      (lado?porEquipo:extra).push(lado?{g,lado,tipo,linea:lin,cuota:s.odds}:{g,tipo,linea:lin,cuota:s.odds});
    }
    if(!extra.length&&!porEquipo.length&&!(q[1]&&q.X&&q[2])) continue; // respuesta vacía: se deja lo que había
    const completo=q[1]&&q.X&&q[2];
    const anterior=p.cuotas?.bet365?p.cuotas:null;
    const linea=t=>extra.find(x=>x.g==='gf'&&x.linea===2.5&&x.tipo===t)?.cuota??null, iso=new Date().toISOString();
    p.cuotas={1:completo?q[1]:anterior?.[1],X:completo?q.X:anterior?.X,2:completo?q[2]:anterior?.[2],mas:linea('over'),menos:linea('under'),bet365:true,hora:iso,od:iso,odv:7};
    // se suman a las líneas de Bet365 ya guardadas (menos de 24 h y sin el fallo antiguo), no las sustituyen
    const valido=anterior&&(!anterior.od||anterior.odv>=7)&&ahora-Date.parse(anterior.hora||0)<864e5;
    const sumar=(nuevas,viejas)=>[...nuevas,...(valido&&viejas||[]).filter(x=>!nuevas.some(y=>y.g===x.g&&y.tipo===x.tipo&&y.linea===x.linea&&y.lado===x.lado))];
    p.extra=sumar(extra,p.extra); p.porEquipo=sumar(porEquipo,p.porEquipo);
    for(const [k,t] of [['mas','over'],['menos','under']]) if(p.cuotas[k]==null&&valido) p.cuotas[k]=anterior[k]??null;
    totales+=extra.length; p.op=true;
    n++; equipo+=porEquipo.length;
  }
  for(const liga of Object.keys(LIGAS)){
    const f=C.partidos.filter(x=>x.liga===liga).map(x=>x.t).sort();
    console.log('OddsDirect',liga+':',f.length?`${f.length} partidos, del ${f[0].slice(0,10)} al ${f.at(-1).slice(0,10)}`:'ninguno futuro');
  }
  const proximos=D.partidos.filter(p=>{const h=(Date.parse(p.fecha)-ahora)/36e5;return h>0&&h<=96});
  const sin=proximos.filter(p=>!p.porEquipo?.length);
  console.log('OddsDirect cobertura: de',proximos.length,'partidos a menos de 4 días,',proximos.length-sin.length,'tienen cuotas por equipo. Sin ellas:',sin.slice(0,8).map(p=>p.local.nombre+' - '+p.visitante.nombre).join('; ')||'ninguno');
  console.log('OddsDirect: en su lista',C.partidos.length,'partidos · en la web a menos de 4 días',proximos.length);
  if(!n) console.log('OddsDirect ejemplos suyos:',C.partidos.slice(0,3).map(f=>`${f.h} - ${f.a} ${f.t}`).join('; ')||'ninguno','| nuestros:',proximos.slice(0,3).map(p=>`${p.local.nombre} - ${p.visitante.nombre} ${p.fecha}`).join('; ')||'ninguno');
  for(const [k,v] of Object.entries(C.muestras||{})) console.log('OddsDirect formato',k+':',v.join(' · '));
  for(const p of proximos.sort((a,b)=>a.fecha.localeCompare(b.fecha)).slice(0,3)){
    const cuenta=L=>['gf','corners','amarillas','tiros','puerta'].map(g=>g+' '+(L||[]).filter(x=>x.g===g).length).join(', ');
    console.log('OddsDirect detalle',p.local.nombre+' - '+p.visitante.nombre,'| partido:',cuenta(p.extra),'| equipos:',cuenta(p.porEquipo));
  }
  fs.writeFileSync('docs/od.json',JSON.stringify(C));
  if(n){fs.writeFileSync('docs/data.json',JSON.stringify(D)); if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'cambios=si\n')}
  console.log('OddsDirect: partidos actualizados',n,'· líneas de partido',totales,'· líneas por equipo',equipo,'· peticiones',gastadas);
  C.muestras={...C.muestras,...muestras};
  if(nombres.size) console.log('OddsDirect mercados:',[...nombres].filter(x=>/corner|card|booking|shot|foul|team|goals/i.test(x)).join(' | '));
}catch(e){console.log('OddsDirect falló, se mantiene lo anterior:',e.message)}
