// Cuentas con Supabase. La URL y la clave publishable son públicas: la seguridad la ponen las reglas de la base de datos
(()=>{
if(!window.supabase)return;
const sb=window.supabase.createClient('https://xxkwhzhlovhokzptltpg.supabase.co','sb_publishable_lBjoqI98lzwQrYmJnHOXbA_L18qg-AP');
const web=location.origin+location.pathname;
let yo=null,perfil=null,recuperando=false;
window.esAdmin=false;
const $$=i=>document.getElementById(i);
const css=document.createElement('style');css.textContent=`.perfil{display:flex;align-items:center;gap:10px;border-radius:99px;padding:5px 16px 5px 5px}.perfil i{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:800;background:var(--g);color:#06130d}.barra-cuenta{display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-bottom:18px}
.primario{background:linear-gradient(135deg,var(--g),#22c58b);border:0;color:#06130d;font-weight:800}.primario:hover{filter:brightness(1.08);background:linear-gradient(135deg,var(--g),#22c58b)}
dialog.acc:not([open]){display:none!important}dialog.acc{position:fixed;inset:0;height:fit-content;max-height:90vh;overflow:auto;margin:auto;width:94%;max-width:420px;padding:32px;border-radius:24px;color:var(--t);box-shadow:0 30px 80px #000a}dialog.acc.ancho{max-width:760px}dialog.acc::backdrop{background:#05070bcc;backdrop-filter:blur(8px)}
dialog.acc[open]{animation:sube .35s cubic-bezier(.22,.8,.3,1)}@keyframes sube{from{opacity:0;transform:translateY(18px) scale(.97)}}
.acc h2{margin:0 0 4px;font-size:24px}.acc label{display:block;font-size:13px;color:var(--m);margin-top:14px}.acc input:not([type=checkbox]){width:100%;margin-top:4px;padding:13px 16px}
.acc .ancha{width:100%;margin-top:18px;padding:13px}.acc .enlace{border:0;padding:6px 0;color:var(--g);background:none}.pestanas{display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#ffffff08;padding:5px;border-radius:14px;margin:18px 0 4px}.pestanas button{border:0}
#msg{font-size:14px;min-height:22px}#msg.mal{color:#ff6b7a}#msg.bien{color:var(--g)}.cierra{position:absolute;right:14px;top:14px;border:0;padding:4px 10px}`;document.head.append(css);
window.cuentasListas=true;
let barra=$$('barra-cuenta');if(!barra){barra=document.createElement('div');document.querySelector('main').prepend(barra)}barra.className='barra-cuenta';
function pintaBarra(){
  barra.innerHTML=yo?`<button id="bmi" class="perfil" title="Mi cuenta"><i>${limpio((perfil?.nombre||yo.email)[0].toUpperCase())}</i><span>${limpio(perfil?.nombre||yo.email.split('@')[0])}</span></button>`:'<button id="bin">Iniciar sesión</button><button id="bup" class="primario">Registrarse</button>';
  if(yo)$$('bmi').onclick=cuenta;else{$$('bin').onclick=()=>acceso('in');$$('bup').onclick=()=>acceso('up')}
}
const dlg=document.createElement('dialog');dlg.className='card acc';document.body.append(dlg);
const aviso=(t,bien)=>{const a=$$('msg');if(a){a.textContent=t;a.className=bien?'bien':'mal'}};
const ES={'Invalid login credentials':'Correo o contraseña incorrectos. Si no la recuerdas, pulsa «He olvidado la contraseña».','Email not confirmed':'Confirma tu correo antes de entrar.','email rate limit exceeded':'Se han enviado demasiados correos. Espera una hora.','New password should be different from the old password.':'Usa una contraseña distinta de la anterior.'};
const hecho=({error},ok)=>error?aviso(ES[error.message]||error.message):aviso(ok,true);
const campo=(id,tipo,texto,v='',ac='off')=>`<label for="${id}">${texto}</label><input id="${id}" type="${tipo}" autocomplete="${ac}" value="${limpio(v)}">`;
const marco=(h,ancho)=>{dlg.classList.toggle('ancho',!!ancho);dlg.innerHTML='<button type="button" class="cierra" id="cerrar" aria-label="Cerrar">✕</button>'+h+'<p id="msg" role="status"></p>';$$('cerrar').onclick=()=>dlg.close();if(!dlg.open)dlg.showModal()};
function acceso(modo='in'){
  const up=modo==='up',rec=modo==='rec';
  marco(`<h2>${rec?'Recuperar contraseña':up?'Crea tu cuenta':'Bienvenido de nuevo'}</h2><small>${rec?'Te enviaremos un enlace al correo.':'Gratis, sin datos de pago.'}</small>
${rec?'':`<div class="pestanas"><button type="button" data-m="in" class="${up?'':'on'}">Iniciar sesión</button><button type="button" data-m="up" class="${up?'on':''}">Registrarse</button></div>`}
<form id="fa">${campo('em','email','Correo electrónico','','email')}${rec?'':campo('pw','password',up?'Contraseña (mínimo 8 caracteres)':'Contraseña','',up?'new-password':'current-password')}${up?campo('pw2','password','Repite la contraseña','','new-password'):''}
${rec?'':'<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="ver"> Mostrar contraseña</label>'}<button id="enviar" class="primario ancha">${rec?'Enviar enlace':up?'Crear cuenta':'Entrar'}</button></form>
<button type="button" class="enlace" data-m="${rec?'in':'rec'}">${rec?'Volver':'He olvidado la contraseña'}</button>`);
  dlg.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>acceso(b.dataset.m));
  if($$('ver'))$$('ver').onchange=e=>['pw','pw2'].forEach(i=>{if($$(i))$$(i).type=e.target.checked?'text':'password'});
  $$('fa').onsubmit=async e=>{
    e.preventDefault();
    const email=$$('em').value.trim().toLowerCase(),password=$$('pw')?.value,b=$$('enviar'),texto=b.textContent;
    if(!email.includes('@'))return aviso('Escribe un correo válido.');
    if(!rec&&!password)return aviso('Escribe la contraseña.');
    if(up&&password.length<8)return aviso('Usa al menos 8 caracteres.');
    if(up&&password!==$$('pw2').value)return aviso('Las contraseñas no coinciden.');
    b.disabled=true;b.textContent='Un momento…';
    try{
      if(rec)hecho(await sb.auth.resetPasswordForEmail(email,{redirectTo:web}),'Si el correo tiene cuenta, recibirás el enlace. Mira también en spam.');
      else if(up){const r=await sb.auth.signUp({email,password,options:{emailRedirectTo:web}});
        if(!r.error&&r.data.user&&!r.data.user.identities?.length){acceso('in');$$('em').value=email;aviso('Ese correo ya tiene cuenta: escribe tu contraseña aquí o pulsa «He olvidado la contraseña».');return}else hecho(r,'Revisa tu correo para verificar la cuenta.')}
      else{const r=await sb.auth.signInWithPassword({email,password});if(r.error)hecho(r);else dlg.close()}
    }catch(x){aviso('No hay conexión con el servidor. Inténtalo de nuevo.')}
    b.disabled=false;b.textContent=texto;
  };
}
function cuenta(){
  marco(`<h2>Perfil</h2><p><small>${limpio(yo.email)} · ${perfil?.rol||'free'}</small></p>${campo('nom','text','Nombre',perfil?.nombre||'')}<button id="gn">Guardar nombre</button>${campo('npw','password','Nueva contraseña')}<div class="f" style="margin-top:14px"><button id="cp">Cambiar contraseña</button><button id="out">Cerrar sesión</button>${window.esAdmin?'<button id="adm">Panel de administrador</button>':'<button id="del">Eliminar cuenta</button>'}</div>`);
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
<h2>Últimas correcciones</h2><div class="w"><table>${(c.data||[]).map(x=>`<tr><td>${limpio(x.prediccion)}</td><td>${limpio(x.anterior||'-')} → ${limpio(x.nuevo)}</td><td>${new Date(x.fecha).toLocaleString('es-ES')}</td></tr>`).join('')}</table></div>`,true);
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
window.corregirResultado=async(clave,ok)=>{
  if(!window.esAdmin)return;
  const nuevo=ok?'fallada':'acertada';
  const motivo=prompt(`Marcar como ${nuevo}. Motivo (mínimo 5 letras):`,'Resultado comprobado');
  if(!motivo)return;
  const r=await sb.from('correcciones').insert({prediccion:clave,campo:'resultado',anterior:ok?'acertada':'fallada',nuevo,motivo});
  if(r.error)return alert(r.error.message);
  corregidos[clave]=nuevo;resumenHist();pinta();
};
async function publicas(){
  const c=await sb.rpc('resultados_corregidos');
  if(!c.error)corregidos=Object.fromEntries((c.data||[]).map(x=>[x.prediccion,x.nuevo]));
  const r=await sb.rpc('cuotas_corregidas');if(r.error)return;
  manual=Object.fromEntries((r.data||[]).map(x=>[x.prediccion,+x.nuevo]));
}
async function sesion(s){
  yo=s?.user||null;perfil=yo?(await sb.from('perfiles').select().eq('id',yo.id).single()).data:null;
  window.esAdmin=perfil?.rol==='admin';pintaBarra();
  const ctl=document.querySelector('[data-v="a"]');if(ctl)ctl.hidden=!window.esAdmin;
  let locales={};try{locales=JSON.parse(localStorage.getItem('cuotas'))||{}}catch(e){}
  await publicas();
  // las cuotas que ya habías escrito en este navegador se suben una sola vez
  if(window.esAdmin){for(const [k,v] of Object.entries(locales))if(manual[k]==null)await window.guardarCuota(k,v);try{localStorage.removeItem('cuotas')}catch(e){}}
  resumenHist();if(typeof D!=='undefined'&&D)pinta();
}
pintaBarra();
sb.auth.onAuthStateChange((ev,s)=>setTimeout(async()=>{
  if(ev==='PASSWORD_RECOVERY')recuperando=true;
  await sesion(s);
  if(recuperando){recuperando=false;cuenta();aviso('Escribe tu nueva contraseña.')}
},0));
})();
