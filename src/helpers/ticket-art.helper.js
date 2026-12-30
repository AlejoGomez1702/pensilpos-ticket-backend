const { createCanvas } = require('canvas');
const QRCode = require('qrcode');

/**
 * Partes del ticket que se imprimen como imagen y no como texto: las franjas negras y los QR.
 * El texto invertido de la impresora sale con textura y no llega a todo el ancho, y dos QR no
 * caben lado a lado con comandos de texto. Todo en blanco y negro puros, en puntos de la
 * impresora (80 mm = 576 puntos) y con alto múltiplo de 8, como lo pide el comando de imagen.
 */

const FONT = 'sans-serif';

const toEight = (value) => Math.ceil(value / 8) * 8;

const blankCanvas = (width, height, color) => {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, width, height);
    return { canvas, context };
};

/**
 * Franja negra de todo el ancho con el texto en blanco, centrado.
 * @param {String} text
 * @param {{ width: Number, height?: Number, fontSize?: Number }} options
 * @returns {import('canvas').Canvas}
 */
const drawBand = (text, { width, height = 40, fontSize = 24 }) => {
    const { canvas, context } = blankCanvas(width, toEight(height), '#000000');
    context.fillStyle = '#ffffff';
    context.font = `bold ${fontSize}px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, width / 2, canvas.height / 2);
    return canvas;
};

/**
 * Franja del total: «TOTAL» a la izquierda y el monto grande a la derecha.
 * @param {String} amount - ya con formato, p. ej. `$110.000`
 * @param {{ width: Number, height?: Number }} options
 * @returns {import('canvas').Canvas}
 */
const drawTotalBand = (amount, { width, height = 64 }) => {
    const { canvas, context } = blankCanvas(width, toEight(height), '#000000');
    const padding = 16;
    context.fillStyle = '#ffffff';
    context.textBaseline = 'middle';

    context.font = `bold 28px ${FONT}`;
    context.textAlign = 'left';
    context.fillText('TOTAL', padding, canvas.height / 2);

    context.font = `bold 44px ${FONT}`;
    context.textAlign = 'right';
    context.fillText(amount, width - padding, canvas.height / 2);
    return canvas;
};

/**
 * Dibuja un QR con sus módulos en negro sobre el contexto, desde (x, y).
 * @returns {Number} lado del QR dibujado, en puntos
 */
const drawQr = (context, url, x, y, moduleSize) => {
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
    context.fillStyle = '#000000';
    for (let row = 0; row < modules.size; row += 1) {
        for (let column = 0; column < modules.size; column += 1) {
            if (modules.get(row, column)) {
                context.fillRect(x + column * moduleSize, y + row * moduleSize, moduleSize, moduleSize);
            }
        }
    }
    return modules.size * moduleSize;
};

/**
 * Uno o dos QR lado a lado, del mismo tamaño aunque sus direcciones sean de largo distinto, cada
 * uno con su texto debajo a la misma altura. Con uno solo, va centrado.
 * @param {Array<{ url: String, caption: String[] }>} codes
 * @param {{ width: Number, side?: Number }} options - side: lado del QR, en puntos (~19 mm)
 * @returns {import('canvas').Canvas}
 */
const drawQrPanel = (codes, { width, side = 150 }) => {
    const moduleCounts = codes.map(({ url }) => QRCode.create(url, { errorCorrectionLevel: 'M' }).modules.size);
    const captionLines = Math.max(...codes.map(({ caption }) => caption.length));
    const lineHeight = 24;
    const gap = 8;
    const height = toEight(side + gap + captionLines * lineHeight);
    const { canvas, context } = blankCanvas(width, height, '#ffffff');
    const slot = width / codes.length;

    codes.forEach(({ url, caption }, index) => {
        const center = slot * index + slot / 2;
        const moduleSize = Math.floor(side / moduleCounts[index]);
        const drawn = moduleCounts[index] * moduleSize;
        const offset = Math.round((side - drawn) / 2);
        drawQr(context, url, Math.round(center - drawn / 2), offset, moduleSize);

        context.fillStyle = '#000000';
        context.font = `bold 20px ${FONT}`;
        context.textAlign = 'center';
        context.textBaseline = 'top';
        caption.forEach((line, lineIndex) => {
            context.fillText(line, center, side + gap + lineIndex * lineHeight);
        });
    });

    return canvas;
};

module.exports = { drawBand, drawTotalBand, drawQrPanel };
