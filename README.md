# SAP Lens（`dsh-plugin-abap-diff`）

**SAP Lens**（原 `ABAP Diff`）是面向 **DeepSeek Harness (DSH)** 的 **SAP 全栈开发与业务数据一体化工作台**：既为 `abap-adt` MCP 提供类 Git 的只读 ABAP 代码变更追踪、SE80 源码速查与 AI 行为监控，也覆盖业务与功能顾问的中文查数、跨端对数、日志自诊、受控造数与 UAT 验收清单场景。

在 SAP ABAP 开发中，代码保存在 SAP 服务器数据库而非本地磁盘。AI 通过 ADT MCP 工具修改程序/类/函数后，开发者很难回溯“这一轮对话到底改了哪些对象、动了哪几行、调用了什么工具、目的何在”。本插件在 DSH 启动后无侵入监听 MCP 调用行为与 `abap-adt*` 写操作，在本地维护一份影子 Git 仓库（`~/.dsh/abap-diff/repo`），随时可按**轮次（Turn）**、**系统**、**TR 请求号**或**对象类型**查看精确红绿 Diff，并实时审计 AI 的每次 MCP 调用。

---

## 核心特性

- **通用存量程序「逻辑 → 改造评估」与自动标黄导出（v0.4.9 新增）**：
  - **全模块零硬编码字段拆解**：适用于任意 FI / MM / SD / PP / WM 或自建 `Z*` 程序（支持 `/NAMESPACE/` 表名、主程序 + `TOP/SEL/F01` 合并与函数组），自动按 BAPI/RFC 参数（含多段 `CLEAR..APPEND` 自动拆组）、落库表、输出内表、查询/分支过滤条件与 `CONSTANTS` 常量分组，输出「字段名（SAP 实时中文 + ID）| 设定的值 | 值的来源 | 建议改为」对照表；
  - **自定义可复用映射规则库 + Excel 批量粘贴**：支持保存多套规则集，自定义任意标准/自建字段别名与中文关键词，支持「值映射（旧→新）/ 前缀匹配 / 改查映射表 / 按字段关注」四种模式及「零规则底表盘点」，并支持从 Excel 直接粘贴批量导入；
  - **三级自动标黄 + AI 补全分支 + 标黄 Excel 导出与改码闭环**：自动区分亮黄（硬编码命中）/ 橙黄（多分支拼接命中）/ 浅黄（动态来源命中），点击行或行号直跳右侧源码；支持手工标黄微调、复杂分支低 Token「AI 补全分支口径」、一键复制/导出保留黄底高亮的 Excel（`.xls` / 富文本剪贴板）及一键「发给对话改码」。
- **全链路性能优化与插件包大幅瘦身（v0.4.8 新增）**：
  - **DSH 插件包瘦身 78% 且 0 运行时外部依赖**：仅打包 DSH 运行必需的 8 个核心文件（安装包从 `2.13 MB` 压缩至 `~481 KB`、解压从 `9.3 MB` 降至 `1.8 MB`），移除多余运行时依赖 `diff` 与默认生产 SourceMap，安装更快；完整源码仍保留在仓库，跨电脑安装 Antigravity 插件与本地构建均不受影响；
  - **构建期 CSS 自动压缩与样式热路径修复**：构建时自动压缩内联 CSS（减少约 40 KB），并修复每次 React 渲染重复读取比对整段 162 KB DOM 样式字符串的热路径开销；
  - **SAP DDIC 元数据 5 分钟 TTL 缓存 + 并发去重**：为表结构、关联表、函数签名、程序文本池与逻辑字典补全增加按上下文隔离的 TTL 缓存与并发合并，重复切表/拼表/看 BAPI 毫秒级响应（表名旁 `↻` 按钮支持 `forceRefresh=1` 随时强制刷新）；
  - **Web SE16N 大表渲染与 Antigravity 面板降噪**：SE16N 列字典与域值预计算、`Set` O(1) 勾选、`useDeferredValue` 搜索防抖及 150 行渐进滚动渲染；Diff 表头移除滚动期 GPU 模糊重绘；Antigravity 服务端新增按 `mtime/size` 校验的 HTML 内存缓存，客户端改为非重叠自适应轮询与 KV 变更去重；
  - **Antigravity 原生 `hooks.json` MCP 行为监控**：随 `npm run install:antigravity` 自动安装 `hooks.json` 与 37 KB 轻量采集脚本 `bin/sap-lens-hook.mjs`（仅匹配 MCP 工具），无需改 `mcp_config.json` 或代理转发即可实时记录所有 `abap-adt-*` 与外部 MCP 行为、支持只读保护锁硬拦截及 ABAP 改动自动入库 Diff。
