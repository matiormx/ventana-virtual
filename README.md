# Ventana Virtual

Una "ventana" para un sótano en Android TV: paisaje 3D procedural sincronizado con el sol real y el clima.

## Diseño

```
Android TV (WebView + menú D-pad)
        │ HTTPS / WebSocket
Cloudflare Worker ──► R2 (escena y audio)
        │
WindowCoordinatorDO (uno por ventana) ──► Open-Meteo
        │
       D1 (windows, biomes, overrides, audit_events)
```

- `shared/`: tipos y cálculo solar usados por el Worker y por la escena.
- El Durable Object guarda el último estado y clima. Si Open-Meteo falla usa el último dato (hasta 3 h) y después "despejado". Con TVs conectadas notifica cada minuto; el cron cada 10 min refresca las ventanas activas.
- La escena calcula el sol en la propia TV, así que sigue avanzando sin red. El Service Worker cachea página, código y audio tras la primera carga.
- El audio son grabaciones reales CC0 (`web-scene/assets/sounds/`, créditos en `CREDITS.md`).
- El paisaje es costero y se dibuja en tres pasadas: laderas, mar y cielo (`web-scene/src/shaders/`), vegetación instanciada (`vegetation.ts`) y meteorología por delante. El relieve está en `terrain.ts`, los colores por hora en `palette.ts` y el clima y la hora en `controller.ts`.
- Calidad Baja/Media/Alta: resolución de render, muestras del terreno, sombras, octavas de nubes, capas de partículas, número de plantas (450 / 1000 / 2000) y gotas en el cristal.
- Biomas: `dunes` (bahía, por defecto; conserva el identificador antiguo) y `coast` (acantilados). Si vienes de la primera versión, `npm run db:remote` aplica la migración `0002`.
- El arco solar está comprimido para que amanecer y atardecer se vean; la posición de la luna es decorativa.

## Probar en local

```bash
cd web-scene && npm ci && npm run build
cd ../worker && npm ci
cp .dev.vars.example .dev.vars
npm run db:local && npm run assets:local && npm run dev
# http://localhost:8787/?debug=1   (también ?weather=rain&hour=19&biome=coast&quality=low&frame=metal)
```

## Probar la escena en el navegador

```bash
cd web-scene && npm ci && npm run build
```

Abre `web-scene/preview.html` con doble clic. La barra de pruebas (hora, clima, velocidad y marco) se oculta con **H**.
En el despliegue se muestra con **H** o añadiendo `?panel=1`.

## Desplegar en Cloudflare

Cada push a `main` despliega con Workers Builds (raíz `/`, build `npm run build`, deploy `npm run deploy`).
El Worker responde en https://tv.ngradio.es. D1, R2 y el dominio están declarados en `worker/wrangler.jsonc`.

Si cambia el esquema, la migración se aplica aparte (el token de compilación no tiene permiso de D1):

```bash
cd worker && npm ci && npx wrangler login && npm run db:remote
```

Para poder forzar clima u hora hace falta el secreto: `cd worker && npx wrangler secret put ADMIN_TOKEN`.

Para montarlo en otra cuenta: crea la D1 `ventana-virtual-db` y el bucket R2 `ventana-virtual-assets`, y cambia `database_id` y `routes`.

### Poner tu ubicación

La ventana `sotano` se crea en Madrid. Cámbiala (`bearing` es hacia dónde "mira": 180 = sur):

```bash
curl -X PUT https://tv.ngradio.es/api/v1/window/sotano/config \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{"latitude":40.4168,"longitude":-3.7038,"timezone":"Europe/Madrid","bearing":180}'
```

## API

| Ruta (`/api/v1/window/:id`) | Auth | Descripción |
|---|---|---|
| `GET /state` | no | Estado actual. Publica la posición con 1 decimal |
| `GET /stream` | no | WebSocket con `{type:"state",state}` |
| `POST /override` | Bearer | `{"mode":"manual","weather":"storm","hour":21,"ttlMinutes":30}` o `{"mode":"auto"}`. También `sunElevation`, `biomeId`, `volume` |
| `PUT /config` | Bearer | Crear o editar una ventana |

La lectura es pública: quien conozca la URL y el `id` ve el estado.

## GitHub y APK

1. `scripts/init-repo.sh` (o `scripts\init-repo.ps1`) crea un repo privado y hace push.
2. En **Actions → Build APK** descarga el artefacto `ventana-virtual-debug`.
3. Instala: `adb connect IP_DE_LA_TV && adb install -r app-debug.apk`.

Cada ejecución de Actions firma el debug con una clave nueva: para actualizar tendrás que desinstalar antes. Con un release firmado no pasa:

