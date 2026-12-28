---
description: SAP 报错诊断：4 轨并行只读取证（T100 / Where-Used 源码 / 实库核查 / ST22 & SM37）
---

使用 `sap-lens` 技能排查 SAP 报错：
1. 若用户未指明 SAP 系统，先调用 `sap_lens_list_servers` 获取可用系统。
2. 根据用户提供的消息号（如 `M7 021`）或报错原文，调用 `sap_lens_error_detective`。
3. 简明汇总根因结论、T100 消息文本、抛错源码位置、实库核查证据及修复建议。
