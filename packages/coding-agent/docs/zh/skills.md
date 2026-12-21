# 技能

技能为某类工作给 Pi 提供专门的指令和配套文件。Pi 以名称和描述展示每个可用技能,只在任务需要时才加载它的完整指令。

当某个工作流比提示模板需要更多上下文、又不需要新的可执行集成点时,用技能。技能可以把脚本、参考材料和资源与指令打包在一起。

Pi 实现了 [Agent Skills 规范](https://agentskills.io/specification)。无效字段大多只产生警告,不会停止启动。

## 创建技能

技能是一个包含 `SKILL.md` 的目录:

```text
pdf-tools/
├── SKILL.md
├── scripts/
│   └── extract.sh
├── references/
│   └── formats.md
└── assets/
    └── template.json
```

`SKILL.md` 以 frontmatter 开头,后面直接给出指令:

```markdown
---
name: pdf-tools
description: Extract text and tables from PDF files. Use when reading, converting, or inspecting PDFs.
---

# PDF tools

Read `references/formats.md` before converting a document. Run scripts relative to this skill directory.
```

描述决定模型何时考虑加载该技能。既要说明技能做什么,也要说明它何时适用。避免 "Helps with PDFs" 这类提供不了足够路由信息的描述。

引用打包文件时使用相对技能目录的路径。Pi 会告诉模型技能所在位置,以便它解析这些路径。

## 了解技能的加载方式

启动时,Pi 扫描配置的技能位置,把每个技能的名称、描述和路径加入系统提示词。完整指令不会加入。

任务匹配时,模型读取 `SKILL.md` 并遵循其指令。这把详细指导保持在上下文之外,直到需要为止。模型可能没有加载相关的技能,需要强制使用时直接输入 `/skill:name`。

`/skill:name` 后面的参数会作为用户请求附加到加载的指令上:

```text
/skill:pdf-tools extract report.pdf
```

希望技能只能通过其显式命令使用时,在 frontmatter 中设置 `disable-model-invocation: true`。`enableSkillCommands` [设置](settings.md)控制技能命令是否出现在交互式命令发现中;手动输入的 `/skill:name` 命令始终可用。

<a id="choose-where-it-loads"></a>

## 添加到 Pi

把技能放进用户或项目的技能目录。包含 `SKILL.md` 的目录会被递归发现。

Pi 还支持 Agent Skills 的位置 `~/.agents/skills/` 和 `.agents/skills/`。项目的 `.agents/skills/` 目录从工作目录沿祖先目录发现,存在仓库根时在其中止。

Pi 接受部分独立的 Markdown 技能,但包含 `SKILL.md` 的目录才是可移植形式,应优先使用。更多位置见[设置](settings.md)和 [Pi 包](packages.md)。

项目技能可以指示模型运行脚本或修改文件。授予项目信任之前,先审查不熟悉的技能及其配套文件。

## 编写可移植的 frontmatter

Agent Skills 规范定义了这些字段:

| 字段 | 用途 |
|---|---|
| `name` | 命令名和显示名 |
| `description` | 展示给模型的路由描述 |
| `license` | 许可证名称或随附的许可证文件 |
| `compatibility` | 环境要求 |
| `metadata` | 额外的键值元数据 |
| `allowed-tools` | 实验性的预批准工具列表(Pi 会解析但忽略) |
| `disable-model-invocation` | 对模型的自动选择隐藏该技能 |

名称使用小写字母、数字和连字符,首尾和连续位置都不能有连字符。名称最多 64 个字符;描述最多 1024 个。

声明的名称与父目录不同时,Pi 既不要求也不警告。其他 Agent Skills 实现可能强制这一要求,因此保持名称一致仍是更可移植的选择。

格式错误的 `SKILL.md` 文件和没有描述的已声明技能不会被加载。名称冲突时保留最先发现的技能,并产生警告。

## 校验和分享技能

从能发现该技能的位置运行 Pi,检查启动诊断信息和 `/skill:name` 命令。会话中编辑技能后运行 `/reload`。

用 [Pi 包](packages.md)通过 npm 或 git 分发一个或多个技能。环境准备放在技能内部,需要的运行时依赖在包中声明。

示例见 [Anthropic 技能集](https://github.com/anthropics/skills)和 [Pi 技能集](https://github.com/badlogic/pi-skills)。