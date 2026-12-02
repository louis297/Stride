# 发布流程（简版）

> 现状（M6）：Linux AppImage 已实际打包并启动验证过；Windows / macOS 的配置写好了但还没在对应系统上跑过。
> 第一次在新平台上打包时，如果哪一步和实际不符，请顺手更新本文。

## 1. 发布前检查

```bash
git status                      # 工作区干净，要发布的改动都已提交
npm ci                          # 按 lock 文件干净安装
npm run typecheck && npm test   # 类型检查 + 单元测试
```

- 改过 `src/main/db/schema.ts` 的话，确认 `npm run db:generate` 生成的迁移已提交到 `drizzle/`。
  迁移在应用启动时自动执行；已发布过的迁移文件不要再改。
- 加了表或列的话，同时更新导出格式（`src/main/services/data.ts` 的 `ExportData` / `SHAPES`），
  否则导出会漏数据、导入会丢字段。
- 在 `package.json` 里更新 `version`（语义化版本，如 `0.1.0` → `0.2.0`），并提交。
  安装包文件名和设置页里显示的版本号都来自这里。

## 2. 打包

```bash
npm run dist        # typecheck + 构建 + electron-builder，按当前系统打包
npm run dist:dir    # 只输出解包后的目录（release/linux-unpacked 等），用于快速检查
```

产物在 `release/`（已被 git 忽略），文件名形如 `Stride-0.2.0-x86_64.AppImage`。

| 平台 | 产物 | 说明 |
|---|---|---|
| Linux | `.AppImage` | 已验证 |
| Windows | NSIS 安装程序 `.exe` | 可选安装目录；未验证 |
| macOS | `.dmg` | 未签名；未验证 |

- **每个平台的包要在该平台上打**。配置里 `npmRebuild: false`：直接打包当前 `node_modules` 里的
  better-sqlite3 原生模块（N-API 预编译包，Electron 可直接加载），所以在 Linux 上打 Windows 包会带上
  Linux 的二进制。
- 配置要点（`electron-builder.yml`）：
  - 只打包 `out/**` 和 `package.json`；`dependencies` 里只放主进程运行时依赖。
  - `drizzle/` 通过 `extraResources` 复制到 `resources/drizzle`，打包后从这里读取迁移。
  - `better-sqlite3` 在 `asarUnpack` 里（原生 `.node` 文件不能在 asar 内加载）。
  - 图标：`build/icon.png`（1024×1024），Windows / macOS 的图标格式由 electron-builder 自动转换。
  - `publish: null`：electron-builder 不会自己上传，发布用第 4 步的 `gh`。

## 3. 本地验证安装包

先用临时数据目录启动，避免碰到真实数据：

```bash
STRIDE_USER_DATA=$(mktemp -d) ./release/Stride-*.AppImage
```

- **AppImage 需要 FUSE 2**。Ubuntu 22.04+ 默认没有，报 "AppImages require FUSE to run" 时：
  `sudo apt install libfuse2t64`（22.04 上是 `libfuse2`），或者临时用
  `./Stride-*.AppImage --appimage-extract-and-run` 启动。
- 如果报 sandbox 相关错误（Ubuntu 24+ 的 AppArmor 限制），可临时加 `--no-sandbox` 排查。

检查清单：
- 能启动，新建任务正常（说明数据库创建、迁移都成功）。
- Today / Week / Matrix / 项目页能打开，拖拽正常。
- Settings 页：切换一周起始日；Export JSON 导出一份，再 Import JSON 导回去，数据一致。
- 再用真实数据启动一次（不设 `STRIDE_USER_DATA`），确认旧数据正常迁移和显示，
  并且 `~/.config/Stride/backups/` 里多了一份启动备份。

## 4. 打 tag 并发布

```bash
git tag v0.2.0
git push origin master --tags

gh release create v0.2.0 release/Stride-0.2.0-*.AppImage --title "v0.2.0" --notes "更新说明……"
# 其他平台的包在对应系统上打好后追加：
gh release upload v0.2.0 <文件>
```

## 5. 用户数据、备份与还原

- 数据库：`<userData>/stride.db`。Linux 打包版是 `~/.config/Stride`，开发版是 `~/.config/Stride-dev`，
  互不影响。设置页会显示实际路径。
- 安装新版本不会覆盖数据；新迁移在首次启动时自动执行。
- **自动备份**：每次启动时（在执行迁移之前）以及每次 Import JSON 之前，备份到
  `<userData>/backups/stride-<UTC 时间>.db`，保留最新 10 份。设置页和 File 菜单都有 "Open Backups Folder"。
- **从备份还原**（手动）：
  1. 退出 Stride。
  2. 把 `stride.db` 改名留底，同时删掉旁边的 `stride.db-wal`、`stride.db-shm`。
  3. 把要还原的备份复制为 `stride.db`，重新启动。
- 跨机器迁移或长期存档：用 Export JSON / Import JSON（导入会整体替换现有数据）。

## 6. 还没做的事

- 代码签名：macOS 需要签名 + 公证，否则会被 Gatekeeper 拦（自用可右键 › 打开）；
  Windows 未签名会有 SmartScreen 提示。
- 自动更新（electron-updater）和 CI 自动打包（GitHub Actions 多平台矩阵）。
- Linux 只打了 AppImage；需要 `.deb` 的话要在 `package.json` 补 `author`（含邮箱），并在
  `linux.target` 里加 `deb`。
