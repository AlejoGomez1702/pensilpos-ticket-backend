const { createCanvas, loadImage } = require('canvas');

/** Tamaño máximo del logo en el ticket, en puntos de la impresora (80 mm = 576 puntos de ancho). */
const LOGO_MAX_WIDTH = 256;
const LOGO_MAX_HEIGHT = 128;
/** Si el logo no llega en este tiempo, el ticket sale sin logo: la venta no espera. */
const LOGO_TIMEOUT_MS = 3000;
/** Un logo más pesado no es un logo: se ignora para no llenar la memoria del PC del negocio. */
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** Logos ya listos para imprimir, por dirección. Cambiar el logo cambia su dirección. */
const cache = new Map();

const isWebAddress = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);

/** La impresora pide ancho y alto en múltiplos de 8. */
const roundToEight = (value) => Math.max(8, Math.floor(value / 8) * 8);

/**
 * Ajusta el logo al recuadro máximo sin agrandarlo ni deformarlo.
 * @param {number} width
 * @param {number} height
 * @returns {{ width: number, height: number }}
 */
const fitLogo = (width, height) => {
    const scale = Math.min(LOGO_MAX_WIDTH / width, LOGO_MAX_HEIGHT / height, 1);
    return { width: roundToEight(width * scale), height: roundToEight(height * scale) };
};

/**
 * Dibuja el logo sobre blanco: un PNG con fondo transparente saldría negro en papel térmico.
 * @param {import('canvas').Image} image
 * @returns {import('canvas').Canvas}
 */
const toPrintableLogo = (image) => {
    const { width, height } = fitLogo(image.width, image.height);
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return canvas;
};

const download = async (url, timeoutMs) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
        throw new Error(`el servidor respondió ${response.status}`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > LOGO_MAX_BYTES) {
        throw new Error('el archivo es demasiado grande');
    }
    return bytes;
};

/**
 * Descarga el logo del negocio y lo deja listo para la impresora. Nunca falla: si no se puede
 * (sin internet, dirección rara, archivo que no es imagen), devuelve null y el ticket sale sin logo.
 * Solo acepta direcciones http(s), para no leer archivos del PC del negocio.
 * @param {string | null | undefined} url
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<import('canvas').Canvas | null>}
 */
const loadLogo = async (url, { timeoutMs = LOGO_TIMEOUT_MS } = {}) => {
    if (!isWebAddress(url)) return null;
    if (cache.has(url)) return cache.get(url);

    try {
        const image = await loadImage(await download(url, timeoutMs));
        const logo = toPrintableLogo(image);
        cache.set(url, logo);
        return logo;
    } catch (error) {
        console.warn(`⚠ No se pudo cargar el logo del negocio (${error.message}): el ticket sale sin logo.`);
        return null;
    }
};

const clearLogoCache = () => cache.clear();

module.exports = {
    loadLogo,
    clearLogoCache,
    LOGO_MAX_WIDTH,
    LOGO_MAX_HEIGHT
};
