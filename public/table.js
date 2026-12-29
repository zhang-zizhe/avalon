'use strict';
// Shared by Pages, offline HTML, desktop LAN and iPhone LAN. Only the view
// changes language. Never translate seat IDs, protocol actions or user input.
const preferenceKey='boardgames.language.v1';
const systemLocale=()=>/^zh(?:[-_]|$)/i.test(navigator.language||'')?'zh':'en';
let preference=localStorage.getItem(preferenceKey);
let language=preference==='zh'||preference==='en'?preference:systemLocale();
const bi=(zh,en)=>language==='zh'?zh:en;
const tr=key=>language==='en'&&Object.hasOwn(english,key)?english[key]:key;
const fields=[];
function translateRecords(...sources){
  function collect(value){
    for(const [key,item] of Object.entries(value)){
      if(typeof item==='string'&&Object.hasOwn(english,item)) fields.push([value,key,item]);
      else if(item&&typeof item==='object') collect(item);
    }
  }
  sources.forEach(collect);
  refreshRecords();
}
function refreshRecords(){
  for(const [object,key,source] of fields) object[key]=tr(source);
}
// Earlier releases stored a nickname without saying whether it came from the dice.
// Only legacy combinations from the exact game word list are treated as rolls.
function isRolledName(saved,marker){
  if(!saved||saved===marker)return true;
  if(marker!=null)return false;
  const [prefixes,suffixes]=GAME.names;
  return prefixes.some(a=>suffixes.some(b=>a+b===saved));
}
function randomName(){
  const pick=list=>list[Math.floor(Math.random()*list.length)];
  const [first,last]=language==='zh'?GAME.names:[['Ash','Dusk','Gold','Ivy','Luna','Moss','Pine','Red','Sea','Sky','Snow','Star'],['Fox','Jay','Owl','Raven','Hare','Wolf','Rose','Lynx','Finch','Wren','Bear','Lily']];
  let next;
  do { next=pick(first)+pick(last) } while(next===previousRoll);
  previousRoll=next;
  return next;
}
let previousRoll='';
function setLanguage(next){
  preference=next;
  if(next) localStorage.setItem(preferenceKey,next);
  else localStorage.removeItem(preferenceKey);
  language=next||systemLocale();
  if(automaticName)name=randomName();
  refreshRecords();
  if(modal.open)modal.close();
  footer();
  render();
}
window.addEventListener('languagechange',()=>{if(!preference)setLanguage(null)});
function footer(){
  document.documentElement.lang=bi('zh-CN','en');
  document.title=bi(GAME.zh+' · '+GAME.title,GAME.title+' · '+GAME.tag);
  const issue='https://github.com/zhang-zizhe/'+GAME.id+'/issues/new';
  $('#foot').innerHTML=`<div class="footActions">
    <a href="${issue}" rel="noopener noreferrer" target="_blank">${icon('issue')}${bi('在 GitHub 反馈问题','Report an issue on GitHub')}</a>
    ${btn('notice',bi('免责声明','Disclaimer'),'plain')}
    ${preference?btn('autoLang',bi('跟随系统','Use system language'),'plain'):''}
  </div><p>${bi('非官方同好作品 · 仅供个人娱乐 · 禁止商用','Unofficial fan project · Personal entertainment only · No commercial use')}</p>`;
}
function notice(){
  openModal(bi('使用说明与免责声明','Use and disclaimer'),`<p>${bi(
    '本项目由桌游爱好者独立制作，仅供个人非商业娱乐与规则学习。禁止售卖、付费运营、广告变现或用于其他商业用途。',
    'An independent fan project for personal play and learning the rules. No sales, paid hosting, advertising revenue or other commercial use.'
  )}</p><p>${GAME.title} · ${GAME.credit}</p><p>${bi(
    '本项目与原作者、出版社及其他权利人无隶属或授权、赞助、背书关系。游戏名称、商标及相关作品的权利归各自权利人所有。请支持正版桌游。此声明不授予任何第三方权利，也不改变开源组件原有的许可条款。',
    'This adaptation is not affiliated with, licensed, sponsored or endorsed by the original creators, publishers or rights holders. Names, trademarks and works remain the property of their owners. Please support the official game. This notice grants no third-party rights and does not change existing open-source licenses.'
  )}</p><p>${bi('如有权利或署名问题，请通过仓库联系维护者。公开反馈请勿附上房间邀请链接、暗牌或个人信息。','For rights or attribution concerns, contact the maintainer through the repository. Keep invitations, hidden cards and personal data out of public reports.')}</p>`);
}
function bar(){
  const status=web?.status()||(connected?'局域网':'连接中');
  const offline=['连接中','等待房主'].includes(status);
  if(typeof recoveryBar==='function')recoveryBar(offline);
  const badge=st?(web?.solo?bi('本机','Solo'):st.code):tr(status);
  const tool=(id,glyph,label)=>btn(id,icon(glyph)+'<span class="sr">'+label+'</span>','circle');
  $('#bar').innerHTML=`<div class="network" title="${tr(status)}">
    ${st?'<b>'+bi(GAME.zh,GAME.title)+'</b><span class="sep">·</span>':icon(web?.onlyLocal?'cards':'wifi')}
    <span>${badge}</span><i class="dot ${offline?'off':''}"></i>
    ${st&&offline?'<span class="reconnect">'+tr(status)+'</span>':''}
    </div><div class="tools">
    ${btn('language','<span aria-hidden="true">'+bi('EN','中')+'</span><span class="sr">'+bi('切换到英语','Switch to Chinese')+'</span>','circle lang')}
    ${btn('rules',icon('book')+'<span>'+bi('游戏规则','Rules')+'</span>','guide')}
    ${tool('sound',sound?'sound':'mute',bi('音效','Sound'))}
    ${st?tool('exit','enter',bi('离开','Leave')):document.fullscreenEnabled?tool('full','full',bi('全屏','Full screen')):''}</div>`;
  $('#bar [data-do="sound"]').setAttribute('aria-pressed',String(sound));
}
function home(){
  if(typeof session!=='undefined'&&session){
    main.innerHTML='<div class="portal">'+sheet(`<h2>${bi('正在恢复房间','Reconnecting to room')} ${esc(session.code)}</h2>
      <p class="small" role="status">${bi('正在自动重试。请确认房主已回到游戏页面。','Retrying automatically. Ask the host to return to the game.')}</p>
      ${btn('retry',bi('立即重连','Reconnect'),'gold block')}
      ${btn('pause',bi('返回首页','Home'),'outline block')}
      ${btn('forget',bi('清除本机座位记录','Forget this seat'),'plain block')}`,'welcome waiting')+'</div>';
    return;
  }
  const previous=typeof lastSeat==='function'?lastSeat():null;
  const crown=flourish.replace('<!-- crest -->',GAME.crest);
  const title=bi(GAME.zh,GAME.title);
  const subtitle=bi(GAME.title.toUpperCase(),GAME.tag);
  const actions=web?webOptions():`${phone==='guest'?'':btn('create',icon('plus')+bi('创建房间','Create room'),'hero gold')}
    ${phone==='host'?'<p class="phoneHint">'+bi('这台 iPhone 同时运行牌桌。请保持此页打开，勿刷新或锁屏。','Keep this iPhone on this screen. Do not refresh or lock it.')+'</p>':btn('joinOpen',icon('enter')+bi('加入房间','Join room'),phone?'hero gold':'hero navy')}`;
  main.innerHTML=`<div class="portal">
    <div class="mast">${crown}<h1>${title}</h1><div class="caption"><i></i>${subtitle}<i></i></div></div>
    ${sheet(`<label for="name">${bi('玩家昵称','Nickname')}</label>
    <div class="aliasBox">${GAME.avatar()}<input id="name" maxlength="10" autocapitalize="off" autocomplete="off" value="${esc(name)}" placeholder="${bi('输入昵称','Enter a name')}">
      ${btn('random',icon('dice')+'<span class="sr">'+bi('随机昵称','Random name')+'</span>','plain')}</div>
    ${previous?btn('resume',bi('回到房间 ','Resume room ')+esc(previous.code)+' · '+esc(previous.name||bi('原座位','My seat')),'resume outline'):''}
    ${actions}`,'welcome')}
    ${web&&!web.onlyLocal?btn('lines',icon('wifi')+bi('联机线路','Server')+' · '+web.lines[web.route][0]+'　⌄','routeSelect'):''}
    <div class="facts"><span>${icon('group')}${GAME.seats}${bi(' 人',' players')}</span><i>✦</i><span>${icon('time')}${GAME.duration}${bi(' 分钟',' min')}</span><i>✦</i><span>${icon('mask')}${bi(...GAME.genre)}</span></div>
  </div>`;
}
function webOptions(){
  if(web.onlyLocal)return btn('solo',icon('bot')+bi('开始本机游戏','Play offline'),'hero gold')+'<p class="phoneHint">'+bi('本机离线 · 与电脑玩家同桌','Offline · Play with bots')+'</p>';
  return btn('create',icon('plus')+bi('创建房间','Create room'),'hero gold')+
    btn('joinOpen',icon('enter')+bi('加入房间','Join room'),'hero navy')+
    `<div class="webActions">${btn('solo',icon('bot')+bi('本机试玩','Practice'),'plain')}${btn('downloads',icon('download')+bi('下载本地版','Downloads'),'plain')}</div>`;
}
function downloads(){
  const id=GAME.id;
  const url=ext=>'downloads/'+id+ext+'?v='+GAME.version;
  const link=(ext,label)=>`<a href="${url(ext)}" download class="download">${icon('download')}${label}</a>`;
  openModal(bi('下载本地版','Downloads'),`
    <p>${bi('有网时，所有人打开网页即可联机。离线多人只需房主提前下载一个开房包。','Online, everyone uses this site. For offline multiplayer, only the host needs a download in advance.')}</p>
    ${link('.zip',bi('iPhone 局域网版','iPhone LAN host'))}
    <p class="small">${bi('房主安装','Install')} <a href="https://apps.apple.com/app/id1543537943" target="_blank" rel="noopener noreferrer">a-Shell mini</a>${bi('。在「文件」中解压，把 '+id+'.py 移到「我的 iPhone → a-Shell mini」，运行下面的命令。','. Unzip in Files, move '+id+'.py to On My iPhone → a-Shell mini and run the command below.')}</p>
    <code class="launch">python3 ~/Documents/${id}.py</code>
    <p class="small">${bi('允许访问本地网络，勿刷新、切后台或锁屏。大家连同一 Wi-Fi 或让朋友先连房主的个人热点，再点「本机开热点」扫码。','Allow Local Network access. Keep the host screen open and unlocked. Join one Wi-Fi, or connect to the host’s Personal Hotspot and tap “My hotspot” before scanning.')}</p>
    ${link('-lan.zip',bi('电脑局域网版','Desktop LAN host'))}
    <p class="small">${bi('安装 Node.js 18 或更新版本，解压后运行 start.bat、start.command 或 node server.js。手机连接同一网络后扫码。','Install Node.js 18 or later. Unzip and run start.bat, start.command or node server.js. Scan from phones on the same network.')}</p>
    ${link('-offline.zip',bi('单机版 HTML 压缩包','Offline practice ZIP'))}
    <p class="small">${bi('解压后用电脑浏览器打开 '+id+'.html，与电脑玩家对局。','Unzip, then open '+id+'.html in a desktop browser to play against bots.')} <a href="${url('.html')}">${bi('直接打开单机版','Open offline page')}</a></p>`);
}
function connectionSettings(){
  openModal(bi('连接设置','Connection'),`<p>${bi('请使用同一条线路，扫码时自动匹配。网页联机需要互联网。','Choose the same server as the host. Scanning selects it for you. Online rooms need internet.')}</p>
    ${web.lines.map(([label],i)=>btn('route:'+i,(i===web.route?'✓ ':'')+label,'block '+(i===web.route?'gold':'outline'))).join('')}
    <p class="small">${bi('房主的浏览器主持游戏。公共 MQTT 服务转发加密消息，房号和连接信息可能公开。只与认识的玩家同桌，优先扫码入房。','The host’s browser runs the table. Public MQTT servers relay encrypted messages and can see room codes and connection metadata. Use the QR code and play with people you trust.')}</p>`);
}

