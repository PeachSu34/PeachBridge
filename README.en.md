# PeachBridge

Chat with your existing ChatGPT Dot from a private Telegram bot. One owner per deployment. No separate model API or always-on computer. [中文说明](README.md)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/PeachSu34/PeachBridge)

1. Check that your ChatGPT account offers Dots, custom MCP plugins and event-triggered tasks. You also need GitHub, Cloudflare and Telegram.
2. Use [BotFather](https://t.me/BotFather) and `/newbot` to create a **fresh dedicated bot**. Never reuse a working bot.
3. Click Deploy to Cloudflare. Use a new Worker name. Set two secrets, `BOT_TOKEN` from BotFather and a new random `SETUP_PASSWORD` of at least 16 characters. If the template skips them, add both as Secrets in Worker settings and redeploy.
4. Visit your Worker root. The wizard is in Chinese. Enter the setup password, click 打开 Telegram 配对, then Start in Telegram. Return to the wizard and click 我已点开始，检查绑定.
5. Click 复制私有服务器地址. In [ChatGPT plugins](https://chatgpt.com/plugins) add a custom MCP server named PeachBridge, paste that URL, select No authentication, create and connect. The full URL grants access. Never share it or send it to a chat.
6. Click 复制给 Dot 的指令 and send the copied instructions to your original Dot. After subscription, click 启用 Telegram 消息转发. Send the generated ping to the bot and check for a matching reply. 已连通 means the bridge saw a matching outbound message accepted by Telegram.

Text, private reply context and proactive notifications only. The original prototype was tested live. Fresh-account setup in this release was simulated. Account features and usage limits apply. See [security](SECURITY.md) and [upstream licenses](THIRD_PARTY.md).
