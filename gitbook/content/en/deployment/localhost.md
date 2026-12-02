# 🏠 Localhost Deployment

Run Momana on your local machine for development and personal use.

---

## 📦 Installation

Build Momana from a checkout.

```bash
git clone https://github.com/daipt11/Momana.git
cd Momana
npm install && npm run build
```

**Requirements:**
- Node.js 20 or higher
- npm 9 or higher

---

## 🚀 Starting the Server

Start Momana with a single command:

```bash
npm run start -- --port 20128
```

Open the dashboard at `http://localhost:20128`.

**Default Configuration:**
- **Dashboard**: `http://localhost:20128`
- **API Endpoint**: `http://localhost:20128/v1`
- **Data Directory**: `~/.momana`

---

## 🔧 Configuration

### Custom Data Directory

Set a custom data directory using environment variable:

```bash
DATA_DIR=/path/to/data npm run start -- --port 20128
```

### Custom Port

The dashboard and API share one port. To use a different port, run `npm run start -- --port 3000`.

---

## 🛑 Stopping the Server

Press `Ctrl+C` in the terminal where Momana is running.

```bash
# In the terminal running momana
^C  # Press Ctrl+C
```

The server will gracefully shut down and save all data.

---

## 🔄 Restarting the Server

Simply run the start command again:

```bash
npm run start -- --port 20128
```

All your configurations, API keys, and combos are preserved in the data directory.

---

## 📊 Updating Momana

Update to the latest version:

```bash
git pull --ff-only
npm install && npm run build && npm run start -- --port 20128
```

Check your current version:

```bash
node -p 'require("./package.json").version'
```

---

## 🔍 Troubleshooting

### Port Already in Use

If port 20128 or 3000 is already in use:

```bash
# Find process using the port (macOS/Linux)
lsof -i :20128
lsof -i :3000

# Kill the process
kill -9 <PID>
```

### Data Directory Issues

If the data directory is not accessible:

```bash
# Check permissions
ls -la ~/.momana

# Fix permissions
chmod 755 ~/.momana
```

---

## 📁 Data Directory Structure

```
~/.momana/
├── db.json           # Main database (providers, combos, settings)
├── logs/             # Application logs
└── cache/            # Temporary cache files
```

**Backup Your Data:**

```bash
# Backup
cp -r ~/.momana ~/.momana.backup

# Restore
cp -r ~/.momana.backup ~/.momana
```

---

## 🔗 Next Steps

- [Connect Providers](/providers/subscription.md)
- [Create Combos](/features/combos.md)
- [Integrate with CLI Tools](/integration/cursor.md)
