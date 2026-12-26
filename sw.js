const RELEASE={"version": "5.1 Beta", "revision": "updates-r4", "build": "a50a21bfbefcd6ebcd5a", "notes": "Identificação da versão instalada, consulta manual e compatibilidade com instalações anteriores.", "assets": [{"path": "icons/apple-touch-icon.png", "sha256": "8529472839b410703b461e83a0168e0e8e277fe7b77c7425a5046854d5e3a348"}, {"path": "icons/favicon-16.png", "sha256": "77b108935f55ee1317e985b47e1832a7feaedc96b019274ed8b75c5d00086472"}, {"path": "icons/favicon-32.png", "sha256": "d3e90ce5e0862200a956faa9438cce8435c6ee924f2685a632ce7c55cbf8abd9"}, {"path": "icons/icon-192.png", "sha256": "3120beb6312edf644f253870da0f16141da5eee06796bc00109d11703e4a7a87"}, {"path": "icons/icon-512.png", "sha256": "5036a68a405627ba3aaceb228406a597459bbd44acaec59284a4886b9193335c"}, {"path": "icons/maskable-512.png", "sha256": "b3fbe838a8cecd142dd846921c150cdd6a7e9aa532773564daa448e6036aead7"}, {"path": "index.html", "sha256": "01d25fd2f0481538c28895b3b07ce2e7cad86bf785f1fa83319037dbdc161e02"}, {"path": "manifest.webmanifest", "sha256": "52002aa217b003a15b1a1fe64cf22748596b9b369e49919fa8fe86549b8b938b"}, {"path": "pwa-client.js", "sha256": "11747255be743ecbe899473cbad43101bc5821a6187781de65a9610c6d1ef60e"}]};
const BASE=self.registration.scope,CACHE='premium-medicao:'+new URL(BASE).pathname+':'+RELEASE.build;
const url=path=>new URL(path,BASE).href;
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
async function check(){const cache=await caches.open(CACHE),missing=[];for(const asset of RELEASE.assets){const r=await cache.match(url(asset.path));if(!r||await digest(await r.arrayBuffer())!==asset.sha256)missing.push(asset.path);}return {ready:missing.length===0,missing,version:RELEASE.version,revision:RELEASE.revision,build:RELEASE.build,notes:RELEASE.notes};}
async function prepare(){const fetched=[];for(const a of RELEASE.assets){const r=await fetch(url(a.path),{cache:'no-store'});if(!r.ok||await digest(await r.clone().arrayBuffer())!==a.sha256)throw new Error('Recursos incompletos ou de versões diferentes. Conecte-se e tente novamente.');fetched.push([a,r]);}const cache=await caches.open(CACHE);for(const [a,r] of fetched)await cache.put(url(a.path),r);const result=await check();if(!result.ready)throw new Error('Preparação offline incompleta.');return result;}
self.addEventListener('install',event=>event.waitUntil(prepare().catch(async e=>{await caches.delete(CACHE);throw e;})));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const state=await caches.open('premium-medicao-active');await state.put(url('__active__'),new Response(CACHE));await self.clients.claim();})()));
// Caches antigos são mantidos para janelas da versão anterior. Nunca se remove IndexedDB.
self.addEventListener('fetch',event=>{const u=new URL(event.request.url);u.search='';if(event.request.method!=='GET'||!RELEASE.assets.some(a=>url(a.path)===u.href)&&u.href!==BASE)return;event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(u.href===BASE?url('index.html'):u.href))||fetch(event.request)));});
const same=(a,b)=>a?.version===b?.version&&a?.revision===b?.revision&&a?.build===b?.build;
const newerCommercial=(next,previous)=>{const a=String(next).match(/\d+/g)?.map(Number),b=String(previous).match(/\d+/g)?.map(Number);return !!a&&!!b&&(a[0]>b[0]||a[0]===b[0]&&(a[1]||0)>(b[1]||0));};
function clientMessage(client,type,extra={}){return new Promise(resolve=>{const ch=new MessageChannel(),timer=setTimeout(()=>{ch.port1.close();resolve(null);},3000);ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(e.data);};client.postMessage({type,...extra},[ch.port2]);});}
async function activate(expected,source){
 const legacy=expected===undefined;
 if(legacy){
  // O cliente original envia ACTIVATE sem build. Aceitar somente uma subida
  // comercial, da propria janela antiga, apos conferir sua versao em execucao.
  if(!source?.url?.startsWith(BASE))throw new Error('Origem de atualizacao invalida.');
  const running=await clientMessage(source,'RUNNING_VERSION');
  if(!running?.version||!newerCommercial(RELEASE.version,running.version))throw new Error('A versao anterior nao autorizou esta atualizacao.');
 }else if(!same(expected,RELEASE))throw new Error('Build de atualização diferente do esperado.');
 if(!(await check()).ready)throw new Error('Atualização ainda não preparada.');
 const scopeClients=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>c.url.startsWith(BASE));
 const target={version:RELEASE.version,revision:RELEASE.revision,build:RELEASE.build};
 // O cliente antigo persiste "version" sem interpretar o valor. Transportar a
 // identidade completa permite ao novo cliente confirmar exatamente o build.
 const answers=await Promise.all(scopeClients.map(client=>clientMessage(client,'PREPARE_ACTIVATION',{release:target,version:legacy?JSON.stringify(target):RELEASE.version})));
 if(answers.some(answer=>answer?.safe!==true)){for(const c of scopeClients)c.postMessage({type:'CANCEL_ACTIVATION'});return {accepted:false};}
 await self.skipWaiting();return {accepted:true};
}
self.addEventListener('message',event=>{const reply=event.ports[0];event.waitUntil((async()=>{try{let result;if(event.data.type==='CHECK')result=await check();else if(event.data.type==='PREPARE')result=(await check()).ready?await check():await prepare();else if(event.data.type==='CLEAN')result=await clean();else if(event.data.type==='ACTIVATE')result=await activate(event.data.expected,event.source);else throw new Error('Solicitação desconhecida.');reply?.postMessage(result);}catch(e){reply?.postMessage({error:e.message});}})());});

async function clean(){if(self.registration.installing||self.registration.waiting)return {cleaned:false};if(!(await check()).ready)return {cleaned:false};const clients=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>c.url.startsWith(BASE));const versions=await Promise.all(clients.map(c=>new Promise(resolve=>{const ch=new MessageChannel(),timer=setTimeout(()=>resolve(null),3000);ch.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data);};c.postMessage({type:'RUNNING_RELEASE'},[ch.port2]);})));if(versions.some(v=>!same(v,RELEASE)))return {cleaned:false};const state=await caches.open('premium-medicao-active');if(await(await state.match(url('__active__')))?.text()!==CACHE||self.registration.installing||self.registration.waiting)return {cleaned:false};const prefix='premium-medicao:'+new URL(BASE).pathname+':';for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==CACHE)await caches.delete(key);return {cleaned:true};}
