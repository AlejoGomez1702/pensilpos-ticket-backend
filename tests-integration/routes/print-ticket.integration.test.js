const request = require('supertest');

// Frontera externa (impresora física y spooler de Windows): se reemplazan por dobles.
jest.mock('../../src/printer/windows-receipt-printer', () => ({
    WindowsReceiptPrinter: require('../helpers/fake-receipt-printer').FakeReceiptPrinter,
}));
jest.mock('../../src/helpers/printer-queue.helper', () => ({
    clearPrintQueue: jest.fn().mockResolvedValue({ success: true }),
}));

const { buildTestApp } = require('../helpers/build-test-app');
const { FakeReceiptPrinter } = require('../helpers/fake-receipt-printer');

const toText = (data) => Buffer.from(data).toString('latin1');

const validSale = () => ({
    establishment_name: 'El Sultan',
    establishment_nit: '123.456.789-0',
    establishment_phone: '3217816922',
    establishment_address: 'Cali, Valle del Cauca',
    waiter_name: 'Luis Alejandro',
    sale_data: {
        products: [
            { product_name: 'Perro Ranchero', product_note: 'sin cebolla', count: 2, sale_price: 15000, total_item_value: 30000 },
            { product_name: 'Sandwich De Pollo', count: 1, sale_price: 8500, total_item_value: 8500 },
        ],
        notes: 'Nota general',
        total: 38500,
    },
});

describe('POST /api/printer/print-ticket', () => {
    let app;

    beforeAll(() => {
        app = buildTestApp();
    });

    beforeEach(() => {
        FakeReceiptPrinter.reset();
        jest.spyOn(console, 'log').mockImplementation(() => {});
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('imprime el ticket de venta en la impresora configurada', async () => {
        const res = await request(app).post('/api/printer/print-ticket').send(validSale());

        expect(res.status).toBe(200);
        expect(res.body).toEqual(expect.objectContaining({ ok: true, msg: 'Ticket impreso correctamente', printer: 'Pensilpos' }));
        expect(FakeReceiptPrinter.jobs).toHaveLength(1);
        expect(res.body.bytes).toBe(FakeReceiptPrinter.jobs[0].data.length);

        const text = toText(FakeReceiptPrinter.jobs[0].data);
        expect(text).toContain('El Sultan');
        expect(text).toContain('Perro Ranchero');
        expect(text).toContain('> sin cebolla');
        expect(text).toContain('Sandwich De Pollo');
    });

    it('imprime una venta de solo tiempo de billar', async () => {
        const body = validSale();
        body.sale_data = {
            products: [],
            total: 15000,
            billiard_sale: { table_name: 'Mesa 3', elapsed_minutes: 90, hourly_rate: 10000 },
        };

        const res = await request(app).post('/api/printer/print-ticket').send(body);

        expect(res.status).toBe(200);
        const text = toText(FakeReceiptPrinter.jobs[0].data);
        expect(text).toContain('Mesa: Mesa 3');
        expect(text).toContain('Subtotal mesa: $15.000');
    });

    it('responde 400 y no imprime si faltan campos obligatorios', async () => {
        const body = validSale();
        delete body.establishment_name;
        delete body.waiter_name;

        const res = await request(app).post('/api/printer/print-ticket').send(body);

        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors)).toEqual(expect.arrayContaining(['establishment_name', 'waiter_name']));
        expect(FakeReceiptPrinter.jobs).toHaveLength(0);
    });

    it('responde 400 si la venta no tiene productos ni venta de billar', async () => {
        const body = validSale();
        body.sale_data.products = [];

        const res = await request(app).post('/api/printer/print-ticket').send(body);

        expect(res.status).toBe(400);
        expect(res.body.errors.sale_data.msg).toBe('La venta debe tener productos o una venta de tiempo (billar)');
    });

    it('responde 500 con las impresoras disponibles si la configurada no está instalada', async () => {
        FakeReceiptPrinter.printers = [{ name: 'Microsoft Print to PDF' }];

        const res = await request(app).post('/api/printer/print-ticket').send(validSale());

        expect(res.status).toBe(500);
        expect(res.body).toEqual(expect.objectContaining({
            msg: 'Impresora "Pensilpos" no configurada',
            availablePrinters: ['Microsoft Print to PDF'],
        }));
    });

    it('responde 500 si la impresora falla y la siguiente impresión funciona', async () => {
        FakeReceiptPrinter.failNextPrint = true;

        const failed = await request(app).post('/api/printer/print-ticket').send(validSale());
        const next = await request(app).post('/api/printer/print-ticket').send(validSale());

        expect(failed.status).toBe(500);
        expect(failed.body.error).toBe('Error de impresora: Papel atascado');
        expect(next.status).toBe(200);
        expect(FakeReceiptPrinter.jobs).toHaveLength(1);
    });
});

