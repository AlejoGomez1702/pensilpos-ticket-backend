const { drawBand, drawTotalBand, drawQrPanel } = require('../../src/helpers/ticket-art.helper');

/** Color del punto (x, y) del dibujo: [r, g, b]. */
const pixel = (canvas, x, y) => Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3));
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

/** Cuenta los puntos negros (los que la impresora pinta) de una franja horizontal. */
const blackPixelsIn = (canvas, { x = 0, y = 0, width = canvas.width, height = canvas.height } = {}) => {
    const { data } = canvas.getContext('2d').getImageData(x, y, width, height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 128) count += 1;
    }
    return count;
};

describe('ticket-art.helper', () => {
    describe('drawBand', () => {
        it('dibuja una franja negra sólida de todo el ancho, en múltiplos de 8', () => {
            const band = drawBand('DETALLE DE LA VENTA', { width: 576 });

            expect(band.width).toBe(576);
            expect(band.height % 8).toBe(0);
            // Las esquinas son negras: la franja ocupa todo el ancho, sin textura.
            expect(pixel(band, 0, 0)).toEqual(BLACK);
            expect(pixel(band, 575, band.height - 1)).toEqual(BLACK);
        });

        it('escribe el texto en blanco dentro de la franja', () => {
            const band = drawBand('DETALLE DE LA VENTA', { width: 576 });
            const total = band.width * band.height;

            expect(blackPixelsIn(band)).toBeLessThan(total);
            expect(blackPixelsIn(band)).toBeGreaterThan(total * 0.6);
        });
    });

    describe('drawTotalBand', () => {
        it('pone TOTAL a la izquierda y el monto grande a la derecha, sobre negro', () => {
            const band = drawTotalBand('$110.000', { width: 576 });
            const half = band.width / 2;

            expect(band.width).toBe(576);
            expect(band.height % 8).toBe(0);
            expect(pixel(band, 0, 0)).toEqual(BLACK);
            // Hay letras blancas en las dos mitades.
            expect(blackPixelsIn(band, { width: half })).toBeLessThan(half * band.height);
            expect(blackPixelsIn(band, { x: half, width: half })).toBeLessThan(half * band.height);
        });
    });

    describe('drawQrPanel', () => {
        const store = { url: 'https://tequilazo.pensilpos.com', caption: ['Conoce nuestros', 'productos'] };
        const pensil = { url: 'https://pensilpos.com', caption: ['Hecho con', 'Pensil.Pos'] };

        it('pone dos QR lado a lado, cada uno en su mitad, sobre blanco', () => {
            const panel = drawQrPanel([store, pensil], { width: 576 });
            const half = panel.width / 2;

            expect(panel.width).toBe(576);
            expect(panel.height % 8).toBe(0);
            expect(pixel(panel, 0, 0)).toEqual(WHITE);
            expect(blackPixelsIn(panel, { width: half })).toBeGreaterThan(1000);
            expect(blackPixelsIn(panel, { x: half, width: half })).toBeGreaterThan(1000);
            // Entre los dos QR queda blanco.
            expect(blackPixelsIn(panel, { x: half - 4, width: 8 })).toBe(0);
        });

        it('con un solo QR lo centra', () => {
            const panel = drawQrPanel([pensil], { width: 576 });
            const quarter = panel.width / 4;

            expect(blackPixelsIn(panel, { width: quarter })).toBe(0);
            expect(blackPixelsIn(panel, { x: panel.width - quarter, width: quarter })).toBe(0);
            expect(blackPixelsIn(panel, { x: quarter, width: quarter * 2 })).toBeGreaterThan(1000);
        });

        it('el QR dibujado es legible: guarda la dirección que se le pasó', () => {
            const QRCode = require('qrcode');
            const spy = jest.spyOn(QRCode, 'create');

            drawQrPanel([store, pensil], { width: 576 });

            expect(spy).toHaveBeenCalledWith('https://tequilazo.pensilpos.com', expect.any(Object));
            expect(spy).toHaveBeenCalledWith('https://pensilpos.com', expect.any(Object));
        });
    });
});
