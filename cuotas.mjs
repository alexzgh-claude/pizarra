// Cuotas prepartido de Bet365 a través de OddsPapi. Plan gratis: 250 peticiones al mes (aquí ~6 al día)
import fs from 'node:fs';
const KEY=process.env.ODDS_KEY, TORNEOS={'Premier League':17,'LaLiga':8,'Serie A':23,'Bundesliga':35,'Ligue 1':34};
const espera=ms=>new Promise(ok=>setTimeout(ok,ms));
const get=async(ruta,q)=>{
  const r=await fetch(`https://api.oddspapi.io/v4/${ruta}?${new URLSearchParams({...q,apiKey:KEY})}`);
  if(!r.ok) throw new Error(`${ruta} HTTP ${r.status} ${(await r.text()).slice(0,200)}`);
  await espera(2500); return r.json();
};
const limpia=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>3);
const parecido=(a,b)=>limpia(a).some(x=>limpia(b).some(y=>x.startsWith(y.slice(0,5))||y.startsWith(x.slice(0,5))));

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
  let n=0;
  for(const [liga,id] of Object.entries(TORNEOS)){
    try{
      const odds=await get('odds-by-tournaments',{tournamentIds:id,bookmaker:'bet365'});
      for(const o of odds){
        const f=fx.find(f=>f.fixtureId===o.fixtureId), m=o.bookmakerOdds?.bet365?.markets;
        if(!f||!m) continue;
        const p=D.partidos.find(p=>p.liga===liga&&Math.abs(Date.parse(p.fecha)-Date.parse(f.startTime))<72e5&&(parecido(p.local.nombre,f.participant1Name)||parecido(p.visitante.nombre,f.participant2Name)));
        if(!p) continue;
        const precio=(mk,out)=>{const x=m[mk]?.outcomes?.[out]?.players?.['0'];return x&&x.active!==false?x.price:null};
        const sale=nombre=>total?.outcomes?.find(x=>new RegExp(nombre,'i').test(x.outcomeName))?.outcomeId;
        p.cuotas={1:precio(101,101),X:precio(101,102),2:precio(101,103),mas:precio(total?.marketId,sale('over')),menos:precio(total?.marketId,sale('under')),bet365:new Date().toISOString()};
        n++;
      }
    }catch(e){console.log('Bet365',liga,e.message)}
  }
  fs.writeFileSync('docs/data.json',JSON.stringify(D));
  console.log('Partidos con cuota de Bet365:',n);
}catch(e){console.log('Bet365:',e.message)}
