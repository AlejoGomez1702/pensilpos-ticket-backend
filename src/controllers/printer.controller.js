const { WindowsReceiptPrinter } = require('../printer/windows-receipt-printer');
const { request, response } = require('express');
const { sendToPrinter } = require('../helpers/printer.helper');
const { buildTicket } = require('../helpers/ticket-builder.helper');
const { buildKitchenTicket } = require('../helpers/kitchen-ticket-builder.helper');
const { clearPrintQueue } = require('../helpers/printer-queue.helper');
const { buildOpenCashDrawer } = require('../helpers/cash-drawer.helper');
const { loadLogo } = require('../helpers/logo-loader.helper');

// Semáforo simple para evitar impresiones concurrentes
let printLock = Promise.resolve();

/**
 * Ejecuta la tarea cuando terminen las impresiones anteriores
 * @param {Function} task - Tarea de impresión
 * @returns {Promise} Resultado de la tarea (rechaza si la tarea falla)
 */
const withPrintLock = (task) => {
    const run = printLock.then(task);
    // La cola sigue encadenada aunque esta impresión falle: el error solo lo recibe
    // quien pidió esta impresión, no las siguientes.
    printLock = run.catch(() => {});
    return run;
};

const printTicket = async( req = request, res = response ) => {

    const { printer } = req.ticket;

    try {
        // [1] Logo del negocio (si no carga, el ticket sale sin logo) y construir ticket (no requiere lock)
        const logo = await loadLogo(req.ticket.establishment?.logoUrl);
        const data = buildTicket({ ...req.ticket, logo });
        console.log(`📄 Datos generados: ${data.length} bytes`);

        // [2] Esperar turno y ejecutar impresión de forma secuencial
        await withPrintLock(async () => {
            // [2.1] Inicializar impresora
            const receiptPrinter = new WindowsReceiptPrinter({ name: printer.name });

            // [2.2] Imprimir ticket
            await sendToPrinter(receiptPrinter, data);

            // [2.3] Limpiar cola en background (sin await) para prevenir acumulación futura
            clearPrintQueue(printer.name).catch(err => 
                console.warn('Error limpiando cola:', err.message)
            );
        });

        return res.json({
            ok: true,
            msg: 'Ticket impreso correctamente',
            printer: printer.name,
            bytes: data.length
        });

    } catch (error) {
        console.error('✗ Error al imprimir ticket:', error);
        console.error('✗ Stack trace:', error.stack);
        
        return res.status(500).json({
            ok: false,
            msg: 'Error al imprimir el ticket',
            error: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
}

const printKitchenTicket = async( req = request, res = response ) => {

    const { printer } = req.ticket;

    try {
        // [1] Construir ticket de cocina (no requiere lock)
        const data = buildKitchenTicket(req.ticket);
        console.log(`🍳 Ticket de cocina generado: ${data.length} bytes`);

        // [2] Esperar turno y ejecutar impresión de forma secuencial
        await withPrintLock(async () => {
            // [2.1] Inicializar impresora
            const receiptPrinter = new WindowsReceiptPrinter({ name: printer.name });

            // [2.2] Imprimir ticket de cocina
            await sendToPrinter(receiptPrinter, data);

            // [2.3] Limpiar cola en background (sin await) para prevenir acumulación futura
            clearPrintQueue(printer.name).catch(err => 
                console.warn('Error limpiando cola:', err.message)
            );
        });

        return res.json({
            ok: true,
            msg: 'Ticket de cocina impreso correctamente',
            printer: printer.name,
            bytes: data.length
        });

    } catch (error) {
        console.error('✗ Error al imprimir ticket de cocina:', error);
        console.error('✗ Stack trace:', error.stack);
        
        return res.status(500).json({
            ok: false,
            msg: 'Error al imprimir el ticket de cocina',
            error: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
}

/**
 * Abre el cajón de dinero conectado a la impresora (pulso ESC/POS, sin imprimir nada).
 * Pasa por la misma cola que los tickets para no mezclar bytes con una impresión en curso.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
const openCashDrawer = async( req, res ) => {

    const { printer } = req.ticket;

    try {
        const data = buildOpenCashDrawer();

        await withPrintLock(async () => {
            const receiptPrinter = new WindowsReceiptPrinter({ name: printer.name });

            await sendToPrinter(receiptPrinter, data);

            clearPrintQueue(printer.name).catch(err =>
                console.warn('Error limpiando cola:', err.message)
            );
        });

        return res.json({
            ok: true,
            msg: 'Cajón de dinero abierto',
            printer: printer.name
        });

    } catch (error) {
        console.error('✗ Error al abrir el cajón de dinero:', error);

        return res.status(500).json({
            ok: false,
            msg: 'No fue posible abrir el cajón de dinero',
            error: error.message
        });
    }
}

module.exports = {
    printTicket,
    printKitchenTicket,
    openCashDrawer
};