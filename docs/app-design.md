# 个人任务管理工具 — 设计文档 v0.2

> 目标：替代 Super Productivity，重点改进「周视图」「重复任务」「序列任务」「进度记录」。
> 单用户、桌面端、本地优先。
> 项目名称：Stride

---

## 0. 通用约定
- **App 内所有界面文字为英文**（菜单、按钮、提示、对话框、空状态等）。本文档中出现的中文视图名仅用于说明，实现时使用括号内的英文名。
- **代码注释、提交信息、README 均为英文。**
- v1 不做国际化框架，界面文字直接写英文即可。

---

## 1. 范围

### 1.1 要做
- 项目（Project）、标签（Tag），项目可以「完成」
- 任务、Jira 式 subtask（一层）
- 今天视图、周视图：任务按天显示，无具体时间，同一天内手动拖动排序
- 未分配列表（无日期的任务池）
- 重复任务：仅影响在时间类视图中的显示
- 进度记录：任何任务都可开启，按日期记录数量
- 序列任务：一次性批量创建 `A_1 … A_n`
- Eisenhower 矩阵视图

### 1.2 不做（v1）
- 多设备同步 / 移动端
- 时间追踪（计时器、工时统计）
- 工作量预估、自动排期建议
- 自动判定「紧急」

---

## 2. 技术栈

| 层 | 选型 | 备注 |
|---|---|---|
| 桌面壳 | Electron | 全 TS，适合 agentic coding |
| 前端 | React + TypeScript + Vite | 推荐 electron-vite 脚手架 |
| UI | 左侧菜单 + 右侧主区域 | 组件库自选（如 shadcn/ui 或 Mantine） |
| 拖拽 | dnd-kit | 周视图、矩阵、列表排序共用 |
| 状态 | Zustand 或 TanStack Query | |
| 数据库 | SQLite（better-sqlite3） | 单文件，存放在 Electron `userData` 目录 |
| ORM / 迁移 | Drizzle | |
| 测试 | Vitest（逻辑），Playwright（可选，E2E） | |

### 2.1 进程架构
- **主进程**独占数据库访问。
- **渲染进程**通过 `contextBridge` 暴露的类型化 IPC API 调用（`window.api.tasks.create(...)` 之类），`nodeIntegration: false`。
- 业务规则（项目完成和删除、subtask 联动、重复日期计算、序列命名）放在主进程的 service 层，写成纯函数以便单测。

---

## 3. 数据模型

### 3.1 Project
| 字段 | 类型 | 说明 |
|---|---|---|
| id | string (uuid) | |
| name | string | |
| color | string? | |
| status | `active` \| `completed` | |
| completed_at | datetime? | |
| deleted_at | datetime? | 软删除，见 7.4 |
| sort_order | number | 侧边栏顺序 |
| created_at / updated_at | datetime | |

### 3.2 Tag
| 字段 | 类型 | 说明 |
|---|---|---|
| id | string | |
| name | string | 唯一 |
| color | string? | |

`task_tags(task_id, tag_id)` 多对多。

### 3.3 Task
| 字段 | 类型 | 说明 |
|---|---|---|
| id | string | |
| title | string | |
| notes | text? | Markdown |
| project_id | string? | 为空 = 无项目（Inbox） |
| parent_id | string? | 非空 = subtask；只允许一层 |
| status | `todo` \| `done` \| `archived` | `archived` 用于项目完成或删除时的一键归档 |
| completed_at | datetime? | |
| scheduled_date | date? | 只到天；为空 = 未分配 |
| day_order | number | 同一天内的手动排序 |
| backlog_order | number | 未分配列表中的排序 |
| urgent | boolean | Eisenhower，手动设置，默认 false |
| important | boolean | Eisenhower，手动设置，默认 false |
| is_recurring | boolean | 见第 5 节 |
| recurrence_rule | json? | `is_recurring = true` 时必填 |
| has_progress | boolean | 见第 6 节 |
| progress_unit | string? | 如 "pages"、"lessons" |
| progress_target | number? | 可选；有则显示进度条 |
| created_at / updated_at | datetime | |