- **Antigravity 原生 AI 解读回填与独立直连模型设置（v0.4.7 新增）**：
  - **Antigravity 免配置 AI 解读**：在 Antigravity 右侧分屏打开 SAP Lens 点击「AI 概览 / AI 解读」时，默认通过 Antigravity 后台会话（不打扰当前对话，也可选当前对话）自动分析压缩代码片段并调用 `sap_lens_submit_ai_explain` 将结果回填到面板卡片与本地缓存；
  - **直连模型设置弹窗**：在 Antigravity 全屏边栏与独立模式下，支持通过内置「模型设置」配置 DeepSeek / OpenAI / 通义千问或任意 OpenAI 兼容接口（密钥脱敏保存在本地插件数据目录），并保留一键复制精简片段兜底。
- **Antigravity 原生插件、接口报文核对与传输检查（v0.4.6 新增）**：
  - **Antigravity MCP App 原生集成**：提供零端口、零外链的单文件嵌入式工作台（支持左侧边栏全屏与右侧辅助分屏双入口），自动导入本机 SAP 系统连接并同步深浅主题；支持焦点上下文自动同步、一键「发给对话」及对话反控右侧画布跳转对象与代码行（`focus_sap_lens`）；
  - **「业务 → 接口报文」映射核对与模拟校验**：支持粘贴 JSON/XML 或直接读取 `Z*LOG` 日志表，按「报文路径与原值 → 函数入参字段 → 代码转换/校验 → 目标表字段与实库值」四列对齐核对，自动识别未映射字段、长度截断、未补零查表与实库值差异，支持一键 `TestRun` 模拟校验或转入「BAPI验证」；
  - **「速查 → 传输检查」上线前依赖与冲突检查**：针对任意 TR 请求扫描自定义 `Z*/Y*` 依赖与目标库（如 QAS）实库差异，拦截 `$TMP` 本地对象、目标库缺失表字段/函数/消息号（标注占用请求号与负责人）及源库未激活修改，并提供 `DEV vs 目标库` 代码覆盖对比；
  - **界面命名全面规范化**：统一将隐喻式功能名称调整为直白的日常业务/开发用词（`接口报文`、`传输检查`、`程序概览`、`字段追踪`、`单据流`、`报错排查`、`跨库对比`、`测试造数`、`发给对话`）。
