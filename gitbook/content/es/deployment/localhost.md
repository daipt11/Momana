# 🏠 Despliegue en localhost

Ejecuta Momana en tu máquina local para desarrollo y uso personal.

---

## 📦 Instalación

Compila Momana desde el repositorio.

```bash
git clone https://github.com/daipt11/Momana.git
cd Momana
npm install && npm run build
```

**Requisitos:**
- Node.js 20 o superior
- npm 9 o superior

---

## 🚀 Iniciar el servidor

Inicia Momana con un solo comando:

```bash
npm run start -- --port 20128
```

Abre el panel en `http://localhost:20128`.

**Configuración por defecto:**
- **Dashboard**: `http://localhost:20128`
- **API Endpoint**: `http://localhost:20128/v1`
- **Directorio de datos**: `~/.momana`

---

## 🔧 Configuración

### Directorio de datos personalizado

Establece un directorio de datos personalizado usando una variable de entorno:

```bash
DATA_DIR=/path/to/data npm run start -- --port 20128
```

### Puerto personalizado

El panel y la API comparten un puerto. Para usar otro puerto, ejecuta `npm run start -- --port 3000`.

---

## 🛑 Detener el servidor

Presiona `Ctrl+C` en la terminal donde Momana se está ejecutando.

```bash
# En la terminal ejecutando momana
^C  # Presiona Ctrl+C
```

El servidor se apagará correctamente y guardará todos los datos.

---

## 🔄 Reiniciar el servidor

Simplemente ejecuta el comando de inicio nuevamente:

```bash
npm run start -- --port 20128
```

Todas tus configuraciones, API keys y combos se preservan en el directorio de datos.

---

## 📊 Actualizar Momana

Actualiza a la última versión:

```bash
git pull --ff-only
npm install && npm run build && npm run start -- --port 20128
```

Verifica tu versión actual:

```bash
node -p 'require("./package.json").version'
```

---

## 🔍 Solución de problemas

### Puerto ya en uso

Si el puerto 20128 o 3000 ya está en uso:

```bash
# Encontrar proceso usando el puerto (macOS/Linux)
lsof -i :20128
lsof -i :3000

# Matar el proceso
kill -9 <PID>
```

### Problemas con el directorio de datos

Si el directorio de datos no es accesible:

```bash
# Verificar permisos
ls -la ~/.momana

# Corregir permisos
chmod 755 ~/.momana
```

---

## 📁 Estructura del directorio de datos

```
~/.momana/
├── db.json           # Main database (providers, combos, settings)
├── logs/             # Application logs
└── cache/            # Temporary cache files
```

**Respaldar tus datos:**

```bash
# Respaldo
cp -r ~/.momana ~/.momana.backup

# Restaurar
cp -r ~/.momana.backup ~/.momana
```

---

## 🔗 Próximos pasos

- [Conectar proveedores](/providers/subscription.md)
- [Crear combos](/features/combos.md)
- [Integrar con herramientas CLI](/integration/cursor.md)
