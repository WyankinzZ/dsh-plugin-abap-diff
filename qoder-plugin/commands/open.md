---
description: 启动并打开 SAP Lens 本地可视化工作台（逻辑画布 / 漏单排查 / BAPI 验证 / SE16N 查数 / 影子 Git Diff）
---

立即调用 `sap_lens_open_workbench` 工具（`openBrowser: true`）启动或复用本地 SAP Lens 可视化工作台，并将返回的访问地址（如 `http://127.0.0.1:4390`）简洁展示给用户。如果尚未配置 SAP 连接，提示用户在工作台「连接」页点击「导入本机配置」或「+ 新建连接」。
