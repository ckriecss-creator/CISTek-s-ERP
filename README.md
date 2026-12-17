# CISTek ERP Corporativo (PC & Android APK / Windows EXE)

Sistema ERP multi-empresa completo con sincronización en tiempo real vía WebSockets, diseñado con **vista clásica de escritorio para PC** y **navegación táctil responsiva para Android** (PWA + APK + EXE).

## Usuario Maestro y Permisos Granulares

- **Creador Admin General**: `Ckriecs` (`ckriecss@gmail.com`) — con acceso directo mediante **Iniciar sesión con Google** o contraseña maestra.
- **Permisos por Empleado dentro de cada Empresa**:
  - **Solo Ventas**: Ventas POS, clientes, caja, cotizaciones y consultas.
  - **Ingresar Inventario / Compras**: Catálogo, proveedores y registro de compras/entradas de almacén.
  - **Admin General**: Acceso completo a contabilidad, configuración de personal, licencias y auditoría.
- Cada usuario o empresa con un Gmail asignado puede iniciar sesión automáticamente con su cuenta de Google.

## Notificaciones en Pantalla Bloqueada y Vibración (Android)

- Toca el ícono de **campana** en la barra superior móvil (o **Alertas Pantalla Bloqueada** en el menú) para autorizar notificaciones del sistema, vibración háptica diferenciada por prioridad y modo de pantalla activa.
- Las alertas operativas y mensajes entrantes activan vibración, tono de alerta y notificación visible incluso con el teléfono bloqueado.

## Generar `.exe` (PC Windows) y `.apk` (Android) en GitHub

Al subir este repositorio a GitHub, la carpeta `.github/workflows/` incluye dos compiladores automáticos:

1. **Windows `.exe` (`Build Windows EXE (Desktop)`)**:
   - En GitHub ve a la pestaña **Actions** → **Build Windows EXE (Desktop)** → **Run workflow** (o se ejecuta automáticamente en cada push a `main`).
   - Al terminar, descarga el artefacto **CISTek-ERP-Windows-EXE** (incluye instalador NSIS y versión portátil `.exe`).
2. **Android `.apk` (`Build Android APK`)**:
   - En GitHub ve a **Actions** → **Build Android APK** → **Run workflow**.
   - Si deseas apuntar el APK a un servidor en producción, ingresa su URL en `server_url` al lanzar el workflow.
   - Al terminar, descarga **CISTek-ERP-Android-APK** (`app-debug.apk`), ya configurado con permisos de vibración, notificaciones en pantalla bloqueada, cámara y audio.

## Configuración Local

```bash
npm install
npm run dev
```

Configura `.env` (basado en `.env.example`):
```env
MASTER_ADMIN_EMAIL="ckriecss@gmail.com"
MASTER_ADMIN_PASSWORD="tu_password_seguro"
SESSION_SECRET="clave_aleatoria_larga"
```
