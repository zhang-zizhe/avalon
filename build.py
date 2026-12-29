"""Build Pages and the three downloads from the same sources, with only Python."""
import base64
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from iphone.bundle import bundle

root = Path(__file__).resolve().parent
public, web, out = (root / name for name in ('public','web','downloads'))
out.mkdir(exist_ok=True)
package = json.loads((root / 'package.json').read_text(encoding='utf8'))
game, version = package['game'], package['version']

def read(path):
    return (root / path).read_text(encoding='utf8')

def write(path, content):
    (root / path).write_text(content, encoding='utf8')

def script(src):
    return '<script>' + src.replace('</script', '<\\/script') + '</script>'

def inline_style():
    css = '\n'.join(map(read, styles))
    for path in (public / 'art').iterdir():
        mime = {'.webp':'image/webp','.woff':'font/woff','.svg':'image/svg+xml'}.get(path.suffix)
        if mime:
            data = base64.b64encode(path.read_bytes()).decode()
            css = css.replace('url(art/'+path.name+')','url(data:'+mime+';base64,'+data+')')
    return css

# Synchronize the in-app download links and the localized guides.
config = read('public/config.js')
if f'"id": "{game}"' not in config:
    raise ValueError("The game id in public/config.js must match package.json")
write('public/config.js', re.sub(r'"version": "[^"]+"', f'"version": "{version}"', config, count=1))
for guide in ['README.md', 'README.zh-CN.md', 'IPHONE.md', 'LAN.md']:
    write(guide, re.sub(r'((?:\.zip|update\.html)\?v=)[\w.-]+', lambda m: m[1]+version, read(guide)))

write('web/engine.js', bundle(web / 'engine.template.js'))
source = read('public/index.html')
before = source.split('<link rel="stylesheet"')[0]
before += '<meta name="apple-mobile-web-app-capable" content="yes">\n'
before += '<meta name="description" content="'+package['description']+'">\n'
after = '</head>' + source.split('</head>')[1]
styles = ['public/style.css','public/table.css']
ui = ['public/config.js','public/en.js','public/data.js','public/table.js','public/reconnect.js']
scripts = ui+['web/mqtt.min.js','web/crypto.js','web/engine.js','web/online.js','public/app.js']
icon = 'public/'+package['icon']
tags = ''.join(f'<link rel="stylesheet" href="{path}?v={version}">\n' for path in styles)
tags += f'<link rel="icon" href="{icon}">\n'
tags += ''.join(f'<script defer src="{path}?v={version}"></script>\n' for path in scripts)
bootstrap = read('web/install.js')
tags += f'<script data-release="{version}">{bootstrap}</script>\n'
write('index.html',before+tags+after)

# A stable entry outside the old worker's asset list. It never touches storage
# or game state. It only waits for this site's current worker before navigating.
write('update.html',f'''<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Update · {game}</title>
<style>body{{margin:0;display:grid;place-content:center;min-height:100svh;background:#0b1429;color:#f8d696;font:18px Georgia,serif;text-align:center}}a{{color:#fff1cc}}</style>
<body><p>✦</p><p id="status">Updating · {version}</p><a id="open" href="./?v={version}">Open game</a>
<script>
const pref=localStorage.getItem('boardgames.language.v1');
if(pref==='zh'||(!pref&&/^zh(?:[-_]|$)/i.test(navigator.language))){{
 document.documentElement.lang='zh-CN';
 document.title='更新 · {game}';
 document.getElementById('status').textContent='正在更新 · {version}';
 document.getElementById('open').textContent='打开游戏';
}}
</script>
<script data-update data-release="{version}">{bootstrap}</script></body></html>
''')

# Keep each service worker in its own site scope. No room URLs in the cache.
assets = ['./','./index.html']+['./'+name for name in styles+scripts+[icon]]
assets += ['./public/art/'+path.name for path in sorted((public/'art').iterdir()) if path.is_file()]
write('sw.js',f"const version='{game}-static-{version}';\nconst release='{version}';\nconst files="+json.dumps(assets,indent=2)+';\n'+read('web/cache.template.js'))

body = before+'<meta name="offline" content="true"><style>'+inline_style()+'</style>'+after
js = ''.join(script(read(path)) for path in ui+['web/engine.js','web/online.js','public/app.js'])
licenses = read('vendor/QRCode/LICENSE')+'\n'+read('vendor/OFL.txt')
offline = out / (game+'.html')
write(offline,body.replace('</body>',js+'\n<!--'+licenses.replace('--','- -')+'-->\n</body>'))
with ZipFile(out/(game+'-offline.zip'),'w',ZIP_DEFLATED) as archive:
    archive.write(offline,offline.name)
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run([sys.executable,str(root/'iphone/build.py'),tmp],check=True)
    shutil.copyfile(Path(tmp)/(game+'.zip'),out/(game+'.zip'))
with ZipFile(out/(game+'-lan.zip'),'w',ZIP_DEFLATED) as archive:
    for f in ['game.js','recovery.js','rooms.js','server.js','start.bat','start.command','package.json','RULES.md','LAN.md','NOTICE.md']:
        archive.write(root/f,game+'/'+f)
    for folder in [public,root/'vendor']:
        for f in sorted(folder.rglob('*')):
            if f.is_file():
                archive.write(f,game+'/'+f.relative_to(root).as_posix())
