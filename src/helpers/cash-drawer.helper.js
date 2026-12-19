const ReceiptPrinterEncoder = require('@point-of-sale/receipt-printer-encoder');

/**
 * Construye el comando ESC/POS que abre el cajón de dinero conectado a la impresora:
 * un pulso al pin 2 del conector (ESC p 0, 100 ms encendido, 500 ms apagado).
 * Solo el pulso: sin initialize(), que agrega un salto de línea y haría avanzar el papel.
 * @returns {Uint8Array} Bytes a enviar a la impresora
 */
const buildOpenCashDrawer = () => new ReceiptPrinterEncoder({ language: 'esc-pos' })
    .pulse(0, 100, 500)
    .encode();

module.exports = {
    buildOpenCashDrawer
};
