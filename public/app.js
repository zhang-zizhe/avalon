'use strict';
const $=s=>document.querySelector(s), main=$('main'),modal=$('#modal');
const phone=$('meta[name="phone"]')?.content;
const web=window.AvalonWeb;
function legacyAlias(){
  try{
    const v=JSON.parse(localStorage.getItem('avalon.name'));
    if(typeof v==='string'&&v.length<=10)return v;
  }catch{}
  return '';
}
const savedAlias=localStorage.avalonAlias||legacyAlias();
let automaticName=isRolledName(savedAlias,localStorage.avalonAliasAuto??'');
let name=automaticName?randomName():savedAlias;
let code=new URL(location.href).searchParams.get('room')||'';
const lanSeats=web?null:seatMemory('avalonSeat',GAME.id+'.lan');
let session=web?web.resume:lanSeats.tab();
if(code&&session?.code!==code)session=null;
if(!web&&code&&!session)session=lanSeats.recent(d=>d.code===code);
if(session&&!web)lanSeats.save(session);
let st=null,net=null,ip,connected=false,polling=false,busy=false,sound=localStorage.avalonSound!=='0';
const hotspotIP='172.20.10.1';
let manualIP=false;
let visibleRole=false,selected=[],toastTimer,ctx;
function toast(msg) {
  if(modal.open){
    let status=modal.querySelector('[role=status]');
    if(!status) {
      status=document.createElement('p');
      status.setAttribute('role','status');
      status.style.color='#ffbe95';
      modal.querySelector('.inside').append(status);
    }
    status.textContent=msg;
    return;
  }
  const t=$('#toast');
  t.textContent=msg;t.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3200);
}
function soundFx(freq=520) {
  if(!sound) return;
  try {
    ctx??=new AudioContext();
    const osc=ctx.createOscillator(),vol=ctx.createGain();
    osc.frequency.value=freq;
    vol.gain.value=.035;
    vol.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.23);
    osc.connect(vol).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.24);
  }catch{}
}
async function api(payload) {
  if(web)return web.api(payload);
  const data=await lanRequest(payload);
  if(!connected) {connected=true;bar()}
  return data;
}
function clearRoom(forget=true) {
  session=st=null;
  lanSeats?.release(forget);
  releaseScreen();
  cleanURL();
  code='';modal.close();render();
}
function cleanURL(){
  if(location.protocol!=='file:')history.replaceState(null,'',location.pathname);
}
async function request(type,params={}) {
  if(type==='poll'?(busy||polling):busy) return;
  if(type==='poll') polling=true;else busy=true;
  const old=session;
  const opening=web&&['join','create','solo'].includes(type);
  const submit=opening&&$('[data-do="'+type+'"]');
  if(submit){submit.disabled=true;submit.textContent=type==='solo'?tr("正在准备…"):`${tr("正在连接")} `+web.lines[web.route][0]+'…'}
  try {
    const data=await api({token:session?.token,code:session?.code,type,serial:st?.serial,rev:st?.rev,...params});
    if(old!==session)return;
    if(data.recoveryCode)return displayCode(params.target,data.recoveryCode);
    if(data.needsCode&&$('#recoveryCode')){
      $('#recoveryField').hidden=false;
      $('#recoveryCode').focus();
    }
    if(type==='poll'&&!data.expired&&!data.error)lanSeats?.touch();
    if(data.left||(data.expired&&session)) clearRoom();
    if(data.error) {toast(tr(data.error));return}
    if(!data.state||st&&data.state.rev<st.rev) return;
    const s=data.state;
    if(!st&&type==='poll')cleanURL();
    if(data.token) {
      if(data.token!==session?.token){
        session={code:s.code,token:data.token,name:name.trim()};
        lanSeats?.save(session);
        keepScreenAwake();
      }
      if(['create','join','solo'].includes(type)) {localStorage.avalonAlias=name;localStorage.avalonAliasAuto=automaticName?name:"";modal.close();cleanURL()}
    }
    const phaseChanged=st?.serial!==s.serial||st?.phase!==s.phase;
    if(phaseChanged) {
      selected=[];
      visibleRole=false;
      if(st) soundFx(860);
      modal.close();
    }
    const transferOpen=modal.open&&modal.dataset.decision==='devices';
    const updated=transferOpen&&JSON.stringify(st.devices)!==JSON.stringify(s.devices);
    st=s;
    render();
    if(updated)devices();
    if(phaseChanged&&window.innerWidth<=820)window.scrollTo(0,0);
  }catch(e){
    if(old!==session)return;
    if(!web&&!(e instanceof TypeError||e.name==='AbortError'))console.error(e);
    connected=false;bar();
    if(type!=='poll') toast(web?tr(e.message):phone?tr("无法连接，请确认开房手机保持游戏界面，所有人连接同一 Wi-Fi。"):tr("无法连接牌桌，请检查网络后重试"));
  }finally {
    if(submit?.isConnected){
      submit.disabled=false;
      submit.innerHTML=type==='join'?tr("进入房间"):type==='create'?icon('plus')+tr("创建房间"):icon('bot')+tr("本机试玩");
    }
    if(type==='poll') polling=false;else busy=false;
  }
}
function openModal(title,body,wide=false) {
  modal.dataset.decision='';modal.className=wide?'wide':'';
  modal.innerHTML=`<div class="modalhead"><h2>${title}</h2>${btn('close',icon('close')+`<span class="sr">${tr("关闭")}</span>`,'plain')}</div><div class="inside">${body}</div>`;
  modal.showModal();modal.scrollTop=0;
}
function joinOpen(){
  openModal(tr("加入房间"),`<label for="joinName">${tr("玩家昵称")}</label><input id="joinName" maxlength="10" value="${esc(name)}" placeholder="${tr("输入昵称")}">
    <label for="code">${tr("房间号")}</label><input id="code" inputmode="numeric" maxlength="4" placeholder="0000" value="${esc(code)}">
    <div id="recoveryField" hidden><label for="recoveryCode">${bi('房主提供的恢复码','Recovery code from host')}</label>
      <input id="recoveryCode" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="00000000"></div>
    ${btn('join',tr("进入房间"),'gold block')}<p class="small">${web?`${tr("当前线路为")} `+web.lines[web.route][0]+tr("，请和房主保持一致。"):tr("请使用房主分享的局域网地址，并连接同一网络。")}</p>`);
  $('#code').focus();
}
const inviteURL=()=>web?web.invite():`http://${ip}:${net?.port||location.port}/?room=${st.code}`;
async function loadQR() {
  const qr=$('#qr');
  if(!qr||(!web&&!ip))return;
  try{const r=await api({type:'qr',url:inviteURL()});if(!r.svg)throw Error();
    qr.innerHTML=r.svg;
  }catch{qr.textContent=bi('二维码不可用，请复制邀请链接','QR unavailable. Copy the invite link.')}
}
function webInvite() {
  if(web.solo)return `<div class="practice">${icon('bot')}<h2>${tr("本机试玩")}</h2><p class="small">${tr("已加入电脑玩家。")}<br>${tr("可调整人数后开局。")}</p></div>`;
  return `<div class="small">${tr("房 间 号")}</div><strong>${st.code}</strong>
    <div id="qr"></div><h3>${tr("扫码加入牌桌")}</h3>
    <p class="small">${tr("线路")} ${web.route+1} · ${web.lines[web.route][0]}</p>
    ${btn('copy',icon('copy')+` ${tr("复制邀请链接")}`,'outline')}
    <p class="small">${host()?tr("保持网页在前台，开局前核对昵称。"):tr("房主暂离时请等对方回到页面。")}</p>
    ${web.noSave?`<p class="small">${tr("当前浏览器无法保存进度，请勿刷新。")}</p>`:''}`;
}
function phoneAddress(){
  const hotspot=ip===hotspotIP;
  return `<div class="addressTools">
    ${btn('hotspot',icon('wifi')+tr("本机开热点"),hotspot?'gold':'outline')}
    ${btn('editIP',tr("手动填 IP"),'outline')}</div>
    <p class="small">${hotspot?tr("请朋友在「无线局域网 → 热点旁的 ⓘ」核对「路由器」。若与上方地址不同，点「手动填 IP」修改。"):tr("这台手机也在开个人热点？请朋友先连上热点，再点「本机开热点」。")}</p>
    <p class="phoneHint">${tr("请保持此页面打开，勿刷新或锁屏。")}</p>`;
}
function editIP(){
  const keys=['1','2','3','4','5','6','7','8','9','.','0','backspace'];
  openModal(tr("手动填 IP"),`<p class="small">${tr("本机开热点时，填朋友手机上该热点的「路由器」地址。连接 Wi-Fi 时，填开房手机的「IP 地址」。")}</p>
    <div class="ipEntry"><input id="phoneIP" type="text" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="15" aria-label="${tr("邀请 IP 地址")}" placeholder="${tr("点下方数字填写")}" value="${ip||''}">
    ${btn('ipKey:clear',tr("清空"),'plain')}</div>
    <div class="ipPad">${keys.map(k=>btn('ipKey:'+k,k==='backspace'?tr("删除"):k)).join('')}</div>
    ${btn('setIP',tr("更新二维码"),'gold block')}
    ${btn('autoIP',tr("重新自动识别"),'plain block')}`);
}
function useIP(address){
  manualIP=true;
  ip=address;
  if(modal.open)modal.close();
  lobby();
}
function lanInvite(){
  return `<div class="small">${tr("房 间 号")}</div><strong>${st.code}</strong>
    ${ip?`<div id="qr"></div><h3>${tr("扫码加入牌桌")}</h3><p class="small">${phone==='host'&&ip===hotspotIP?tr("连上这台 iPhone 的热点后扫码"):tr("同一 Wi-Fi 下扫码或打开邀请链接")}</p>
    ${net?.ips.length>1?`<select id="address">${net.ips.map(a=>`<option ${a===ip?'selected':''}>${a}</option>`).join('')}</select>`:''}
    ${btn('copy',icon('copy')+tr("复制邀请链接"),'outline')}<small class="url">${inviteURL()}</small>`:phone==='host'?`<p>${tr("请选择邀请地址以生成二维码")}</p>`:`<p>${tr("未识别到局域网地址，请检查网络。")}</p>`}
    ${phone==='host'?phoneAddress():''}`;
}
async function handle(action){
  const [op,arg]=action.split(':'),i=Number(arg);
  if(op!=='sound') soundFx();
  switch(op) {
    case 'language':return setLanguage(bi('en','zh'));
    case 'autoLang':return setLanguage(null);
    case 'notice':return notice();
    case 'random':automaticName=true;$('#name').value=name=randomName();return;
    case 'rules':return rules();
    case 'sound':sound=!sound;localStorage.avalonSound=sound?'1':'0';soundFx();bar();return;
    case 'full':
      try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
      catch{toast(tr("当前浏览器不支持全屏"))} return;
    case 'create':return request(op,{name});
    case 'solo':return request(op,{name});
    case 'downloads':return downloads();
    case 'lines':return connectionSettings();
    case 'route':
      if(busy)return;
      web.setRoute(i);modal.close();home();return;
    case 'joinOpen':return joinOpen();
    case 'join':return joinSeat();
    case 'resume':return resumeSeat(lastSeat());
    case 'retry':return wakeRoom(true);
    case 'pause':case 'forget':
      if(busy)return;
      web?.detach(op==='forget');
      return clearRoom(op==='forget');
    case 'requestCode':return requestCode();
    case 'recover':return request(op,{target:arg});
    case 'close':return modal.close();
    case 'bot':return request(op);
    case 'hotspot':return useIP(hotspotIP);
    case 'autoIP':manualIP=false;modal.close();return network();
    case 'editIP':return editIP();
    case 'ipKey':{
      const input=$('#phoneIP');
      const prefix=input.dataset.edited?input.value:'';
      input.value=arg==='clear'?'':arg==='backspace'?input.value.slice(0,-1):(prefix+arg).slice(0,15);
      input.dataset.edited='1';
      modal.querySelector('[role=status]')?.remove();
      return;
    }
    case 'setIP':{
      const address=$('#phoneIP').value.trim().normalize('NFKC').replaceAll('。','.'),parts=address.split('.');
      if(parts.length!==4||parts.some(v=>!/^\d{1,3}$/.test(v)||Number(v)>255||String(Number(v))!==v)
         ||[0,127].includes(Number(parts[0]))||Number(parts[0])>=224) return toast(tr("请输入有效的局域网 IPv4 地址"));
      return useIP(address);
    }
    case 'copy':
      try{await navigator.clipboard.writeText(inviteURL())}catch{
        const input=document.createElement('textarea');input.value=inviteURL();document.body.append(input);input.select();
        const ok=document.execCommand('copy');input.remove();if(!ok)return toast(tr("请长按下方地址复制"));
      }return toast(tr("邀请链接已复制"));
    case 'setting':return manage({type:'setting',key:arg,value:!st.settings[arg]});
    case 'hostPlay':return manage({type:op,value:!st.me});
    case 'earlier':case 'later':return manage({type:'move',id:arg,dir:op==='earlier'?-1:1});
    case 'remove':return manage({type:'kick',id:arg});
    case 'start':case 'skipReveal':return manage({type:op});
    case 'identity':visibleRole=!visibleRole;return game();
    case 'ready':return answer({type:op});
    case 'pick':
      if(selected.includes(arg))selected=selected.filter(pid=>pid!==arg);
      else if(selected.length<teamSize())selected.push(arg);
      else selected=[...selected.slice(1),arg];
      return game();
    case 'propose':return answer({type:op,team:selected});
    case 'vote':return answer({type:op,approve:!!i});
    case 'quest':return answer({type:op,success:!!i});
    case 'lady':case 'assassinate':return answer({type:op,target:selected[0]});
    case 'history':return openModal(bi('圆桌记录','Round table history'),historyRows(),true);
    case 'devices':return devices();
    case 'transfer':{
      const dev=$('#device').value,id=$('#seatId').value;
      if(!dev||!id)return;
      modal.close();
      return manage({type:'rebind',dev,id});
    }
    case 'sit':return answer({type:'join',name:st.you.name});
    case 'exit':{
      const playing=st.game&&st.phase!=='end';
      const close=st.isHost;
      const mayLeave=close||!playing||!st.me;
      const message=close?bi('关闭后所有人会断开连接，本局进度会丢失。','Closing the room disconnects everyone and clears this game.'):mayLeave?bi('确定要离开当前房间吗？','Leave this room?'):bi('对局中请让房主移交座位或结束本局。','During a game, ask the host to transfer your seat or end the game.');
      return openModal(bi('离开房间','Leave room'),`<p>${message}</p>
        ${close&&st.game?btn('reset',bi('结束本局并返回房间','End game and return to lobby'),'outline block'):''}
        ${mayLeave?btn('leave',close?bi('关闭房间','Close room'):bi('确认离开','Leave'),'gold block'):''}`);
    }
    case 'leave':case 'reset':modal.close();return request(op);
  }
}
const manage=command=>request('manage',{command});
const answer=move=>request('answer',{move});
const host=()=>st.isHost;
const nickname=id=>esc(seatName(st.players.find(p=>p.id===id)));
const list=ids=>ids.map(nickname).join(bi('、',', '));
const teamSize=()=>st.phase==='team'?st.game.quests[st.game.quest].size:1;
const teamName=side=>`<b class="${side}">${TEAM_NAME[side]}</b>`;
const checkName=key=>key==='lady'?bi('湖中仙女','Lady of the Lake'):key==='preset'?bi('按人数自动配置','Standard setup'):ROLES[key].name;
const roleNames=keys=>[...new Set(keys)].map(k=>{
  const count=keys.filter(x=>k===x).length;
  return ROLES[k].name+(count>1?' × '+count:'');
}).join(' · ');
function lineup(n,settings){
  const roles=buildRoleList(n,settings);
  if(!roles)return '';
  return ['good','evil'].map(side=>`<p class="lineup">${teamName(side)} ${roleNames(roles.filter(k=>ROLES[k].team===side))}</p>`).join('');
}
function rules(){
  openModal(bi('游戏规则','Rules'),`<div class="rules">
    <h3>${bi('圆桌议会 · 5–10 人','The Round Table · 5–10 players')}</h3>
    <p>${bi('正义方要让三次任务成功，并保护梅林不被刺中。邪恶方让三次任务失败、同一轮连续五次组队被否决，或最后刺中梅林即可获胜。','Good must complete three quests and keep Merlin alive. Evil wins by failing three quests, rejecting five teams on a single quest or finding Merlin in the final assassination.')}</p>
    <details open><summary>${bi('组队与投票','Teams and voting')}</summary>
    <p>${bi('秘密查看身份和同伴后，首任队长随机产生。按标注人数选队，可以不选自己。所有玩家同时投票，过半赞成才通过。平票视为否决，换下一位队长重新组队。投票结束后，所有票公开。','Check your role and information privately. The first leader is random. Nominate the required number of players, optionally including yourself. Everyone votes. A strict majority approves the team. A tie rejects it. All votes are then revealed. On rejection, leadership passes clockwise for another proposal.')}</p></details>
    <details open><summary>${bi('任务与刺杀','Quests and assassination')}</summary>
    <p>${bi('队员秘密提交成功或失败，正义方只能选成功。只公布失败票总数。通常一张失败即失败，7 人及以上的第 4 个任务需要两张。每轮任务后队长顺时针轮换。三次成功后，刺客选择一人刺杀。','Team members secretly submit Success or Fail. Good must play Success. Only the total fails are public. One fail sinks a quest, except quest four with seven or more players, which requires two. Rotate leaders clockwise after each quest. After three successes the Assassin chooses one target.')}</p></details>
    <details><summary>${bi('角色与湖中仙女','Roles and Lady of the Lake')}</summary>
    ${Object.values(ROLES).map(r=>`<p><b class="${r.team}">${r.name}</b> · ${r.brief}</p>`).join('')}
    <p>${bi('可选湖中仙女由首位队长右侧的人持有。第 2、3、4 次任务结束且胜负未决时，持有者选择未持有过的人，私下查看阵营并传递令牌。','The optional Lady token starts to the right of the first leader. After quests 2, 3 and 4, if play continues, the holder privately checks the allegiance of someone who has never held the token, then passes it to them.')}</p></details>
    <details><summary>${bi('标准配置','Standard lineups')}</summary>
    ${Object.entries(SETUP).map(([n,c])=>`<h3>${n} · ${c.quests.join(' / ')}</h3>${lineup(+n,defaultSettings())}`).join('')}</details></div>`,true);
}
function devices(){
  const previousSeat=$('#seatId')?.value, previousDevice=$('#device')?.value;
  const devices=st.devices||[], seats=st.players.filter(p=>!p.host);
  openModal(bi('更换设备','Transfer a seat'),`<p>${bi('新设备先扫码旁观。核对昵称后，将原座位与身份交给新设备。','Join as a spectator on the replacement device. Verify both names before transferring the seat and its hidden role.')}</p>
  ${devices.length&&seats.length?`<label for="seatId">${bi('原座位','Current seat')}</label>
    <select id="seatId">${seats.map(p=>`<option value="${p.id}">${nickname(p.id)}</option>`).join('')}</select>
    <label for="device">${bi('新设备','Replacement device')}</label>
    <select id="device">${devices.map(p=>`<option value="${p.dev}">${esc(seatName(p))}</option>`).join('')}</select>
    ${btn('transfer',bi('确认移交','Transfer seat'),'gold block')}`:`<p class="small">${bi('正在等待新设备加入…','Waiting for a spectator to join…')}</p>`}
  ${web&&!web.solo?webInvite():web?'':lanInvite()}`);
  modal.dataset.decision='devices';
  if($('#seatId')&&seats.some(p=>p.id===previousSeat))$('#seatId').value=previousSeat;
  if($('#device')&&devices.some(p=>p.dev===previousDevice))$('#device').value=previousDevice;
  loadQR();
}
function lobby(){
  const n=st.players.length;
  const settings=effectiveSettings(n,st.settings);
  const setup=SETUP[n];
  const invalid=validateSetup(n,st.settings);
  const players=st.players.map((p,i)=>`<div class="seat"><i class="sigil">${i+1}</i><div><b>${nickname(p.id)}${p.id===st.me?bi(' · 我',' · You'):''}</b>
    <small>${p.bot?bi('电脑','Bot'):p.host?bi('房主','Host'):p.online?bi('已入座','Seated'):bi('离线','Offline')}</small></div>
    ${host()?`<div class="adjust">${btn('earlier:'+p.id,'↑','plain',!i)}${btn('later:'+p.id,'↓','plain',i===n-1)}
    ${p.host?'':btn('remove:'+p.id,icon('close')+'<span class="sr">'+bi('移除','Remove')+'</span>','plain')}</div>`:''}</div>`).join('');
  const toggle=k=>`<button type="button" data-do="setting:${k}" aria-pressed="${!!settings[k]}" ${host()?'':'disabled'}>${checkName(k)}</button>`;
  main.innerHTML=sheet(`<div class="invite">${web?webInvite():lanInvite()}</div>
    <div class="seating"><div class="split"><h2>${bi('等候入座','Players')} <small>${n} / 10</small></h2>
    ${host()?btn('bot',icon('bot')+bi('添加电脑','Add bot'),'outline',n>=10):''}</div>
    <p class="small">${bi('按顺时针排座，队长依次轮换。','Arrange seats clockwise for leader rotation.')}</p>
    <div class="seats">${players}</div>
    ${host()?btn('hostPlay',st.me?bi('房主改为旁观','Host as spectator'):bi('房主入座','Take a seat'),'outline block',!st.me&&n>=10):!st.me?btn('sit',bi('入座','Take a seat'),'outline block',n>=10):''}
    <div class="variants">${toggle('preset')}${toggle('lady')}</div>
    ${settings.preset?'':`<div class="variants">${['percival','morgana','mordred','oberon'].map(toggle).join('')}</div>`}
    ${setup&&!invalid?lineup(n,settings):''}
    <p class="small">${!setup?bi('至少需要 5 人，可添加电脑补位。','You need 5 players. Add bots to fill seats.'):invalid?bi(invalid,'Too many Evil roles. Deselect one or more.'):bi('任务人数','Quest sizes')+' · '+setup.quests.join(' / ')}</p>
    ${host()?btn('start',bi('开始游戏','Start game'),'gold block',!!invalid||st.players.some(p=>!p.online)):bi('等待房主开始游戏…','Waiting for the host…')}</div>`,'room');
  loadQR();
}
function personal(g){
  if(!g.me)return '<p class="small">'+bi('旁观中 · 无秘密身份','Spectating · Public information only')+'</p>';
  const me=g.me,r=ROLES[me.role];
  const holder=me.role==='percival'?bi('梅林或莫甘娜','Merlin or Morgana'):me.role==='merlin'?bi('可见的邪恶方','Visible Evil'):bi('同伴','Allies');
  return `<div class="split"><h3>${bi('我的身份','My role')}</h3>${btn('identity',icon('eye')+(visibleRole?bi('隐藏','Hide'):bi('查看','Reveal')),'outline')}</div>
  ${visibleRole?`<div class="reveal"><h2 class="${r.team}">${r.name} · ${TEAM_NAME[r.team]}</h2><p>${r.brief}</p>
    ${me.sees.length?`<p>${holder} · ${list(me.sees)}</p>`:''}
    ${me.hasOberon?'<p>'+bi('本局有奥伯伦。','Oberon is in play.')+'</p>':''}
    ${me.ladyChecks.map(c=>`<p>${checkName('lady')} · ${nickname(c.target)} · ${teamName(c.result)}</p>`).join('')}</div>`:''}`;
}
const phaseText=()=>({
  reveal:bi('确认身份','Check your role'),team:bi('队长组队','Propose a team'),vote:bi('组队投票','Team vote'),quest:bi('执行任务','Quest'),
  assassin:bi('刺杀梅林','Assassinate Merlin'),lady:checkName('lady'),end:bi('终局','Game over')
});
function historyRows(){
  const g=st.game;
  return g.log.slice().reverse().map(e=>{
    if(e.type==='vote'){
      const p=g.proposals[e.p];
      return `<article><b>${p.quest+1}.${p.attempt+1} · ${nickname(p.leader)} · ${p.approved?bi('通过','Approved'):bi('否决','Rejected')}</b>
      <p>${list(p.team)}</p><small>${g.seats.map(id=>(p.votes[id]?'✓ ':'× ')+nickname(id)).join(' · ')}</small></article>`;
    }
    if(e.type==='quest'){
      const q=g.quests[e.q];
      return `<article><b class="${q.result==='success'?'good':'evil'}">${bi('任务','Quest')} ${e.q+1} · ${q.result==='success'?bi('成功','Success'):bi('失败','Fail')}</b> · ${bi('失败票','Fail cards')} ${q.fails}</article>`;
    }
    if(e.type==='lady'){
      const c=g.lady.checks[e.i];
      return `<article>${checkName('lady')} · ${nickname(c.holder)} → ${nickname(c.target)}</article>`;
    }
    return `<article>${REASON_TEXT[g.reason]}</article>`;
  }).join('')||'<small>'+bi('还没有投票。','No votes yet.')+'</small>';
}
function decision(g){
  const m=g.me, phase=g.phase, id=m?.id;
  const wait='<p class="small">'+bi('等待其他玩家…','Waiting for other players…')+'</p>';
  if(phase==='end')return `<h2>${teamName(g.winner)} · ${bi('获胜','Victory')}</h2><p>${REASON_TEXT[g.reason]}</p>
    ${g.assassination?`<p>${nickname(g.assassination.assassin)} → ${nickname(g.assassination.target)}</p>`:''}
    ${host()?btn('start',bi('原班人马再来一局','Rematch'),'gold block')+btn('reset',bi('返回房间','Back to lobby'),'outline block'):''}`;
  if(phase==='reveal')return (m&&!g.ready.includes(id)?btn('ready',bi('我已确认身份','I know my role'),'gold block'):wait)+
    (host()?btn('skipReveal',bi('跳过等待，开始组队','Skip wait and begin'),'plain block'):'');
  const yes=bi('赞成','Approve'),no=bi('反对','Reject'),success=bi('成功','Success'),fail=bi('失败','Fail');
  if(phase==='vote')return !m?wait:m.vote!==null?bi('已投票','Voted')+(visibleRole?' · '+(m.vote?yes:no):''):
    `<div class="two">${btn('vote:1',yes,'gold')}${btn('vote:0',no,'outline')}</div>`;
  if(phase==='quest')return !m||!g.team.includes(id)?wait:m.questVote!==null?bi('已提交','Submitted'):
    `<div class="two">${btn('quest:1',success,'gold')}${btn('quest:0',fail,'outline',ROLES[m.role].team!=='evil')}</div>`;
  const canChoose=m&&(phase==='team'?id===g.leader:phase==='lady'?g.lady.holder===id:m.role==='assassin');
  if(!canChoose)return wait;
  const action=phase==='team'?'propose':phase==='lady'?'lady':'assassinate';
  const label=phase==='team'?bi('提名队伍','Propose team'):phase==='lady'?bi('查验并移交','Inspect and pass'):bi('确认刺杀','Confirm assassination');
  return `<div class="targets">${g.seats.map(pid=>`<button data-do="pick:${pid}" aria-pressed="${selected.includes(pid)}" ${phase!=='team'&&(id===pid||phase==='lady'&&g.lady.used.includes(pid))?'disabled':''}>${nickname(pid)}</button>`).join('')}</div>
    ${btn(action,label+' · '+selected.length+' / '+teamSize(),'gold block',selected.length!==teamSize())}`;
}
function game(){
  const g=st.game,q=g.quests[g.quest], phase=g.phase;
  const done=phase==='vote'?g.voted:phase==='quest'?g.questDone:g.ready;
  const seats=g.seats.map(id=>`<div class="player ${id===g.leader?'active':''}">
    <b>${nickname(id)}${id===st.me?bi(' · 我',' · You'):''}</b>
    <small>${g.roles?ROLES[g.roles[id]].name:[id===g.leader?bi('队长','Leader'):'',g.team.includes(id)?bi('队员','On team'):'',g.lady?.holder===id?checkName('lady'):'',!st.players.find(p=>p.id===id)?.online?bi('离线','Offline'):'',['vote','quest','reveal'].includes(phase)&&done.includes(id)?'✓':''].filter(Boolean).join(' · ')}</small></div>`).join('');
  main.innerHTML=`<div class="board"><section class="table">
    <div class="split"><h2>${bi('任务','Quest')} ${g.quest+1} · ${phaseText()[phase]}</h2>${btn('history',bi('记录','History'),'plain')}</div>
    <div class="questTrack">${g.quests.map((item,i)=>`<div class="${item.result||''} ${i===g.quest?'active':''}">
      <small>${i+1}</small><b>${item.result?(item.result==='success'?'✓':'×'):item.size+ (item.need===2?'*':'')}</b></div>`).join('')}</div>
    <p>${bi('队长','Leader')} · ${nickname(g.leader)}　${bi('连续否决','Rejections')} ${g.attempt} / 5</p>
    <p class="small">${bi('队员人数','Team size')} ${q.size} · ${bi('失败票门槛','Fails needed')} ${q.need}</p>
    ${phase==='end'?'':personal(g)}
    ${['vote','quest'].includes(phase)?'<p>'+bi('任务队伍','Team')+' · '+list(g.team)+'</p>':''}
    ${sheet(decision(g),'decisions')}
    <div class="players">${seats}</div>
    ${host()&&!web?.solo?btn('devices',bi('更换设备','Transfer a seat'),'outline block'):''}
    ${lineup(g.n,st.settings)}
  </section><aside><h3>${bi('圆桌记录','Round table history')}</h3><div class="history">${historyRows()}</div></aside></div>`;
}
function render(){
  document.body.className=!st?'home':st.game?'game':'lobby';
  bar();
  if(!st)home();
  else if(!st.game)lobby();
  else game();
}

