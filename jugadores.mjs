// Estadísticas por jugador desde el feed público de ESPN (no oficial, sin clave; puede cambiar sin aviso)
import fs from 'node:fs';
const LIGAS={'eng.1':'Premier League','esp.1':'LaLiga','ita.1':'Serie A','ger.1':'Bundesliga','fra.1':'Ligue 1'};
const K=['foulsCommitted','foulsSuffered','offsides','totalShots','shotsOnTarget','totalGoals','goalAssists','yellowCards','redCards'];
const F='docs/jugadores-cache.json', cache=fs.existsSync(F)?JSON.parse(fs.readFileSync(F)):{};
const get=async u=>{const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
const d=new Date(), año=d.getUTCMonth()>=6?d.getUTCFullYear():d.getUTCFullYear()-1;
const dia=x=>x.toISOString().slice(0,10).replaceAll('-','');
let nuevos=0;
for(const code of Object.keys(LIGAS)){
  const base=`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}`;
  try{
    // mes a mes, para no superar el límite de partidos por respuesta
    for(let m=new Date(Date.UTC(año,7,1));m<=d;m=new Date(Date.UTC(m.getUTCFullYear(),m.getUTCMonth()+1,1))){
      const fin=new Date(Date.UTC(m.getUTCFullYear(),m.getUTCMonth()+1,0));
      const {events=[]}=await get(`${base}/scoreboard?dates=${dia(m)}-${dia(fin)}&limit=200`);
      for(const e of events){
        if(cache[e.id]?.fecha||!e.status?.type?.completed) continue;
        const s=await get(`${base}/summary?event=${e.id}`);
        const filas=[];
        for(const t of s.rosters||[]) for(const p of t.roster||[]){
          const st=Object.fromEntries((p.stats||[]).map(x=>[x.name,x.value]));
          if(st.appearances) filas.push([p.athlete.id,p.athlete.displayName,t.team.displayName,...K.map(k=>st[k]??0)]);
        }
        if(filas.length){cache[e.id]={liga:LIGAS[code],fecha:e.date||'0',filas};nuevos++}
        await new Promise(ok=>setTimeout(ok,150));
      }
    }
  }catch(e){console.log('Jugadores, fallo en',code,e.message)}
}
const J={};
for(const {liga,filas} of Object.values(cache).sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)))) for(const [id,nombre,equipo,...v] of filas){
  const j=J[liga+id]??={liga,nombre,equipo,pj:0,t:K.map(()=>0),ult:[]};
  j.equipo=equipo;j.pj++;j.ult=[...j.ult,v].slice(-10);v.forEach((x,i)=>j.t[i]+=x);
}
fs.writeFileSync(F,JSON.stringify(cache));
fs.writeFileSync('docs/jugadores.json',JSON.stringify(Object.values(J).map(({ult,...j})=>({...j,t:j.t.map(x=>+(x/j.pj).toFixed(2)),pj10:ult.length,u:K.map((_,i)=>+(ult.reduce((s,v)=>s+v[i],0)/ult.length).toFixed(2))}))));
console.log('Partidos nuevos con jugadores:',nuevos,'· jugadores:',Object.keys(J).length);
