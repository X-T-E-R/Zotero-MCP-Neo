# 版本管理

## 策略

本仓库是 **单包插件**：版本号以 [`zotero-mcp-plugin/package.json`](../../zotero-mcp-plugin/package.json) 中的 `"version"` 为唯一权威来源（当前与 Zotero 扩展版本、GitHub Release、`update.json` 中的版本一致）。

## 版本号需要同步的地方

| 位置 | 说明 |
|------|------|
| `zotero-mcp-plugin/package.json` | `"version": "x.y.z"`，**主版本号** |
| `zotero-mcp-plugin/update.json` / `update-beta.json` | 由 `npm run prepare-release` 根据 `package.json` **自动生成**，勿手改后长期遗忘同步 |
| Git tag | 发布时使用 `v` + semver，例如 `v2.0.1`，与 `package.json` 一致 |

构建产物文件名：`zotero-mcp-neo-x.y.z.xpi`（由 CI 与 `prepare-release.js` 中的命名规则决定）。

## 如何升级版本

在 `zotero-mcp-plugin` 目录下：

```bash
# 查看当前版本
node -p "require('./package.json').version"

# 语义化版本（任选其一）
npm version patch   # 2.0.1 → 2.0.2
npm version minor   # 2.0.1 → 2.1.0
npm version major   # 2.0.1 → 3.0.0
```

然后生成更新清单（发布前执行）：

```bash
npm run prepare-release
```

## 什么时候该升版本

| 变更类型 | 建议升级 | 示例 |
|----------|----------|------|
| Bug 修复、小调整 | `patch` | 修复 status 统计、文案 |
| 新功能、行为变化但仍兼容 | `minor` | 新增设置项、UI 调整 |
| 破坏性变更、数据/协议不兼容 | `major` | MCP 工具签名破坏性变更 |

## CI/CD 与版本的关系

| 触发条件 | Workflow | 说明 |
|----------|----------|------|
| Push 到 `main` / `master` 或 PR | [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) | `npm ci` + `npm run build` |
| Push tag `v*.*.*`（正式版） | [`.github/workflows/release.yml`](../../.github/workflows/release.yml) | 构建 XPI，创建 GitHub Release，上传 `zotero-mcp-neo-{version}.xpi` 与 `update.json` |
| Push tag `v*.*.*-beta.*` 或手动 dispatch | [`.github/workflows/beta-release.yml`](../../.github/workflows/beta-release.yml) | Beta 构建与 `update-beta.json` |

日常开发：推送到 `main` 即可跑 CI。**对外发布安装包**：在 `package.json` 版本与提交就绪后打 tag 并推送，例如：

```bash
git tag v2.0.2
git push origin v2.0.2
```

## 自动更新（Zotero 端）

插件在构建后的 `manifest` 中包含 `update_url`，指向 GitHub Releases 上的 `update.json`。Zotero 使用 Mozilla 附加组件更新机制检查新版本；**无需**在插件内自写轮询下载逻辑。用户可在「附加组件」中手动「检查更新」。
