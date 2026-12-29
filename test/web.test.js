'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const read=file=>readFileSync(resolve(__dirname,'..',file),'utf8');
const js=['public/reconnect.js','web/crypto.js','web/engine.js','web/online.js'].map(read);

const home='https://example.org/avalon/';

function network(t) {
  const routes=new Map(), traffic=[],clients=new Set();
  const timers=new Set();
  t.after(()=>{for(const timer of timers)clearInterval(timer)});
  const profiles=new WeakMap();
  function browser(url=home,storage=new Map(),shared=profiles.get(storage)||new Map()) {
    profiles.set(storage,shared);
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
      localStorage:{get length(){return shared.size},key:i=>[...shared.keys()][i],
        getItem:k=>shared.get(k),setItem:(k,x)=>shared.set(k,x),removeItem:k=>shared.delete(k)},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,x)=>storage.set(k,x),removeItem:k=>storage.delete(k)},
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

test('Saved seat survives a QR rescan, manual entry and a stale socket, then expires on leave',async t=>{
  const {browser,clients}=network(t);
  const host=browser().web;
  const first=await host.api({type:'create',name:'Host'});
  const code=first.state.code,link=host.invite();
  const shared=new Map();
  const guest=browser(link,new Map(),shared).web;
  const joined=await guest.api({type:'join',code,name:'Kai'});
  const old=[...clients].at(-1);
  old.topics.clear(); // still "connected" even though no deliveries will arrive
  const pending=guest.api({type:'poll'});
  await new Promise(r=>setTimeout(r,100));
  guest.reconnect(true);
  assert.equal((await pending).state.me,joined.state.me);
  old.emit('close');
  assert.equal(guest.status(),'EMQX');
  assert.equal(browser(link.replace('#key=','#key=other'),new Map(),shared).web.resume,null);
  const manual=browser(home,new Map(),shared).web;
  assert.equal(manual.matchingSeat(code,'Kai').token,joined.token);
  assert.equal(manual.matchingSeat(code,'Else'),null);
  const again=browser(link,new Map(),shared).web;
  assert.equal(again.resume.token,joined.token);
  const back=await again.api({type:'poll',...again.resume});
  assert.equal(back.state.me,joined.state.me);
  assert.equal(back.state.players.length,2);
  assert.ok(back.state.players.every(p=>p.online));
  await again.api({type:'leave'});
  assert.equal(browser(link,new Map(),shared).web.resume,null);
  assert.equal((await host.api({type:'poll',code,token:first.token})).state.players.length,1);
});

test('Recovery requires the host and an offline seat, and revokes the old device mid-game',async t=>{
  const {create,advance}=network(t).browser();
  const engine=create();
  const first=engine.run({type:'create',name:'Host'});
  const code=first.state.code;
  const join=(name,recoveryCode)=>engine.run({type:'join',name,code,recoveryCode});
  const player=join('Kai');
  const token=player.token,target=player.state.me;
  for(let i=0;i<3;i++)join('Test'+i);
  const host=(type,props={})=>engine.run({type,code,token:first.token,...props});
  const issue=()=>host('recover',{target});
  const poll=()=>engine.run({type:'poll',code,token});
  const start=host('manage',{command:{type:'start'}});
  assert.ok(!start.error,start.error);
  const before=poll().state;
  assert.ok(issue().error);
  advance(20000);
  host('poll');engine.run();
  assert.ok(host('poll').state.players.find(p=>p.id===target).online);
  advance(26000);
  host('poll');engine.run();
  assert.ok(!host('poll').state.players.find(p=>p.id===target).online);
  assert.ok(join('Kai').needsCode);
  assert.ok(engine.run({type:'recover',code,target,token:engine.table().players.at(-1).token}).error);
  const pin=issue().recoveryCode;
  assert.match(pin,/^\d{8}$/);
  assert.ok(!JSON.stringify(host('poll').state).includes('recoveryCode'));
  assert.ok(!join('Kai','wrong').state);
  assert.ok(!join('Test1',pin).state);
  const recovered=join('Kai',pin);
  assert.notEqual(recovered.token,token);
  assert.equal(recovered.state.me,target);
  assert.deepEqual(recovered.state.game.me,before.game.me);
  assert.equal(recovered.state.players.length,5);
  assert.ok(recovered.state.players.find(p=>p.id===target).online);
  assert.ok(poll().expired);
  assert.ok(!join('Kai',pin).state);
  const restored=create(JSON.parse(JSON.stringify(engine.journal)));
  const next=restored.run({type:'poll',code,token:recovered.token});
  assert.equal(next.state.me,target);
  assert.ok(restored.run({type:'poll',code,token}).expired);
});

test('Reconnecting cancels unused codes and limits their lifetime and guesses',()=>{
  const {dispatch,rooms,tick}=require('../rooms');
  const first=dispatch({type:'create',name:'Host'});
  const code=first.state.code;
  const peer=dispatch({type:'join',code,name:'Kai'});
  const g=rooms.get(code),p=g.players[1];
  function offline(){
    p.seen-=47000;
    if(g.room)g.room.members[p.id].lastSeen=p.seen;
    tick();
  }
  const issue=()=>dispatch({type:'recover',code,target:peer.state.me,token:first.token}).recoveryCode;
  const tryCode=recoveryCode=>dispatch({type:'join',code,name:'Kai',recoveryCode});
  offline();
  const old=issue();
  dispatch({type:'poll',code,token:peer.token});
  offline();
  assert.ok(tryCode(old).needsCode);
  const bad=issue();
  for(let i=0;i<5;i++)assert.ok(tryCode('00000000').needsCode);
  assert.ok(tryCode(bad).needsCode);
  const expired=issue();
  p.recovery.until=Date.now()-1;
  assert.ok(tryCode(expired).needsCode);
  assert.equal(tryCode(issue()).state.me,peer.state.me);
  assert.ok(dispatch({type:'poll',code,token:peer.token}).expired);
  rooms.delete(code);
});