约束：
- subtask 的 `project_id` 始终跟随父任务（修改父任务项目时级联）。
- subtask 不能再有 subtask。
- subtask 不能是重复任务，但可以开启进度。

### 3.4 ProgressLog
| 字段 | 类型 | 说明 |
|---|---|---|
| id | string | |
| task_id | string | |
| date | date | 默认今天，可改 |
| amount | number? | 为空 = 仅打卡（无数量） |
| note | string? | |
| created_at | datetime | |

同一任务同一天可以有多条记录，按天汇总显示。

---

## 4. 视图

### 4.1 侧边栏（顺序）
- 今天 (Today)
- 周视图 (Week)
- 未分配 (Unscheduled)
- Eisenhower 矩阵 (Matrix)
- 项目列表 (Projects)：进行中的在上，已完成的折叠在底部
- 标签列表 (Tags)

### 4.2 今天视图 (Today)
- 分为三组，从上到下：
  1. **过期 (Overdue)**：`scheduled_date < 今天` 且未完成的非重复任务，标红
  2. **今天的重复任务 (Recurring)**：按规则今天出现的重复任务，显示今天的打卡或数量
  3. **今天 (Today)**：`scheduled_date = 今天` 的任务，可拖动排序（与周视图共用 `day_order`）
- 支持把未分配的任务快速加入今天（如搜索框加 "Add to today"）。
- 卡片的快捷操作与周视图一致。

### 4.3 周视图 (Week)
- 7 列，默认从周一开始（设置里可改为周日）。顶部可切换上一周 / 下一周 / 回到本周，今天这一列高亮。
- 每列显示 `scheduled_date` 为当天的任务（含 subtask，卡片上显示父任务名），以及按规则落在这一天的重复任务。
- **拖拽**：
  - 列内拖动 → 更新 `day_order`
  - 跨列拖动 → 更新 `scheduled_date`
  - 从侧边的「未分配」面板拖入某天 → 设置日期
  - 拖回「未分配」→ 清空日期
- **过期**：非重复任务的 `scheduled_date < 今天` 且未完成时，留在原列，标红。
- **重复任务**：
  - 在每列顶部单独成组，不参与当天的手动排序，也不能跨天拖动（日期由规则决定）。
  - 当天已有 ProgressLog → 显示为已完成状态，或显示当天的数量。
  - 过去的日子没有记录 → 灰显（视为跳过），不标红。
- 卡片快捷操作：勾选完成；开启了进度的任务可以快速输入当天的数量。
- 过滤：按项目 / 标签。
- 属于已完成或已删除项目的任务不显示。

### 4.4 未分配 (Unscheduled)
- 所有 `scheduled_date` 为空且未完成的非重复任务。
- 按项目分组或平铺（可切换），列表内拖动排序（`backlog_order`）。
- 序列任务默认进入这里。

### 4.5 Eisenhower 矩阵 (Matrix)
- 四个区域：
  | | Urgent | Not urgent |
  |---|---|---|
  | **Important** | Do (`important && urgent`) | Schedule (`important && !urgent`) |
  | **Not important** | Delegate (`!important && urgent`) | **Unclassified** (`!important && !urgent`) |
- 不设单独的「既不紧急也不重要」象限：两个字段都为 false 即为「未分类」，所有新任务默认落在这里。
- 拖入某个区域 → 设置 `urgent` / `important`；拖回 Unclassified → 两个字段都设为 false。
- 只显示未完成的任务；可按项目 / 标签过滤。

### 4.6 项目页
- 项目内的任务列表（按 状态 / 有无日期 分组），subtask 折叠在父任务下。
- 「完成项目」(Complete project) 按钮，见 7.3。
- 「删除项目」(Delete project) 按钮，见 7.4。

