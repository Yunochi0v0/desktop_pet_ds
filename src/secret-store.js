'use strict';

/**
 * API Key 的本地加密（不碰系统钥匙串）。
 *
 * 为什么不用 Electron 的 safeStorage：
 *   macOS 上它把密钥写进 Keychain，item 的 ACL 绑定「是哪个签名的 app 创建的」。
 *   我们没做代码签名和公证，每次打包的 ad-hoc 签名都不一样，系统就当成另一个
 *   app，于是每次启动都弹「Prompt Pet 想要访问你的钥匙串」并要用户输登录密码。
 *   用户看到的是「点开没反应 + 一串系统弹窗」。
 *
 * 现在改成：AES-256-GCM，密钥由「本机机器标识 + appId」派生。
 *   · 零弹窗，与签名无关；
 *   · 文件被单独拷到别的机器上解不开（机器标识变了）。
 * Windows 仍然走 DPAPI（safeStorage），那边本来就不弹窗。
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');

/** 文件头，用来和旧的 safeStorage 密文区分 */
const MAGIC = Buffer.from('PPK1');
const IV_LEN = 12;
const TAG_LEN = 16;
const HDR_LEN = MAGIC.length + IV_LEN + TAG_LEN;
const PBKDF2_ITERATIONS = 120000;

let cachedMaterial = null;

/** 机器标识：换机器就解不开，文件被拷走也没用 */
function machineMaterial() {
  if (cachedMaterial) return cachedMaterial;

  let raw = '';
  try {
    if (process.platform === 'darwin') {
      const out = execFileSync('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], {
        encoding: 'utf8',
        timeout: 3000,
      });
      const matched = /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out);
      if (matched) raw = matched[1];
    } else if (process.platform === 'linux') {
      raw = fs.readFileSync('/etc/machine-id', 'utf8').trim();
    }
  } catch {
    /* 拿不到就退回主机名 + 用户名 */
  }

  if (!raw) {
    try {
      raw = `${os.hostname()}|${os.userInfo().username}`;
    } catch {
      raw = os.hostname();
    }
  }

  cachedMaterial = raw;
  return cachedMaterial;
}

function deriveKey(material, appId = 'com.katzegott.promptpet') {
  return crypto.pbkdf2Sync(
    Buffer.from(String(material), 'utf8'),
    Buffer.from(`${appId}:secret:v1`, 'utf8'),
    PBKDF2_ITERATIONS,
    32,
    'sha256'
  );
}

function isLocalFormat(buf) {
  return Buffer.isBuffer(buf) && buf.length > HDR_LEN && buf.subarray(0, MAGIC.length).equals(MAGIC);
}

function encryptLocal(text, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('密钥长度不对');
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(String(text == null ? '' : text), 'utf8'), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

function decryptLocal(buf, key) {
  if (!isLocalFormat(buf)) throw new Error('不是本地加密格式');
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('密钥长度不对');
  const iv = buf.subarray(MAGIC.length, MAGIC.length + IV_LEN);
  const tag = buf.subarray(MAGIC.length + IV_LEN, HDR_LEN);
  const body = buf.subarray(HDR_LEN);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}

module.exports = {
  MAGIC,
  HDR_LEN,
  machineMaterial,
  deriveKey,
  isLocalFormat,
  encryptLocal,
  decryptLocal,
};
