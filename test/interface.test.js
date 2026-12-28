'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const pkg=require('../package.json');
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

function shell(locale){
  const storage=new Map(), events={}, elements={};
  const ctx=vm.createContext({
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    navigator:{language:locale}, document:{documentElement:{}},
    window:{addEventListener:(name,fn)=>events[name]=fn}, modal:{open:false},
    $:key=>elements[key]??={setAttribute(){}}, main:{}, render(){}, name:'',automaticName:true,
    web:{status:()=>'网页联机',route:0,lines:[['EMQX']]},sound:true,st:null
  });
  const run=code=>vm.runInContext(code,ctx);
  for(const file of ['config','en','table'])run(source('public/'+file+'.js'));
  run("GAME.avatar=()=>'';name=randomName();footer();bar();home()");
  return {run,ctx,events,storage,elements};
}

test('Locale defaults, manual selection, custom names and restoration',()=>{
  for(const locale of ['zh-CN','zh-Hant-TW','zh','en-US','fr-FR','ja','']){
    const {run,ctx,events,storage}=shell(locale);
    const chinese=locale.startsWith('zh');
    assert.equal(run('language'),chinese?'zh':'en');
    for(let i=0;i<50;i++){
      const n=run('randomName()');
      assert.ok(n.length<=10);
      assert.match(n,chinese?/^\p{Script=Han}+$/u:/^[a-z]+$/i);
    }
    run('setLanguage("zh")');
    assert.match(ctx.name,/\p{Script=Han}/u);
    assert.equal(storage.get('boardgames.language.v1'),'zh');
    ctx.navigator.language='fr';
    events.languagechange();
    assert.equal(run('language'),'zh');
    run('automaticName=false; name="雪Ada"; setLanguage(null)');
    assert.equal(ctx.name,'雪Ada');
    assert.equal(run('language'),'en');
    assert.equal(storage.size,0);
    assert.equal(run("tr('房间号')"),'Room code');
    ctx.navigator.language='zh-TW';
    events.languagechange();
    assert.equal(run('language'),'zh');
  }
});

test('Home, accessibility labels, issue link and local bundles follow the repository',()=>{
  const {ctx,elements,run}=shell('de');
  const html=elements['#foot'].innerHTML;
  assert.ok(html.includes('github.com/zhang-zizhe/'+pkg.game+'/issues/new'));
  assert.match(html,/No commercial use/);
  assert.match(elements['#bar'].innerHTML,/Switch to Chinese/);
  assert.match(ctx.main.innerHTML,/Create room/);
  assert.match(ctx.main.innerHTML,/Join room/);
  assert.equal(run('GAME.version'),pkg.version);
  assert.equal(run('GAME.id'),pkg.game);
  assert.match(source('README.md'),/README.zh-CN.md/);
  assert.match(source('README.zh-CN.md'),/\(README.md\)/);
  for(const suffix of ['.zip','-lan.zip','-offline.zip','.html']){
    const file='downloads/'+pkg.game+suffix;
    assert.ok(fs.statSync(path.join(__dirname,'..',file)).size>1000);
  }
});

test('QR modules stay dark even with unfilled toolbar icons',()=>{
  const qr=require('../rooms').qr;
  for(const url of ['http://172.20.10.1:1530/?room=3385',
    'https://example.org/'+pkg.game+'/?room=3385&line=0#key='+'X'.repeat(92)]){
    const svg=qr(url);
    assert.match(svg,/<rect [^>]*fill="white"/);
    assert.match(svg,/<path [^>]*fill="#0a1221"/);
    assert.ok(svg.includes('M4 4h1v1h-1z'));
  }
  assert.match(source('public/table.css'),/#qr path\{fill:#0a1221/);
});

test('Only old generated combinations migrate. Explicit nicknames always win.',()=>{
  const {run}=shell('en');
  run('const old=GAME.names[0][0]+GAME.names[1][0]');
  assert.equal(run('isRolledName(old, undefined)'),true);
  assert.equal(run('isRolledName(old, "")'),false);
  assert.equal(run('isRolledName("Ada雪", undefined)'),false);
  assert.equal(run('isRolledName("SkyBear", "SkyBear")'),true);
});

test('A versioned worker replaces stale assets without reloading an active game',async()=>{
  for(const updating of [false,true]){
    const navigations=[],registrations=[];
    const ctx=vm.createContext({
      document:{currentScript:{dataset:{release:pkg.version},hasAttribute:()=>updating}},
      location:{protocol:'https:',replace:url=>navigations.push(url)},setTimeout(){},
      navigator:{serviceWorker:{register(url){
        registrations.push(url);
        return Promise.resolve({installing:null,waiting:null});
      }}}
    });
    vm.runInContext(source('web/install.js'),ctx);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(registrations,['./sw.js?release='+pkg.version]);
    assert.deepEqual(navigations,updating?['./?v='+pkg.version]:[]);
    const html=source(updating?'update.html':'index.html');
    assert.ok(html.includes('data-release="'+pkg.version+'"'));
    assert.ok(html.includes(source('web/install.js')));
  }
});
