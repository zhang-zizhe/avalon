# 阿瓦隆 · Avalon

[English](README.md) · **简体中文**

**[5–10 人 · 30–45 分钟 · 进入游戏](https://zizhe.io/avalon/)** · [在 GitHub 反馈问题](https://github.com/zhang-zizhe/avalon/issues/new)

组队、投票、执行任务，在圆桌上保护梅林。按人数使用标准配置或自选角色，可选湖中仙女。房主可排座、旁观或将座位交给更换后的设备。

每人使用自己的手机。中文系统默认中文，其余默认英文。点击右上角语言按钮可切换，在页脚可恢复跟随系统。

若仍看到旧版，请在牌局结束后[打开最新版](https://zizhe.io/avalon/update.html?v=2.1.0)。已保存的昵称和设置会保留。

## 选择玩法

| 方式 | 操作 |
| --- | --- |
| [网页联机](https://zizhe.io/avalon/) | 点「创建房间」。朋友扫码、打开邀请链接或在同一线路输入四位房间号。每台手机均需联网，可用移动数据。 |
| [iPhone 局域网版](https://zizhe.io/avalon/downloads/avalon.zip?v=2.1.0) | 只需房主安装 a-Shell mini。其他人连同一 Wi-Fi 或房主的个人热点，用 Safari 加入。 |
| [电脑局域网版](https://zizhe.io/avalon/downloads/avalon-lan.zip?v=2.1.0) | 解压后启动服务，同一网络的手机扫码。 |
| [单机版](https://zizhe.io/avalon/downloads/avalon-offline.zip?v=2.1.0) | 下载后解压，用电脑浏览器打开 `avalon.html` 与电脑玩家离线对局，也可以在网页点「本机试玩」。 |

## 断线后回到原座位

- 切回前台会自动重连，也可以点「立即重连」。标签页关闭后，在原浏览器点「回到房间」。玩家也可重新扫码，或在原线路输入原房号和昵称。请勿为了重连而点「离开」。
- 换手机、换浏览器或清除数据后，等原座位失联 45 秒。房主点「恢复离线座位」，核对本人后私下给出 8 位恢复码。玩家用原房号和昵称加入，再按提示输入恢复码。恢复码 2 分钟内有效，只能用一次，成功后旧设备失效。
- 浏览器在本机保存座位凭据，网页房主还会保存私有对局记录。恢复记录闲置 2 小时后失效，主动离开或收到关房通知后清除。请使用可信设备。
- 网页房主或 iPhone 开房应用被系统挂起时，整桌可能暂停，需等房主回到前台。局域网服务一旦结束，房间会丢失。如果所有手机都需要锁屏，建议用电脑开局域网房间。

## 无互联网时如何联机

**全员 iPhone**　房主提前安装 [a-Shell mini](https://apps.apple.com/app/id1543537943) 并打开一次。在「文件」解压[手机包](https://zizhe.io/avalon/downloads/avalon.zip?v=2.1.0)，将 `avalon.py` 移到「我的 iPhone → a-Shell mini」。连接相同 Wi-Fi，或让大家连接房主的个人热点。房主在 a-Shell mini 运行以下命令并允许本地网络权限。

```sh
python3 ~/Documents/avalon.py
```

点「创建房间」。若房主同时开热点，点「本机开热点」让朋友扫码。连不上时，在朋友手机「设置 → 无线局域网 → 热点旁的 ⓘ」查看「路由器」，房主点「手动填 IP」填写该地址。普通 Wi-Fi 请填开房手机的 IP。房主保持前台，勿锁屏、刷新或切后台。部分热点会隔离设备，出发前请试连。[详细手机说明](IPHONE.md)

**电脑开房**　提前安装 Node.js 18+，解压[电脑包](https://zizhe.io/avalon/downloads/avalon-lan.zip?v=2.1.0)。运行 `start.bat`、`start.command` 或 `node server.js`，在电脑打开 `http://localhost:1530/` 创建房间。其他人扫码或输入终端显示的局域网网址。在信任的专用网络上允许防火墙访问。[详细电脑说明](LAN.md)

## 规则与隐私

- 查看[中文规则](RULES.md)或点游戏内「游戏规则」。
- 网页房主保留完整裁判状态。公共 MQTT 线路转发加密消息，房号等元数据可能公开。优先扫码，只和信任的人同桌。
- 保持房主标签页打开。局域网使用明文 HTTP，不要开放公网端口。网页和局域网房间彼此独立。

## 仓库结构

```text
game.js         规则与玩家私有视图
rooms.js        房间、座位、电脑与二维码
public/         界面、插图、游戏数据与中英文文案
web/            加密联机、裁判与缓存模板
server.js       电脑局域网服务
iphone/         a-Shell mini 启动器与本机中继
vendor/         二维码组件与字体许可
test/           规则、网络与打包测试
build.py        统一构建入口
downloads/      手机、电脑与离线单机包
```

需要 Python 3.9+ 和 Node.js 18+，无需安装 npm 依赖。

```sh
python3 build.py
node --test
node server.js
```

使用 `python3 -m http.server 8000 --bind 127.0.0.1` 预览静态网页。通过 HTTPS 发布仓库根目录。更新 `package.json` 版本后构建并一起提交生成文件。请勿直接修改 `index.html`、`web/engine.js` 或 `sw.js`。

## 使用范围

由 Don Eskridge 设计的桌游的非官方同好改编。仅供个人娱乐，禁止商用。请支持正版。[免责声明与许可](NOTICE.md)
