// Valor esperado con la mejor cuota disponible, y registro inalterable de cada predicción
import fs from 'node:fs';
const leer=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):d, ahora=Date.now(), VERSION='poisson-mezcla-1';
const D=leer('docs/data.json',{partidos:[]}), S=leer('docs/snapshots.json',{}), R=leer('docs/resultados.json',{}), M=leer('docs/historial.json',{});
const masDe=(L,lin)=>{let t=Math.exp(-L),x=t;for(let i=1;i<=Math.floor(lin);i++){t*=L/i;x+=t}return 1-x};
const NOM={gf:'Goles',corners:'Córners',amarillas:'Tarjetas',tiros:'Remates',btts:'Ambos marcan','1x2':'Ganador'};
const salida=[], malas=leer('docs/snapshots-erroneos.json',{});
for(const [id,x] of Object.entries(S)) if(x.fix!==4&&Date.parse(x.fecha)>ahora){malas[id]=x;delete S[id]}
fs.writeFileSync('docs/snapshots-erroneos.json',JSON.stringify(malas));
for(const p of D.partidos){
  if(!p.p||Date.parse(p.fecha)<=ahora) continue;
  const a=p.local.est,b=p.visitante.est, mejor={};
  for(const [casa,c,extra] of [['Bet365',p.cuotas?.bet365?p.cuotas:null,p.extra],['Winamax',p.winamax,p.winamax?.extra]]){
    if(!c?.hora||ahora-Date.parse(c.hora)>864e5) continue; // sin hora o con más de 24 h: no se usa
    const ops=[['1x2','1',p.p[0]/100,c[1],'Gana '+p.local.nombre],['1x2','X',p.p[1]/100,c.X,'Empate'],['1x2','2',p.p[2]/100,c[2],'Gana '+p.visitante.nombre],
      ['gf','over 2.5',p.o25/100,c.mas,'Más de 2.5 goles'],['gf','under 2.5',1-p.o25/100,c.menos,'Menos de 2.5 goles']];
    for(const x of extra||[]){
      if(x.g==='btts'){ops.push(['btts',x.tipo,x.tipo==='yes'?p.btts/100:1-p.btts/100,x.cuota,'Ambos marcan: '+(x.tipo==='yes'?'sí':'no')]);continue}
      if(!NOM[x.g]||x.linea%1!==.5||(x.g==='gf'&&x.linea===2.5)||!['over','under'].includes(x.tipo)) continue;
      let L=p.xg?p.xg[0]+p.xg[1]:null;
      if(x.g!=='gf'){if(!a?.[x.g]||!b?.[x.g])continue;L=(a[x.g][0]+a[x.g][1]+b[x.g][0]+b[x.g][1])/2}
      if(L==null) continue;
      const pr=x.tipo==='over'?masDe(L,x.linea):1-masDe(L,x.linea);
      ops.push([x.g,`${x.tipo} ${x.linea}`,pr,x.cuota,`${x.tipo==='over'?'Más':'Menos'} de ${x.linea} ${NOM[x.g].toLowerCase()}`]);
    }
    // solo se comparan selecciones idénticas (mismo mercado y línea)
    for(const [k,sel,P,C,texto] of ops) if(C>1&&P>0&&P<1&&!(mejor[k+sel]?.C>=C)) mejor[k+sel]={k,sel,P,C,texto,casa,hora:c.hora};
  }
  const n=Math.min(a?.j??p.local.j??0,b?.j??p.visitante.j??0);
  let delPartido=0;
  for(const o of Object.values(mejor).sort((x,y)=>y.P*y.C-x.P*x.C)){
    const ev=o.P*o.C-1;
    if(ev<=0||ev>.5||o.P<.2||o.C>6||n<5) continue; // EV enorme suele ser fallo del modelo
    const sd=Math.sqrt(o.P*(1-o.P)/n), prudente=(o.P-sd)*o.C-1;
    if(prudente<=0||delPartido>=2) continue; delPartido++;
    const id=`${p.id}|${o.k}|${o.sel}`;
    const fila={id,partido:`${p.local.nombre} - ${p.visitante.nombre}`,liga:p.liga,fecha:p.fecha,mercado:NOM[o.k],k:o.k,sel:o.sel,texto:o.texto,
      P:+o.P.toFixed(4),C:o.C,casa:o.casa,ev:+ev.toFixed(4),ventaja:+(o.P-1/o.C).toFixed(4),n,margen:+sd.toFixed(3),
      confianza:prudente>0&&n>=15?'Alta':n>=10?'Media':'Baja',prudente:+prudente.toFixed(4),hora:o.hora};
    salida.push(fila);
    S[id]??={...fila,registrado:new Date().toISOString(),version:VERSION,fix:4,l:a?.nom,v:b?.nom}; // nunca se sobrescribe
  }
}
// Resultados, en un archivo aparte de las predicciones
const CSV={'Premier League':'E0','LaLiga':'SP1','Serie A':'I1','Bundesliga':'D1','Ligue 1':'F1'}, COL={corners:['HC','AC'],amarillas:['HY','AY'],tiros:['HS','AS']}, T={};
for(const [id,x] of Object.entries(S)){
  if(R[id]||Date.parse(x.fecha)>ahora) continue;
  let g,v;
  if(COL[x.k]){
    if(!CSV[x.liga]) continue;
    const y=(new Date().getUTCMonth()>=6?new Date().getUTCFullYear():new Date().getUTCFullYear()-1)%100;
    T[x.liga]??=await fetch(`https://www.football-data.co.uk/mmz4281/${y}${y+1}/${CSV[x.liga]}.csv`).then(r=>r.ok?r.text():'').then(t=>{const [c,...l]=t.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(z=>z.split(','));return l.map(z=>Object.fromEntries(c.map((k,i)=>[k,z[i]])))}).catch(()=>[]);
    const f=T[x.liga].find(f=>f.HomeTeam===x.l&&f.AwayTeam===x.v&&f.Date===x.fecha.slice(0,10).split('-').reverse().join('/'));
    const [h,w]=COL[x.k]; if(!f?.[h]||!f[w]) continue; g=+f[h];v=+f[w];
  } else { const m=M[id.split('|')[0]]?.marcador; if(!m) continue; [g,v]=m.split('-').map(Number); }
  const [tipo,lin]=x.sel.split(' ');
  const ok=x.k==='1x2'?(x.sel==='1'?g>v:x.sel==='X'?g===v:g<v):x.k==='btts'?(g>0&&v>0)===(tipo==='yes'):tipo==='over'?g+v>+lin:g+v<+lin;
  R[id]={ok,resultado:`${g}-${v}`,liquidado:new Date().toISOString()};
}
salida.sort((x,y)=>y.prudente-x.prudente);
for(const [f,d] of [['valor',salida],['snapshots',S],['resultados',R]]) fs.writeFileSync(`docs/${f}.json`,JSON.stringify(d));
console.log('Oportunidades con valor:',salida.length,'· predicciones registradas:',Object.keys(S).length);
