import fs from 'node:fs';
const TOKEN=process.env.FOOTBALL_TOKEN;
if(!TOKEN) throw new Error('Falta FOOTBALL_TOKEN');
const LIGAS={PL:'Premier League',PD:'LaLiga',SA:'Serie A',BL1:'Bundesliga',FL1:'Ligue 1'};
const read=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d;
const hist=read('docs/historial.json',{}), partidos=[], ahora=Date.now();
const pois=(l,k)=>{let p=Math.exp(-l);for(let i=1;i<=k;i++)p*=l/i;return p};

// Pondera más lo reciente (vida media 90 días), separa casa y fuera y corrige marcadores bajos (Dixon-Coles).
function predecir(previas,hid,aid,cuando){
  let W=0,L=0,V=0;const h={j:0,f:0,c:0},a={j:0,f:0,c:0};
  for(const m of previas){
    const w=.5**((cuando-Date.parse(m.utcDate))/(90*864e5)),x=m.score.fullTime.home,y=m.score.fullTime.away;
    W+=w;L+=w*x;V+=w*y;
    if(m.homeTeam.id===hid){h.j+=w;h.f+=w*x;h.c+=w*y}
    if(m.awayTeam.id===aid){a.j+=w;a.f+=w*y;a.c+=w*x}
  }
  const mL=W?L/W:1.5,mV=W?V/W:1.2,k=5,fz=(g,j,med)=>(g+k*med)/(j+k)/med;
  const lh=mL*fz(h.f,h.j,mL)*fz(a.c,a.j,mL), la=mV*fz(a.f,a.j,mV)*fz(h.c,h.j,mV),rho=-.1;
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

for(const [code,liga] of Object.entries(LIGAS)){
  const r=await fetch(`https://api.football-data.org/v4/competitions/${code}/matches`,{headers:{'X-Auth-Token':TOKEN}});
  if(!r.ok) throw new Error(`${code}: HTTP ${r.status}`);
  const {matches}=await r.json();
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
  for(const m of fin){
    const prev=fin.filter(q=>Date.parse(q.utcDate)<Date.parse(m.utcDate));
    if(prev.length<40) continue;
    const res=q=>{const {home:x,away:y}=q.score.fullTime;return x>y?0:x===y?1:2};
    const mod=predecir(prev,m.homeTeam.id,m.awayTeam.id,Date.parse(m.utcDate)).p.map(v=>v/100);
    const ref=[0,1,2].map(i=>prev.filter(q=>res(q)===i).length/prev.length);
    const brier=p=>p.reduce((t,v,i)=>t+(v-(i===res(m)))**2,0);
    prueba.n++;prueba.modelo+=brier(mod);prueba.base+=brier(ref);
  }
  for(const m of matches){
    const t=Date.parse(m.utcDate);
    if(!['SCHEDULED','TIMED'].includes(m.status)||t<ahora||t>ahora+7*864e5) continue;
    const h=team(m.homeTeam.id),a=team(m.awayTeam.id);
    const pred=predecir(fin,m.homeTeam.id,m.awayTeam.id,t);
    const ficha=(q,info)=>({...info,nombre:q.shortName||q.name,elo:Math.round(info.elo)});
    const base={id:m.id,liga,fecha:m.utcDate,local:ficha(m.homeTeam,h),visitante:ficha(m.awayTeam,a),...pred};
    partidos.push(base);
    hist[m.id]={liga,fecha:m.utcDate,partido:`${base.local.nombre} - ${base.visitante.nombre}`,p:pred.p};
  }
  await new Promise(ok=>setTimeout(ok,7000));
}
partidos.sort((a,b)=>a.fecha.localeCompare(b.fecha));
fs.writeFileSync('docs/data.json',JSON.stringify({actualizado:new Date().toISOString(),partidos,prueba:prueba.n?{n:prueba.n,modelo:prueba.modelo/prueba.n,base:prueba.base/prueba.n}:null}));
fs.writeFileSync('docs/historial.json',JSON.stringify(hist));
console.log(`${partidos.length} partidos`);