- **「逻辑」全维取数透视、「字段溯源」实值重放与直连 DSH 省 Token AI 解读（v0.4.5 新增）**：
  - **「逻辑 → 字段溯源」单字段实值重放**：不止查“单号为什么漏了”，更能查“金额/数量/状态为什么算错或变空”——全只读代入真实底表数据，逐行重放 `SELECT` / `LOOP AT ... ASSIGNING` 多行累加（如 `EKBE` 收货汇总）/ `READ TABLE` / `PERFORM USING/CHANGING` / `IF/CASE` 条件覆盖 / 四则运算 / `CLEAR` 清空，输出 `变更前 → 变更后` 与公式实值演算时间线，并支持**上游操作数一键递归下钻**与跳过分支透视；
  - **无注释程序三层语义还原 + 直连 DSH 模型按需解读**：
    - 第 1 层（零 Token）：后台并行只读拉取 `TRDIRT` 程序中文标题、`TSTC/TSTCT` 事务码、`DD02T` 表中文、`TFTIT` 函数中文描述、`T100` 报错原文与 `TEXT-*` 符号；
    - 第 2 层（零 Token）：为无注释 `FORM`/`METHOD` 自动合成行为摘要，并支持 6 维开发者透视（每张表取数字段/条件/业务目的/下游去向、常量内联注释、接口参数契约、软报错拦截、隐式取数函数、深度风险扫描与字段追踪）；
    - 第 3 层（按需省 Token）：直接复用当前 DSH `ctx.llm` 已配置模型（默认优选轻量高速模型），支持「AI 概览」（仅发 ~400 Token 骨架）与选中单模块/片段「AI 解读」（自动剥离横幅与 ALV 样板、预喂 SAP 字典、按源码哈希本地缓存实现 0 Token 复看，并提供带字节统计的「AI 缓存」管理清理弹窗）；
  - **全量 SAP 真实中文文本与布局优化**：`漏单排查`、`模拟运行` 与 `字段溯源` 统一优先读取 `SE38 选择文本 + DD03L/DD04T/DD03T`（覆盖自建 Z 表内置类型字段与本地结构体引用解析），右侧源码抽屉升级为单行标签页 + 自由拖动调高度 + 一键收起明细；DSH 生产包开启压缩瘦身约 45%。
- **「业务 → BAPI验证」、「逻辑 → 模拟运行」与「逻辑 → 漏单排查」（v0.4.4 新增）**：
  - **「业务 → BAPI验证」防假成功闭环验证**：自动解析任意 BAPI/RFC 参数与 DDIC 结构并检查 `*X` 配套更新标记、ALPHA 前导零与 `COMMIT` 风险；支持试跑与真落库前后数据库实表 Diff 核验、SM13 异步更新失败（`VBHDR`）捕获及同 LUW `BAPI_TRANSACTION_COMMIT`/`ROLLBACK`；支持**参照单据**从实时 SAP 单据（PO/物料凭证/PR/物料/SO/FI/IV 及 `Z*` 自定义字段）反填全套入参，内置 **`EXTENSIONIN` 字节对齐构造器**（自动组装 `BAPI_TE_*` / `BAPI_TE_*X` 与 `VALUEPART1..4` 240 字节切分）并一键生成可粘贴的 ABAP 调用代码；
  - **「逻辑 → 模拟运行」只读带数推演**：在逻辑画布直接代入真实选择屏幕参数，通过只读 OpenSQL 查询实库数据（支持 `FOR ALL ENTRIES IN`、`READ TABLE WITH [TABLE] KEY / INDEX` 与 7.40 表表达式），在画布中直接点亮实际命中路径与被拦截分支，支持多行 `LOOP` 缓存与 0ms 按行切换数据快照；
  - **「逻辑 → 漏单排查」通用分阶段过滤定位**：针对任意 ABAP 报表/函数/类（不限模块、支持 `Z*`/`Y*` 自定义表自动查 `DD03L` 主键及任意非主键业务字段），按「主表存在性 → `INNER JOIN` 关联 → `SELECT WHERE` 逐项实库对比 → 后置 `DELETE`/`CHECK`/规则表校验与 `AUTHORITY-CHECK` 提示」逐关定位某条数据在哪一行、哪一个字段被过滤，并穿透预判后续潜在拦截点；
  - **交互优化**：逻辑视图右侧源码抽屉支持拖拽自由调整宽度；统一修复 `<CustomSelect />` 视口边界自动翻转与防滚动跳动。
