const winspool = require('./winspool');

/** Nombre del trabajo que se ve en la cola de impresión de Windows. */
const DOCUMENT_NAME = 'Ticket Pensil.Pos';

/**
 * La impresora térmica por la impresión de Windows. Misma forma que tenía
 * @point-of-sale/system-receipt-printer (getPrinters, print y los avisos 'printed' y 'error'),
 * así el resto del servicio no cambia.
 */
class WindowsReceiptPrinter {
    /** @returns {{ name: string }[]} */
    static getPrinters() {
        return winspool.listPrinterNames().map((name) => ({ name }));
    }

    /** @param {{ name: string }} options */
    constructor({ name }) {
        this.name = name;
        this.listeners = {};
    }

    /**
     * @param {'printed' | 'error'} event
     * @param {Function} handler
     */
    addEventListener(event, handler) {
        this.listeners[event] = handler;
    }

    /**
     * Manda el ticket. El resultado llega por los avisos, como con la librería anterior.
     * @param {Uint8Array} data - bytes ESC/POS
     */
    print(data) {
        try {
            winspool.printRaw(this.name, DOCUMENT_NAME, data);
            setImmediate(() => this.listeners.printed?.());
        } catch (error) {
            setImmediate(() => this.listeners.error?.(error));
        }
    }
}

module.exports = { WindowsReceiptPrinter };
