// Comprueba en el servidor las apuestas de interés terminadas (ESPN), para que todos los visitantes vean lo mismo
import fs from 'node:fs';
const F='docs/interes.json';
const ESPN={'Premier League':'eng.1','LaLiga':'esp.1','Serie A':'ita.1','Bundesliga':'ger.1','Ligue 1':'fra.1','Champions League':'uefa.champions'};
const pal=x=>x.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>3);
const igual=(a,b)=>pal(a).filter(x=>pal(b).some(y=>x.startsWith(y.slice(0,5))||y.startsWith(x.slice(0,5)))).length;
if(fs.existsSync(F)){
  const H=JSON.parse(fs.readFileSync(F)), dias={}; let n=0;
  const get=async u=>{const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
  for(const x of Object.values(H)){
    if(x.hecho||!ESPN[x.liga]||Date.parse(x.fecha)>Date.now()-2*36e5) continue;
    try{
      const base=`https://site.api.espn.com/apis/site/v2/sports/soccer/${ESPN[x.liga]}`, dia=x.fecha.slice(0,10).replaceAll('-','');
      const ev=(dias[base+dia]??=(await get(`${base}/scoreboard?dates=${dia}`)).events||[]);
      const [loc,vis]=x.partido.split(' - ');
      const c=ev.map(e=>{const t=e.competitions[0].competitors,L=t.find(q=>q.homeAway==='home'),V=t.find(q=>q.homeAway==='away');return [igual(loc,L.team.displayName)+igual(vis,V.team.displayName),e,L,V]}).sort((a,b)=>b[0]-a[0]);
      if(!c[0]?.[0]||c[0][0]===c[1]?.[0]) continue;
      const [,e,L,V]=c[0]; if(e.status.type.state!=='post') continue;
      const eq=(await get(`${base}/summary?event=${e.id}`)).boxscore?.teams||[];
      const local=eq.find(t=>t.homeAway==='home'||t.team?.displayName===L.team.displayName), visit=eq.find(t=>t!==local);
      const NOMBRE={corners:'wonCorners',amarillas:'yellowCards',puerta:'shotsOnTarget',faltas:'foulsCommitted',tiros:'totalShots'};
      const de=(t,k)=>{const v=t?.statistics?.find(z=>z.name===NOMBRE[k])?.displayValue;return v==null?null:+v};
      for(const s of x.ap){
        if(s.ok!=null) continue;
        const l=s.k==='gf'?+L.score:de(local,s.k), v=s.k==='gf'?+V.score:de(visit,s.k);
        const total=s.lado==='l'?l:s.lado==='v'?v:l==null||v==null?null:l+v;
        if(total==null) continue;
        s.total=total; s.ok=s.tipo==='over'?total>s.lin:total<s.lin;
      }
      if(x.ap.every(s=>s.ok!=null)){x.hecho=true;n++}
    }catch(err){console.log('Resolver:',x.partido,err.message)}
  }
  fs.writeFileSync(F,JSON.stringify(H));
  console.log('Partidos comprobados para todos:',n);
}
