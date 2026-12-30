// Cuentas con Supabase. La URL y la clave publishable son públicas: la seguridad la ponen las reglas de la base de datos
(()=>{
if(!window.supabase)return;
const sb=window.supabase.createClient('https://xxkwhzhlovhokzptltpg.supabase.co','sb_publishable_lBjoqI98lzwQrYmJnHOXbA_L18qg-AP');
const web=location.origin+location.pathname;
let yo=null,perfil=null,recuperando=false;
window.esAdmin=false;
const $$=i=>document.getElementById(i);
const boton=document.createElement('button');boton.textContent='Entrar';document.querySelector('aside').append(boton);
const dlg=document.createElement('dialog');dlg.className='card';dlg.style.cssText='margin:auto;max-width:760px;width:94%;color:var(--t)';document.body.append(dlg);
const aviso=t=>{const a=$$('msg');if(a)a.textContent=t};
const hecho=({error},ok)=>aviso(error?error.message:ok);
const campo=(id,tipo,texto,v='')=>`<input id="${id}" type="${tipo}" placeholder="${texto}" aria-label="${texto}" value="${limpio(v)}" style="width:100%;margin:6px 0">`;
const marco=h=>{dlg.innerHTML=h+'<p id="msg" style="margin-top:12px"></p><button id="cerrar">Cerrar</button>';$$('cerrar').onclick=()=>dlg.close();if(!dlg.open)dlg.showModal()};
function acceso(){
  marco(`<h2>Tu cuenta</h2>${campo('em','email','Correo')}${campo('pw','password','Contraseña (mínimo 8)')}<div class="f"><button id="in">Entrar</button><button id="up">Crear cuenta</button><button id="rec">He olvidado la contraseña</button></div>`);
  const d=()=>({email:$$('em').value.trim(),password:$$('pw').value});
  $$('in').onclick=async()=>{const r=await sb.auth.signInWithPassword(d());if(r.error)aviso(r.error.message);else dlg.close()};
  $$('up').onclick=async()=>{if(d().password.length<8)return aviso('Usa al menos 8 caracteres.');hecho(await sb.auth.signUp({...d(),options:{emailRedirectTo:web}}),'Revisa tu correo para verificar la cuenta.')};
  $$('rec').onclick=async()=>hecho(await sb.auth.resetPasswordForEmail(d().email,{redirectTo:web}),'Te hemos enviado un correo.');
}
function cuenta(){
  marco(`<h2>Perfil</h2><p><small>${limpio(yo.email)} · ${perfil?.rol||'free'}</small></p>${campo('nom','text','Nombre',perfil?.nombre||'')}<button id="gn">Guardar nombre</button>${campo('npw','password','Nueva contraseña')}<div class="f"><button id="cp">Cambiar contraseña</button><button id="out">Cerrar sesión</button>${window.esAdmin?'<button id="adm">Panel de administrador</button>':'<button id="del">Eliminar cuenta</button>'}</div>`);
  $$('gn').onclick=async()=>{const nombre=$$('nom').value.trim().slice(0,60);hecho(await sb.from('perfiles').update({nombre}).eq('id',yo.id),'Guardado.');perfil.nombre=nombre};
  $$('cp').onclick=async()=>{if($$('npw').value.length<8)return aviso('Usa al menos 8 caracteres.');hecho(await sb.auth.updateUser({password:$$('npw').value}),'Contraseña cambiada.')};
  $$('out').onclick=async()=>{await sb.auth.signOut();dlg.close()};
  if($$('adm'))$$('adm').onclick=panel;
  let seguro=false;
  if($$('del'))$$('del').onclick=async()=>{if(!seguro){seguro=true;return aviso('Pulsa otra vez para borrar tu cuenta para siempre.')}const r=await sb.rpc('borrar_cuenta');if(r.error)return aviso(r.error.message);await sb.auth.signOut();dlg.close()};
}
async function panel(){
  const [u,f,c]=await Promise.all([sb.rpc('usuarios'),sb.from('funciones').select().order('clave'),sb.from('correcciones').select().order('fecha',{ascending:false}).limit(30)]);
  const L=u.data||[],n=r=>L.filter(x=>x.rol===r).length;
  marco(`<h2>Panel de administrador</h2><p>${L.length} usuarios · ${n('free')} free · ${n('premium')} premium</p>
<div class="w"><table>${L.map(x=>`<tr><td>${limpio(x.email)}<br><small>${limpio(x.nombre||'')}</small></td><td>${x.rol}</td><td>${x.rol==='admin'?'':`<button data-u="${x.id}" data-r="${x.rol==='premium'?'free':'premium'}">${x.rol==='premium'?'Quitar premium':'Dar premium'}</button>`}</td></tr>`).join('')}</table></div>
<h2>Funciones premium</h2>${(f.data||[]).map(x=>`<label class="row">${x.clave}<input type="checkbox" data-f="${x.clave}" ${x.premium?'checked':''}></label>`).join('')}
<h2>Últimas correcciones</h2><div class="w"><table>${(c.data||[]).map(x=>`<tr><td>${limpio(x.prediccion)}</td><td>${limpio(x.anterior||'-')} → ${limpio(x.nuevo)}</td><td>${new Date(x.fecha).toLocaleString('es-ES')}</td></tr>`).join('')}</table></div>`);
  dlg.querySelectorAll('[data-u]').forEach(b=>b.onclick=async()=>{const r=await sb.rpc('cambiar_rol',{u:b.dataset.u,r:b.dataset.r});r.error?aviso(r.error.message):panel()});
  dlg.querySelectorAll('[data-f]').forEach(i=>i.onchange=async()=>hecho(await sb.from('funciones').update({premium:i.checked}).eq('clave',i.dataset.f),'Guardado.'));
}
// Cuotas del historial: todos las ven, solo el administrador las añade (lo impone la base de datos)
window.guardarCuota=async(clave,v)=>{
  if(!window.esAdmin||!(v>1))return;
  const r=await sb.from('correcciones').insert({prediccion:clave,campo:'cuota',anterior:manual[clave]==null?null:String(manual[clave]),nuevo:String(v),motivo:'Cuota introducida en el historial'});
  if(r.error)return alert(r.error.message);
  manual[clave]=v;resumenHist();
};
async function publicas(){
  const r=await sb.rpc('cuotas_corregidas');if(r.error)return;
  manual=Object.fromEntries((r.data||[]).map(x=>[x.prediccion,+x.nuevo]));
}
async function sesion(s){
  yo=s?.user||null;perfil=yo?(await sb.from('perfiles').select().eq('id',yo.id).single()).data:null;
  window.esAdmin=perfil?.rol==='admin';boton.textContent=yo?'Mi cuenta':'Entrar';
  let locales={};try{locales=JSON.parse(localStorage.getItem('cuotas'))||{}}catch(e){}
  await publicas();
  // las cuotas que ya habías escrito en este navegador se suben una sola vez
  if(window.esAdmin){for(const [k,v] of Object.entries(locales))if(manual[k]==null)await window.guardarCuota(k,v);try{localStorage.removeItem('cuotas')}catch(e){}}
  resumenHist();if(typeof D!=='undefined'&&D)pinta();
}
boton.onclick=()=>yo?cuenta():acceso();
sb.auth.onAuthStateChange((ev,s)=>setTimeout(async()=>{
  if(ev==='PASSWORD_RECOVERY')recuperando=true;
  await sesion(s);
  if(recuperando){recuperando=false;cuenta();aviso('Escribe tu nueva contraseña.')}
},0));
})();
