# Tanteador Pelota Paleta

Tanteador para transmisiones de pelota paleta con cámara fija. Tres pantallas:

| Página | Para qué | ¿Pide usuario? |
|---|---|---|
| `overlay.html` | Fuente de navegador en PRISM / OBS (1920×1080, fondo transparente). Tanteador arriba a la derecha y pantalla de intervalo / minuto. | No (solo lectura) |
| `tablet.html` | Llevar el partido desde una tablet: botones enormes, deshacer, −1, minutos, cambio de escena. | Sí |
| `control.html` | Panel completo: torneos, grupos, partidos, resultados, posiciones, apariencia, vista previa, copias de seguridad. | Sí |

## Qué hace

- **Formatos**: 2 sets a 12 con tie break a 7, partidos a 25 / 30 / 35 / 40, o cualquier formato personalizado (sets a ganar, set a N, tie break, diferencia mínima).
- **Torneos o partidos sueltos**: torneos con grupos, lista de partidos ordenable, carga rápida (un partido por línea), o un partido individual en dos clics.
- **El marcador se calcula solo**: se guarda la secuencia de tantos, y de ahí salen sets, tie break y ganador. *Deshacer* siempre funciona, incluso entre sets.
- **Pantalla de intervalo** (entre partidos o al pedir minuto): resultado en curso o final, próximos partidos, partidos jugados y posiciones por grupo. Cada sección se activa o desactiva desde el panel.
- **Minuto**: desde la tablet, con cuenta regresiva en pantalla; al terminar vuelve solo al tanteador.
- **Semitransparente**: la opacidad de todos los paneles se regula con un control deslizante, igual que el tamaño del tanteador.
- **Se actualiza sola**: cuando publicás cambios, el overlay abierto en PRISM se recarga solo en ≤1 minuto. Ya no hace falta poner `?v=fecha` en la URL.

## Seguridad (qué cambió respecto de la versión anterior)

- **No hay claves secretas en el código.** La versión anterior tenía la clave de Ably y la contraseña `7630` en el repositorio público: cualquiera podía cambiar el tanteador en vivo. **Revocá esa clave de Ably** (panel de Ably → API Keys) aunque ya no se use.
- **Usuarios reales**: el panel y la tablet piden email y contraseña (Firebase Authentication). Solo las cuentas listadas en `/admins` pueden modificar datos; lo hacen cumplir las reglas del servidor (`database.rules.json`), no el navegador.
- **El overlay solo puede leer.** Aunque alguien vea la URL, no puede cambiar nada.
- **Validación en el servidor**: las reglas rechazan datos con formato inválido (textos larguísimos, estados desconocidos, etc.).
- **Sin inyección de HTML**: los nombres de equipos y torneos se muestran siempre como texto. Los logos solo aceptan `https://` o imágenes del propio sitio. Cada página tiene Content-Security-Policy.

## Puesta en marcha (una sola vez, ~15 minutos)

### 1. Firebase (gratis, plan Spark)
1. Entrá a <https://console.firebase.google.com> → **Agregar proyecto**.
2. **Compilación → Realtime Database → Crear base de datos** → elegí ubicación → *modo bloqueado*.
3. Pestaña **Reglas**: pegá el contenido de `database.rules.json` → **Publicar**.
4. **Compilación → Authentication → Comenzar → Correo electrónico/contraseña → Habilitar**.
5. **Authentication → Usuarios → Agregar usuario** para cada operador (vos, quien lleva la tablet, etc.). Copiá el **UID** de cada uno.
6. Volvé a **Realtime Database → Datos**, agregá un nodo `admins` y adentro una clave por operador: `UID` = `true`.
7. **Authentication → Configuración → Dominios autorizados** → agregá el dominio de tu GitHub Pages (ej. `pelotabaskonecochea.github.io`).
8. **Configuración del proyecto (⚙) → Tus apps → Web (`</>`)** → registrá la app y copiá los valores en `js/config.js`. Estos valores no son secretos.

### 2. GitHub Pages
1. En el repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Hacé push a `main`. El workflow `.github/workflows/deploy.yml` publica el sitio y sella la versión.

### 3. PRISM / OBS
- Fuente de navegador → URL `https://<tu-usuario>.github.io/pelota-scorebug/overlay.html` → **1920 × 1080**.
- No hace falta ningún parámetro en la URL.

## Uso en un día de torneo
1. **Panel** → *+ Nuevo torneo* (nombre, categoría, grupos `A, B`, sede, logo).
2. *Carga rápida*: pegá los partidos, uno por línea: `18:30 | Baskonia vs Estudiantes | Fecha 1`.
3. En la **tablet**: elegí el partido → se pone al aire con el tanteador. Tocá la mitad de cada equipo para sumar un tanto.
4. Al terminar, la tablet ofrece *Finalizar y mostrar intervalo* y después *Empezar próximo*.
5. Desde la tablet o el panel podés cambiar entre **Tanteador / Intervalo / Ocultar** en cualquier momento.

## Probar sin configurar nada
Abrí `control.html?demo=1`. En modo demo los datos se guardan solo en ese navegador (las pestañas del mismo navegador se sincronizan). Sirve para practicar. No sirve para transmitir.

Para correrlo localmente: `npm start` y abrí <http://localhost:8080/control.html?demo=1>. Pruebas de la lógica de tanteo: `npm test`.

## Estructura
```
overlay.html  tablet.html  control.html  index.html
js/scoring.js   lógica de tanteo, sets, tie break, posiciones (sin dependencias)
js/store.js     Firebase / modo demo + auto-actualización
js/data.js      estado compartido y acciones (tanto, deshacer, minuto, escenas)
js/overlay.js   js/tablet.js   js/control.js   js/ui.js
css/            estilos
database.rules.json   reglas de seguridad de Firebase
.github/workflows/deploy.yml   publicación y versionado automático
```
