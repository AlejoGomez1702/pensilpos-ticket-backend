const { createCanvas } = require('canvas');
const { loadLogo, clearLogoCache, LOGO_MAX_WIDTH, LOGO_MAX_HEIGHT } = require('../../src/helpers/logo-loader.helper');

/** Un PNG de prueba con el tamaño pedido, lleno de negro (o con un margen transparente). */
const pngOf = (width, height, { margin = 0 } = {}) => {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#000000';
    context.fillRect(margin, margin, width - margin * 2, height - margin * 2);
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
        expect(logo.width).toBe(384);
        expect(logo.height).toBe(192);
    });

    it('recorta el margen vacío del logo, para que no gaste papel ni quede lejos del resto', async () => {
        global.fetch.mockResolvedValue(respondWith(pngOf(120, 120, { margin: 20 })));

        const logo = await loadLogo(URL);

        expect(logo.width).toBe(80);
        expect(logo.height).toBe(80);
        const [r, g, b] = logo.getContext('2d').getImageData(0, 0, 1, 1).data;
        expect([r, g, b]).toEqual([0, 0, 0]);
    });

    it('pinta el fondo transparente de blanco, para que la impresora no lo imprima negro', async () => {
        const canvas = createCanvas(80, 80);
        const context = canvas.getContext('2d');
        context.fillStyle = '#000000';
        context.fillRect(0, 0, 80, 8);
        context.fillRect(0, 72, 80, 8);
        global.fetch.mockResolvedValue(respondWith(canvas.toBuffer('image/png')));

        const logo = await loadLogo(URL);
        const [r, g, b] = logo.getContext('2d').getImageData(40, 40, 1, 1).data;

        expect([r, g, b]).toEqual([255, 255, 255]);
    });

    it('un logo cuadrado sale de 224 puntos de lado (unos 28 mm)', async () => {
        global.fetch.mockResolvedValue(respondWith(pngOf(800, 800)));

        const logo = await loadLogo(URL);

        expect(logo.width).toBe(224);
        expect(logo.height).toBe(224);
    });

    it('un logo en blanco no se recorta a nada: queda de su tamaño', async () => {
        global.fetch.mockResolvedValue(respondWith(createCanvas(64, 40).toBuffer('image/png')));

        const logo = await loadLogo(URL);

        expect(logo.width).toBe(64);
        expect(logo.height).toBe(40);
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