- **「逻辑」ABAP 可视化架构画布、异常一键诊断与业务向低输入造数台（v0.4.3 新增）**：
  - **「逻辑」交互式 ABAP 逻辑画布**：支持任意 `PROG / FUGR / FUNC / CLAS / INCL` 的两级架构导航（**架构脉络模块图 → 单模块核心流程下钻**）、`核心业务 | 全量` 噪音过滤、静态风险检测（循环内查库/增强内 `COMMIT WORK`）、点击路径 X 光聚焦与局部窗口 60fps 源码双向联动；输入主程序名（如 `ZMMC0019`）自动关联并合并 `F01 / SEL / TOP` 程序族，输入函数组（如 `ZFG_*`）自动展开全部 FM 及公用 `F01` 包含；内置增删改查收藏夹与一键导出 **Mermaid / SVG / AI 业务说明书指令**；
  - **`*_SEL` 选择屏幕真实文本仿真 & `*_TOP` 三栏数据血缘模型**：自动调用 SAP `i18n/texts_get` + `DD03L/DD04T` 还原 SE38 真实中文选择文本与 `TEXT-*` 符号标题，支持交互点选单选/复选/`MODIF ID` 高亮及一键复制 TS 屏幕字段表；`*_TOP` 自动呈现「引用 SAP 表 → `TYPES` 自定义结构 → `DATA` 全局内表/常量」跨栏血缘聚焦；
  - **「业务 → 异常诊断」全只读 4 轨自动取证**：点选近期 ST22 Dump、中止 SM37 作业、自定义 `Z*` 消息或 12 类高频标准报错（或直接粘贴 SAP 状态栏报错），联动 `T001` / `T001W` / 收藏单据点选，并行检索 `T100`、Where-Used 抛错源码行与前后置条件、`MARV / T001B` 账期及关联配置表实库核查，输出带置信度结论卡与一键跳查；
  - **「业务 → 造数沙盒」业务向低输入重构**：内置「新建采购订单 / 物料收货 / 新建采购申请 / 物料主数据 / 自定义 BAPI」场景，支持**参照现成 PO / 物料一键克隆带入全部主数据**、实时 `T001 / T001W / T024E / T024 / LFA1 / MARA` 下拉点选、类 Excel 可编辑行项目表格、自动生成配套 `*X` 更新标记与前导零补全、批量造单及造数台账一键直跳「单据全景」。
- **双层分组表头、自适应可视化 ER 关系画布与全站下拉统一（v0.4.2 新增）**：
  - **多表关联三态自由切换（`表头 | 管道 | 关系图`）**：结果表升级为 Excel/Airtable 风格彩色双层吸顶分组表头（支持表头直接切换 `LEFT / INNER`、选列、拆表与最右侧 `+ 拼表`），同时保留经典单行「管道」视图并支持一键切出**自适应可视化 ER 关系画布**（星型/树状曲线拓扑、卡片内直接勾选列、字段端口 `+` 扩展连线与视口自动等比缩放）；
  - **全工作台 UI 一致性优化**：业务工作台全部下拉框统一升级为 `<CustomSelect />`（消除系统原生蓝底下拉菜单）。
- **业务查数智能解码、单据 360° 全景、反向搜表与自定义词典/收藏夹（v0.4.1 新增）**：
  - **智能 DDIC 字段解码**：自动读取 `DD01L`（`ALPHA` / `MATN1` 自动补前导零）、`DD07T`（域固定值中文译文标签）与 `TCURX`（JPY/KRW 等特殊币别真实金额换算）；
  - **单据 360° 全景透视与卡点诊断**：支持 PO / SO / 物料凭证 / 会计凭证全链路关联排查（抬头、行项目、收货、发票、财务凭证），自动标出审批冻结、收货/开票差额、过账缺失等卡点，并支持单元格一键进入全景；
  - **反向搜表与全库值探测**：支持按中文表/字段描述反查透明表（含 `Z*` 表优先排序），并支持按业务单号/物料号在多张候选表中一键探测落表位置；
  - **自定义状态码词典与统一收藏夹管理**：支持为自建表字段配置中文别名与状态码映射（支持 JSON 导入导出）；为「数据查询」与「单据全景」提供完整增删改查、置顶、检索与环境隔离收藏夹；全面去除界面彩色 Emoji 并精简次级说明文案。
