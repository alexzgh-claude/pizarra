// Comprueba los picks pendientes con los resultados de football-data.org (no usa OddsPapi)
import fs from 'node:fs';
const F='docs/picks.json';
if(!fs.existsSync(F)) process.exit(0);
const P=JSON.parse(fs.readFileSync(F));
const dia=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
const r=await fetch(`https://api.football-data.org/v4/matches?competitions=PL,PD,SA,BL1,FL1,PPL&dateFrom=${dia(-9)}&dateTo=${dia(1)}`,{headers:{'X-Auth-Token':process.env.FOOTBALL_TOKEN}});
if(!r.ok) throw new Error('HTTP '+r.status);
let n=0;
for(const m of (await r.json()).matches){
  const x=P[m.id]; if(!x||x.ok!=null||m.status!=='FINISHED') continue;
  const a=m.score.fullTime.home,b=m.score.fullTime.away;
  x.ok={1:a>b,X:a===b,2:a<b,mas:a+b>2,menos:a+b<3}[x.k]; n++;
}
if(n) fs.writeFileSync(F,JSON.stringify(P));
console.log('Picks resueltos:',n);
