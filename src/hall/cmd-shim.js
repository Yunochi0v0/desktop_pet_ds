// =============================================================================
// Prompt Pet · Hall · 在 Windows 上跑 .cmd / .bat 垫片
//
// npm 全局装的 dsh 是 `dsh.cmd`（一个批处理垫片），Node 不能直接 spawn 它，
// 必须交给 cmd.exe。这里只有一个坑，但足够让整条接入静默失败：
//
//   Node 默认的引号规则和 cmd 的 `/c` 规则对不上。
//   spawn('cmd.exe', ['/c', 'C:\\Program Files\\X\\dsh.cmd', 'web'])
//   实际展开成 `cmd.exe /c "C:\Program Files\X\dsh.cmd" web`，
//   而 cmd 看到以引号开头的命令会剥掉首尾引号后再解析 →
//   变成 `C:\Program` + `Files\X\dsh.cmd` 两段，报「不是内部或外部命令」。
//
// 正确形式（cmd 的 /s 语义）：
//   cmd.exe /d /s /c ""C:\Program Files\X\dsh.cmd" "web" "--port" "0""
//   最外层那一对引号是给 /s 剥的，剥完之后还是一个完整的、带引号的命令行。
//
// 必须配合 spawn 的 windowsVerbatimArguments: true，否则 Node 会再套一层引号。
// =============================================================================

'use strict';

function quotePart(value) {
  // cmd 里转义双引号用两个双引号；路径里出现引号极罕见，但不能拼出坏命令
  return '"' + String(value).replace(/"/g, '""') + '"';
}

function windowsShellLine(bin, args) {
  const parts = [quotePart(bin), ...(args || []).map(quotePart)];
  return '"' + parts.join(' ') + '"';
}

function windowsShellArgs(bin, args) {
  return ['/d', '/s', '/c', windowsShellLine(bin, args)];
}

module.exports = { windowsShellLine, windowsShellArgs };
