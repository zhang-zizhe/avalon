'use strict';
const {server}=require('../server');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
test('LAN: five players, private voting, Lady token, replacement device, assassination and reset',async t=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const send=async msg=>(await fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(msg)})).json();
  const first=await send({type:'create',name:'Leader'});
  const code=first.state.code;
  const seats=[first];
  const join=async name=>seats.push(await send({type:'join',name,code}));
  for(let i=1;i<5;i++)await join('Guest'+i);
  const read=async(i,type='poll',args={})=>{
    const r=await send({type,code,token:seats[i].token,...args});
    assert.ok(!r.error,r.error);
    return r.state;
  };
  const cmd=(type,args={})=>read(0,'manage',{command:{type,...args}});
  const play=(i,s,type,args={})=>read(i,'answer',{move:{type,...args},serial:s.serial});
  await cmd('setting',{key:'lady',value:true});
  let s=await cmd('start');
  const prior=await read(2);
  await join('Replacement');
  assert.equal((await read(5)).game.me,null);
  const dev=(await read(0)).devices[0].dev;
  await cmd('rebind',{dev,id:prior.me});
  assert.equal((await read(5)).game.me.role,prior.game.me.role);
  assert.equal((await read(2)).game.me,null);
  seats[2]=seats[5];
  for(let i=0;i<5;i++)s=await play(i,s,'ready');
  const idx=pid=>s.game.seats.indexOf(pid);
  for(let j=0;j<3;j++){
    const team=s.game.seats.slice(0,s.game.quests[j].size);
    s=await play(idx(s.game.leader),s,'propose',{team});
    for(let i=0;i<5;i++){
      s=await play(i,s,'vote',{approve:true});
      if(!i)assert.equal((await read(1)).game.me.vote,null);
    }
    assert.equal(s.game.phase,'quest');
    for(const pid of team)s=await play(idx(pid),s,'quest',{success:true});
    if(j===1){
      const holder=idx(s.game.lady.holder);
      s=await play(holder,s,'lady',{target:s.game.seats[(holder+1)%5]});
      assert.equal(s.game.me.ladyChecks.length,1);
      assert.equal((await read((holder+1)%5)).game.me.ladyChecks.length,0);
    }
  }
  assert.equal(s.game.phase,'assassin');
  const views=await Promise.all([0,1,2,3,4].map(i=>read(i)));
  const assassin=views.findIndex(v=>v.game.me.role==='assassin');
  const target=views.find(v=>v.game.me.role==='merlin').me;
  s=await play(assassin,s,'assassinate',{target});
  assert.equal(s.game.winner,'evil');
  assert.equal(s.game.roles[target],'merlin');
  assert.equal((await read(0,'reset')).phase,'lobby');
});
