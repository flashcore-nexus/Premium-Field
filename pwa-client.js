const pwaDialog=document.querySelector('#pwa-dialog');
const CURRENT=JSON.parse(document.querySelector('#pwa-release').textContent);
const identity=r=>JSON.stringify([r?.version,r?.revision,r?.build]),same=(a,b)=>identity(a)===identity(b);
let registration,applying=false,consent=null,checking=null,offering=false,confirming=false,lastCheck=-Infinity,pendingError=null,manualMode=false,available=null;
const deferred=new Set(),watched=new WeakSet();
const refreshIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20 4v6h-6M4 20v-6h6M20 10a8 8 0 0 0-14-5M4 14a8 8 0 0 0 14 5"/></svg>';
document.querySelector('#pwa-revision').textContent=`Revisão: ${CURRENT.revision}`;
for(const id of ['verify-updates','verify-offline'])document.querySelector('#'+id).insertAdjacentHTML('afterbegin',refreshIcon);
function message(worker,type,extra={}){return new Promise((resolve,reject)=>{if(!worker)return reject(new Error('Preparação offline ainda não disponível.'));const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(new Error('Não foi possível conferir os recursos locais.'));},15000);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data.error?reject(new Error(e.data.error)):resolve(e.data);};worker.postMessage({type,...extra},[channel.port2]);});}
function frame(title,text){pwaDialog.replaceChildren();const h=document.createElement('h2');h.textContent=title;const p=document.createElement('p');p.className='report-dialog-description';p.textContent=text;pwaDialog.append(h,p);if(!pwaDialog.open)pwaDialog.showModal();}
function action(label,callback,primary=false){let row=pwaDialog.querySelector('.report-dialog-actions');if(!row){row=document.createElement('div');row.className='report-dialog-actions';pwaDialog.append(row);}const b=document.createElement('button');b.type='button';b.className=primary?'button primary':'button';b.textContent=label;b.onclick=callback;row.append(b);}
function notice(title,text){frame(title,text);action('Entendido',()=>pwaDialog.close(),true);}
const idle=()=>document.visibilityState==='visible'&&typeof window.medicaoCanUpdate==='function'&&window.medicaoCanUpdate()&&!document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]');
const status=r=>`v${r.version} · ${r.revision} · ${r.build}`;
navigator.serviceWorker?.addEventListener('message',event=>{
 if(event.data?.type==='RUNNING_RELEASE'){event.ports[0]?.postMessage(CURRENT);return;}
 if(event.data?.type==='PREPARE_ACTIVATION'){const target=event.data.release,ok=!!consent&&same(consent,target)&&idle();if(ok){applying=true;sessionStorage.setItem('medicao-update-target',JSON.stringify(target));frame('Atualizando aplicativo','Aguarde a ativação da versão preparada.');}event.ports[0]?.postMessage({safe:ok,release:target});}
 if(event.data?.type==='CANCEL_ACTIVATION'&&applying){applying=false;consent=null;sessionStorage.removeItem('medicao-update-target');pwaDialog.close();}
});
pwaDialog.addEventListener('cancel',e=>{if(applying)e.preventDefault();});
navigator.serviceWorker?.addEventListener('controllerchange',()=>{if(applying){applying=false;location.reload();}});
async function confirmInstalled(){const raw=sessionStorage.getItem('medicao-update-target');if(!raw||!idle()||confirming)return;confirming=true;try{const expected=JSON.parse(raw),active=await message(navigator.serviceWorker.controller,'CHECK');sessionStorage.removeItem('medicao-update-target');if(active.ready&&same(expected,active)&&same(CURRENT,active)){notice('Aplicativo atualizado!',`Versão instalada: ${status(active)}.`);message(navigator.serviceWorker.controller,'CLEAN').catch(()=>{});}else notice('Não foi possível confirmar a atualização','O build esperado não está ativo. Seus dados foram preservados. Tente novamente quando houver conexão.');}catch{sessionStorage.removeItem('medicao-update-target');notice('Não foi possível confirmar a atualização','Seus dados foram preservados. Reconecte-se e tente novamente.');}finally{confirming=false;}}
async function offer(force=false){
 if(offering||applying||manualMode||!idle())return false;
 if(pendingError){const error=pendingError;pendingError=null;notice('Não foi possível preparar a atualização',error);return false;}
 const worker=registration?.waiting;if(!worker)return false;offering=true;
 try{const info=await message(worker,'CHECK');if(!info.ready||!info.revision||!info.build||!force&&deferred.has(identity(info))||available&&!same(info,available)||!idle()||registration.waiting!==worker)return false;
 const active=await message(navigator.serviceWorker.controller,'CHECK');if(!idle()||manualMode||registration.waiting!==worker||same(active,info)&&same(CURRENT,info))return false;
 frame('Nova atualização disponível','');pwaDialog.querySelector('.report-dialog-description').remove();
 const icon=document.createElement('span');icon.className='pwa-update-icon';icon.innerHTML=refreshIcon;pwaDialog.prepend(icon);
 for(const [className,text] of [['pwa-release-label',`v${info.version} — ${info.revision}`],['pwa-release-notes',info.notes||'Atualização do aplicativo.'],['pwa-release-data','Suas obras, vistorias e fotografias serão preservadas.']]){const p=document.createElement('p');p.className=className;p.textContent=text;pwaDialog.append(p);}
 action('Mais tarde',()=>{deferred.add(identity(info));pwaDialog.close();});
 action('Atualizar agora',async()=>{pwaDialog.close();if(!idle())return notice('Atualização adiada','Conclua a edição, o salvamento e as operações em andamento antes de atualizar.');try{const checked=await message(worker,'CHECK');if(!checked.ready||!same(info,checked)||registration.waiting!==worker)throw new Error('A publicação disponível mudou. Aguarde uma nova verificação.');consent={version:info.version,revision:info.revision,build:info.build};const result=await message(worker,'ACTIVATE',{expected:consent});if(!result.accepted){consent=null;notice('Atualização adiada','Feche as outras janelas do aplicativo, conclua as operações e tente novamente.');}}catch(e){applying=false;consent=null;sessionStorage.removeItem('medicao-update-target');if(pwaDialog.open)pwaDialog.close();notice('Não foi possível atualizar',e.message);}},true);
 return true;
 }catch{return false;}finally{offering=false;}
}
function watch(worker){if(!worker||watched.has(worker))return;watched.add(worker);worker.addEventListener('statechange',()=>{if(worker.state==='installed')offer();if(worker.state==='redundant'&&registration?.active){pendingError='A versão atual foi preservada. Tente novamente quando houver conexão.';offer();}});}
function waitInstallation(){const worker=registration?.installing;if(!worker)return Promise.resolve();return new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);worker.removeEventListener('statechange',changed);resolve();};const changed=()=>{if(['installed','redundant','activated'].includes(worker.state))done();};worker.addEventListener('statechange',changed);timer=setTimeout(done,25000);changed();});}
async function publication(){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const u=new URL('./release.json',location.href);u.searchParams.set('check',Date.now().toString());const response=await fetch(u,{cache:'no-store',signal:controller.signal});if(!response.ok)throw new Error('Publicação indisponível.');const r=await response.json();if(!['version','revision','build'].every(k=>typeof r[k]==='string'&&r[k].length))throw new Error('Identificação da publicação inválida.');return r;}finally{clearTimeout(timer);}}
async function refresh(manual=false){
 if(!registration||applying||!navigator.onLine||document.visibilityState!=='visible')return {unavailable:true};
 if(checking)return checking;
 if(!manual&&Date.now()-lastCheck<60000){offer();return {throttled:true};}
 lastCheck=Date.now();checking=(async()=>{try{available=await publication();await registration.update();watch(registration.installing);await waitInstallation();const worker=registration.waiting,ready=worker?await message(worker,'CHECK'):null;const active=await message(navigator.serviceWorker.controller,'CHECK');return {published:available,ready:!!ready?.ready&&same(ready,available),current:active.ready&&same(CURRENT,active)&&same(CURRENT,available)};}catch{return {unavailable:true};}})().finally(()=>{checking=null;});
 const result=await checking;if(!manual)offer();return result;
}
const automatic=()=>refresh(false);
document.querySelector('#verify-updates').onclick=async()=>{
 if(manualMode||applying||!idle())return;if(!navigator.onLine)return notice('Não foi possível verificar atualizações.','Verifique sua conexão com a internet.');manualMode=true;frame('Verificando atualizações...','Consultando a publicação disponível.');
 try{await registered;const result=await refresh(true);pendingError=null;pwaDialog.close();manualMode=false;
 if(result.unavailable)return notice('Não foi possível verificar atualizações.','Verifique sua conexão com a internet.');
 if(result.current)return notice('Você está atualizado.','Nenhuma atualização disponível.');
 if(result.ready&&await offer(true))return;
 notice('Atualização identificada','Os recursos ainda não estão preparados para instalação. Aguarde a preparação e verifique novamente.');
 }catch{notice('Não foi possível verificar atualizações.','Verifique sua conexão com a internet.');}finally{manualMode=false;}
};
document.querySelector('#verify-offline').onclick=async()=>{try{const result=await message(navigator.serviceWorker.controller||registration?.active,navigator.onLine?'PREPARE':'CHECK');const ready=!!navigator.serviceWorker.controller&&result.ready&&same(CURRENT,result);notice(ready?'Aplicativo pronto para utilização offline.':'Aplicativo ainda não preparado para utilização offline.',ready?'Recursos essenciais conferidos neste dispositivo.':'Conecte-se à internet para concluir a preparação dos recursos.');}catch(e){notice('Aplicativo ainda não preparado para utilização offline.','Conecte-se à internet para concluir a preparação. '+e.message);}};
if(/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1){if(!matchMedia('(display-mode: standalone)').matches&&!navigator.standalone)document.querySelector('#ios-install').hidden=false;}
const registered='serviceWorker' in navigator?navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{registration=r;r.addEventListener('updatefound',()=>watch(r.installing));watch(r.installing);navigator.serviceWorker.ready.then(async()=>{await confirmInstalled();automatic();offer();}).catch(()=>{});return r;}).catch(e=>{pendingError=e.message;offer();return null;}):Promise.resolve(null);
if('serviceWorker' in navigator){window.addEventListener('online',automatic);window.addEventListener('focus',automatic);window.addEventListener('pageshow',automatic);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')automatic();});setInterval(()=>{confirmInstalled();offer();},5000);setInterval(automatic,60000);}
window.addEventListener('pointerdown',()=>navigator.storage?.persist?.().catch(()=>{}),{once:true});
