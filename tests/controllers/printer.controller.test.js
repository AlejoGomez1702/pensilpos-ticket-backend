jest.mock('../../src/printer/windows-receipt-printer', () => ({ WindowsReceiptPrinter: jest.fn() }));
jest.mock('../../src/helpers/printer.helper', () => ({ sendToPrinter: jest.fn() }));
jest.mock('../../src/helpers/ticket-builder.helper', () => ({ buildTicket: jest.fn() }));
jest.mock('../../src/helpers/kitchen-ticket-builder.helper', () => ({ buildKitchenTicket: jest.fn() }));
jest.mock('../../src/helpers/printer-queue.helper', () => ({ clearPrintQueue: jest.fn() }));
jest.mock('../../src/helpers/cash-drawer.helper', () => ({ buildOpenCashDrawer: jest.fn() }));
jest.mock('../../src/helpers/logo-loader.helper', () => ({ loadLogo: jest.fn() }));

const { WindowsReceiptPrinter: SystemReceiptPrinter } = require('../../src/printer/windows-receipt-printer');
const { sendToPrinter } = require('../../src/helpers/printer.helper');
const { buildTicket } = require('../../src/helpers/ticket-builder.helper');
const { buildKitchenTicket } = require('../../src/helpers/kitchen-ticket-builder.helper');
const { clearPrintQueue } = require('../../src/helpers/printer-queue.helper');
const { loadLogo } = require('../../src/helpers/logo-loader.helper');
const { printTicket, printKitchenTicket } = require('../../src/controllers/printer.controller');

const createRes = () => {
    const res = {};
    res.status = jest.fn(() => res);
    res.json = jest.fn(() => res);
    return res;
};

