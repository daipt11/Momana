# 🏠 Triển khai Localhost

Chạy Momana trên máy cá nhân để phát triển và dùng cá nhân.

---

## 📦 Cài đặt

Build Momana từ repo đã clone.

```bash
git clone https://github.com/daipt11/Momana.git
cd Momana
npm install && npm run build
```

**Yêu cầu:**
- Node.js 20 trở lên
- npm 9 trở lên

---

## 🚀 Khởi động Server

Khởi động Momana với một lệnh duy nhất:

```bash
npm run start -- --port 20128
```

Mở bảng điều khiển tại `http://localhost:20128`.

**Cấu hình mặc định:**
- **Dashboard**: `http://localhost:20128`
- **API Endpoint**: `http://localhost:20128/v1`
- **Data Directory**: `~/.momana`

---

## 🔧 Cấu hình

### Custom Data Directory

Đặt thư mục data tùy chỉnh qua biến môi trường:

```bash
DATA_DIR=/path/to/data npm run start -- --port 20128
```

### Custom Port

Bảng điều khiển và API dùng chung cổng. Để đổi cổng, chạy `npm run start -- --port 3000`.

---

## 🛑 Dừng Server

Nhấn `Ctrl+C` trong terminal đang chạy Momana.

```bash
# In the terminal running momana
^C  # Press Ctrl+C
```

Server sẽ shutdown an toàn và lưu mọi dữ liệu.

---

## 🔄 Khởi động lại Server

Chỉ cần chạy lệnh start lại:

```bash
npm run start -- --port 20128
```

Mọi cấu hình, API keys và combos được giữ lại trong thư mục data.

---

## 📊 Cập nhật Momana

Cập nhật phiên bản mới nhất:

```bash
git pull --ff-only
npm install && npm run build && npm run start -- --port 20128
```

Kiểm tra version hiện tại:

```bash
node -p 'require("./package.json").version'
```

---

## 🔍 Troubleshooting

### Port đã được dùng

Nếu port 20128 hoặc 3000 đã được dùng:

```bash
# Find process using the port (macOS/Linux)
lsof -i :20128
lsof -i :3000

# Kill the process
kill -9 <PID>
```

### Vấn đề Data Directory

Nếu thư mục data không truy cập được:

```bash
# Check permissions
ls -la ~/.momana

# Fix permissions
chmod 755 ~/.momana
```

---

## 📁 Cấu trúc Data Directory

```
~/.momana/
├── db.json           # Main database (providers, combos, settings)
├── logs/             # Application logs
└── cache/            # Temporary cache files
```

**Backup Data:**

```bash
# Backup
cp -r ~/.momana ~/.momana.backup

# Restore
cp -r ~/.momana.backup ~/.momana
```

---

## 🔗 Bước tiếp theo

- [Kết nối Providers](/providers/subscription.md)
- [Tạo Combos](/features/combos.md)
- [Tích hợp với CLI Tools](/integration/cursor.md)
