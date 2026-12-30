# Pensilpos Ticket Backend

Servicio local para impresión de tickets en impresoras térmicas ESC/POS.

## 🚀 Tecnologías

- Node.js 22.12 o más nuevo (probado en Node 26 LTS) + Express
- ReceiptPrinterEncoder (ESC/POS)
- Impresión de Windows (winspool) con koffi: no hay que compilar nada al instalar
- node-windows (servicio de Windows)

## 📦 Instalación

Requiere Node 22.12 o más nuevo (se recomienda Node 26 LTS). No hace falta Visual Studio ni Python: ninguna dependencia se compila.

```bash
npm install
cp .env.example .env
```

## 📝 Configuración

Variables del archivo `.env` (ver `.env.example`):

| Variable       | Descripción                                   | Default       |
|----------------|-----------------------------------------------|---------------|
| `PORT`         | Puerto del servidor                           | `3000`        |
| `NODE_ENV`     | `development` \| `production`                 | `development` |
| `PRINTER_NAME` | Nombre de la impresora en el sistema operativo | `Pensilpos`   |
| `PAPER_SIZE`   | Tamaño de papel (perfiles en `src/config/paper-sizes.js`) | `80mm` |

La impresora debe estar instalada en el sistema operativo con el nombre indicado en `PRINTER_NAME`.

Para soportar un nuevo tamaño de papel, agregar un perfil en `src/config/paper-sizes.js` y seleccionarlo con `PAPER_SIZE`.

### Logo del negocio

Si el negocio tiene logo en Pensil.Pos, la web manda su dirección (`establishment_logo`) y el servicio lo descarga, le quita el margen vacío, lo pasa a blanco y negro y lo imprime arriba del ticket en lugar del nombre del negocio. Se guarda en memoria, así que solo se descarga la primera vez. Sin internet o si la descarga se demora más de 3 segundos, el ticket sale sin logo.

### QR al final del ticket

Si el negocio tiene su tienda en línea encendida, la web manda su dirección (`establishment_store_url`) y el ticket cierra con dos QR: «Conoce nuestros productos» (la tienda) y «Hecho con Pensil.Pos» (pensilpos.com). Sin tienda, solo el de Pensil.Pos.

Al actualizar el servicio en un negocio, correr `npm install`: el ticket usa la librería `qrcode` (JavaScript puro, no compila nada).

### Cajón de dinero

El cajón monedero se conecta a la impresora térmica con su cable RJ11; no hay nada que configurar en este servicio. Se activa en la web, en **Mi negocio → Abrir cajón al cobrar con efectivo**: con eso, al cobrar una venta que incluye efectivo la web llama a `POST /api/printer/open-drawer` y la impresora manda el pulso al cajón. Una impresora sin cajón ignora el pulso.

## 🔧 Desarrollo

```bash
npm run dev
```

## 🏃 Producción

Ejecutar directamente:

```bash
npm start
```

O instalarlo como servicio de Windows ("Pensilpos Ticket Service"), ejecutando la terminal como Administrador:

```bash
node node-service.js --install     # Instala e inicia el servicio
node node-service.js --uninstall   # Detiene y desinstala el servicio
```

## 🧪 Tests

Misma estructura que `pensilpos-backend`, con Jest:

- **Unitarios** (`tests/`, `*.test.js`): cada módulo de `src/` aislado, con sus dependencias mockeadas.
- **Integración** (`tests-integration/`, `*.integration.test.js`): peticiones HTTP con supertest contra la app de Express real. Solo se reemplaza la frontera externa: la impresora física (`tests-integration/helpers/fake-receipt-printer.js`) y la limpieza de la cola de Windows.

```bash
npm test                            # Unitarios
npm run test:coverage               # Unitarios con cobertura (coverage/)
npm run test:integration            # Integración
npm run test:integration:coverage   # Integración con cobertura (coverage-integration/)
```

## 🔍 Calidad de código (SonarQube)

Mismo flujo que `pensilpos-backend` (ver su `spec-005-sonarqube-scan-local.md`): SonarQube local en `http://localhost:10000` y el scanner `@sonar/scan` instalado globalmente (requiere Node >= 22.12).

```powershell
$env:SONAR_TOKEN="<TOKEN_LOCAL_SONARQUBE>"
npm run sonar   # Corre ambas suites con cobertura y luego el scan
```

Resultados en http://localhost:10000/dashboard?id=pensilpos-ticket-backend

## 📡 API Endpoints

- `POST /api/printer/print-ticket` - Imprimir ticket de venta
- `POST /api/printer/open-drawer` - Abrir el cajón de dinero (pulso ESC/POS, no imprime nada). Sin cuerpo. Responde `{ ok: true, msg, printer }`; los fallos de impresora, 500 con `msg` en español
- `POST /api/printer/print-kitchen-ticket` - Imprimir comanda de cocina (**obsoleto**: el frontend ya no la imprime; se conserva hasta decidir si se retoma o se elimina)

El frontend solo llama a este servicio para los establecimientos con `ticket_print_method: LOCAL_SERVICE` (lo configura el super administrador desde el super-dashboard). El resto imprime con el diálogo del navegador.

Ver ejemplos de peticiones en `rest-client.http`.

## 📄 Licencia

ISC