- **「业务」一体化工作台（v0.4.0 新增）**：
  - **Web SE16N 数据查询与跨表接力钻取**：自动加载 `DD02T`/`DD03L`/`DD04T` 中文字段名，提供可搜索多列勾选网格、可搜索字段的可视化筛选条件、置顶/增删改收藏台账夹与 UTF-8 BOM CSV 导出；支持点击结果单元格或勾选多行批量 `IN` 接力跳查下一张表（自动拆解 `AWKEY`/`OBJNR` 拼接键、查询 `DD08L`/`DD03L` 关联表并支持顶部路径回退），以及**可视化多表 `JOIN` 构造器**与高频业务链路模板；
  - **跨端数据对数（Config/Data Diff）**：左右双系统按主键对齐比对（自动忽略 `MANDT`），一眼识别漏传输配置与字段值差异；
  - **SM37 后台作业与 Spool 自诊**：检索后台作业状态与执行耗时，在线阅读 Spool 输出清单，支持一键生成业务白话排障指令；
  - **受控测试造数沙盒 & UAT 清单**：自动解析 `FUPARAREF` 接口参数（可搜索筛选）、支持 Excel 复制粘贴批导与 `TESTRUN` 试跑台账；在 QAS/PRD 或开启「只读保护锁」的系统上强制 HTTP 403 拦截写调用；代码 Diff 视图同步新增 **「生成 UAT 验收清单」**。
