---
description: BAPI 结构解析：检查 BAPI 入参、DDIC 字段、*X 配套更新标记与静默失败风险
---

使用 `sap-lens` 技能解析 BAPI：
1. 若用户未指明 SAP 系统，先调用 `sap_lens_list_servers` 获取可用系统。
2. 调用 `sap_lens_inspect_bapi` 解析目标 BAPI/RFC 的参数签名、结构字段、`*X` 标志配对关系以及常见假成功隐患（如 `TESTRUN` / `BAPI_TRANSACTION_COMMIT` / `EXTENSIONIN`）。
3. 整理简明的必传字段清单、注意事项，并提示用户可运行 `/sap-lens:open` 在可视化 BAPI 验证面板中执行实库前后 Diff 验证。
