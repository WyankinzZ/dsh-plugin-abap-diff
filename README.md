# dsh-plugin-abap-diff

**DeepSeek Harness (DSH)** 插件：为 `abap-adt` MCP Server 提供**类 Git 的只读 ABAP 代码变更追踪**、**AI MCP 行为监控**与 **Web UI 内嵌分栏 Diff 对比面板**。

在 SAP ABAP 开发中，代码保存在 SAP 服务器数据库而非本地磁盘。AI 通过 ADT MCP 工具修改程序/类/函数后，开发者很难回溯“这一轮对话到底改了哪些对象、动了哪几行、调用了什么工具、目的何在”。本插件在 DSH 启动后无侵入监听 MCP 调用行为与 `abap-adt*` 写操作，在本地维护一份影子 Git 仓库（`~/.dsh/abap-diff/repo`），随时可按**轮次（Turn）**、**系统**、**TR 请求号**或**对象类型**查看精确红绿 Diff，并实时审计 AI 的每次 MCP 调用。

---

## 核心特性

- **AI MCP 行为实时监控（v0.3.0 新增）**：独立监听所有 `mcp__*__*` 工具调用（涵盖 `abap-adt*` 与外部 MCP 服务），自动解析调用意图与目的（读取/修改/新建/删除/激活/检索/检查单测/TR管理/调试等）、识别高危非只读工具、参数与字符串级凭据脱敏并记录耗时与结果；支持与代码 Diff 一键跳转联动。
- **SAP 线上只读校验与实时对比（v0.3.0 新增）**：一键或按单对象只读拉取 `GetInactiveObjects` 与 SAP 线上最新源码，识别漏激活、外部人工改动与源码差异，支持功能模块（`FUNC`）函数组上下文回读与线上对比切换，绝不向 SAP 逆向写回。
- **代码质量门禁徽章（v0.3.0 新增）**：自动解析 `SyntaxCheck`、`RunATCCheck`、`RunUnitTests` 与 `SAP(action="test"|"check")` 结果，在文件列表与 Diff 头部挂载状态徽章、二改后自动标旧并支持跳转 MCP 详情，Markdown 报告同步输出质量汇总与风险提示。
- **零写回风险（纯只读追踪）**：仅监听 `tools/pre-execute` 与 `tools/post-execute`，绝不修改或阻塞 AI 的 SAP 工具调用，也不包含危险的逆向写回操作。
- **同时兼容 `expert` 与 `hyperfocused` 模式**：既支持独立工具名（`EditSource`、`WriteSource`、`CloneObject`、`MoveObject`、`RenameObject`、`PrettyPrint`、`ImportFromFile`、`UI5*` 等），也完整支持 `vsp` 单入口工具 `SAP(action, target, params)`。
- **按需懒加载基线 + 智能回读**：在 AI 修改某个 ABAP 对象前按需拉取其 SAP 当前版本作为 Git 基线；修改成功后回读最新源码落盘，并增强软错误识别与非激活版本回读兜底。
- **自动隔离人工外部改动**：若同一对象在两次 AI 对话之间被开发者在 SAP GUI / Eclipse ADT 中手工修改过，插件会先自动记录一条 `[external]` 提交，避免把人工改动混入 AI 的 Diff。
- **多 SAP 系统 & 多对话并行隔离**：按 `serverName` 分目录存放，多系统同名对象互不覆盖；支持在工作台按 DSH 对话（`dshSessionId`）独立筛选并查看单对话的 Diff。
- **专业代码 Diff 体验**：
  - 支持 **左右分栏（Split）** 与 **行内对比（Unified）** 一键切换，带 **行内词/字符级差异高亮**
  - 支持 **折叠块局部展开**、Hunk 所属过程提示（`METHOD` / `FORM` / `FUNCTION`）与 **上一处 / 下一处变更跳转**
  - 内置现代 ABAP（`REDUCE`/`FILTER`）、RAP EML、CDS DDL/BDEF 语法高亮（含字符串模板 `|...|`）
  - 一键复制 **Diff Patch**、**旧版完整源码**（回滚参考）与 **AI Review 提示词**
