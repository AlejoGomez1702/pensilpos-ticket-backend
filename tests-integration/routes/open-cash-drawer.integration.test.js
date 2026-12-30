const request = require('supertest');

// Frontera externa (impresora física y spooler de Windows): se reemplazan por dobles.
jest.mock('../../src/printer/windows-receipt-printer', () => ({
    WindowsReceiptPrinter: require('../helpers/fake-receipt-printer').FakeReceiptPrinter,
}));
jest.mock('../../src/helpers/printer-queue.helper', () => ({
    clearPrintQueue: jest.fn().mockResolvedValue({ success: true }),
}));

const { clearPrintQueue } = require('../../src/helpers/printer-queue.helper');
const { buildTestApp } = require('../helpers/build-test-app');
const { FakeReceiptPrinter } = require('../helpers/fake-receipt-printer');

// ESC p 0 t1 t2: el pulso que abre el cajón conectado a la impresora.
const PULSE = [0x1b, 0x70, 0x00, 50, 250];

describe('POST /api/printer/open-drawer', () => {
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

    it('manda el pulso del cajón a la impresora configurada, sin imprimir nada', async () => {
        const res = await request(app).post('/api/printer/open-drawer').send();

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true, msg: 'Cajón de dinero abierto', printer: 'Pensilpos' });
        expect(FakeReceiptPrinter.jobs).toHaveLength(1);
        expect(Array.from(FakeReceiptPrinter.jobs[0].data)).toEqual(PULSE);
    });

    it('abre el cajón aunque falle la limpieza de la cola de Windows', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        clearPrintQueue.mockRejectedValueOnce(new Error('Sin permisos'));

        const res = await request(app).post('/api/printer/open-drawer').send();
        await new Promise(setImmediate);

        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(console.warn).toHaveBeenCalledWith('Error limpiando cola:', 'Sin permisos');
    });

    it('responde 500 si la impresora configurada no existe', async () => {
        FakeReceiptPrinter.printers = [{ name: 'Otra' }];

        const res = await request(app).post('/api/printer/open-drawer').send();

        expect(res.status).toBe(500);
        expect(res.body).toEqual(expect.objectContaining({ ok: false, msg: 'Impresora "Pensilpos" no configurada' }));
    });

    it('responde 500 en español si la impresora falla al recibir el pulso', async () => {
        FakeReceiptPrinter.failNextPrint = true;

        const res = await request(app).post('/api/printer/open-drawer').send();

        expect(res.status).toBe(500);
        expect(res.body).toEqual(expect.objectContaining({ ok: false, msg: 'No fue posible abrir el cajón de dinero' }));
    });
});
