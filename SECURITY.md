# 安全与维护 / Security

- 每个安装只服务一个人。使用新 Bot 和专属 Worker，禁止分享安装密码、配对链接、Bot Token 或完整 MCP 地址。请勿在公开 Issue 粘贴这些内容、私人消息、身份证明或原始日志。
- BOT_TOKEN 和 SETUP_PASSWORD 存在你自己的 Cloudflare Secrets。向导临时在当前页面内存中使用管理密码，锁定或刷新后清除。使用至少 16 位高熵随机密码，不要重复使用其他账号密码。仅在自己的 HTTPS 域名操作，使用复制按钮后请留意剪贴板历史。
- MCP 使用随机 256 位 URL 密钥。ChatGPT 选择「无需身份验证」表示无需额外 OAuth。获得完整 URL 的人能向本人发消息、操作事件订阅。不要分享插件，不要开启会记录 URL 路径的请求日志。Cloudflare 和 ChatGPT 作为处理服务可访问连接信息。高风险工作区应使用独立 OAuth 方案。
- Telegram 请求验证 webhook secret、私聊类型、发送者及会话 ID。配对链接只在 10 分钟内有效，必须由登录后的向导确认。订阅建立前不注册 webhook。配对时读取新机器人最早 100 条待处理更新，未配对者不能调用 Dot。若他人获得配对链接，请勿点击检查绑定，等待链接过期。
- 聊天内容经过 Telegram、Cloudflare 和 ChatGPT，并非端到端加密的秘密聊天。Durable Object 保存绑定信息、密钥、订阅、去重 ID 和测试时间，不保存聊天正文。去重记录通常保留 48–72 小时。平台本身可能保留历史。引用仅取同一私聊中的文本，最多 1024 个字符。不要授权 Dot 自动执行敏感操作。
- 事件临时失败最多在请求内尝试三次，之后由 Telegram 重投。稳定 ID 和去重窗口降低重复概率，不能保证恰好一次。订阅每次授予 7 天，由 ChatGPT 发起刷新。任务停用或过期时，待投递消息可能被重试或过期丢失。
- 忘记管理密码可直接在 Worker 设置中替换 SETUP_PASSWORD。若完整 MCP URL 泄露，立刻关闭 Worker 公开路由，停用 Dot 任务并移除插件，然后使用新 Worker、新机器人和新密钥重新配对。若 Bot Token 泄露，请在官方 BotFather 撤销令牌。不要只改管理密码。
- 停用时先暂停 Dot 任务，断开插件，在 BotFather 撤销该专用机器人的令牌，再关闭专用 Worker。删除资源前检查其他项目和备份。不要对仍使用中的机器人或其他部署操作。

Report vulnerabilities privately via GitHub private vulnerability reporting if enabled. Never include live credentials or private messages in public issues.
