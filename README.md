# 阿瓦隆 Avalon · 线下聚会手机版

在线地址：**https://zhang-zizhe.github.io/avalon/**

线下聚会玩阿瓦隆，每个人用自己的手机打开网页，输入同一个 **4 位房间码** 即可加入。
网页自动发身份、告诉每个人夜晚应知道的信息、统计组队投票和任务结果，发言讨论照常面对面进行。

## 功能

- 标准阿瓦隆规则（5–10 人），网页内附完整中文规则
- 必有梅林、刺客；可选派西维尔、莫甘娜、莫德雷德、奥伯伦、湖中仙女
- 一局一个固定房间码，二维码 / 链接邀请；「再来一局」房间码不变
- 房主按实际围坐顺序（顺时针）排座，队长按座位轮换
- 投票全员投完后同时公开；任务只公布失败票数（翻牌动画）
- 同一任务连续 5 次否决坏人获胜；7 人以上第 4 个任务需 2 张失败
- 游戏记录：每一轮的队长、队员、每个人的投票
- 刷新 / 断网 / 锁屏后重新打开链接自动回到游戏；房主刷新也能恢复
- 有人手机没电：用新设备加入，房主把座位交给新设备（身份不变）
- 房主可以不参与游戏，把一台平板当公共记分屏
- 无需安装、无需注册、无需自建服务器

## 工作原理

GitHub Pages 只能托管静态网页，所以手机之间通过**免费的公共 MQTT 服务器**（WebSocket）通信：

- **房主的手机是裁判**：保存完整的游戏状态并执行规则（`js/game.js`、`js/room.js`）。
- 其他手机只把操作（投票、选人等）发给房主，房主再给每台手机**单独**发送它应该看到的画面。
- 每台设备生成一对 ECDH 密钥，与房主协商出 AES-GCM 密钥，所有身份信息和操作都**端到端加密**，
  公共服务器上的其他人看不到身份，也无法冒充玩家。
- 默认使用 EMQX 公共服务器，首页「连接设置」可切换到 HiveMQ / Mosquitto（同一房间的人要选同一条线路）。

## 文件结构

```
index.html        页面与规则文本
css/style.css     样式
js/game.js        阿瓦隆规则（纯逻辑）
js/room.js        房间 / 大厅 / 视图（纯逻辑）
js/crypto.js      端到端加密
js/net.js         MQTT 通信（房主 / 玩家会话）
js/app.js         界面
vendor/           mqtt.js、qrcode-generator（MIT 许可）
test/             规则单元测试
```

## 本地运行与测试

```bash
python3 -m http.server 8000      # 然后打开 http://localhost:8000
node --test                       # 运行规则测试
```

本地调试时可以用 `?broker=ws://localhost:端口/mqtt` 指定自己的 MQTT 服务器。

## 部署到 GitHub Pages

仓库 Settings → Pages → Build and deployment → Source 选 **Deploy from a branch**，
Branch 选 `main`（或包含本代码的分支）和 `/ (root)`，保存后约 1 分钟即可在
`https://zhang-zizhe.github.io/avalon/` 访问。
