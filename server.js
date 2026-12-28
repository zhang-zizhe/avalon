'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {rooms,dispatch,tick}=require('./rooms');
const PORT=Number(process.env.PORT || 1530);
const ips=()=>Object.values(os.networkInterfaces()).flat().filter(x=>x.family==='IPv4'&&!x.internal)
  .map(x=>x.address).sort((a,b)=>Number(b.startsWith('192.168.'))-Number(a.startsWith('192.168.')));
const mimes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.woff':'font/woff','.svg':'image/svg+xml'};
const server=http.createServer(async (req,res)=>{
  const url=req.url.split('?')[0];
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
  if(req.method==='POST' && url==='/api') {
    res.setHeader('Content-Type','application/json; charset=utf-8');
    if(req.headers['content-type']!=='application/json'||req.headers['sec-fetch-site']==='cross-site') return res.writeHead(403).end('{}');
    let raw='';
    req.setEncoding('utf8');
    try {
      for await(const chunk of req) {
        raw+=chunk;
        if(raw.length>4096) return res.writeHead(413).end('{}');
      }
      res.end(JSON.stringify(dispatch(JSON.parse(raw),server.address().port,ips)));
    } catch(e) {res.end(JSON.stringify({error:e.message}))}
    return;
  }
  const file=url==='/'?'/index.html':url;
  const mime=mimes[path.extname(file)];
  if(req.method!=='GET'||!mime||!/^\/[a-z0-9/-]+\.[a-z0-9]+$/i.test(file)) return res.writeHead(404).end();
  fs.readFile(path.join(__dirname,'public',file),(err,data)=>{
    if(err) return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':mime}).end(data);
  });
});
if(require.main===module) {
  const zh=/^zh(?:[-_.]|$)/i.test(process.env.LC_ALL||process.env.LC_MESSAGES||process.env.LANG||'');
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'?(zh?'端口占用，请修改 PORT 变量或关闭重复的启动窗口。':'Port in use. Change PORT or close the other server.'):e);process.exitCode=1});
  server.listen(PORT,'0.0.0.0',()=>{
    console.log((zh?'\n  阿瓦隆 · 保持此窗口开启\n  本机打开 ':'\n  Avalon · Leave this window open\n  Host ')+ 'http://localhost:'+PORT+'\n');
    ips().forEach(ip=>console.log((zh?'  同一局域网打开 ':'  LAN ')+ 'http://'+ip+':'+PORT));
    setInterval(tick,300).unref();
  });
}
module.exports={server,rooms,tick};
