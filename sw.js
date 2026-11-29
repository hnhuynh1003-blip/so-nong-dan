const BUILD='2026.11.29.8';
const CACHE='snd-rice-build-'+BUILD;
const FILES={
    "index.html": "e083dafa9035320c82a4e6f477621ca8219ff927930141b897b90c75090d1a33",
    "style.css": "c2a366462accd94ec8f71b231390ea208ad6cc17eb598ada3a33396da1856c75",
    "manifest.webmanifest": "144df7794a33241db29bb63be97fa621351913c543e2254bbbdb79bc534a829b",
    "icon.svg": "7387aa120df283cd8be859f2f94507c6e42bc11ba3e528bc2c85d8f6635ca90c",
    "icon-192.png": "19113f3002318d2ae90cbf5e551a40b9689fd111eaa515fa6887a4e02c449a5e",
    "icon-512.png": "f5c0ef1a6977f7ee9e366704d63ead1e599dc7de0d45165d78d6d507961ea6d9",
    "js/early-release/ports.js": "8e609bb71c20b858c77f0e9f90bb1319db8477b13f9f965f1a1e18524bf50881",
    "js/early-release/preview.js": "fe9404f722cc1e796be900529ca9f2293b0a7b372db02fe3f08b98a4b3c714e0",
    "js/early-release/working.js": "808fd4cddba6327aa2fbbd614c0bea4f13b094799391be06f670eaf602e3a70f",
    "js/modules/rice/calculation/index.js": "86bd594d1aec8893637f195a8ccb2d9d37ca5d71d4933c61c6423ff55a417e3f",
    "js/modules/shared/exact-arithmetic/index.js": "0ae72562d05abffd1dddf326e015f88f9e1822ddbe0ce1de818e271cef3f7338",
    "js/rice-first/app.js": "b518c2046bf598add1b27d8af11d5b0f1f6ecb22583f7a19d0e902f7ae3a0fb1",
    "js/rice-first/store.js": "bc3d2116ad0feff0a2ba650e4f202382fd3c65974c95233adf0c4c814ce1852e",
    "js/rice-first/voice.js": "d5e358847d4de0f6a0c3928549b67f2a08bdf7c7f5fe1bb5d28a6fef49a9cbf7"
};
const base=new URL('./',self.location.href);
const url=path=>new URL(path,base).href;
const prefix='__snd__/';
async function verified(path,expected){
    const response=await fetch(new Request(url(path),{cache:'reload'}));
    if(!response.ok)throw Error('Incomplete release');
    const bytes=/\.(js|css|html|webmanifest|svg)$/.test(path)
        ?new TextEncoder().encode((await response.clone().text()).replace(/\r\n/g,'\n'))
        :await response.clone().arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(hash!==expected)throw Error('Release asset mismatch: '+path);
    return [url(path),response];
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
    const assets=await Promise.all(Object.entries(FILES).map(([path,hash])=>verified(path,hash)));
    const cache=await caches.open(CACHE);
    await Promise.all(assets.map(([key,response])=>cache.put(key,response)));
})()));
async function windows(){
    return (await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>[base.pathname,base.pathname+'index.html'].includes(new URL(c.url).pathname) && c.url.startsWith(base.href));
}
function prepare(client,token){
    return new Promise(resolve=>{
        const channel=new MessageChannel();
        const finish=ok=>{clearTimeout(timer);channel.port1.close();resolve(ok)};
        const timer=setTimeout(()=>finish(false),1800);
        channel.port1.onmessage=event=>finish(event.data?.ready===true);
        client.postMessage({type:'prepare-update',token,deadline:Date.now()+1800},[channel.port2]);
    });
}
let negotiating;
async function activateWhenIdle(){
    const token=crypto.randomUUID(),tabs=await windows();
    let approved=false;
    try{
        const votes=await Promise.all(tabs.map(client=>prepare(client,token)));
        const current=await windows();
        approved=votes.every(Boolean)&&current.every(c=>tabs.some(t=>t.id===c.id));
        if(approved)await self.skipWaiting();
    }finally{
        if(!approved)tabs.forEach(c=>c.postMessage({type:'cancel-update',token}));
    }
}
self.addEventListener('message',event=>{
    if(event.data?.type==='offer-update' && event.source?.url.startsWith(base.href)){
        negotiating??=activateWhenIdle().finally(()=>{negotiating=null});
        event.waitUntil(negotiating);
    }
});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
    const request=event.request;
    if(request.method!=='GET'||!request.url.startsWith(base.href))return;
    const path=new URL(request.url).pathname.slice(base.pathname.length);
    if(request.mode==='navigate' && (path===''||path==='index.html')){
        event.respondWith((async()=>{
            const cached=await (await caches.open(CACHE)).match(url('index.html'));
            const html=(await cached.text()).replace('href="./style.css"', 'href="./'+prefix+BUILD+'/style.css"')
                .replace('src="./js/', 'src="./'+prefix+BUILD+'/js/');
            return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}});
        })());
        return;
    }
    const pinned=path.match(/^__snd__\/([\w.-]+)\/(.+)$/);
    const key=pinned?pinned[2]:path;
    if(pinned || Object.hasOwn(FILES,key)){
        event.respondWith((async()=>{
            const cached=await (await caches.open(pinned?'snd-rice-build-'+pinned[1]:CACHE)).match(url(key));
            if(!cached)return Response.error();
            if(!pinned)return cached;
            // An empty response URL keeps relative module imports inside this build.
            return new Response(cached.body,{headers:{'Content-Type':cached.headers.get('Content-Type')||'application/octet-stream'}});
        })());
    }
});
