---
name: sap-lens
description: SAP ABAP development and business data diagnostics workbench powered by the bundled sap-lens MCP server. Use when the user wants to open the SAP Lens visual UI, diagnose why a document is missing from an ABAP report, investigate an SAP error message, inspect BAPI parameters/EXTENSIONIN, query SAP tables (SE16N), or analyze ABAP program logic flow.
---

# SAP Lens Skill

You have the bundled `sap-lens` MCP server available. Follow these workflows cleanly and always prefer read-only verification before any write action.

## 1. Opening the Visual Workbench UI
When the user asks to open SAP Lens, manage SAP connections, inspect ER diagrams, view Shadow Git Diff, or interact visually with the Logic Canvas / BAPI Verifier / Missing-Doc Funnel:
1. Call `sap_lens_open_workbench` (default `openBrowser: true`).
2. Share the returned local URL (e.g. `http://127.0.0.1:4390`) so the user can also click or bookmark it.
3. Remind the user they can add SAP connections or click「导入本机配置」inside the「连接」tab.

## 2. Discovering Configured SAP Systems
Before calling any SAP diagnostic tool, if the user did not specify a `serverName`:
1. Call `sap_lens_list_servers`.
2. If one enabled system exists, use it; if multiple exist, choose the environment matching the user's intent (prefer DEV for development/testing, QAS for read-only verification) or ask the user to confirm.

## 3. Missing-Document Diagnosis ("为什么这张单据没查出来？")
When the user asks why a specific order/material/document/record is missing from a report or function module:
1. Call `sap_lens_missing_doc` with `serverName`, `objectName`, `docValue` (and optional `baseTable`, `keyField`, `inputs`).
2. Report the exact stage where it was filtered out (Stage 1 base table -> Stage 2 `INNER JOIN` -> Stage 3 `SELECT WHERE` predicate mismatch with required vs actual DB value -> Stage 4 post-SELECT `DELETE`/`CHECK`/rule table) and cite the exact ABAP line number.

## 4. SAP Error Root-Cause Detective
When the user pastes an SAP error code (e.g., `M7 021`, `F5 201`, `ZMM 012`) or status-bar error text:
1. Call `sap_lens_error_detective` with `serverName`, `messageInput`, and any known `docNumber` / `companyCode` / `plant`.
2. Summarize the T100 message text, ABAP throw site, live DB evidence, and actionable remediation steps.

## 5. BAPI Inspection & Read-Only Table Query
- For BAPI/RFC signature, `*X` update flag pairings, and silent-failure hazards, call `sap_lens_inspect_bapi`.
- For safe read-only SE16N table lookups with DDIC labels and ALPHA zero-padding, call `sap_lens_query_table`.
- For ABAP control/data flow summary, table reads/writes, static performance risks, and Mermaid flowcharts, call `sap_lens_analyze_logic`.
