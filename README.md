# 重启日志 · Android 减脂运动与 AI 营养 App

专为手机打造的轻量原生安卓减脂 App（无广告、无后台驻留、安装包不到 1 MB）：
* **进阶 5 练 2 休护腰力量＋小空间无跳跃有氧**：每个动作均配 B 站真人教练直达链接；
* **原生中文语音带练 + 防息屏**：全屏分步指导，自动播报组数、负重与 3-2-1 休息倒计时，切后台不丢时；
* **男性盆底肌（凯格尔）语音节拍跟练**：闭眼听口令完成慢速 8 次＋快速 5 次；
* **纯空气炸锅平价食谱 + Google Gemini AI 自动算热量**：填实际食物或拍餐食照，一键估算热量与蛋白质；
* **Google Drive 实时双向云同步**：通过原生系统浏览器 PKCE 授权，一次登录永久静默刷新，手机与电脑按日智能合并。

---

## 手机直接下载安装

直接用手机打开本仓库根目录的 [`releases/RestartFitness-v1.0.apk`](./releases/RestartFitness-v1.0.apk)（点击 **View raw / Download** 下载安装即可）。

---

## App 内 3 分钟配置指南

### 1. 配置 Google Gemini API（AI 算热量 & 教练周复盘）
1. 打开 [Google AI Studio](https://aistudio.google.com/apikey) 创建免费 API Key（`AIzaSy...`）。
2. 打开手机「重启日志」→ 底部 **「设置」** → 粘贴到 **Gemini API Key** → 点 **测试连通性**。

### 2. 配置 Google Drive 云盘同步（选“桌面应用”免 SHA-1）
1. 打开 [Google Cloud Console](https://console.cloud.google.com/) 新建项目，在「API 和服务 → 库」中启用 **Google Drive API**。
2. 在 **OAuth 同意屏幕** 选择「外部（External）」，并在 **测试用户（Test users）** 中添加你自己的 Google 邮箱（无需提交审核，自己永久可用）。
3. 在「凭据 → 创建凭据 → OAuth 客户端 ID」中，应用类型选择 **桌面应用（Desktop app）**（自动支持原生 `127.0.0.1` 回环回调，无需配置 SHA-1 或回调域名）。
4. 复制得到的 **Client ID** 和 **Client Secret**，填入 App「设置」页 → 点 **「连接 / 授权 Google 云盘」** → 在系统浏览器完成一次登录，之后自动永久静默同步到云盘 `restart-fitness-sync.json`。

---

## 本地编译方式

```bash
gradle assembleRelease --no-daemon
# 输出路径：app/build/outputs/apk/release/app-release.apk
```