### 4.7 任务详情（侧滑面板或弹窗）
- 标题、备注、项目、标签、日期、Eisenhower 两个开关
- subtask 列表（可增删、勾选）
- 重复设置（开关 + 规则编辑；subtask 不显示此项）
- 进度设置（开关 + 单位 + 目标）；记录列表（日期、数量、备注，可编辑删除）；进度条；预计完成日期

---

## 5. 重复任务

- 重复任务在数据库里**只有一条 Task 记录**，不生成每日实例。
- `recurrence_rule` 只决定它在时间类视图（Today / Week）中出现在哪些天。
- 每天的「做了没 / 做了多少」统一用 ProgressLog 表达：
  - 开启了进度 → 记录数量
  - 未开启进度 → 勾选时写入一条 `amount = null` 的记录，作为当天的打卡；取消勾选时删除这条记录
- 没做就跳过，没有补做和顺延。
- 重复任务本身的「完成」需要手动操作（如课程学完）。开启了进度且有目标的重复任务，达到目标时提示是否标记完成。
- 重复任务不出现在「未分配」列表。

### 5.1 规则格式（v1）
```jsonc
{ "type": "daily" }                                  // every day
{ "type": "weekly", "weekdays": [1, 3, 5] }          // Mon/Wed/Fri (1 = Monday)
{ "type": "interval", "every": 3 }                   // every 3 days, counted from start
// common fields
{ "start": "2026-12-01", "end": "2027-03-01" }       // end is optional
```
核心函数：`occursOn(rule, date): boolean` 和 `occurrencesBetween(rule, from, to): date[]`，必须有单元测试（覆盖跨月、跨年、start/end 边界、interval 起点）。

---

## 6. 进度记录

- 任何任务（重复或非重复）都可以开启 `has_progress`。
- 进度 = ProgressLog 中 `amount` 的总和。
- 设了 `progress_target` 时显示：
  - 进度条 `done / target unit`（如 `137 / 300 pages`）
  - 预计完成日期：按最近 14 天中有记录的日子的平均量推算；数据不足时不显示
- 达到目标时提示 "Mark task as done?"，不自动完成。
- 记录时日期默认今天，可以改为过去的日期（补记）。

---

## 7. 业务规则

### 7.1 Subtask 与父任务
- 父任务的所有 subtask 都已结束（`done` 或 `archived`，且至少一个是 `done`）时，自动把父任务设为 `done`。
- 向已完成的父任务添加新 subtask，或重新打开某个 subtask → 父任务自动变回 `todo`。
- 手动完成仍有未完成 subtask 的父任务 → 弹窗："Complete all subtasks" / "Cancel"。
- 没有 subtask 的任务，正常手动完成。

### 7.2 序列任务创建
- 入口：「新建序列」(New sequence) 对话框。
- 输入：
  - 基础名 `A`
  - 数量 `n`
  - 起始编号（默认 1）
  - 命名模板（默认 `{name}_{n}`，可改为如 `Chapter {n}`、`Lecture {n}`）
  - 编号补零（可选，如 `01`）
  - 项目、标签
  - 可选：作为某个任务的 subtask 创建
  - 可选：自动排期（起始日期、每 N 天、跳过周末）
- 生成的是普通任务，之后与其他任务没有任何区别，不保留「序列」关系。
- 默认不排期，进入「未分配」，按编号顺序排列。
- 命名与排期逻辑写成纯函数，并做单元测试。

### 7.3 项目完成
- 项目下存在 `todo` 状态的任务（含 subtask）时，**阻止完成**，弹窗显示未完成数量，并提供：
  1. **Archive remaining tasks**：把所有未完成任务设为 `archived`，然后完成项目
  2. **Move remaining tasks**：选择目标项目（或无项目），移动所有未完成任务，然后完成项目
  3. **Cancel**
- 已完成的项目可以重新打开（Reopen）。
- 已完成项目下的任务（包括重复任务）不在 Today / Week / Unscheduled / Matrix 中显示。

