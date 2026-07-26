# Pinehaven's 100 Days Zombie Apocalypse (Horse Edition) — 服务端

针对整合包 **Pinehaven's 100 Days Zombie Apocalypse (Horse Edition)** 的专用服务端配置。

- Minecraft: **1.20.1**
- 加载器: **Forge 47.4.10**
- 模组数: 44（需另行下载，见下）

> 说明：本仓库运行/搭建于云端容器，**不是**可直接游玩的客户端。客户端请在你本地用
> CurseForge App / GDLauncher / Prism 安装同名整合包，再连接本服务端。

> 另：本仓库还放了一个与 Minecraft 无关的独立小应用 —— [`reading-tracker/`](reading-tracker/)，
> 朗读流畅度追踪（纯前端单页应用）。两者互不影响。

## 目录

```
server/
  install-mods.sh      # 自动下载 44 个模组到 mods/
  server.properties    # 服务器配置
  eula.txt             # 已接受 EULA
  user_jvm_args.txt    # 内存等 JVM 参数 (默认 -Xmx6G)
  run.sh / run.bat     # Forge 生成的启动脚本
  mods/                # 模组 jar 放这里（.gitignore 已排除）
```

## 安装模组（二选一）

```bash
cd server
# 方式 1：CurseForge API key（https://console.curseforge.com 申请）
CURSEFORGE_API_KEY=xxxx ./install-mods.sh --api

# 方式 2：已下好的整合包 zip（含 manifest.json）
./install-mods.sh --zip /path/to/modpack.zip
```

## 启动服务器

```bash
cd server
./run.sh nogui
```

首次启动会生成世界。连接地址即本机 IP，默认端口 25565。