document.addEventListener('click',e=>{
  const action=e.target.closest('[data-do]')?.dataset.do;
  if(action)handle(action);
  if(e.target===modal&&e.target.getBoundingClientRect().top>e.clientY)modal.close();
});
document.addEventListener('input',e=>{
  if(e.target.id==='phoneIP')e.target.dataset.edited='1';
  if(['name','joinName'].includes(e.target.id)){name=e.target.value;automaticName=false}
});
document.addEventListener('change',e=>{if(e.target.id==='address'){ip=e.target.value;lobby()}});
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing) return;
  const id=e.target.id;
  if(id==='phoneIP')handle('setIP');
  if(['code','joinName','recoveryCode'].includes(id))handle('join');
});
async function network(){
  if(web)return;
  try{
    net=await api({type:'network'});
    if(!manualIP)ip=phone==='guest'||net.ips.includes(location.hostname)?location.hostname:net.ips[0];
    if(st?.phase==='lobby')lobby();
  }catch{connected=false;bar()}
}
$('#lights').innerHTML=Array.from({length:28},()=>`<i style="left:${Math.random()*100}%;top:${Math.random()*94}%;animation-delay:-${Math.random()*9}s"></i>`).join('');
if(web)window.addEventListener('avalonstatus',bar);
translateRecords(ROLES,TEAM_NAME,REASON_TEXT);
listenForReconnect();
footer();render();network();
if(session)request('poll');
else if(code)joinOpen();
setInterval(()=>{if(session)request('poll');else if(!web&&!connected)network()},900);
