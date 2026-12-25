# WhatsApp HTTP Bridge

A lightweight, standalone Node.js WhatsApp-to-HTTP bridge powered by [`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys). Connect any WhatsApp account via a web QR code page and send messages programmatically from backends, workers, or automation scripts via a secret-protected REST API.

> **Safety note:** Always link a **secondary WhatsApp number** (not your primary personal number) to minimize account-ban risk from automated messaging.

## Features

- **QR Code Web UI** (`GET /qr?token=<BRIDGE_SECRET>`) for quick device linking
- **Secret-protected REST API** (`POST /send`) using constant-time token comparison
- **Health check endpoint** (`GET /health`) for uptime monitors and cloud platforms
- **Automatic reconnection** with persistent multi-file auth state
- **Cloud-ready** with `render.yaml` and Railway/Docker-friendly environment variables

## Quick Start

```bash
git clone https://github.com/samerooc/whatsapp-http-bridge.git
cd whatsapp-http-bridge
npm install
cp .env.example .env
# Edit .env and set BRIDGE_SECRET
npm start
```

Open `http://localhost:8080/qr?token=YOUR_BRIDGE_SECRET` in your browser and scan the QR code with **WhatsApp → Linked Devices → Link a Device**.

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | HTTP server port |
| `AUTH_DIR` | `./auth_info` | Directory for persistent WhatsApp session credentials |
| `BRIDGE_SECRET` | *(required)* | Secret token required for `/qr` and `/send` |
| `BRIDGE_NAME` | `WhatsApp Bridge` | Device/browser label shown in WhatsApp Linked Devices |
| `DEFAULT_COUNTRY_CODE` | `91` | Country code prepended to 10-digit phone numbers |

## API Reference

### `GET /health`
Returns connection status.
```json
{
  "ok": true,
  "connected": true,
  "status": "connected"
}
```

### `GET /qr?token=<BRIDGE_SECRET>`
Renders an auto-refreshing QR code page until WhatsApp is linked.

### `POST /send`
Sends a text message to a phone number.

```bash
curl -X POST http://localhost:8080/send \
  -H "Content-Type: application/json" \
  -H "x-bridge-secret: YOUR_BRIDGE_SECRET" \
  -d '{"phone": "9876543210", "message": "Hello from WhatsApp HTTP Bridge!"}'
```

## Deploy on Railway or Render

1. Push this repository to GitHub.
2. Set `BRIDGE_SECRET` and `AUTH_DIR` (e.g., `/data/auth_info`) in your service environment variables.
3. Mount a persistent volume at `/data` so your WhatsApp session survives restarts.
4. Visit `https://<your-domain>/qr?token=<BRIDGE_SECRET>` to link your device.

## License

[MIT](./LICENSE)
