/**
 * Impresión de Windows (winspool.drv) llamada con koffi, que trae binarios listos para cada versión
 * de Node: no hay que compilar nada en el PC del negocio (la librería anterior, nativa, no compila
 * en Node 24 ni 26). Solo funciona en Windows; se carga la primera vez que se usa.
 *
 * Los bytes ESC/POS se mandan como un documento RAW: Windows no los toca y llegan tal cual.
 */

/** Impresoras instaladas en el equipo y las de red conectadas. */
const PRINTER_ENUM_LOCAL = 0x2;
const PRINTER_ENUM_CONNECTIONS = 0x4;
/** PRINTER_INFO_4: solo nombre, servidor y atributos (lo más liviano). */
const PRINTER_INFO_LEVEL = 4;
/** DOC_INFO_1 */
const DOC_INFO_LEVEL = 1;

let api = null;

const loadApi = () => {
    if (api) return api;

    const koffi = require('koffi');
    const lib = koffi.load('winspool.drv');

    koffi.pointer('HANDLE', koffi.opaque());
    const DOC_INFO_1W = koffi.struct('DOC_INFO_1W', {
        pDocName: 'str16',
        pOutputFile: 'str16',
        pDatatype: 'str16',
    });
    const PRINTER_INFO_4W = koffi.struct('PRINTER_INFO_4W', {
        pPrinterName: 'str16',
        pServerName: 'str16',
        Attributes: 'uint32',
    });

    // En Windows BOOL es un entero de 4 bytes: se declara como int.
    api = {
        koffi,
        PRINTER_INFO_4W,
        DOC_INFO_1W,
        OpenPrinterW: lib.func('int __stdcall OpenPrinterW(str16 pPrinterName, _Out_ HANDLE *phPrinter, void *pDefault)'),
        ClosePrinter: lib.func('int __stdcall ClosePrinter(HANDLE hPrinter)'),
        StartDocPrinterW: lib.func('uint32 __stdcall StartDocPrinterW(HANDLE hPrinter, uint32 Level, DOC_INFO_1W *pDocInfo)'),
        EndDocPrinter: lib.func('int __stdcall EndDocPrinter(HANDLE hPrinter)'),
        StartPagePrinter: lib.func('int __stdcall StartPagePrinter(HANDLE hPrinter)'),
        EndPagePrinter: lib.func('int __stdcall EndPagePrinter(HANDLE hPrinter)'),
        WritePrinter: lib.func('int __stdcall WritePrinter(HANDLE hPrinter, void *pBuf, uint32 cbBuf, _Out_ uint32 *pcWritten)'),
        EnumPrintersW: lib.func('int __stdcall EnumPrintersW(uint32 Flags, str16 Name, uint32 Level, void *pPrinterEnum, uint32 cbBuf, _Out_ uint32 *pcbNeeded, _Out_ uint32 *pcReturned)'),
    };
    return api;
};

/**
 * Nombres de las impresoras de Windows (locales y de red conectadas).
 * @returns {string[]}
 */
const listPrinterNames = () => {
    const win = loadApi();
    const flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
    const needed = [0];
    const returned = [0];

    // Primera llamada sin espacio: Windows dice cuántos bytes necesita.
    win.EnumPrintersW(flags, null, PRINTER_INFO_LEVEL, null, 0, needed, returned);
    if (!needed[0]) return [];

    const buffer = Buffer.alloc(needed[0]);
    if (!win.EnumPrintersW(flags, null, PRINTER_INFO_LEVEL, buffer, buffer.length, needed, returned)) {
        throw new Error('Windows no pudo listar las impresoras');
    }
    if (!returned[0]) return [];

    return win.koffi
        .decode(buffer, win.koffi.array(win.PRINTER_INFO_4W, returned[0]))
        .map(({ pPrinterName }) => pPrinterName);
};

/**
 * Manda los bytes a la impresora como un documento RAW. Siempre cierra lo que abrió.
 * @param {string} printerName - nombre de la impresora en Windows
 * @param {string} documentName - nombre del trabajo en la cola de impresión
 * @param {Uint8Array} data - bytes ESC/POS
 */
const printRaw = (printerName, documentName, data) => {
    const win = loadApi();
    const handleOut = [null];

    if (!win.OpenPrinterW(printerName, handleOut, null)) {
        throw new Error(`No se pudo abrir la impresora "${printerName}"`);
    }
    const handle = handleOut[0];

    try {
        const docInfo = { pDocName: documentName, pOutputFile: null, pDatatype: 'RAW' };
        if (!win.StartDocPrinterW(handle, DOC_INFO_LEVEL, docInfo)) {
            throw new Error(`Windows no aceptó el documento para "${printerName}"`);
        }

        try {
            win.StartPagePrinter(handle);
            const bytes = Buffer.from(data);
            const written = [0];
            const ok = win.WritePrinter(handle, bytes, bytes.length, written);
            win.EndPagePrinter(handle);

            if (!ok || written[0] !== bytes.length) {
                throw new Error(`La impresora "${printerName}" recibió ${written[0]} de ${bytes.length} bytes`);
            }
        } finally {
            win.EndDocPrinter(handle);
        }
    } finally {
        win.ClosePrinter(handle);
    }
};

module.exports = { listPrinterNames, printRaw };
