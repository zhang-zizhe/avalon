# Avalon · 电脑局域网

[English LAN guide](README.md#lan-without-internet) · [中文指南](README.zh-CN.md)

安装 Node.js 18+，让电脑和所有手机加入同一个允许设备互访的 Wi-Fi。Windows 双击 start.bat，macOS 运行 start.command，或用终端运行 `node server.js`。电脑访问 http://localhost:1530/ ，开房后让朋友扫码。手机要使用终端打印的电脑局域网地址。请勿在手机上使用 localhost。

如有多张网卡，在房间选择同一网段的地址。若无法连接，请检查访客网络隔离和本地防火墙。服务仅限可信局域网使用。牌局存放在内存，关闭服务将清空房间。换设备时先扫码旁观，再由房主核对昵称并移交座位。

Desktop hosts can also run `PORT=1531 node server.js` if port 1530 is busy. Use the displayed port when joining. Keep the process running until the table ends.
