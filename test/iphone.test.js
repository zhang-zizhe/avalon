'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {once} = require('node:events');
const {spawn, execFileSync} = require('node:child_process');
const {mkdtempSync, rmSync} = require('node:fs');
const path = require('node:path');
const {tmpdir} = require('node:os');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

test('iPhone chooses the local hotspot before cellular, with Wi-Fi and offline fallbacks',()=>{
  execFileSync('python3',['-m','unittest','discover','-s','test','-p','hotspot_test.py'],{cwd:path.resolve(__dirname,'..')});
});

test('iPhone bundle: isolated host relay, LAN actions, reconnect, reset and 10 clients', {timeout:65000},async t=>{
  const tmp = mkdtempSync(path.join(tmpdir(),'avalon-build-'));
  execFileSync('python3',[path.resolve(__dirname,'../iphone/build.py'), tmp]);
  const proc = spawn('python3',[path.join(tmp,'avalon.py'),'--no-open']);
  let alive=true,timer,errors='';
  proc.stderr.on('data',data=>{errors+=data});
  t.after(async()=>{
    alive=false;
    clearInterval(timer);
    if(proc.exitCode===null){proc.kill();await once(proc,'exit')}
    rmSync(tmp,{force:true,recursive:true});
    assert.equal(errors,'');
  });
  const [data]=await once(proc.stdout,'data');
  let line=data.toString();
  if(!line.includes('http:')) line+=(await once(proc.stdout,'data'))[0];
  const local=line.match(/http:\/\/127.0.0.1:\d+/)[0];
  const guest=local.replace('127.0.0.1','127.0.0.2');
  const post=(base,body,route='/api',extra={})=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json','Origin':base,...extra},body:JSON.stringify(body)});
  const request=async(base,body)=>{
    const r=await post(base,body);
    assert.equal(r.status,200);
    return r.json();
  };
  const localHTML=await (await fetch(local)).text();
  const port=Number(new URL(local).port);
  assert.equal((await request(local,{type:'network'})).port,port);
  assert.deepEqual(await request(guest,{type:'network'}),{ips:[],port});
  const key=localHTML.match(/name="table-key" content="([\da-f]+)"/)[1];
  const guestHTML=await (await fetch(guest+'/?room=1234')).text();
  assert.ok(guestHTML.includes('content="guest"'));
  assert.ok(!guestHTML.includes('table-key')&&!guestHTML.includes('/host.js'));
  assert.equal((await fetch(guest+'/host.js')).status,404);
  assert.equal((await fetch(guest+'/avalon.py')).status,404);
  assert.equal((await post(guest,[],'/table/step',{'X-Table-Key':key})).status,403);
  assert.equal((await post(local,[],'/table/step')).status,403);
  assert.equal((await post(local,{},'/api',{'Origin':'https://example.org'})).status,403);
  for(const file of ['app.js','style.css','data.js','art/lake.svg','table.js','en.js','config.js','table.css','art/title.woff']) {
    const r=await fetch(guest+'/'+file);
    assert.ok(r.ok,file);
    await r.arrayBuffer();
  }
  // Run the shipped engine directly with the same Web Crypto and HTTP protocol.
  const script=await (await fetch(local+'/host.js')).text();
  vm.runInNewContext(script,{
    crypto:webcrypto,document:{querySelector:()=>({content:key}),addEventListener(){}},navigator:{},
    setInterval:(fn,d)=>(timer=setInterval(fn,d)),setTimeout,location:new URL(local),
    fetch:(url,init)=>alive?fetch(local+url,init):{status:403}
  });
  assert.ok((await request(guest,{type:'create',name:'来客'})).error);
  const first=await request(local,{type:'create',name:'开房手机'});
  const code=first.state.code;
  const qr=await request(local,{type:'qr',url:guest+'/?room='+code});
  assert.ok(qr.svg.includes('<path'));
  const hotspot=await request(local,{type:'qr',url:`http://172.20.10.1:${port}/?room=${code}`});
  assert.ok(hotspot.svg.includes('<path'));
  assert.notEqual(qr.svg,hotspot.svg);
  const clients=[first];
  const play=(i,type='poll',args={})=>request(i?guest:local,{code,type,token:clients[i].token,...args});
  const join=async i=>clients.push(await request(guest,{type:'join',name:'来客'+i,code}));

  for(let i=1;i<10;i++)await join(i);
  assert.ok((await play(1,'manage',{command:{type:'start'}})).error);
  const s=(await play(0,'manage',{command:{type:'start'}})).state;
  assert.equal(s.phase,'reveal');
  const views=await Promise.all(clients.map((_,i)=>play(i)));
  assert.equal(new Set(views.map(r=>r.state.me)).size,10);
  for(const [i,{state}] of views.entries()){
    assert.equal(state.game.me.id,state.me);
    assert.equal(state.game.roles,null);
    assert.ok(state.players.every(p=>!p.dev&&!p.token));
    assert.equal((await play(i)).state.game.me.role,state.game.me.role);
    await play(i,'answer',{serial:s.serial,move:{type:'ready'}});
  }
  assert.equal((await play(1)).state.phase,'team');
  assert.equal((await play(0,'reset')).state.phase,'lobby');
});
