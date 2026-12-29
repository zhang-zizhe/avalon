// The host holds a private referee. MQTT forwards discovery and encrypted
// request/reply pairs. No player data or commands are published as retained messages.
window.AvalonWeb=(()=>{
  'use strict';
  const lines=[
    ['EMQX','wss://broker.emqx.io:8084/mqtt'],
    ['HiveMQ','wss://broker.hivemq.com:8884/mqtt'],
    ['Mosquitto','wss://test.mosquitto.org:8081/mqtt']
  ];
  const onlyLocal=location.protocol==='file:'||!!document.querySelector('meta[name="offline"]');
  const page=new URL(location.href);
  const invitePin=new URLSearchParams(page.hash.slice(1)).get('key');
  const storageKey='avalon.web.v1:'+page.pathname;
  const memory=seatMemory(storageKey,storageKey.split(':')[0]);
  const invited=page.searchParams.get('room');
  const selected=Number(page.searchParams.get('line')??localStorage.avalonLine);
  let route=lines[selected]?selected:0;
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const until=async(test,ms)=>{
    const end=Date.now()+ms;
    while(Date.now()<end){if(test())return true;await wait(60)}
    return !!test();
  };
  const validatePub=k=>typeof k==='string'&&/^[A-Za-z0-9+/]{87}=$/.test(k);
  const idOK=s=>typeof s==='string'&&/^[a-f0-9]{24}$/.test(s);
  const C=window.AvalonCrypto;
  let active;
  const matches=d=>!invited||invited===d.code&&(!invitePin||invitePin===(d.hostPub||d.ident?.pub));
  const recent=()=>!onlyLocal&&memory.recent(matches);
  const tab=memory.tab();
  // Only a pinned invite may resume a guest without an explicit choice.
  let saved=tab&&matches(tab)?tab:invited&&invitePin&&
    memory.recent(d=>!d.owner&&matches(d)&&d.route===route);
  const seat=d=>d?{code:d.code,token:d.token}:null;
  function select(d){saved=d;return seat(d)}
  function matchingSeat(code,name) {
    return memory.recent(d=>d.code===code&&d.name===name.trim()&&d.route===route&&
      (invited!==code||!invitePin||matches(d)));
  }
  const emit=()=>window.dispatchEvent(new Event('avalonstatus'));
  function persist(s) {
    if(!s.data.token||active!==s)return;
    if(!memory.save({...s.data,journal:s.engine?.journal}))s.noSave=true;
  }
  function run(s,command) {
    const rev=s.engine.table()?.rev;
    const result=s.engine.run(command);
    if(s.engine.table()?.rev!==rev) persist(s);
    return result;
  }
  function stop(s) {
    if(!s)return;
    clearInterval(s.clock);
    clearInterval(s.watchdog);
    s.closed=true;
    s.client?.end(true);
    if(active===s)active=null;
    emit();
  }
  function detach(forget=false) {
    memory.release(forget);
    saved=null;
    stop(active);
  }
  function reconnect(force=false) {
    const s=active;
    if(!s||s.closed||!memory.check())return;
    s.nextPoll=0;
    if(s.data.solo||!s.client||!s.data.token)return;
    if(!force&&s.connected&&s.client.connected)return;
    if(!s.connected&&Date.now()-s.connectingAt<500)return;
    // A thawed WebSocket can still report connected even though the broker
    // has discarded it. Start a clean subscription and fence late callbacks.
    s.offlineAt ||= Date.now();
    const old=s.client;
    s.connected=false;
    s.client=null;
    old.end(true);
    transport(s);
    emit();
  }

  function transport(s) {
    const d=s.data;
    const base='avalon-zz/v1/'+d.code;
    const inbox=base+'/host', replies=base+'/guest/'+d.device;
    const client=s.client=window.mqtt.connect(lines[d.route][1],{
      clientId:'sw'+random().slice(0,18),protocolVersion:4,
      connectTimeout:8500,clean:true,reconnectPeriod:2500,keepalive:20,
      resubscribe:false,queueQoSZero:false,timerVariant:'native'
    });
    const live=()=>!s.closed&&client===s.client;
    s.connectingAt=Date.now();
    s.publish=(topic,data)=>{
      if(live()&&client.connected)client.publish(topic,JSON.stringify(data),{qos:1,retain:false});
    };
    s.discover=()=>s.publish(inbox,{find:d.device});
    s.send=env=>s.publish(inbox,{from:d.device,pub:d.ident.pub,env});
    s.reply=(dev,packet)=>s.publish(base+'/guest/'+dev,packet);
    client.on('connect',()=>{
      if(!live())return;
      client.subscribe(d.owner?[inbox,replies]:[replies],{qos:1},(err,grants)=>{
        if(err||!client.connected||!live()||grants?.some(x=>x.qos===128))return;
        if(d.owner&&s.offlineAt){
          s.engine.resumeGuests();
          s.lastTick=Date.now();
        }
        s.connected=true;
        s.offlineAt=0;
        s.failures=0;
        if(s.pending)s.send(s.pending.env);
        s.nextPoll=0;
        if(!d.rid||s.probing)s.discover();
        emit();
      });
    });
    client.on('close',()=>{if(live()){s.offlineAt ||= Date.now();s.connected=false;emit()}});
    client.on('error',()=>{});
    client.on('message',(topic,bytes)=>{
      if(!live()||bytes.length>200000)return;
      let packet;
      try {packet=JSON.parse(new TextDecoder().decode(bytes))}catch{return}
      if(!packet)return;
      if(topic===inbox&&d.owner) {
        if(idOK(packet.find)&&packet.find!==d.device) {
          if(!s.probing)s.reply(packet.find,{rid:d.rid,pub:d.ident.pub});
        } else if(!s.probing&&idOK(packet.from)&&validatePub(packet.pub)&&packet.env) {
          handleGuest(s,packet).catch(()=>{});
        }
      } else if(topic===replies) {
        if(idOK(packet.rid)&&validatePub(packet.pub)) {
          if(s.probing&&packet.rid!==d.rid)s.taken=true;
          else if(!d.owner&&!d.rid&&(!s.pin||packet.pub===s.pin)){
            d.rid=packet.rid;d.hostPub=packet.pub;
          }
        } else if(!d.owner&&s.key&&packet.env) {
          C.open(s.key,packet.env).then(msg=>{
            if(!live())return;
            if(msg.kind==='closed'&&msg.rid===d.rid&&msg.to===d.device) {
              s.closedByOwner=true;
              s.pending?.resolve({expired:true,error:'房主已关闭房间'});
              return;
            }
            if(msg.kind==='reply'&&msg.rid===d.rid&&msg.to===d.device&&msg.seq===s.pending?.seq){
              s.pending.resolve(msg.body);
            }
          }).catch(()=>{});
        }
      }
    });
  }
  // Seat tokens belong to the host. Bind them to each peer's public key, ignore
  // client-supplied tokens, and reject duplicate or out-of-order actions.
  async function handleGuest(s,packet) {
    const d=s.data,{from,pub}=packet;
    const known=d.members[from];
    if(known&&known.pub!==pub)return;
    const key=s.keys.get(from)||await C.deriveKey(s.priv,pub);
    const msg=await C.open(key,packet.env);
    if(s.closed||!memory.check()||!msg||msg.kind!=='request'||msg.rid!==d.rid||msg.from!==from||
       !Number.isSafeInteger(msg.seq)||msg.seq<1||!msg.command)return;
    const peer=d.members[from], a=msg.command;
    if(peer&&peer.pub!==pub)return;
    if(peer&&msg.seq<=peer.seq){
      const previous=s.last.get(from);
      if(previous?.seq===msg.seq) s.reply(from,previous.packet);
      return;
    }
    if(!['join','poll','answer','leave'].includes(a.type))return;
    let body,member=peer;
    if(a.type==='join'&&!peer) {
      body=run(s,{type:'join',name:a.name,code:d.code,recoveryCode:a.recoveryCode});
      if(body.token){
        member=d.members[from]={pub,token:body.token,seq:msg.seq};
        s.keys.set(from,key);
      }
    } else if(peer) {
      const type=a.type==='join'?'poll':a.type;
      body=run(s,{...a,type,token:peer.token,code:d.code});
      if(a.type==='join'&&body.state)body.token=from;
    } else body={expired:true,error:'座位已失效，请重新加入'};
    if(member) {
      member.seq=msg.seq;
      if(body.left||body.expired) {
        delete d.members[from];s.keys.delete(from);s.last.delete(from);
      }
      if(a.type!=='poll'||body.expired) persist(s);
    }
    if(body.token)body.token=from;
    const env=await C.seal(key,{kind:'reply',to:from,rid:d.rid,seq:msg.seq,body});
    if(d.members[from]?.seq===msg.seq)s.last.set(from,{seq:msg.seq,packet:{env}});
    s.reply(from,{env});
  }
  async function rpc(s,cmd) {
    const d=s.data;
    if(!s.connected||s.closed||!memory.check())throw Error('正在重新连接，请稍后重试');
    const seq=++d.seq;
    const {token,code,...command}=cmd;
    if(cmd.type!=='poll') persist(s);
    const env=await C.seal(s.key,{kind:'request',from:d.device,rid:d.rid,seq,command});
    let result;
    s.pending={seq,env,resolve:reply=>{result=reply}};
    try {
      for(let i=0;i<2&&!result&&!s.closed;i++) {
        s.send(env);
        await until(()=>result||s.closed,3000);
      }
      if(!result)throw Error('房主暂时没有响应，请让房主回到游戏页面');
      s.responded=true;
      s.failures=0;
      s.nextPoll=Date.now()+1200;
      emit();
      return result;
    } finally {
      s.pending=null;
      if(!result&&!s.closed){
        s.responded=false;
        if(++s.failures>=2)reconnect(true);
        emit();
      }
    }
  }
  function enqueue(s,a) {
    const job=s.queue.then(()=>rpc(s,a));
    s.queue=job.catch(()=>{});
    return job;
  }
  function session(data) {
    const s={data,keys:new Map(),last:new Map(),nextPoll:0,queue:Promise.resolve(),connected:false,failures:0};
    if(!data.solo)s.watchdog=setInterval(()=>{
      if(s.closed||!s.data.token||document.hidden||!s.client)return;
      if(!s.connected&&Date.now()-s.connectingAt>15000)reconnect(true);
    },3000);
    return s;
  }
  async function ready(s) {
    if(!crypto.subtle||!window.mqtt)throw Error('请用 Safari 打开 HTTPS 网页，或选择本机试玩');
    s.data.ident??=await C.generateIdentity();
    s.priv=await C.importPrivate(s.data.ident.priv);
    transport(s);
    if(!await until(()=>s.connected,10500))throw Error('线路连接超时，请在首页换一条线路');
  }
  function startReferee(s) {
    s.lastTick=Date.now();
    s.clock=setInterval(()=>{
      if(s.closed||(!s.data.solo&&!s.connected))return;
      const now=Date.now();
      if(now-s.lastTick>5000){
        if(!memory.check())return;
        s.engine.resumeGuests();
        if(!s.data.solo)reconnect(true);
        s.lastTick=now;
        return;
      }
      s.lastTick=now;
      // Keep the owner of the page as referee, even after Safari suspends it.
      const g=s.engine.table();
      const owner=g?.players.find(p=>p.id===g.host);
      if(owner) owner.seen=Date.now();
      run(s);
    },300);
  }
  async function openRoom(a) {
    const solo=a.type==='solo'||onlyLocal;
    for(let attempt=0;attempt<4;attempt++){
      const s=active=session({owner:true,name:a.name.trim(),solo,route,device:random(),rid:random(),members:{}});
      try{
        s.engine=window.createAvalonTable();
        let result=s.engine.run({type:'create',name:a.name});
        if(result.error){stop(s);return result}
        s.data.code=result.state.code;
        if(!solo){
          s.probing=true;
          await ready(s);
          await wait(900);
          if(s.taken){stop(s);continue}
          s.probing=false;
        }else {
          for(let i=0;i<4;i++) result=s.engine.run({type:'bot',code:s.data.code,token:result.token});
        }
        s.data.token=result.token;
        startReferee(s);
        persist(s);emit();
        return result;
      }catch(e){stop(s);throw e}
    }
    throw Error('房号分配失败，请重试');
  }
  async function joinRoom(a) {
    const s=active=session({owner:false,name:a.name.trim(),code:a.code,device:random(),route,seq:0});
    try{
      s.pin=invited===a.code?invitePin:null;
      await ready(s);
      for(let i=0;i<3&&!s.data.rid;i++){
        if(i)s.discover();
        await until(()=>s.data.rid,1400);
      }
      if(!s.data.rid)throw Error('找不到房间，请确认房号、线路以及房主是否在线');
      s.key=await C.deriveKey(s.priv,s.data.hostPub);
      // Save before publishing. If the first reply is lost, polling with this
      // exact identity recovers the accepted join instead of adding a player.
      s.data.token=s.data.device;
      persist(s);
      const result=await enqueue(s,{type:'join',name:a.name,recoveryCode:a.recoveryCode});
      if(result.error){detach(true);return result}
      s.data.token=result.token||s.data.device;
      persist(s);
      return {...result,token:s.data.token};
    }catch(e){stop(s);throw e}
  }
  async function restore() {
    const {journal,...data}=saved;
    saved=null;
    const s=active=session(data);
    route=data.route;
    if(data.owner)s.engine=window.createAvalonTable(journal);
    if(!data.owner)data.seq+=1000000;
    persist(s);
    if(!data.solo) {
      s.priv=await C.importPrivate(data.ident.priv);
      if(!data.owner)s.key=await C.deriveKey(s.priv,data.hostPub);
      if(s.closed)return;
      transport(s);
    }
    if(data.owner)startReferee(s);
  }
  async function api(a) {
    if(a.type==='create'||a.type==='solo')return openRoom(a);
    if(a.type==='join')return joinRoom(a);
    if(!active&&saved){
      try{await restore()}catch(e){stop(active);throw e}
    }
    const s=active;
    if(!s)return {expired:true,error:'请重新加入房间'};
    if(a.type==='qr')return {svg:s.engine?.qr(a.url)||makeQR(a.url)};
    if(a.type==='leave'&&s.data.owner){
      if(s.connected){
        await Promise.allSettled(Object.entries(s.data.members).map(async([dev,m])=>{
          const key=await C.deriveKey(s.priv,m.pub);
          const env=await C.seal(key,{kind:'closed',rid:s.data.rid,to:dev});
          s.reply(dev,{env});
        }));
        await wait(250);
      }
      if(active===s)detach(true);
      return {left:true};
    }
    if(s.closedByOwner){detach(true);return {expired:true,error:'房主已关闭房间'}}
    if(!s.data.owner&&a.type==='poll'&&a.rev!==undefined&&Date.now()<s.nextPoll)return {};
    const result=s.data.owner?run(s,a):await enqueue(s,a);
    if(active===s){
      if(result.expired||result.left)detach(true);
      else if(a.type==='poll')memory.touch();
    }
    return result;
  }
  function makeQR(url){return window.createAvalonTable().qr(url)}
  function invite(){
    const d=active.data;
    const u=new URL(page.origin+page.pathname);
    u.searchParams.set('room',d.code);
    u.searchParams.set('line',d.route);
    u.hash=new URLSearchParams({key:d.hostPub||d.ident.pub}).toString();
    return u.href;
  }
  function status() {
    if(active?.data.solo)return '本机模式';
    if(!active)return onlyLocal?'离线版':'网页联机';
    if(!active.connected)return '连接中';
    if(active.responded===false)return '等待房主';
    return lines[active.data.route][0];
  }
  return {api,invite,resume:seat(saved),recent,matchingSeat,select,reconnect,detach,onlyLocal,lines,status, get route(){return route},
    get solo(){return !!active?.data.solo},get owner(){return !!active?.data.owner},
    get noSave(){return active?.noSave},setRoute(i){if(!active&&lines[i]){route=i;localStorage.avalonLine=i}}
  };
})();
