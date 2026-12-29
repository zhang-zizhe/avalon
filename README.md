# Avalon

**English** · [简体中文](README.zh-CN.md)

**[5–10 players · 30–45 min · Play in your browser](https://zizhe.io/avalon/)** · [Report an issue](https://github.com/zhang-zizhe/avalon/issues/new)

Lead a quest, vote on a team and protect Merlin at the Round Table. Choose the standard role mix or customize it. The Lady of the Lake is optional. Arrange seats clockwise. The host can spectate or transfer a seat to a replacement device.

Use one phone per person. The app follows the device language, using Chinese for Chinese locales and English elsewhere. Switch with the top button. Restore automatic selection in the footer.

[Refresh an older installation](https://zizhe.io/avalon/update.html?v=2.1.0) after your game ends. This keeps saved names and preferences.

## Pick a table

| Mode | How to start |
| --- | --- |
| [Online](https://zizhe.io/avalon/) | Choose **Create room**. Friends scan the QR code, open the invite, or use **Join room** and the same server and four-digit code. Each phone needs internet. |
| [iPhone LAN](https://zizhe.io/avalon/downloads/avalon.zip?v=2.1.0) | Only the host needs a-Shell mini. Use one Wi-Fi network or the host’s Personal Hotspot. Guests use Safari. |
| [Desktop LAN](https://zizhe.io/avalon/downloads/avalon-lan.zip?v=2.1.0) | Unzip and start the included server. Join from phones on the same network. |
| [Offline practice](https://zizhe.io/avalon/downloads/avalon-offline.zip?v=2.1.0) | Open the ZIP’s `avalon.html` on a computer or use **Practice** online. No internet needed for the downloaded practice game. |

## Reconnect

- Return to the game or tap **Reconnect**. If the tab closed, use **Resume room** in the same browser. Guests can also scan the same invite or enter the original room code and nickname on the same server. Do not choose **Leave** to reconnect.
- Switched browsers or phones? After 45 seconds without contact, the host can tap **Recover offline seat**, verify the player and privately share an 8-digit code. Join with the original nickname and room code, then enter that code. It works once within 2 minutes and revokes the old device.
- The browser keeps seat credentials and, for online hosts, a private game log on this device. Resume records expire after 2 hours of inactivity and are removed on leave or room closure when notified. Use a trusted device.
- A suspended web or iPhone host can pause the table. Return the host to the foreground. A stopped LAN server loses its rooms. Use a desktop LAN host if all phones need to lock.

## LAN without internet

**All iPhones.** Before leaving, install [a-Shell mini](https://apps.apple.com/app/id1543537943), open it once, and extract the [iPhone ZIP](https://zizhe.io/avalon/downloads/avalon.zip?v=2.1.0) in Files. Move `avalon.py` to **On My iPhone → a-Shell mini**. Enable Personal Hotspot or join a shared Wi-Fi. Once guests connect, run this in a-Shell mini and allow Local Network access.

```sh
python3 ~/Documents/avalon.py
```

Tap **Create room**. When hosting the hotspot too, tap **My hotspot**. Guests scan the QR. If needed, check **Settings → Wi-Fi → ⓘ → Router** on a guest phone and use **Enter IP** on the host. On a normal Wi-Fi network, enter the host’s Wi-Fi IP instead. Keep the host screen awake and in the foreground. Do not refresh it. Some hotspots isolate clients. Test before travelling. [iPhone details](IPHONE.md)

**Desktop host.** Install Node.js 18+ in advance. Unzip the [desktop ZIP](https://zizhe.io/avalon/downloads/avalon-lan.zip?v=2.1.0), open `start.bat` on Windows or `start.command` on macOS, or run `node server.js`. Open `http://localhost:1530/` on the host and create a room. Guests scan the code or open the printed LAN URL. Allow the local firewall prompt on a trusted private network. [LAN details](LAN.md)

## Privacy and play

- For rules, open **Rules** in the app. [Chinese rules](RULES.md)
- The online host holds the full game state. Public MQTT servers relay encrypted messages and can see metadata such as room codes. Prefer full invites to manually entered codes and play with people you trust.
- Keep the host tab open. LAN uses plain HTTP on the local network. Do not forward its port to the internet. Online and LAN rooms are separate.

## Repository

```text
game.js         Rules and private player views
rooms.js        Room lifecycle, seats, bots and QR invites
public/         Interface, artwork, game data and translations
web/            Encrypted online transport, referee and cache templates
server.js       Desktop LAN server
iphone/         a-Shell mini launcher and local relay
vendor/         QR code and font licenses
test/           Rules, networking and packaging tests
build.py        Build all editions with Python
downloads/      iPhone, desktop and single-player bundles
```

With Python 3.9+ and Node.js 18+ installed, no npm packages are required.

```sh
python3 build.py
node --test
node server.js
```

Serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1` for a Pages preview. Publish the root over HTTPS. Change the version in `package.json`, rebuild and commit the generated files together. Do not edit `index.html`, `web/engine.js` or `sw.js` directly.

## Personal use

Unofficial, independent adaptation of the game by Don Eskridge. For personal entertainment only. No commercial use. Please support the official release. [Disclaimer and licenses](NOTICE.md)