describe('POST /api/printer/print-ticket: diseño B', () => {
    const http = require('http');
    const { createCanvas } = require('canvas');
    const { clearLogoCache } = require('../../src/helpers/logo-loader.helper');
    const ESC = 0x1b;
    const GS = 0x1d;
    const containsBytes = (data, sequence) => {
        const bytes = Array.from(data);
        return bytes.some((_, i) => sequence.every((byte, j) => bytes[i + j] === byte));
    };

    let app;
    let logoServer;
    let logoRequests = 0;
    let baseUrl;

    beforeAll(async () => {
        app = buildTestApp();
        // Frontera externa: el almacenamiento de imágenes donde vive el logo, con un servidor local.
        const canvas = createCanvas(300, 120);
        canvas.getContext('2d').fillRect(0, 0, 150, 60);
        const png = canvas.toBuffer('image/png');
        logoServer = http.createServer((req, res) => {
            logoRequests += 1;
            if (req.url === '/logo.png') {
                res.writeHead(200, { 'Content-Type': 'image/png' });
                return res.end(png);
            }
            res.writeHead(404);
            return res.end();
        });
        await new Promise((resolve) => logoServer.listen(0, '127.0.0.1', resolve));
        baseUrl = `http://127.0.0.1:${logoServer.address().port}`;
    });

    afterAll(async () => {
        await new Promise((resolve) => logoServer.close(resolve));
    });

    beforeEach(() => {
        FakeReceiptPrinter.reset();
        clearLogoCache();
        logoRequests = 0;
        jest.spyOn(console, 'log').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const saleWithDesignB = (overrides = {}) => ({
        ...validSale(),
        sale_data: {
            ...validSale().sale_data,
            id: '6952f1a0b3c4d56a1f3c9e2b',
            payment_methods: [{ method: 'Efectivo', amount: 38500 }],
        },
        ...overrides,
    });

    it('con logo imprime el logo sin repetir el nombre, el código de barras, con qué pagó y los QR', async () => {
        const res = await request(app)
            .post('/api/printer/print-ticket')
            .send(saleWithDesignB({
                establishment_logo: `${baseUrl}/logo.png`,
                establishment_store_url: 'https://elsultan.pensilpos.com',
            }));

        expect(res.status).toBe(200);
        const data = FakeReceiptPrinter.jobs[0].data;
        const text = toText(data);
        expect(containsBytes(data, [ESC, 0x2a, 0x21])).toBe(true);
        expect(text).not.toContain('El Sultan');
        expect(text).toContain('NIT: 123.456.789-0');
        expect(containsBytes(data, [GS, 0x6b])).toBe(true);
        expect(text).toContain('Venta 6A1F3C9E2B');
        expect(text).toMatch(/Pag. con: Efectivo/);
        expect(text).not.toMatch(/Tienes un negocio/);
    });

    it('sin logo imprime el nombre del negocio en texto', async () => {
        const res = await request(app).post('/api/printer/print-ticket').send(saleWithDesignB());

        expect(res.status).toBe(200);
        expect(toText(FakeReceiptPrinter.jobs[0].data)).toContain('El Sultan');
    });

    it('descarga el logo una sola vez aunque se impriman varias ventas', async () => {
        const body = saleWithDesignB({ establishment_logo: `${baseUrl}/logo.png` });

        await request(app).post('/api/printer/print-ticket').send(body);
        await request(app).post('/api/printer/print-ticket').send(body);

        expect(FakeReceiptPrinter.jobs).toHaveLength(2);
        expect(logoRequests).toBe(1);
    });

    it('imprime igual, sin logo, si el logo no se puede descargar', async () => {
        const res = await request(app)
            .post('/api/printer/print-ticket')
            .send(saleWithDesignB({ establishment_logo: `${baseUrl}/no-existe.png` }));

        expect(res.status).toBe(200);
        // Sin logo, el nombre vuelve en texto.
        expect(toText(FakeReceiptPrinter.jobs[0].data)).toContain('El Sultan');
    });

    it('no intenta leer archivos del equipo aunque la dirección del logo lo pida', async () => {
        const res = await request(app)
            .post('/api/printer/print-ticket')
            .send(saleWithDesignB({ establishment_logo: '/etc/passwd' }));

        expect(res.status).toBe(200);
        expect(toText(FakeReceiptPrinter.jobs[0].data)).toContain('El Sultan');
    });
});
