# 比赛相关文档（入口）

本应用正在参加 **首届「滴普杯」DeepWorks 校园黑客松（赛道 C）**。

所有比赛文档在**工作区根目录**，不在本目录：

- `../../docs/competition/README.md` — 一页速览与索引（先看这个）
- `../../AGENTS.md` — 工作区级说明与新会话必读顺序

## 与本仓库直接相关的结论

1. **当前最大风险**：核心 AI 调用是渲染进程直连 `api.deepseek.com`
   （`src/renderer.js` 的 `API_URL`），没有任何 DeepWorks 集成，存在资格否决风险。
2. **改造目标**：AI 调用收敛到 `src/ai/provider.js`，主链路走 DeepWorks，
   直连仅作离线降级。
3. **改造清单**：`../../docs/competition/01-资格与改造清单.md`
4. **技术方案**：`../../docs/competition/02-DeepWorks迁移方案.md`

> 修改 `src/` 下任何与 AI 调用、任务执行、产物回执相关的代码前，先读上面两份文档。
