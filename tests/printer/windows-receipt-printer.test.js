jest.mock('../../src/printer/winspool', () => ({
    listPrinterNames: jest.fn(),
    printRaw: jest.fn(),
}));

const winspool = require('../../src/printer/winspool');
const { WindowsReceiptPrinter } = require('../../src/printer/windows-receipt-printer');

/** Espera a que corran los avisos pendientes (setImmediate). */
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('WindowsReceiptPrinter', () => {
    describe('getPrinters', () => {
        it('lista las impresoras instaladas en Windows por nombre', () => {
            winspool.listPrinterNames.mockReturnValue(['Pensilpos', 'Microsoft Print to PDF']);

            expect(WindowsReceiptPrinter.getPrinters()).toEqual([
                { name: 'Pensilpos' },
                { name: 'Microsoft Print to PDF' },
            ]);
        });
    });

    describe('print', () => {
        it('manda los bytes tal cual (RAW) a la impresora y avisa "printed"', async () => {
            const printer = new WindowsReceiptPrinter({ name: 'Pensilpos' });
            const printed = jest.fn();
            const failed = jest.fn();
            printer.addEventListener('printed', printed);
            printer.addEventListener('error', failed);
            const data = new Uint8Array([0x1b, 0x40, 0x41]);

            printer.print(data);
            await flush();

            expect(winspool.printRaw).toHaveBeenCalledWith('Pensilpos', 'Ticket Pensil.Pos', data);
            expect(printed).toHaveBeenCalled();
            expect(failed).not.toHaveBeenCalled();
        });

        it('avisa "error" si Windows no pudo imprimir', async () => {
            winspool.printRaw.mockImplementation(() => {
                throw new Error('No se pudo abrir la impresora "Pensilpos"');
            });
            const printer = new WindowsReceiptPrinter({ name: 'Pensilpos' });
            const printed = jest.fn();
            const failed = jest.fn();
            printer.addEventListener('printed', printed);
            printer.addEventListener('error', failed);

            printer.print(new Uint8Array([1]));
            await flush();

            expect(failed).toHaveBeenCalledWith(expect.objectContaining({ message: 'No se pudo abrir la impresora "Pensilpos"' }));
            expect(printed).not.toHaveBeenCalled();
        });

        it('no falla si nadie escucha los avisos', async () => {
            const printer = new WindowsReceiptPrinter({ name: 'Pensilpos' });

            expect(() => printer.print(new Uint8Array([1]))).not.toThrow();
            await flush();
        });
    });
});