### 7.4 项目删除
- 删除采用**软删除**（设置 `deleted_at`）。项目和它的任务从所有视图中隐藏，数据保留在库中。
- 空项目，或所有任务都已结束的项目：确认后直接删除。
- 存在 `todo` 任务时，弹窗显示未完成数量，并提供：
  1. **Archive remaining tasks**：未完成任务设为 `archived`，然后删除项目
  2. **Complete remaining tasks**：未完成任务设为 `done`，然后删除项目
  3. **Cancel**
- v1 不提供恢复已删除项目的界面（数据仍在，后续可加 "Trash"）。

### 7.5 任务删除
- 删除任务时一并删除它的 subtask 和 ProgressLog（需确认）。

---

## 8. 数据与备份
- SQLite 文件位于 `app.getPath('userData')`。
- 菜单提供 "Export JSON" 和 "Import JSON"。
- 启动时自动备份数据库（保留最近 10 份）。
- 后续可选：导入 Super Productivity 的 JSON 导出（字段映射单独设计）。

---

## 9. 里程碑

| 阶段 | 内容 | 完成标准 |
|---|---|---|
| M1 骨架 | electron-vite + React + SQLite/Drizzle、迁移、IPC API 层、侧边栏布局、项目/标签/任务 CRUD、未分配列表 | 能创建任务并分配项目和标签，重启后数据仍在 |
| M2 今天 & 周视图 | Today 视图、7 列周视图、周切换、拖拽排期与排序、未分配面板、过期标红 | 所有拖拽操作正确持久化 |
| M3 Subtask & 序列 | 一层 subtask、联动规则、序列创建对话框 | 规则单测通过 |
| M4 进度 & 重复 | ProgressLog、任务详情中的进度面板、重复规则编辑与 Today/Week 显示、打卡 | `occursOn` 单测通过；正确显示过去 / 今天 / 未来的重复任务 |
| M5 矩阵 & 项目生命周期 | Matrix 视图、项目完成流程、项目删除流程 | 完成与删除的各分支均有测试 |
| M6 收尾 | 导入导出、自动备份、快捷键、设置页（一周起始日）、打包安装 | 可以在本机安装并日常使用 |

---

