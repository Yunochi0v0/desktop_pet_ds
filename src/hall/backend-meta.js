'use strict';

/**
 * 工作台依赖的外部会话后端。
 *
 * 只有这里写名字和地址：比赛版换成 DeepWorks 时改这一个文件，
 * 不用在 HTML / renderer / main 里到处搜。
 *
 * allowedHosts 是 openExternal 的白名单——这个字段将来可能被配置覆盖，
 * 白名单能防止它退化成「打开任意链接」的洞。
 */
const BACKEND = {
  name: 'DSH',
  fullName: 'DeepSeek Harness',
  /** 官网下载页；会按平台给出 macOS / Windows 两个入口 */
  downloadUrl: 'https://www.deepseek.com/download',
  allowedHosts: ['deepseek.com'],
};

module.exports = { BACKEND };
