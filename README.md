# @deepseek-ai/dsh-memory

独立的 DeepSeek Harness 长期记忆插件。插件提供 `ctx.memory` capability、SQLite 持久化、真实记忆 CRUD、自动候选提取、整理、跨会话召回、来源追溯、管理命令、管理 UI、子代理权限、任务/PR 关联和 SDK 接口。

## 当前能力

- `ctx.memory` 服务和 SQLite profile 存储
- `write`、`get`、`search`、`recall`、`update`、`forget`、`inspect`、`export`、`import`
- 中文相邻汉字检索和项目主题匹配
- `/memory list|search|show|explain|update|forget|set|backup|repair|status`
- 自动写入、自动整理和跨会话自动召回开关
- Desktop/Web 设置页面所需的管理数据接口
- 来源追溯、删除保留、任务和 PR 关联
- 子代理 scope/type 权限控制
- 可选向量检索和混合排序
- `MemorySdkServer` 与 `MemorySdkClient`

## 集成方式

这是一个 host-integrated 插件。运行时由 DSH host 提供 `package.json` 中列出的 peer packages。profile patch 示例：

```yaml
- insert:
    - id: dsh-memory
      name: '@deepseek-ai/dsh-memory'
      config:
        enabled: true
        autoCapture: true
        autoCurate: true
        autoInject: true
        maxBriefTokens: 2000
```

默认关闭自动写入和自动召回。启动后可以在 root session 执行：

```text
/memory set autoCapture on
/memory set autoInject on
```

然后发送 `请记住：青栎项目的发布代号是雾灯-731`，在新会话查询青栎项目即可验证跨会话召回。

## 本地开发

```bash
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run package:check
```

由于 DSH host packages 可能只在主仓库或私有 registry 中提供，独立仓库的 `typecheck` 只覆盖不依赖 host 的核心存储和检索模块。完整宿主编译与 Desktop/Web profile E2E 仍在 DSH 主仓库执行。

## 目录

- `src/` 插件源码
- `tests/` 单元测试
- `docs/` 发布和集成说明
- `examples/` profile patch 示例

MIT License

## CI and npm release

Every push to `master` and every pull request runs the standalone core type check, SQLite tests, and npm package-content validation in GitHub Actions.

Version tags matching `v*.*.*` trigger `.github/workflows/npm-publish.yml`. The workflow uses npm provenance through GitHub OIDC. Before the first release, configure npm Trusted Publishing for package `@deepseek-ai/dsh-memory` with this repository, workflow file, and the `npm-release` environment. No long-lived npm token is stored in GitHub Actions.

The published `dist` bundle is produced and verified in the DSH host build. The public repository keeps the verified bundle because host peer packages are not available from the public npm registry.