## 10. 决策记录
| # | 问题 | 决定 |
|---|---|---|
| 1 | subtask 能否是重复任务 | 不能；可以开启进度 |
| 2 | 带目标的重复任务达到目标时 | 提示是否完成，不自动完成 |
| 3 | 重复任务在周视图中的位置 | 每列顶部单独成组，不参与当天排序，不能跨天拖动 |
| 4 | 一周起始日 | 默认周一，可配置 |
| 5 | Matrix 未分类 | 不设「都不」象限；两个字段都为 false = Unclassified，新任务默认在此 |
| 6 | 父任务联动 | 见 7.1 |
| 7 | 已完成项目的任务 | 不在任何时间类视图和矩阵中显示 |
| 8 | 删除非空项目 | 一键归档 / 一键完成 / 取消；项目软删除 |
| 9 | 今天视图 | 要做，见 4.2 |
| 10 | 语言 | App 界面与代码注释均为英文 |
| 11 | Today / Week 是否显示已完成任务 | 显示当天已完成的任务（划线），`archived` 任务不显示 |
| 12 | Today 中的过期组 | 只能拖出到 Today（不能在组内排序），并提供 "Move all to today" 一键移到今天 |
| 13 | 周视图过滤 | 项目 / 标签过滤同时作用于 7 列和右侧未分配面板；列内快速添加的新任务继承当前过滤条件 |
| 14 | Today / Week 的拖动方式 | 整张卡片可拖动（指针移动 5px 后开始），点击仍打开详情；Unscheduled 页面保留拖动手柄 |
| 15 | 过期标红范围 | 所有任务列表一致：卡片左侧红线 + 日期标签标红（不仅限 Today / Week） |
| 16 | 启动默认视图 | Today |
| 17 | 卡片显示父任务名（4.3） | 推迟到 M3，与 subtask UI 一起实现 |
| 18 | 一周起始日（M6 前） | 固定为周一；状态已放在 `useUi.weekStart`，M6 接入设置页 |
| 19 | subtask 的顺序 | 按创建顺序（`created_at`，同一批次内按 `backlog_order`），序列创建的 subtask 因此按编号排列；v1 不提供手动调整 subtask 顺序，不新增排序字段 |
| 20 | 删除 subtask 后的联动 | 同样套用 7.1：若剩余 subtask 都已结束且至少一个 `done`，父任务自动完成 |
| 21 | 7.1 联动的例外 | 已归档（`archived`）或重复任务类型的父任务不被自动完成 / 重开（重复任务只能手动完成，见第 5 节） |
| 22 | 手动重开父任务 | 允许：所有 subtask 都已完成时仍可把父任务改回 `todo`；联动只在 subtask 变化时触发 |
| 23 | 完成有未完成 subtask 的父任务 | 服务层强制：不带 `completeSubtasks` 的请求被拒绝；确认后只把 `todo` 的 subtask 设为 `done`，`archived` 保持不变 |
| 24 | 序列编号补零 | 统一宽度 = max(2, 最大编号的位数)，如 `01…09`、`001…120` |
| 25 | 序列自动排期 + 跳过周末 | 「每 N 天」只数工作日（如周一起每 2 天：一、三、五、二、四）；起始日落在周末时顺延到周一；单次最多 500 个 |
| 26 | subtask 在各视图中的显示 | Today / Week / Unscheduled / 标签页中作为独立卡片显示，并加上 "Parent ›" 前缀；只有项目页把 subtask 折叠在父任务下 |
| 27 | 重复任务在 Today / Week 中出现在哪些天 | `todo` 的重复任务出现在规则产生的每一天；已完成（`done`）的只出现在有记录的日子（保留历史，不占未来）；`archived` 不显示。有 ProgressLog 的日子总是显示该任务，即使规则后来改了 |
| 28 | 重复任务某一天的状态 | 有记录 = 已完成；过去无记录 = 跳过（灰显）；今天无记录 = 待做；未来 = 即将到来（虚线边框，不能记录）。过去的日子可以补记 |
| 29 | 重复任务的打卡方式 | 未开启进度：卡片上是复选框，勾选写入一条 `amount = null` 的记录，取消勾选只删除当天 `amount = null` 的记录。开启进度：卡片上显示当天数量 + 快速输入，不提供复选框（避免取消勾选误删数量） |
| 30 | 卡片快速记录数量的日期 | 重复任务记在所在列的日期；非重复任务记在今天（工作发生的那天，与计划日期无关） |
| 31 | 开启 / 关闭重复 | API 只用 `recurrenceRule`：非空 = 重复（同时清空 `scheduled_date`），`null` = 变回普通任务并进入「未分配」末尾。重复任务不能设置日期（服务层拒绝） |
| 32 | 预计完成日期的算法 | 速度 = 最近 14 天（含今天）中有数量记录的日子的平均量；至少 2 天才显示。剩余量按此速度投到未来的「工作日」：普通任务每天都算，重复任务只算规则日；今天已有数量则从明天开始算。规则在达到目标前结束 → 不显示 |
| 33 | 达到目标时的提示 | 新增或编辑记录使 `todo` 任务的总量从低于目标变为达到目标时，服务返回 `reachedTarget`，界面弹出 "Mark task as done?"；若有未完成 subtask，转到 7.1 的确认弹窗 |
| 34 | 进度记录的校验 | 数量必须为正数；只有开启进度的任务能记数量；`amount = null` 的记录允许用于开启进度或重复任务。关闭进度只隐藏面板，单位、目标和记录都保留 |
| 35 | 项目页 / 标签页中的重复任务 | 未完成的重复任务单独成组 "Recurring"，不混入 Scheduled / Unscheduled |
| 36 | 矩阵显示哪些任务 | 所有 `todo` 任务，包括 subtask（带 "Parent ›" 前缀）和重复任务（卡片上显示重复图标）；无项目或项目为 active。象限内没有手动排序：有日期的按日期（同一天按 `day_order`）在前，其余按 `backlog_order`。每个象限可快速添加任务（继承该象限的 urgent / important 和当前过滤条件）。矩阵的过滤条件与周视图分开保存 |
| 37 | 完成没有未完成任务的项目 | 直接完成，不再确认（可以用 Reopen 撤销） |
| 38 | "Move remaining tasks" 的范围 | 目标为其他 active 项目或无项目。subtask 的项目跟随父任务，所以按「家族」移动：移动父任务时带上它的所有 subtask，未完成的 subtask 会带上它的父任务和兄弟任务；状态不变。已结束的其他任务留在已完成项目中 |
| 39 | 已完成项目能否加任务 | 不能：新建任务或把任务改到已完成项目都被服务层拒绝，需先 Reopen。项目页中已有任务仍可编辑。Reopen 不改变任务状态（已归档的保持归档） |
| 40 | 删除项目的细节 | active 和已完成的项目都可删除；归档 / 完成作用于该项目所有 `todo` 任务（含 subtask），服务层重新统计数量，界面以服务层结果为准 |
| 41 | 过滤条件失效 | 周视图 / 矩阵过滤中选中的项目被完成或删除、标签被删除时，自动清除该过滤 |
| 42 | 设置的存储与入口 | 新增 `settings` 表（key → JSON 值），缺失或非法的值回退到默认值。v1 只有「一周起始日」（周一 / 周日，只影响周视图）。设置页 (Settings) 放在侧边栏底部 |
| 43 | 导出格式 | `{ app: "stride", format: 1, exportedAt, data: { projects, tags, tasks, taskTags, progressLogs, settings } }`，字段与数据库列一致；全量导出，包括软删除的项目 |
| 44 | 导入方式 | 整体替换，不合并。先校验（文件类型、格式版本、字段类型、状态枚举、重复规则），确认框显示文件中的数量；导入前自动备份当前数据库；单个事务、外键在提交时检查，任何错误都不改动数据；成功后界面整体重新加载 |
| 45 | 自动备份 | 每次启动、执行迁移之前用 `VACUUM INTO` 写入 `userData/backups/stride-<UTC 时间>.db`（包含 WAL 中的数据）；导入前也备份一份（后缀 `-pre-import`）；两者合计保留最新 10 份。全新的空数据库不备份；备份失败只记录日志，不阻止启动。还原为手动操作（退出后用备份文件替换 `stride.db`），见 `docs/release.md` |
| 46 | 「菜单」的形式 | 应用菜单 File › Export JSON… / Import JSON… / Open Backups Folder（Windows / Linux 上菜单栏自动隐藏，按 Alt 显示）；设置页提供同样的操作。对话框均为系统原生对话框 |
| 47 | 快捷键 | `Ctrl/⌘+1…4` 切换 Today / Week / Unscheduled / Matrix，`Ctrl/⌘+,` 设置，`N` 新建任务（聚焦当前视图的添加框；周视图打开今天这一列的添加框，矩阵打开 Unclassified 的添加框），周视图 `←` / `→` 切换周、`T` 回到本周，`?` 快捷键列表，`Ctrl/⌘+Shift+E` 导出。单键快捷键在输入框中或有对话框打开时不生效 |
| 48 | 打包 | electron-builder：Linux AppImage、Windows NSIS、macOS DMG；图标 `build/icon.png`。`npmRebuild: false`（better-sqlite3 的 N-API 预编译包可直接在 Electron 中加载），因此每个平台的安装包要在该平台上打。不签名、不自动更新，发布步骤见 `docs/release.md` |
