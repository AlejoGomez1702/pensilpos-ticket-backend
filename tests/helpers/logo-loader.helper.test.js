const { createCanvas } = require('canvas');
const { loadLogo, clearLogoCache, LOGO_MAX_WIDTH, LOGO_MAX_HEIGHT } = require('../../src/helpers/logo-loader.helper');

/** Un PNG de prueba con el tamaño pedido (fondo transparente y un cuadro negro). */
const pngOf = (width, height) => {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#000000';
    context.fillRect(0, 0, width / 2, height / 2);
    return canvas.toBuffer('image/png');
};

const respondWith = (buffer, { ok = true, status = 200 } = {}) => ({
    ok,
    status,
    arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
});

describe('logo-loader.helper', () => {
    const URL = 'https://cdn.pensilpos.com/establishments/1/logo.png';

    beforeEach(() => {
        clearLogoCache();
        global.fetch = jest.fn();
        jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        delete global.fetch;
        jest.restoreAllMocks();
    });

    it('descarga el logo y lo deja listo para la impresora: múltiplos de 8 y sin pasarse del máximo', async () => {
        global.fetch.mockResolvedValue(respondWith(pngOf(1000, 500)));

        const logo = await loadLogo(URL);

        expect(global.fetch).toHaveBeenCalledWith(URL, expect.objectContaining({ signal: expect.anything() }));
        expect(logo.width).toBeLessThanOrEqual(LOGO_MAX_WIDTH);
        expect(logo.height).toBeLessThanOrEqual(LOGO_MAX_HEIGHT);
        expect(logo.width % 8).toBe(0);
        expect(logo.height % 8).toBe(0);
        expect(logo.width).toBe(256);
        expect(logo.height).toBe(128);
    });

    it('pinta el fondo transparente de blanco, para que la impresora no lo imprima negro', async () => {
        global.fetch.mockResolvedValue(respondWith(pngOf(80, 80)));

        const logo = await loadLogo(URL);
        const [r, g, b] = logo.getContext('2d').getImageData(logo.width - 2, logo.height - 2, 1, 1).data;

        expect([r, g, b]).toEqual([255, 255, 255]);
    });

    it('no agranda un logo pequeño', async () => {
        global.fetch.mockResolvedValue(respondWith(pngOf(64, 40)));

        const logo = await loadLogo(URL);

        expect(logo.width).toBe(64);
        expect(logo.height).toBe(40);
    });

    it('guarda el logo en memoria y no lo vuelve a descargar en la siguiente venta', async () => {
        global.fetch.mockResolvedValue(respondWith(pngOf(80, 80)));

        const first = await loadLogo(URL);
        const second = await loadLogo(URL);

        expect(second).toBe(first);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['sin dirección', undefined],
        ['vacía', ''],
        ['un archivo del equipo', 'C:/Windows/win.ini'],
        ['otro protocolo', 'file:///etc/passwd'],
    ])('devuelve null sin descargar nada cuando la dirección es %s', async (_, url) => {
        expect(await loadLogo(url)).toBeNull();
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('devuelve null si el servidor responde con error, y lo intenta de nuevo en la siguiente venta', async () => {
        global.fetch.mockResolvedValueOnce(respondWith(Buffer.from(''), { ok: false, status: 404 }));
        global.fetch.mockResolvedValueOnce(respondWith(pngOf(80, 80)));

        expect(await loadLogo(URL)).toBeNull();
        expect(await loadLogo(URL)).not.toBeNull();
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('devuelve null si no hay internet o la descarga se demora', async () => {
        global.fetch.mockRejectedValue(new Error('The operation was aborted due to timeout'));

        expect(await loadLogo(URL)).toBeNull();
    });

    it('devuelve null si el archivo no es una imagen', async () => {
        global.fetch.mockResolvedValue(respondWith(Buffer.from('<html>no es un logo</html>')));

        expect(await loadLogo(URL)).toBeNull();
    });

    it('devuelve null si el archivo es demasiado grande', async () => {
        global.fetch.mockResolvedValue(respondWith(Buffer.alloc(3 * 1024 * 1024)));

        expect(await loadLogo(URL)).toBeNull();
    });
});
