# Pi 包

Pi 包把扩展、技能、提示模板和主题作为一个整体安装和分发。当一项定制需要通过 npm 或 git 共享,或多个资源属于一起时,使用包。

包就是普通的目录或 npm 包。它可以提供惯例的资源目录,在 `package.json` 的 `pi` 键下声明显式路径,并携带自己的运行时依赖。

## 安装和管理包

从 npm、git 或本地路径安装:

```bash
pi install npm:@example/pi-tools@1.0.0
pi install git:github.com/example/pi-tools@v1
pi install ./local-package
```

`pi list` 显示已配置的包。用 `pi remove <source>` 移除一个,用 `pi update --extensions` 核对包安装。所有包命令和选项见[命令行参考](cli.md)。

已配置的包在启动时安装失败(例如 npm 无法访问注册表)时,Pi 会发出警告、跳过该包的资源并继续运行。下次启动或 `/reload` 时会再尝试安装。`pi install` 和 `pi update --extensions` 仍会报告失败并以非零状态退出。

个人安装写入 `~/.pi/agent/settings.json`。加 `--local` 或 `-l` 把包声明写入 `.pi/settings.json`。Pi 只在授予项目信任后才读取该文件中的声明。

项目包只在项目信任敲定之后才安装和加载。包可以执行扩展代码,也可以包含指示模型运行程序的技能。安装前审查第三方包的源代码;授予项目信任前审查项目的包声明。

用 `--extension` 或 `-e` 为单次调用试用一个包,不加入设置:

```bash
pi -e npm:@example/pi-tools
```

Pi 把 `-e` 包缓存在 `~/.pi/agent/tmp/extensions/` 下,每次启动和 `/reload` 时检查。注册表有符合规格的更新版本时,npm 包会被重装。钉死到确切数字的版本(如 `@1.2.3`)不检查。git 包会被 fetch 并重置到远程分支或 ref;已是 commit hash 且已检出的 ref 不会 fetch。检查失败或处于离线模式时,Pi 加载缓存副本。

## 选择来源

| 来源 | 示例 | 行为 |
|---|---|---|
| npm | `npm:@example/pi-tools@1.0.0` | 安装在 Pi 的 npm 目录下 |
| git | `git:github.com/example/pi-tools@v1` | 克隆并核对到所选 ref |
| URL | `https://github.com/example/pi-tools` | 按 git 来源处理 |
| 本地 | `./pi-tools` | 从解析后的路径加载,不复制 |

带版本的 npm 规格会被固定。git 标签和 commit 同样被固定;包更新会核对检出内容,但不移动已配置的 ref。

相对的本地路径从包含它的设置文件解析。文件路径加载一个扩展;目录遵循常规的包发现规则。

## 创建包

最简单的包使用惯例目录:

```text
my-pi-package/
├── package.json
├── extensions/
├── skills/
├── prompts/
└── themes/
```

没有 `pi` 清单时,Pi 从这些目录发现 TypeScript 和 JavaScript 扩展、技能目录、Markdown 提示模板和 JSON 主题。

资源在其他位置或需要过滤时,使用显式清单:

```json
{
  "name": "my-pi-package",
  "keywords": ["pi-package"],
  "pi": {
    "extensions": ["./src/extension.ts"],
    "skills": ["./resources/skills"],
    "prompts": ["./resources/prompts/*.md"],
    "themes": ["./resources/themes/*.json"]
  }
}
```

路径相对于包根。数组接受 glob 模式和排除项。以点开头的目录或符号链接的资源根,在 glob 遍历发现不了时要直接列出。

`pi-package` 关键字让 npm 包能在 [Pi 包目录](https://pi.dev/packages)中被发现。可选的 `pi.image` 和 `pi.video` 字段添加目录预览。

## 显示更新日志

包更新后,Pi 可以展示变化内容。下次全新启动时,Pi 读取包的更新日志,在 "Extension Updates" 下显示比上次看到的版本更新的条目,方式与显示自己的更新日志相同。Pi 第一次见到某个包时,只记录版本,不显示任何内容。

这只适用于至少加载一个扩展的包。只提供技能、提示模板或主题的包不显示更新日志。

默认情况下,Pi 从包根读取 `CHANGELOG.md`。把 `pi.changelogPath` 指向包内另一个文件,或设为 `""` 禁用更新日志:

```json
{
  "name": "my-pi-package",
  "version": "1.2.0",
  "pi": {
    "changelogPath": "./docs/CHANGELOG.md"
  }
}
```

版本标题使用与 Pi 更新日志相同的格式,如 `## [1.2.0]` 或 `## 1.2.0 - 2026-01-01`。条目按 `package.json` 的 `version` 字段匹配,因此 git 包只在该字段增大时才显示更新日志。`collapseChangelog` 设置把这一节压缩为每包一行,如 `Updated my-pi-package to v1.2.0.`。与 Pi 自己的更新日志不同,`/changelog` 不显示包的更新日志;详情要读包的更新日志文件或仓库。

## 声明依赖

扩展导入的运行时包放在 `dependencies`。Pi 安装 npm 或 git 来源时会安装包依赖。

Pi 向扩展和技能提供这些包:

- `@earendil-works/pi-ai`
- `@earendil-works/pi-agent-core`
- `@earendil-works/pi-coding-agent`
- `@earendil-works/pi-tui`
- `typebox`

上面列出的宿主提供的包在 `peerDependencies` 中用 `"*"` 范围声明,不要打包进去。对托管的 npm 包以及用 npm、pnpm 或 Bun 安装的 git 包,Pi 会抑制自动 peer 安装。本地包不会被安装或修改,其依赖树仍由包作者负责。

不要把宿主提供的包列进 `dependencies`。物理副本可能绕过 Pi 在编译后 ESM 中的扩展模块映射,产生重复的类、注册表和初始化工作。检测到这种清单配置时,Pi 会报告扩展警告。作为依赖使用的其他 Pi 包必须包含在发布的 tarball 中,并通过其 `node_modules` 资源路径引用。

已安装的包以各自独立的模块根加载。不要依赖两个包共享同一个依赖实例,也不要依赖一个包解析另一个包未声明的依赖。

## 选择包资源

设置中的对象形式收窄从包加载哪些资源:

```json
{
  "packages": [
    {
      "source": "npm:@example/pi-tools",
      "extensions": ["extensions/*.ts", "!extensions/legacy.ts"],
      "skills": [],
      "prompts": ["prompts/review.md"]
    }
  ]
}
```

对每种资源类型:

- 省略该属性,加载包允许的全部内容。
- 用 `[]` 不加载该类型的任何内容。
- 用 `!pattern` 排除 glob 匹配。
- 用 `+path` 包含一个精确的允许路径。
- 用 `-path` 排除一个精确路径。

过滤器收窄包清单,不会暴露包本身未声明的资源。

运行 `pi config` 启用或禁用发现到的资源和 Pi 的内置扩展。它从个人配置开始;按 Tab 切换范围,或运行 `pi config --local` 以项目覆盖开始。

## 了解范围与标识

同一个包可以同时出现在个人设置和项目设置中。项目条目通常替换个人条目;设置 `autoload: false` 后,项目条目变为对个人包的过滤增量。

Pi 按包名标识 npm 包,按不含 ref 的仓库 URL 标识 git 包,按解析后的绝对路径标识本地包。这防止同一个包通过等价的声明被加载两次。

打包之前,先用[扩展](extensions.md)、[技能](skills.md)、[提示模板](prompt-templates.md)和[主题](themes.md)设计好每种资源。