const flourish=`<svg viewBox="0 0 270 50" class="crown" aria-hidden="true">
  <!-- crest -->
  <g id="wing" fill="none" stroke="#e5c58b"><path d="M5 32Q45 31 76 23C108 14 107 38 92 35 78 32 92 19 100 28M69 25Q93 17 111 33"/><path d="M42 27Q56 16 68 24Q56 25 42 27M67 29Q72 36 84 31Q77 27 67 29M69 21Q78 22 84 15Q74 14 69 21" fill="#dfbe85"/><path d="M23 31l6-3 6 2-6 3z"/></g>
  <use href="#wing" transform="translate(270 0) scale(-1 1)"/></svg>`;
const sheet=(body,cls='')=>`<section class="sheet ${cls}"><i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>${body}</section>`;
const icons={
  issue:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 7v5m0 4h.01',
  swap:'M3 7h18l-5-5M21 17H3l5 5',
  coin:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7l4 5-4 5-4-5z',
  aid:'M4 20h16M6 17V9m6 8V9m6 8V9M2 7l10-5 10 5z',
  coup:'M5 21l5-5m-6-5 9 9M8 15 18 4l4-1-1 4-10 10M4 18l3 3',
  history:'M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v5l4 2',
  hide:'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  check:'M4 12l5 5L20 6',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  wifi:'M2 8a16 16 0 0 1 20 0 M5 12a11 11 0 0 1 14 0 M8.5 15.8a5.5 5.5 0 0 1 7 0 M12 19h.01',
  dice:'M4 5l12-3q2-.5 2.5 1.5L22 16q.5 2-1.5 2.5L8 22q-2 .5-2.5-1.5L2 8q-.5-2 2-3ZM7 8.8l.2.7m7-2.7.2.7m-5 8.7.2.7m7-2.7.2.7M12 11.5l.2.7',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  group:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20a8 6 0 0 1 16 0M17 5q6 3 0 6m2 4q3 1 3 5',
  time:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  plus:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 7v10M7 12h10',
  enter:'M11 4h9v16h-9M3 12h12m-5-5 5 5-5 5',
  close:'M5 5l14 14M5 19 19 5',
  sound:'M3 9h4l6-5v16l-6-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  mute:'M3 9h4l6-5v16l-6-5H3zM16 9l6 6m-6 0 6-6',
  mask:'M2 5q10 4 20 0v6q0 4-6 6l-4-2-4 2q-6-2-6-6zM6 10l3 1m6 0 3-1',
  copy:'M9 8h11v13H9zM5 16H3V3h11v2',
  bot:'M3 9q0-2 2-2h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2zM12 7V3h-2M8 12v2m8-2v2',
  eye:'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  cards:'M9 6h11v15H9zM6 18l-3-14 10-2 .4 1',
  sand:'M5 3h14M5 21h14M7 3q-1 6 5 9-6 3-5 9m10-18q1 6-5 9 6 3 5 9',
  full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
};
const icon=n=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[n]}"/></svg>`;
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const btn=(action,label,cls='',disabled=false)=>`<button type="button" class="${cls}" data-do="${action}" ${disabled?'disabled':''}>${label}</button>`;

function seatName(player){
  if(!player)return '';
  return player.bot||player.ghost?tr(player.name):player.name;
}
