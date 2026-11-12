'use strict';

/**
 * macOS ad-hoc 签名。
 *
 * 背景（2026-11 线上反馈）：用户从 dmg 打开报
 *   「"Prompt Pet" 已损坏，无法打开。你应该推出磁盘映像。」
 *
 * 成因不是"没签名"这么简单：Electron 自带的可执行文件是 linker-signed
 * （flags=0x20002 adhoc,linker-signed，Identifier=Electron），我们往 bundle
 * 里塞了 asar、改了 Info.plist，签名和内容就对不上了，codesign 直接报
 *   code has no resources but signature indicates they must be present
 * Gatekeeper 把它归类为"签名损坏"，给的是最狠的那句"已损坏"，连
 * 「仍要打开」的入口都不给。
 *
 * `"identity": null`（无证书机器）会跳过签名，所以这里补一次 ad-hoc 重签：
 * 签名内部一致 → macOS 改说「无法验证开发者」，用户可以在
 * 「系统设置 → 隐私与安全性」里放行，而不是只能推出磁盘映像。
 *
 * 有 Developer ID 证书时（CSC_LINK / CSC_NAME / 自动发现）不插手，
 * 交给 electron-builder 正常签名 + 公证。
 */

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function describeSignature(appPath) {
  try {
    return execFileSync('codesign', ['-dvv', appPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    return `${err.stdout || ''}${err.stderr || ''}`;
  }
}

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;

  if (
    process.env.CSC_LINK ||
    process.env.CSC_NAME ||
    process.env.CSC_IDENTITY_AUTO_DISCOVERY === 'true'
  ) {
    console.log('[after-pack] 检测到签名证书配置，跳过 ad-hoc 签名');
    return;
  }

  const appName = `${context.packager.appInfo.productFilename}.app`;
  const appPath = path.join(context.appOutDir, appName);
  if (!fs.existsSync(appPath)) {
    console.warn(`[after-pack] 找不到 ${appPath}，跳过 ad-hoc 签名`);
    return;
  }

  if (/Authority=Developer ID/.test(describeSignature(appPath))) {
    console.log('[after-pack] 已是 Developer ID 签名，跳过 ad-hoc 签名');
    return;
  }

  console.log(`[after-pack] ad-hoc 重签 ${appName}（无证书环境，避免 macOS 报「已损坏」）`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });

  execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' });
  console.log('[after-pack] 签名校验通过');
};
