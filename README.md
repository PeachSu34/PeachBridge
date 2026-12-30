# PeachBridge

在 Telegram 私聊里和你已有的 ChatGPT Dot 聊天。支持中文、表情、引用消息和 Dot 主动推送。部署在你自己的 Cloudflare 账号下，电脑可以关机。无需购买模型 API，也不用安装 Beeper。

[English guide](README.en.md) · [安全说明](SECURITY.md) · [上游项目](THIRD_PARTY.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/PeachSu34/PeachBridge)

**先检查账号**　需要 Telegram、GitHub、Cloudflare，以及能使用原版 Dot、自定义 MCP 插件和事件触发任务的 ChatGPT 账号。在 [ChatGPT 插件](https://chatgpt.com/plugins) 中检查「添加 → 添加自定义 MCP 服务器」。功能受套餐和工作区限制。个人小流量可从 Cloudflare 免费计划起步，仍受各平台限额约束。

## 新手安装

### 1 · 新建一个专用机器人

在 Telegram 打开官方认证的 [@BotFather](https://t.me/BotFather)，发送 `/newbot`。依次输入显示名称、以 `bot` 结尾的唯一英文用户名。复制 BotFather 返回的整串 Token。

**不要使用已在其他服务中工作的机器人。** 向导会拒绝接管已有 webhook，但无法可靠发现所有使用长轮询的程序。

### 2 · 点上面的部署按钮

登录 Cloudflare，按提示连接 GitHub，选择新仓库和新 Worker 名称。首次使用时可能需要选择一个空闲的 workers.dev 子域名。默认配置会创建一个 SQLite Durable Object，不用自己建数据库。

| 填写项 | 要填什么 |
| --- | --- |
| `BOT_TOKEN` | 刚才复制的完整 Token |
| `SETUP_PASSWORD` | 新建一个独立的随机管理密码，至少 16 位，保存好 |

仅在你自己 Cloudflare 的 **Secrets / 机密** 中填写。没有提示时，部署后打开 Workers & Pages → 你的 Worker → 设置 → 变量和机密，按上述名称新增两项 Secret，保存并重新部署。不要写进 GitHub。

### 3 · 进入你的安装向导

打开部署成功页的 **Visit / 访问**，地址应为你自己的 Worker 根地址。看到「进入安装向导」后按提示操作。

1. 输入管理密码。确认机器人用户名正确，再点击「打开 Telegram 配对」，在 Telegram 点「开始」，回到向导检查绑定。无需查询用户 ID。
2. 复制私有地址到 ChatGPT → 插件 → 添加 → 添加自定义 MCP 服务器。名称填 **PeachBridge**，身份验证选择「无需身份验证」，创建后点「连接」。**完整地址本身就是密钥，只能填进自己的插件。**
3. 在向导里复制另一段「给 Dot 的指令」，发送到原来的 Dot。订阅成功后，点击「启用 Telegram 消息转发」。
4. 从 Telegram 发出向导生成的 `ping` 测试消息。收到相同编号的回复、向导显示「已连通」即完成。之后可关闭安装页。

页面会短时检查安装进度。日常聊天使用 webhook 和 [MCP Events](https://developers.openai.com/plugins/build/mcp-events)，无需后台轮询。原有记忆能否被某次任务访问取决于 ChatGPT 自身设置。

## 遇到问题

| 现象 | 可以怎么做 |
| --- | --- |
| 打不开新域名，或 ChatGPT 暂时无法连接 | 等待 DNS 和 HTTPS 证书就绪。确认复制的是完整私有地址，没带空格。 |
| 点过开始却无法配对 | 从向导重新打开带配对参数的链接。链接有效期 10 分钟。仅支持新机器人，积压超过 100 条更新请换新机器人。 |
| 一直等不到订阅 | 确认插件已连接、Dot 有事件任务权限，并检查任务列表。不要重复建任务。 |
| 收到测试消息却没有回信 | 确认允许 Dot 调用 send_to_owner，再检查订阅和 Telegram 连接。向导可修复本部署的 webhook。 |
| 中途关了向导 | 重开 Worker 根地址，输入同一个管理密码。已绑定账号不会被替换。 |

## 当前范围

这是首个公开测试版。原型已在个人环境验证文本双向收发与主动推送。此版本的安装流程经过模拟测试，独立新账号一键部署、长期续订仍需要真实验证。只支持单人私聊文本与同一私聊的短引用。群聊、图片、文件、语音、转发和编辑消息暂不支持。请勿依赖它处理紧急事务。

## 开发

需要 Node.js 22.18+，推荐 24 或更新的 LTS。克隆后运行：

```sh
npm ci
npm test
npm run check
```

测试使用模拟 Telegram 和 MCP 接收端。打包检查不会部署。预览界面可运行 `npm run dev`；请勿将生产令牌用于本地预览。运行结构与安全边界见 [SECURITY.md](SECURITY.md)。

PeachBridge 原创部分以 [MIT](LICENSE) 发布。感谢 [Epops](https://github.com/morozhenko-apps/Epops) 和 [Dotagram](https://github.com/evansumarosenberg/Dotagram)，复用文件按[各自许可证](THIRD_PARTY.md)分发。本项目与 OpenAI、Telegram、Cloudflare 无官方隶属关系。