- **SAP 交付与存储治理**：
  - 醒目 **未激活对象（⚠）预警徽标与一键筛选**，避免漏激活
  - 支持按 **轮次（Turn）** / **系统** / **TR 请求号** / **对象类型** 分组，一键导出 **Markdown 变更报告** 或 **`.patch` 合集**
  - **SSE 实时推送**（轮询兜底）、会话按文件拆包存储（`sessions-index.json` + `sessions/*.json`）与设置面板 **Git GC 仓库压缩**
- **原生融入 DSH 界面与版本兼容**：
  - 兼容 **DSH `0.2.2+` 与最新 DSH `0.3.0-rc.1`（DSH NEXT 2.0.27-next）**，同时适配 `ToolsService.getAll()` 与 `view()` 服务扫描及 `connection.requestRejection` / `connection.admit` 准入鉴权
  - 对话顶部快捷状态胶囊（显示追踪状态、未激活提醒与实时 MCP 调用指示）
  - 左侧导航 `ABAP Diff` 全宽工作台，支持 `/abap-diff start | stop | status | auto on|off | monitor on|off | mcp | inactive | sync | report | gc`

---

## 支持的 ABAP ADT MCP 工具

自动匹配所有 `mcp__abap-adt*__*` 服务（或暴露 `SAP` / `GetSource` / `EditSource` 的 MCP 服务）；MCP 行为监控默认覆盖全部 `mcp__*__*` 服务：

- **Hyperfocused 单工具**：`SAP(action="edit" | "create" | "delete" | "i18n" | "system", ...)`（自动忽略只读动作及 `dry_run`）
- **源码编辑、重构与写入**：`EditSource`、`UpdateSource`、`WriteSource`（含 `include` 分段与 `test_source`）、`WriteProgram`、`CreateAndActivateProgram`、`WriteClass`、`CreateClassWithTests`、`UpdateClassInclude`、`CreateTestInclude`、`CloneObject`、`MoveObject`、`RenameObject`、`PrettyPrint`、`ImportFromFile`、`DeployFromFile`
- **DDIC、对象、UI5、消息与文本元素**：`CreateObject`（含 `CLAS/OC`、`FUGR/FF`、`MSAG/N` 等复合类型）、`CreateTable`、`CreatePackage`、`DeleteObject`、`SetTextElements`、`WriteMessageClassTexts`、`UI5CreateApp`、`UI5UploadFile`、`UI5DeleteFile`、`UI5DeleteApp`
- **激活状态追踪**：`Activate`、`ActivateMultiple`、`ActivatePackage`

---

## 安装方式

### 通过 GitHub 直接安装（推荐）

```bash
# 安装到 desktop 配置档（桌面端）
dsh plugin --profile desktop add github:WyankinzZ/dsh-plugin-abap-diff

# 或安装到 web 配置档
dsh plugin --profile web add github:WyankinzZ/dsh-plugin-abap-diff
```

安装后在对应配置档的 `cordis.patch.yml` 中确认启用：

```yaml
- insert:
    - id: dsh-plugin-abap-diff
      name: 'dsh-plugin-abap-diff'
```

### 本地开发与构建

```bash
npm install
npm run typecheck
npm run build
npm test
```

---

## 使用方法

1. 启动 DSH Desktop 或 `dsh web`。
2. 在对话顶部点击 **`ABAP追踪: 关`** 按钮（或输入 `/abap-diff start`）开启追踪；也可以开启「写入自动开启追踪」。
3. 正常让 AI 借助 `abap-adt` 或其他 MCP 工具读取、检索、修改、创建或激活对象。
4. 点击顶部的 **`Diff`** 或左侧导航栏 **`ABAP Diff`** 进入工作台：
   - 在 **「代码 Diff」** 标签页按 **轮次 / 系统 / TR / 对象类型** 查看修改、筛选未激活对象或导出报告/Patch。
   - 切换到 **「MCP 行为监控」** 标签页实时查看 AI 调用了哪些工具、推断的调用目的、参数摘要与结果，点击「查看代码 Diff」可直达关联变更。
5. 完成后点击 **`关闭追踪`**（或 `/abap-diff stop`），历史追踪会话及本地 Git 仓库（`~/.dsh/abap-diff/repo`）将长期保留，可在设置面板随时清理空记录或执行 Git GC 压缩。

---

## License

MIT
