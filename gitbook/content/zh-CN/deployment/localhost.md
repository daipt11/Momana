# 🏠 本地部署

在本机运行 Momana,用于开发和个人使用。

---

## 📦 安装

从仓库源码构建 Momana。

```bash
git clone https://github.com/daipt11/Momana.git
cd Momana
npm install && npm run build
```

**要求:**
- Node.js 20 或更高
- npm 9 或更高

---

## 🚀 启动服务器

一条命令启动 Momana:

```bash
npm run start -- --port 20128
```

在 `http://localhost:20128` 打开仪表板。

**默认配置:**
- **仪表盘**: `http://localhost:20128`
- **API Endpoint**: `http://localhost:20128/v1`
- **数据目录**: `~/.momana`

---

## 🔧 配置

### 自定义数据目录

通过环境变量设置自定义数据目录:

```bash
DATA_DIR=/path/to/data npm run start -- --port 20128
```

### 自定义端口

仪表板和 API 共用同一个端口。要更改端口，请运行 `npm run start -- --port 3000`。

---

## 🛑 停止服务器

在运行 Momana 的终端中按 `Ctrl+C`。

```bash
# 在运行 momana 的终端中
^C  # 按 Ctrl+C
```

服务器会优雅关闭并保存所有数据。

---

## 🔄 重启服务器

再次运行启动命令即可:

```bash
npm run start -- --port 20128
```

所有配置、API keys 和组合都保存在数据目录中。

---

## 📊 更新 Momana

更新到最新版本:

```bash
git pull --ff-only
npm install && npm run build && npm run start -- --port 20128
```

查看当前版本:

```bash
node -p 'require("./package.json").version'
```

---

## 🔍 故障排除

### 端口已被占用

如果端口 20128 或 3000 已被占用:

```bash
# 找到使用该端口的进程(macOS/Linux)
lsof -i :20128
lsof -i :3000

# 杀掉进程
kill -9 <PID>
```

### 数据目录问题

数据目录无法访问:

```bash
# 检查权限
ls -la ~/.momana

# 修复权限
chmod 755 ~/.momana
```

---

## 📁 数据目录结构

```
~/.momana/
├── db.json           # 主数据库(提供商、组合、设置)
├── logs/             # 应用日志
└── cache/            # 临时缓存文件
```

**备份数据:**

```bash
# 备份
cp -r ~/.momana ~/.momana.backup

# 恢复
cp -r ~/.momana.backup ~/.momana
```

---

## 🔗 下一步

- [连接提供商](/providers/subscription.md)
- [创建组合](/features/combos.md)
- [集成 CLI 工具](/integration/cursor.md)