```bash
keytool -genkeypair -v -keystore release.jks -alias ventana -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 release.jks | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEYSTORE_PASSWORD
gh secret set ANDROID_KEY_ALIAS        # ventana
gh secret set ANDROID_KEY_PASSWORD
```

Guarda `release.jks` fuera del repositorio.

El despliegue desde Actions (**Deploy Worker**, manual) necesita `CLOUDFLARE_API_TOKEN` (permisos de Workers, D1 y R2) y `CLOUDFLARE_ACCOUNT_ID`.

### Gradle Wrapper

Incluido completo, con `gradle-wrapper.jar`. Para regenerarlo: `cd android-tv && gradle wrapper --gradle-version 8.14.9`.

## En la TV

- En el menú, la imagen queda fija y nada cambia hasta **Aplicar** (u OK); **Atrás** cancela.
- **OK** abre el menú sobre la escena: paisaje, ubicación, tiempo, hora, sonidos, marco y calidad. Flechas para moverte, **Atrás** para cerrar. En un navegador, haz clic.
- **Mantén OK** (o pulsa Menú) para los ajustes de la app (servidor y ventana). **Atrás dos veces** para salir.
- Descarga del APK: https://tv.ngradio.es/apk
- La primera vez pide la URL del Worker (solo `https://`).
- "Guardar y ver" aplica la prueba solo en esa TV; "Forzar en todas" la envía al servidor (necesita token).
- Si la TV va justa, usa calidad **Baja**. Los datos de diagnóstico están ocultos salvo que los actives en los ajustes (o con `?debug=1`).

## Licencias

Datos meteorológicos de [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, API gratuita solo para uso no comercial).

## Árbol de archivos

```
.gitattributes
.github/workflows/build-apk.yml
.github/workflows/deploy-worker.yml
.gitignore
README.md
android-tv/app/build.gradle.kts
android-tv/app/src/main/AndroidManifest.xml
android-tv/app/src/main/java/com/ventanavirtual/tv/MainActivity.kt
android-tv/app/src/main/java/com/ventanavirtual/tv/Prefs.kt
android-tv/app/src/main/java/com/ventanavirtual/tv/SettingsActivity.kt
android-tv/app/src/main/res/drawable-xhdpi/banner.png
android-tv/app/src/main/res/layout/activity_main.xml
android-tv/app/src/main/res/layout/activity_settings.xml
android-tv/app/src/main/res/mipmap-hdpi/ic_launcher.png
android-tv/app/src/main/res/mipmap-mdpi/ic_launcher.png
android-tv/app/src/main/res/mipmap-xhdpi/ic_launcher.png
android-tv/app/src/main/res/mipmap-xxhdpi/ic_launcher.png
android-tv/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png
android-tv/app/src/main/res/values/strings.xml
android-tv/app/src/main/res/values/styles.xml
android-tv/build.gradle.kts
android-tv/gradle.properties
android-tv/gradle/wrapper/gradle-wrapper.jar
android-tv/gradle/wrapper/gradle-wrapper.properties
android-tv/gradlew
android-tv/gradlew.bat
android-tv/settings.gradle.kts
scripts/init-repo.ps1
scripts/init-repo.sh
shared/solar.ts
shared/types.ts
web-scene/build.mjs
web-scene/package-lock.json
web-scene/package.json
web-scene/assets/sounds/
web-scene/src/audio.ts
web-scene/src/biomes.ts
web-scene/src/config.ts
web-scene/src/controller.ts
web-scene/src/index.html
web-scene/src/main.ts
web-scene/src/net.ts
web-scene/src/palette.ts
web-scene/src/shaders/common.ts
web-scene/src/shaders/land.ts
web-scene/src/shaders/sky.ts
web-scene/src/shaders/water.ts
web-scene/src/shaders/weather.ts
web-scene/src/sw.js
web-scene/src/terrain.ts
web-scene/src/vegetation.ts
web-scene/tsconfig.json
worker/.dev.vars.example
worker/.test-dist/core.test.mjs
worker/migrations/0001_initial.sql
worker/migrations/0002_dunes.sql
worker/package-lock.json
worker/package.json
worker/schema.sql
worker/scripts/test.mjs
worker/scripts/upload-r2.mjs
worker/src/assets.ts
worker/src/coordinator.ts
worker/src/env.ts
worker/src/http.ts
worker/src/index.ts
worker/src/state.ts
worker/src/validate.ts
worker/src/weather.ts
worker/test/core.test.ts
worker/tsconfig.json
worker/wrangler.jsonc
```
