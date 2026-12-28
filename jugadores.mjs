// Estadísticas por jugador desde el feed público de ESPN (no oficial, sin clave; puede cambiar sin aviso)
import fs from 'node:fs';
const LIGAS={'eng.1':'Premier League','esp.1':'LaLiga','ita.1':'Serie A','ger.1':'Bundesliga','fra.1':'Ligue 1','por.1':'Liga Portugal','esp.2':'LaLiga Hypermotion'};
const K=['foulsCommitted','foulsSuffered','offsides','totalShots','shotsOnTarget','totalGoals','goalAssists','yellowCards','redCards','saves'];
const F='docs/jugadores-cache.json', cache=fs.existsSync(F)?JSON.parse(fs.readFileSync(F)):{};
const get=async u=>{const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
const d=new Date(), año=d.getUTCMonth()>=6?d.getUTCFullYear():d.getUTCFullYear()-1;
const dia=x=>x.toISOString().slice(0,10).replaceAll('-','');
let nuevos=0;
for(const code of Object.keys(LIGAS)){
  const base=`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}`;
  // día a día: ESPN rechaza (HTTP 400) la consulta por rangos
  let fallos=0;
  const fallo=(u,e)=>{if(fallos++<3)console.log('Jugadores, fallo:',e.message,u)};
  const inicio=Object.values(cache).some(x=>x.v===2&&x.liga===LIGAS[code])?Date.now()-10*864e5:Date.UTC(año,7,1);
  for(let t=inicio;t<=Date.now()&&fallos<20;t+=864e5){
    const lista=`${base}/scoreboard?dates=${dia(new Date(t))}`;
    let events=[];
    try{events=(await get(lista)).events||[]}catch(e){fallo(lista,e)}
    for(const e of events){
      if(cache[e.id]?.v===2||!e.status?.type?.completed) continue;
      const u=`${base}/summary?event=${e.id}`;
      try{
        const s=await get(u), filas=[];
        for(const q of s.rosters||[]) for(const p of q.roster||[]){
          const st=Object.fromEntries((p.stats||[]).map(x=>[x.name,x.value]));
          if(st.appearances) filas.push([p.athlete.id,p.athlete.displayName,q.team.displayName,...K.map(k=>st[k]??0)]);
        }
        if(filas.length){cache[e.id]={v:2,liga:LIGAS[code],fecha:e.date||'0',filas};nuevos++}
      }catch(err){fallo(u,err)}
    }
    await new Promise(ok=>setTimeout(ok,120));
  }
}
const J={};
for(const {liga,filas,fecha} of Object.values(cache).sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)))) for(const [id,nombre,equipo,...v] of filas){
  const j=J[liga+id]??={liga,nombre,equipo,pj:0,t:K.map(()=>0),ult:[],hist:[],id};
  const rival=filas.find(x=>x[2]!==equipo)?.[2]||'';
  j.hist=[...j.hist,[String(fecha).slice(5,10).split('-').reverse().join('/'),rival,...v]].slice(-20);
  j.equipo=equipo;j.pj++;j.ult=[...j.ult,v].slice(-10);K.forEach((_,i)=>j.t[i]+=v[i]??0);
}
fs.writeFileSync(F,JSON.stringify(cache));
fs.writeFileSync('docs/jugadores.json',JSON.stringify(Object.values(J).map(({ult,...j})=>({...j,t:j.t.map(x=>+(x/j.pj).toFixed(2)),pj10:ult.length,u:K.map((_,i)=>+(ult.reduce((s,v)=>s+(v[i]??0),0)/ult.length).toFixed(2))}))));
console.log('Partidos nuevos con jugadores:',nuevos,'· jugadores:',Object.keys(J).length);
