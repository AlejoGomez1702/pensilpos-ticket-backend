/**
 * winspool habla con la impresión de Windows (winspool.drv) por koffi, sin compilar nada.
 * Aquí se reemplaza koffi por un doble que registra cada llamada, como haría Windows.
 */
const calls = [];
const windows = {
    openOk: true,
    startDocId: 7,
    written: null,
    printers: ['Pensilpos', 'Microsoft Print to PDF'],
};

const fakeFunctions = {
    OpenPrinterW: (name, handleOut) => {
        calls.push(['OpenPrinterW', name]);
        if (!windows.openOk) return 0;
        handleOut[0] = { handle: name };
        return 1;
    },
    StartDocPrinterW: (handle, level, docInfo) => {
        calls.push(['StartDocPrinterW', level, docInfo]);
        return windows.startDocId;
    },
    StartPagePrinter: () => (calls.push(['StartPagePrinter']), 1),
    WritePrinter: (handle, buffer, length, writtenOut) => {
        calls.push(['WritePrinter', Buffer.from(buffer), length]);
        writtenOut[0] = windows.written ?? length;
        return 1;
    },
    EndPagePrinter: () => (calls.push(['EndPagePrinter']), 1),
    EndDocPrinter: () => (calls.push(['EndDocPrinter']), 1),
    ClosePrinter: () => (calls.push(['ClosePrinter']), 1),
    EnumPrintersW: (flags, name, level, buffer, size, neededOut, returnedOut) => {
        calls.push(['EnumPrintersW', flags, level, size]);
        if (!buffer) {
            neededOut[0] = 64;
            return 0;
        }
        returnedOut[0] = windows.printers.length;
        return 1;
    },
};

jest.mock('koffi', () => ({
    load: jest.fn(() => ({
        func: jest.fn((signature) => {
            const name = Object.keys(fakeFunctions).find((fn) => signature.includes(` ${fn}(`));
            if (!name) throw new Error(`Firma desconocida: ${signature}`);
            return (...args) => fakeFunctions[name](...args);
        }),
    })),
    opaque: jest.fn(() => 'opaque'),
    pointer: jest.fn(() => 'HANDLE'),
    struct: jest.fn((name) => name),
    array: jest.fn((type, length) => ({ type, length })),
    decode: jest.fn((buffer, { length }) =>
        windows.printers.slice(0, length).map((pPrinterName) => ({ pPrinterName }))
    ),
}));

const koffi = require('koffi');
const { listPrinterNames, printRaw } = require('../../src/printer/winspool');

describe('winspool', () => {
    beforeEach(() => {
        calls.length = 0;
        windows.openOk = true;
        windows.startDocId = 7;
        windows.written = null;
    });

    it('carga winspool.drv una sola vez', () => {
        listPrinterNames();
        printRaw('Pensilpos', 'Ticket', new Uint8Array([1]));

        expect(koffi.load).toHaveBeenCalledTimes(1);
        expect(koffi.load).toHaveBeenCalledWith('winspool.drv');
    });

    describe('printRaw', () => {
        it('abre la impresora, manda los bytes como RAW en un documento y la cierra', () => {
            const data = new Uint8Array([0x1b, 0x40, 0x41, 0x0a]);

            printRaw('Pensilpos', 'Ticket Pensil.Pos', data);

            expect(calls.map(([name]) => name)).toEqual([
                'OpenPrinterW',
                'StartDocPrinterW',
                'StartPagePrinter',
                'WritePrinter',
                'EndPagePrinter',
                'EndDocPrinter',
                'ClosePrinter',
            ]);
            expect(calls[0][1]).toBe('Pensilpos');
            expect(calls[1]).toEqual(['StartDocPrinterW', 1, { pDocName: 'Ticket Pensil.Pos', pOutputFile: null, pDatatype: 'RAW' }]);
            expect(calls[3][1]).toEqual(Buffer.from(data));
            expect(calls[3][2]).toBe(4);
        });

        it('falla con un mensaje en español si no puede abrir la impresora', () => {
            windows.openOk = false;

            expect(() => printRaw('Pensilpos', 'Ticket', new Uint8Array([1]))).toThrow(
                'No se pudo abrir la impresora "Pensilpos"'
            );
            expect(calls.map(([name]) => name)).toEqual(['OpenPrinterW']);
        });

        it('si Windows no acepta el documento, cierra la impresora igual', () => {
            windows.startDocId = 0;

            expect(() => printRaw('Pensilpos', 'Ticket', new Uint8Array([1]))).toThrow(
                'Windows no aceptó el documento para "Pensilpos"'
            );
            expect(calls.map(([name]) => name).at(-1)).toBe('ClosePrinter');
        });

        it('si no se escribieron todos los bytes, cierra el documento y la impresora y avisa', () => {
            windows.written = 2;

            expect(() => printRaw('Pensilpos', 'Ticket', new Uint8Array([1, 2, 3]))).toThrow(
                'La impresora "Pensilpos" recibió 2 de 3 bytes'
            );
            expect(calls.map(([name]) => name).slice(-3)).toEqual(['EndPagePrinter', 'EndDocPrinter', 'ClosePrinter']);
        });
    });

    describe('listPrinterNames', () => {
        it('pregunta primero el tamaño y luego lee los nombres (locales y de red)', () => {
            expect(listPrinterNames()).toEqual(['Pensilpos', 'Microsoft Print to PDF']);

            const enumCalls = calls.filter(([name]) => name === 'EnumPrintersW');
            expect(enumCalls).toEqual([
                ['EnumPrintersW', 0x2 | 0x4, 4, 0],
                ['EnumPrintersW', 0x2 | 0x4, 4, 64],
            ]);
        });

        it('falla con un mensaje en español si Windows no puede listarlas', () => {
            const original = fakeFunctions.EnumPrintersW;
            fakeFunctions.EnumPrintersW = (flags, name, level, buffer, size, neededOut) => {
                neededOut[0] = 64;
                return 0;
            };

            try {
                expect(() => listPrinterNames()).toThrow('Windows no pudo listar las impresoras');
            } finally {
                fakeFunctions.EnumPrintersW = original;
            }
        });

        it('si Windows responde sin impresoras en la segunda llamada, la lista queda vacía', () => {
            const original = fakeFunctions.EnumPrintersW;
            fakeFunctions.EnumPrintersW = (flags, name, level, buffer, size, neededOut, returnedOut) => {
                neededOut[0] = 64;
                returnedOut[0] = 0;
                return 1;
            };

            try {
                expect(listPrinterNames()).toEqual([]);
            } finally {
                fakeFunctions.EnumPrintersW = original;
            }
        });

        it('sin impresoras instaladas devuelve una lista vacía', () => {
            const previous = windows.printers;
            windows.printers = [];
            fakeFunctions.EnumPrintersW = (flags, name, level, buffer, size, neededOut, returnedOut) => {
                neededOut[0] = 0;
                returnedOut[0] = 0;
                return 1;
            };

            try {
                expect(listPrinterNames()).toEqual([]);
            } finally {
                windows.printers = previous;
            }
        });
    });
});