- **「连接」SAP 权限连接管理（v0.4.0 新增）**：支持在工作台直接新增、编辑、克隆、启停与删除 `cordis.patch.yml` 中的 SAP MCP 连接（自动生成 `.bak-lens` 备份），提供 HTTP/HTTPS + BasicAuth 连通性检测，并支持「读写 / 仅改码 / 只读」快捷策略与细粒度权限勾选。
- **SE80 风格对象浏览器与系统切换隔离（v0.3.3 新增）**：`SAP 速查 -> 对象源码` 支持按对象类型筛选检索、`DEVC` 开发包与 `FUGR` 函数组子树内联展开、`SE11` 表/结构字段表预览、代码点击导航（`INCLUDE` / `PERFORM` / `CALL FUNCTION`）以及多源码标签页（含右键关闭当前/其他/全部）；切换 SAP 系统时自动清理并重拉当前系统的 TR / Dump / 未激活对象列表，避免跨系统串台。
- **代码大纲快定位与 TR 明细展开（v0.3.3 新增）**：大纲栏支持多行完整显示并提供 `定位 ▾` 关键字过滤直达；「我的 TR」展示「已释放 / 未释放」状态标记，并支持点击展开查看子任务与包含对象明细及一键查看源码。
- **完整兼容 `vsp` `hyperfocused` 聚合工具（v0.3.3 新增）**：`SAP(action, target, params)` 全面适配 `list_transports` / `get_transport` / `list_dumps` / `get_dump` / `inactive_objects` / `references` / `callers` / `CDS_DEPS` / `TABL_CONTENTS` / `syntax_check` / `test` 等 `hyperfocused` 协议，并精确透传 SAP 真实错误信息。
- **代码大纲与纯净源码阅读（v0.3.2 新增）**：`DiffViewer` 新增「最新源码」纯代码阅读视图；自动解析 `CLASS / METHOD / FORM / FUNCTION / SECTION / DEFINE` 大纲并统计各块增删行数，点击 1.3s 高亮闪烁定位。
- **本地影子 Git 版本编年史（v0.3.2 新增）**：支持打开任意对象的完整本地 Git 提交历史（`基线` / `AI 修改` / `人工外部`），支持任意两个历史提交 A↔B 跨版本 Diff 对比。
- **主动一键质检与影响面洞察（v0.3.2 新增）**：工作台支持「一键质检（全套 / 仅语法 / 仅 ATC / 仅单测）」、单文件「重检」以及 `/abap-diff check [syntax|atc|ut]` 命令（同时兼容进行中与已关闭会话）；Diff 头部支持一键「影响面」只读检索引用方/CDS 依赖并直达源码查看。
- **TR 交付门禁红绿灯与快捷指令模板（v0.3.2 新增）**：按 TR 分组自动展示激活/质检/漂移/本地 `$TMP` 交付红绿灯徽标；内置「批量激活 / 修复质量 / 补写单测 / 生成 TS 变更清单」快捷提示词一键复制。
- **SAP 速查工作台（v0.3.2 新增）**：全新独立标签页整合四大只读看板——**对象源码**（`SearchObject` + 类 Include 切换 + `TABL` 前 20 行数据预览 + 最近查看/AI 接触）、**我的 TR**（含设为默认 TR）、**ST22 Dump 雷达**（含 AI 排查提示词）与**全局未激活对象清单**。
- **多系统环境标识与只读保护锁（v0.3.2 新增）**：设置抽屉支持为各 SAP MCP Server 探测 SID/Client、打标 `DEV / QAS / PRD` 环境徽章并开启**只读保护锁**（命中写/激活/高危调用时直接在拦截层阻断并记录原因，绝不透传 SAP）。
- **实时耗时指示、智能报错解读与读流折叠（v0.3.2 新增）**：顶部快捷胶囊实时展示正在执行的 MCP 工具与秒级耗时；失败记录与 MCP 日志自动匹配 SM12 锁冲突/缺失 TR/SU53 权限/412 ETag/ST22 等中文排障建议；瀑布流自动折叠连续成功只读探索。
- **AI MCP 行为实时监控（v0.3.0 新增）**：独立监听所有 `mcp__*__*` 工具调用（涵盖 `abap-adt*` 与外部 MCP 服务），自动解析调用意图与目的（读取/修改/新建/删除/激活/检索/检查单测/TR管理/调试等）、识别高危非只读工具、参数与字符串级凭据脱敏并记录耗时与结果；支持与代码 Diff 一键跳转联动。
- **SAP 线上只读校验与实时对比（v0.3.0 新增）**：一键或按单对象只读拉取 `GetInactiveObjects` 与 SAP 线上最新源码，识别漏激活、外部人工改动与源码差异，支持功能模块（`FUNC`）函数组上下文回读与线上对比切换，绝不向 SAP 逆向写回。
- **代码质量门禁徽章（v0.3.0 新增）**：自动解析 `SyntaxCheck`、`RunATCCheck`、`RunUnitTests` 与 `SAP(action="test"|"check")` 结果，在文件列表与 Diff 头部挂载状态徽章、二改后自动标旧并支持跳转 MCP 详情，Markdown 报告同步输出质量汇总与风险提示。
- **零写回风险（纯只读追踪）**：仅监听 `tools/pre-execute` 与 `tools/post-execute`，绝不会主动向 SAP 写入代码；仅当用户主动开启某系统的「只读保护锁」时才会对 AI 写操作执行安全拦截。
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
  - 对话顶部快捷状态胶囊（显示追踪状态、未激活提醒、只读锁标志与实时 MCP 耗时计数）
  - 左侧导航 `SAP Lens` 全宽工作台，支持 `/abap-diff start | stop | status | auto on|off | monitor on|off | mcp | inactive | sync | check [syntax|atc|ut] | report | gc`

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
4. 点击顶部的 **`SAP Lens`** 或左侧导航栏 **`SAP Lens`** 进入工作台：
   - 在 **「代码 Diff」** 标签页按 **轮次 / 系统 / TR / 对象类型** 查看修改、筛选未激活对象或导出报告/Patch。
   - 切换到 **「MCP 行为监控」** 标签页实时查看 AI 调用了哪些工具、推断的调用目的、参数摘要与结果，点击「查看代码 Diff」可直达关联变更。
5. 完成后点击 **`关闭追踪`**（或 `/abap-diff stop`），历史追踪会话及本地 Git 仓库（`~/.dsh/abap-diff/repo`）将长期保留，可在设置面板随时清理空记录或执行 Git GC 压缩。

---

## License

MIT
