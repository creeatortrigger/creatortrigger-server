# CreatorTrigger — servidor (fase 1)

Detecta cuándo un creador **empieza un directo en Twitch** o **sube un vídeo a YouTube**
y publica automáticamente una **historia de Instagram** avisando a sus seguidores.

## Cómo funciona

```
Twitch EventSub  ─┐
                  ├─►  /webhooks/*  ─►  genera historia (1080x1920)  ─►  Instagram Graph API
YouTube WebSub   ─┘        │                     │                           (media + media_publish)
                           │                     └─ la aloja en /story/:id.jpg (Instagram la descarga)
                           └─ dedupe (no publica dos veces el mismo evento)
```

## Requisitos

- Node 20+
- Una cuenta de Instagram **Business** (aquí `@creatortriggerapp`, id `17841466054451614`)
- Un **token de usuario del sistema** de Meta con `instagram_content_publish` (no caduca)
- El servidor debe ser accesible por **https público** (Instagram descarga la imagen de ahí)

## Configuración

```bash
cp .env.example .env     # y rellena los valores
npm install
npm start
```

Variables en `.env` (ver `.env.example`):

| Variable | Qué es |
|---|---|
| `PUBLIC_BASE_URL` | URL pública https del servidor (sin barra final) |
| `IG_USER_ID` | Id de la cuenta de Instagram Business |
| `IG_ACCESS_TOKEN` | Token de usuario del sistema (no lo compartas) |
| `TRIGGER_SECRET` | Secreto para el endpoint de prueba |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | App de Twitch (dev.twitch.tv) |
| `TWITCH_EVENTSUB_SECRET` | Secreto para firmar los webhooks de Twitch (10-100 car.) |
| `YOUTUBE_VERIFY_TOKEN` | Token para verificar la suscripción WebSub |

## Endpoints

- `GET /` — health
- `GET /healthz` — comprueba también el token de Instagram
- `POST /webhooks/twitch` — EventSub (verifica firma HMAC)
- `GET|POST /webhooks/youtube` — WebSub (handshake + notificaciones)
- `GET /story/:id.jpg` — sirve la historia generada
- `POST /trigger/test` — prueba manual (cabecera `X-Trigger-Secret`)

### Probar sin esperar un directo real

```bash
curl -X POST https://TU-DOMINIO/trigger/test \
  -H "X-Trigger-Secret: $TRIGGER_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"creator":"Ibai","platform":"twitch","kind":"live"}'
```

Si todo está bien, publica una historia en `@creatortriggerapp` y devuelve el `mediaId`.

## Suscribir creadores

```bash
node scripts/subscribe-twitch.js ibai            # Twitch, por nombre de usuario
node scripts/subscribe-youtube.js UCxxxxxxxx     # YouTube, por id de canal (UC...)
```

Las suscripciones de YouTube caducan (~5 días): hay que renovarlas periódicamente.

## Despliegue

- **Docker**: `docker build -t creatortrigger . && docker run -p 8787:8787 --env-file .env creatortrigger`
- **Render**: usa `render.yaml` (Blueprint) y define los secretos en el panel.
- Cualquier host con Node 20 y salida/entrada https sirve.

## Pruebas

```bash
npm test     # comprobaciones offline (no llama a Instagram)
npm run preview   # genera historias de ejemplo en ./out
```

## Limitaciones conocidas

- Las historias publicadas por API **no pueden llevar enlace/sticker** (limitación de Meta).
- YouTube WebSub avisa de vídeos nuevos; distinguir "directo" requiere la Data API (fase 2).
- Acceso estándar: solo publica en cuentas con rol en la app (p. ej. la propia). Para
  cuentas de terceros hace falta **App Review** + verificación del negocio.
