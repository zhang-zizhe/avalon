'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const read=file=>readFileSync(resolve(__dirname,'..',file),'utf8');
const js=['web/crypto.js','web/engine.js','web/online.js'].map(read);

const home='https://example.org/avalon/';

function network(t) {
  const routes=new Map(), traffic=[],clients=new Set();
  const timers=new Set();
  t.after(()=>{for(const timer of timers)clearInterval(timer)});
  function browser(url=home,storage=new Map()) {
    const mqtt={connect(line){
      const c=new EventEmitter();
      clients.add(c);
      if(!routes.has(line))routes.set(line,new Set());
      const all=routes.get(line);
      all.add(c);
      Object.assign(c,{
        topics:new Set(),
        subscribe(names,opts,done){
          names.forEach(n=>c.topics.add(n));
          done(null,names.map(topic=>({topic,qos:1})));
        },
        publish(topic,raw,opts){
          assert.ok(!opts.retain);
          traffic.push([topic,raw]);
          for(const other of all) if(other.topics.has(topic))
            queueMicrotask(()=>other.emit('message',topic,Buffer.from(raw)));
        },
        end(){all.delete(c);c.connected=false;c.emit('close')},
        reconnect(){c.connected=true;c.emit('connect')}
      });
      queueMicrotask(()=>c.reconnect());
      return c;
    }};
    let elapsed=0;
    const box={Date:class extends Date{static now(){return Date.now()+elapsed}},navigator:{},location:new URL(url),document:{querySelector:()=>null,addEventListener(){}},
      localStorage:{},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,x)=>storage.set(k,x),removeItem:k=>storage.delete(k)},
      window:{mqtt,dispatchEvent(){}},crypto:webcrypto,btoa,atob,URL,URLSearchParams,TextEncoder,TextDecoder,
      setTimeout,clearInterval,setInterval:(fn,n)=>{const id=setInterval(fn,n);timers.add(id);return id},Event};
    const ctx=vm.createContext(box);
    for(const src of js)vm.runInContext(src,ctx);
    return {advance:ms=>elapsed+=ms,web:box.window.AvalonWeb,create:box.window.createAvalonTable,storage};
  }
  return {browser,traffic,clients};
}


test('Pages: two encrypted join methods, roles stay private, host and guests can resume',async t=>{
  const {browser,traffic}=network(t);
  const storage=new Map(), host=browser(home,storage);
  const first=await host.web.api({type:'create',name:'Moderator'});
  const code=first.state.code,link=host.web.invite();
  assert.match(link,/avalon\/\?room=\d{4}&line=0#key=/);
  assert.match((await host.web.api({type:'qr',url:link})).svg,/<path fill="#0a1221"/);
  const guests=[browser(link),browser(),browser(link),browser()];
  const joined=await Promise.all(guests.map(({web},i)=>web.api({type:'join',code,name:'Seat'+i})));
  assert.ok(joined.every(r=>r.token));
  const call=(type,params={})=>host.web.api({type,code,token:first.token,...params});
  const game=(await call('manage',{command:{type:'start'}})).state;
  assert.equal(game.phase,'reveal');
  const snapshots=await Promise.all(guests.map((g,i)=>g.web.api({type:'poll',code,token:joined[i].token})));
  for(const {state} of snapshots){
    assert.equal(state.game.roles,null);
    assert.equal(state.game.me.id,state.me);
    assert.equal(state.devices,undefined);
  }
  assert.ok(!JSON.stringify(traffic).includes('Moderator'));
  const restored=browser(home,storage);
  const view=await restored.web.api({type:'poll',...restored.web.resume});
  assert.equal(view.state.game.me.role,game.game.me.role);
  assert.equal(view.state.game.leader,game.game.leader);
  assert.deepEqual(JSON.stringify(view.state.game.me.sees),JSON.stringify(game.game.me.sees));
});

test('Offline practice starts with a legal five-seat table and four bots',async t=>{
  const {browser}=network(t);
  const {web}=browser('file:///tmp/avalon.html');
  const r=await web.api({type:'solo',name:'Rook'});
  assert.equal(r.state.players.length,5);
  assert.equal(r.state.players.filter(p=>p.bot).length,4);
  assert.equal((await web.api({code:r.state.code,token:r.token,type:'manage',command:{type:'start'}})).state.phase,'reveal');
  assert.ok(!/<script [^>]*src=|url\(art\//.test(read('downloads/avalon.html')));
});