// Ambos endpoints comparten el mismo flujo; solo cambian el builder y los mensajes.
describe.each([
    ['printTicket', printTicket, buildTicket, 'Ticket impreso correctamente', 'Error al imprimir el ticket'],
    ['printKitchenTicket', printKitchenTicket, buildKitchenTicket, 'Ticket de cocina impreso correctamente', 'Error al imprimir el ticket de cocina'],
])('%s', (_, controller, builder, successMsg, errorMsg) => {
    const data = new Uint8Array([1, 2, 3]);
    const req = () => ({ ticket: { printer: { name: 'Pensilpos' } } });

    beforeEach(() => {
        jest.spyOn(console, 'log').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        jest.spyOn(console, 'error').mockImplementation(() => {});
        builder.mockReturnValue(data);
        loadLogo.mockResolvedValue(null);
        sendToPrinter.mockResolvedValue({ success: true });
        clearPrintQueue.mockResolvedValue({ success: true });
    });

    it('construye el ticket, lo envía a la impresora y limpia la cola', async () => {
        const res = createRes();

        await controller(req(), res);

        expect(SystemReceiptPrinter).toHaveBeenCalledWith({ name: 'Pensilpos' });
        expect(sendToPrinter).toHaveBeenCalledWith(expect.any(SystemReceiptPrinter), data);
        expect(clearPrintQueue).toHaveBeenCalledWith('Pensilpos');
        expect(res.json).toHaveBeenCalledWith({ ok: true, msg: successMsg, printer: 'Pensilpos', bytes: 3 });
    });

    it('responde bien aunque falle la limpieza de la cola en segundo plano', async () => {
        clearPrintQueue.mockRejectedValue(new Error('Sin permisos'));
        const res = createRes();

        await controller(req(), res);

        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    });

    it('responde 500 si la impresora falla', async () => {
        sendToPrinter.mockRejectedValue(new Error('Error de impresora: Sin papel'));
        const res = createRes();

        await controller(req(), res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            ok: false, msg: errorMsg, error: 'Error de impresora: Sin papel',
        }));
    });

    it('imprime de a un ticket: el segundo espera a que termine el primero', async () => {
        let finishFirst;
        sendToPrinter.mockImplementationOnce(() => new Promise((resolve) => {
            finishFirst = resolve;
        }));

        const first = controller(req(), createRes());
        const second = controller(req(), createRes());
        await new Promise(setImmediate);

        expect(sendToPrinter).toHaveBeenCalledTimes(1);

        finishFirst({ success: true });
        await Promise.all([first, second]);

        expect(sendToPrinter).toHaveBeenCalledTimes(2);
    });

    // Regresión: antes, un fallo dejaba el semáforo rechazado y todas las impresiones
    // siguientes fallaban sin llegar a la impresora hasta reiniciar el servicio.
    it('sigue imprimiendo después de un fallo previo', async () => {
        sendToPrinter.mockRejectedValueOnce(new Error('Sin papel'));
        await controller(req(), createRes());
        const res = createRes();

        await controller(req(), res);

        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    });

    it('responde 500 si falla la construcción del ticket', async () => {
        builder.mockImplementation(() => {
            throw new Error('Datos inválidos');
        });
        const res = createRes();

        await controller(req(), res);

        expect(sendToPrinter).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

describe('openCashDrawer', () => {
    const { buildOpenCashDrawer } = require('../../src/helpers/cash-drawer.helper');
    const { openCashDrawer } = require('../../src/controllers/printer.controller');
    const data = new Uint8Array([0x1b, 0x70]);
    const req = () => ({ ticket: { printer: { name: 'Pensilpos' } } });

    beforeEach(() => {
        jest.spyOn(console, 'log').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        jest.spyOn(console, 'error').mockImplementation(() => {});
        buildOpenCashDrawer.mockReturnValue(data);
        sendToPrinter.mockResolvedValue({ success: true });
        clearPrintQueue.mockResolvedValue({ success: true });
    });

    it('envía el pulso del cajón a la impresora configurada', async () => {
        const res = createRes();

        await openCashDrawer(req(), res);

        expect(SystemReceiptPrinter).toHaveBeenCalledWith({ name: 'Pensilpos' });
        expect(sendToPrinter).toHaveBeenCalledWith(expect.any(SystemReceiptPrinter), data);
        expect(clearPrintQueue).toHaveBeenCalledWith('Pensilpos');
        expect(res.json).toHaveBeenCalledWith({
            ok: true, msg: 'Cajón de dinero abierto', printer: 'Pensilpos',
        });
    });

    it('responde bien aunque falle la limpieza de la cola en segundo plano', async () => {
        clearPrintQueue.mockRejectedValue(new Error('Sin permisos'));
        const res = createRes();

        await openCashDrawer(req(), res);
        await new Promise(setImmediate);

        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true, msg: 'Cajón de dinero abierto' }));
        expect(console.warn).toHaveBeenCalledWith('Error limpiando cola:', 'Sin permisos');
    });

    it('responde 500 con un mensaje en español si la impresora falla', async () => {
        sendToPrinter.mockRejectedValue(new Error('Error de impresora: Sin papel'));
        const res = createRes();

        await openCashDrawer(req(), res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            ok: false, msg: 'No fue posible abrir el cajón de dinero', error: 'Error de impresora: Sin papel',
        }));
    });

    it('espera su turno en la cola: no se cruza con un ticket que se está imprimiendo', async () => {
        buildTicket.mockReturnValue(new Uint8Array([1]));
        let finishTicket;
        sendToPrinter.mockImplementationOnce(() => new Promise((resolve) => {
            finishTicket = resolve;
        }));

        loadLogo.mockResolvedValue(null);
        const ticket = printTicket(req(), createRes());
        // El ticket ya pidió turno (el logo se carga antes de entrar a la cola).
        await new Promise(setImmediate);
        const drawer = openCashDrawer(req(), createRes());
        await new Promise(setImmediate);

        expect(sendToPrinter).toHaveBeenCalledTimes(1);

        finishTicket({ success: true });
        await Promise.all([ticket, drawer]);

        expect(sendToPrinter).toHaveBeenCalledTimes(2);
        expect(sendToPrinter).toHaveBeenLastCalledWith(expect.any(SystemReceiptPrinter), data);
    });
});

describe('printTicket: logo del negocio (diseño B)', () => {
    beforeEach(() => {
        jest.spyOn(console, 'log').mockImplementation(() => {});
        buildTicket.mockReturnValue(new Uint8Array([1]));
        sendToPrinter.mockResolvedValue({ success: true });
        clearPrintQueue.mockResolvedValue({ success: true });
    });

    it('carga el logo del negocio y se lo pasa al ticket', async () => {
        const logo = { width: 64, height: 32 };
        loadLogo.mockResolvedValue(logo);
        const ticket = { printer: { name: 'Pensilpos' }, establishment: { name: 'El Sultan', logoUrl: 'https://cdn/logo.png' } };

        await printTicket({ ticket }, createRes());

        expect(loadLogo).toHaveBeenCalledWith('https://cdn/logo.png');
        expect(buildTicket).toHaveBeenCalledWith(expect.objectContaining({ logo, establishment: ticket.establishment }));
    });

    it('imprime sin logo si no se pudo cargar', async () => {
        loadLogo.mockResolvedValue(null);
        const res = createRes();

        await printTicket({ ticket: { printer: { name: 'Pensilpos' }, establishment: { name: 'El Sultan' } } }, res);

        expect(buildTicket).toHaveBeenCalledWith(expect.objectContaining({ logo: null }));
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    });
});
