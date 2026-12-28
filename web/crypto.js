// Adapted from zhang-zizhe/avalon (MIT), js/crypto.js
window.AvalonCrypto=(()=>{
// 端到端加密：每台设备一对 ECDH 密钥，与房主协商出 AES-GCM 密钥。
// 公共 MQTT 服务器上任何人都能订阅主题，所以身份等私密信息必须加密，
// 同时也能防止别人冒充玩家发送操作。

const subtle = globalThis.crypto.subtle;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

function b64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function generateIdentity() {
  const kp = await subtle.generateKey(ECDH, true, ['deriveKey']);
  const priv = await subtle.exportKey('jwk', kp.privateKey);
  const pub = b64(await subtle.exportKey('raw', kp.publicKey));
  return { priv, pub };
}

async function importPrivate(jwk) {
  return subtle.importKey('jwk', jwk, ECDH, false, ['deriveKey']);
}

async function deriveKey(privKey, pubB64) {
  const pub = await subtle.importKey('raw', unb64(pubB64), ECDH, false, []);
  return subtle.deriveKey({ name: 'ECDH', public: pub }, privKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

const enc = new TextEncoder();
const dec = new TextDecoder();

async function seal(key, obj) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}

async function open(key, env) {
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.ct));
  return JSON.parse(dec.decode(pt));
}

return {generateIdentity,importPrivate,deriveKey,seal,open};
})();
