# 虚拟模型

虚拟模型是一个可选择的模型,它为每个请求挑选一个物理模型。用它按任务、成本或对话状态路由。例如,路由器可以把简单问题发给小模型、难题发给大模型,而用户只选择一个模型。

从[扩展](extensions.md)注册虚拟模型。它们像其他模型一样出现在 `/model`、`--model`、限定模型和设置中。虚拟模型可以列在任何提供商下,包括有物理模型的提供商,如 `openai-codex/auto`。

## 选择与分派

虚拟模型选定一个模型和一个思考等级。路由器为每个请求把这一对映射到物理的一对:

```
selected (virtual model, virtual level)  ->  dispatched (physical model, physical level)
jev/auto:low                             ->  anthropic/claude-sonnet-4-5:high
```

虚拟思考等级是路由器的输入。它的含义由路由器决定;不必对应某个推理预算。

Pi 把两对分开保存:

| | 选择 | 分派 |
|---|---|---|
| 记录于 | `model_change` 和 `thinking_level_change` 条目 | 每条助手消息:`provider`、`api`、`model`、`thinkingLevel` |
| 体现为 | `ctx.model`, `ctx.thinkingLevel`, `PI_MODEL`, `PI_REASONING_LEVEL`, `/model` | 每次回复的助手消息 |

提供商只收到物理模型。助手消息记录的是物理模型,因此跨不同物理模型重放对话,与手动切换模型后相同。恢复会话时,从最新的 `model_change` 条目还原虚拟选择。虚拟模型不再注册时,Pi 回退到最后作答的物理模型。

交互模式下,底栏在选择旁显示路由到的模型,例如 `auto • high → gpt-5.6-luna • medium`。`/session` 列出每个物理模型的成本。

上下文用量使用产生最近一次回复的物理模型的限制,即使那次回复早于切换到虚拟模型。没有这样的回复时,使用虚拟模型声明的限制(如有)。压缩检查同样的限制,同样以每个请求路由到的模型为准。该模型的上下文窗口对这段对话太小时,Pi 在发送请求前先压缩;路由保持路由器所选不变。

## 注册虚拟模型

```typescript
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerVirtualModel({
    provider: "router",
    id: "auto",
    name: "Auto",
    thinkingLevels: ["low", "high"],
    route(request, ctx) {
      // Tool follow-ups and retries stay on the model that handled the turn.
      const sticky = request.failed ?? request.previous;
      if (request.reason !== "user" && sticky) {
        return { model: sticky.model, thinkingLevel: sticky.thinkingLevel ?? "medium" };
      }
      const id = request.thinkingLevel === "high" ? "claude-sonnet-4-5" : "claude-haiku-4-5";
      return { model: ctx.modelRegistry.find("anthropic", id)!, thinkingLevel: "medium" };
    },
  });
}
```

- `provider` 是模型列于其下的提供商。可以是任何提供商 ID。一个提供商可以在其物理模型旁列出多个虚拟模型。在物理提供商下,该提供商有凭据时虚拟模型可用;在任何提供商都不用的 ID 下,它始终可用。
- `id` 不能是该提供商某个物理模型的 ID。目录刷新后来添加了同 ID 的物理模型时,虚拟模型会把它隐藏。
- `thinkingLevels` 列出供选择的等级。默认为 `["off"]`。
- `contextWindow` 和 `maxTokens` 在首次回复前显示。未设置的限制为未知。
- `input` 列出供选择的输入类型。默认为文本和图片;不支持图片的物理模型收到占位符。

注册遵循与 `pi.registerProvider()` 相同的排队和重载规则。再次注册相同提供商和 ID 会替换该虚拟模型。`pi.unregisterVirtualModel(provider, id)` 移除它;`pi.unregisterProvider()` 不移除。SDK 代码可以在没有扩展的情况下注册:`modelRuntime.registerVirtualModel(definition)`。

## 路由请求

`route(request, ctx)` 在使用虚拟模型的每个请求前运行,返回 `{ model, thinkingLevel }`。模型可以是目录中任何提供商有凭据的物理模型;用 `ctx.modelRegistry` 查找。虚拟模型不能路由到另一个虚拟模型。Pi 把思考等级钳制到返回的模型支持的范围内。

| 字段 | 含义 |
|---|---|
| `model`, `thinkingLevel` | 选中的虚拟模型和等级 |
| `reason` | 发起请求的原因,见下文 |
| `previous` | `messages` 中最近一次成功回复的物理模型和思考等级 |
| `failed` | 用于 `retry`:失败请求的物理模型、思考等级和助手 `message`(`messages` 已不再包含它)。消息带有 `stopReason` 和 `errorMessage`。路由本身失败时缺席 |
| `state` | 路由器在此会话分支上次返回的状态,见下文 |
| `messages` | 本次请求的对话,包括系统消息 |
| `signal` | 请求的中止信号 |

| `reason` | 请求 |
|---|---|
| `user` | 用户写下消息后的第一个请求,包括引导消息和跟进消息 |
| `continuation` | 代理循环中的其他任何请求,如工具结果或扩展消息之后 |
| `retry` | 失败请求后的自动重试,包括上下文溢出压缩后的重试 |
| `direct` | 代理循环之外的请求,如压缩总结,或扩展调用 `ctx.modelRegistry.streamSimple()` |

`continuation` 返回 `previous`、`retry` 返回 `failed`,可保持提示词缓存和思考签名有效。轮次之间切换模型是允许的,但会丢失提示词缓存。重试也可以切换到其他模型,例如 `failed.message.errorMessage` 报告提供商过载或上下文溢出时。

`route()` 抛出异常,或返回虚拟模型、没有凭据的模型时,请求以错误响应结束。

## 保持路由状态

`route()` 可以在模型旁返回 `state`。Pi 把它存储在会话分支上,并在后续请求中作为 `request.state` 传回。用于对话记录不记录的决策,如分类器结果或路由阶段:

```typescript
pi.registerVirtualModel<{ phase: "plan" | "build" }>({
  provider: "router",
  id: "phased",
  name: "Phased",
  route(request, ctx) {
    const state = request.state ?? { phase: "plan" };
    const id = state.phase === "plan" ? "claude-opus-4-5" : "claude-haiku-4-5";
    return { model: ctx.modelRegistry.find("anthropic", id)!, thinkingLevel: "medium", state };
  },
});
```

- 状态必须可 JSON 序列化。返回 `undefined` 或 `request.state` 本身保持当前状态不变。
- 其他任何返回的对象,Pi 都会在请求发送前存为新状态,即使它与当前状态相等。只在状态变化时返回新对象。请求之后失败,已存的状态仍保留。
- 状态跟随会话树,因此分叉和 `/tree` 导航看到的是各自分支的状态。它在压缩后保留。
- `direct` 请求没有状态,Pi 忽略它们返回的状态。

对话记录已记录选择和每个分派的模型,`ctx.sessionManager.getBranch()` 将两者都暴露出来。

路由器可以通过 `ctx.modelRegistry` 调用其他模型,例如用 `ctx.modelRegistry.findOfType("classifier", provider, id)` 找到的分类器模型做 `ctx.modelRegistry.classify()`。这次调用会在轮次首个 token 前增加延迟。

完整路由器见 [`jev-router.ts`](../../examples/extensions/jev-router.ts)。它由 Jev 分类器选定一个强的 OpenAI Codex 模型做规划,让该模型完成第一次编辑,然后一次性切换到更便宜的模型,接受单次提示词缓存未命中。它把阶段保持为路由状态。