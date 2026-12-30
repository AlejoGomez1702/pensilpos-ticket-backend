const ReceiptPrinterEncoder = require('@point-of-sale/receipt-printer-encoder');
const { createCanvas } = require('canvas');
const config = require('../config/config');

/** A dónde lleva el QR del aviso de Pensil.Pos al final del ticket. */
const AD_URL = 'https://pensildevs.com';

/** Pesos como los ve el cliente: `$12.250`. */
const money = (value) => `$${value.toLocaleString('es-CO')}`;

/**
 * Gramos como kg con tres decimales, como los muestra la báscula: 1250 → "1,250"
 * @param {Number} grams - Peso en gramos
 * @returns {String} kg con coma decimal
 */
const formatKilograms = (grams) =>
    (grams / 1000).toLocaleString('es-CO', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/**
 * Centra el texto y lo rellena con espacios hasta `width`: así la franja negra (texto invertido)
 * ocupa toda la línea y no solo las letras.
 * @param {String} text
 * @param {Number} width - caracteres de la línea
 * @returns {String}
 */
const saleBand = (text, width) => {
    const left = Math.floor((width - text.length) / 2);
    return ' '.repeat(Math.max(0, left)) + text + ' '.repeat(Math.max(0, width - text.length - left));
};

/** Línea punteada del ancho del papel. */
const dashedRule = (encoder) => encoder.line('-'.repeat(config.printer.paper.columns));

/** Una línea con el detalle a la izquierda y el monto a la derecha. */
const amountLine = (encoder, detail, amount) =>
    encoder.table(config.printer.paper.lineTable, [[detail, amount]]);

/**
 * Logo del negocio, centrado arriba (ya viene ajustado a múltiplos de 8 por logo-loader).
 * @param {Object} encoder - Instancia del encoder
 * @param {Object|null} logo - Canvas del logo, o null si el negocio no tiene
 * @returns {Object} encoder actualizado
 */
const buildLogoSection = (encoder, logo) => {
    if (!logo) return encoder;

    return encoder
        .align('center')
        .image(logo, logo.width, logo.height, 'atkinson')
        .newline();
};

/**
 * Construye la sección del encabezado del establecimiento
 * @param {Object} encoder - Instancia del encoder
 * @param {Object} establishment - Información del establecimiento
 * @returns {Object} encoder actualizado
 */
const buildEstablishmentSection = (encoder, establishment) => {
    let ticketEncoder = encoder
        .align('center')
        .font('A')
        .bold(true)
        .size(2, 2)
        .line(establishment.name)
        .size(1, 1)
        .bold(false)
        .line(`NIT: ${establishment.nit}`)
        .line(establishment.address)
        .line(`WhatsApp ${establishment.phone}`);

    if (establishment.email) {
        ticketEncoder = ticketEncoder.line(establishment.email);
    }

    return ticketEncoder.newline();
};

/**
 * Franja negra «DETALLE DE LA VENTA», fecha y hora en una línea, quién atendió y el cliente.
 * @param {Object} encoder - Instancia del encoder
 * @param {Object} metadata - Metadatos del ticket
 * @returns {Object} encoder actualizado
 */
const buildMetadataSection = (encoder, metadata) => {
    let ticketEncoder = encoder
        .align('left')
        .invert(true)
        .bold(true)
        .line(saleBand('DETALLE DE LA VENTA', config.printer.paper.columns))
        .bold(false)
        .invert(false);

    ticketEncoder = amountLine(ticketEncoder, metadata.date, metadata.time);

    if (metadata.waiter) {
        ticketEncoder = ticketEncoder.line(`Atendió: ${metadata.waiter}`);
    }

    if (metadata.clientName) {
        ticketEncoder = ticketEncoder.line(`Cliente: ${metadata.clientName}`);
    }

    return dashedRule(ticketEncoder);
};

/**
 * Cada producto en dos líneas: el nombre completo (ya no se corta) y debajo cantidad × precio y
 * el total. Por peso (SPEC-051) la segunda línea lleva el peso y el precio por kg.
 * @param {Object} encoder - Instancia del encoder
 * @param {Array} products - Lista de productos
 * @returns {Object} encoder actualizado
 */
const buildProductsSection = (encoder, products) => {
    let ticketEncoder = encoder.align('left');

    products.forEach(product => {
        const weighed = product.saleUnit === 'WEIGHT';
        const detail = weighed
            ? `  ${formatKilograms(product.quantity)} kg x ${money(product.unitPrice)}/kg`
            : `  ${product.quantity} x ${money(product.unitPrice)}`;

        ticketEncoder = ticketEncoder
            .bold(true)
            .line(product.name)
            .bold(false);
        ticketEncoder = amountLine(ticketEncoder, detail, money(product.total));

        if (product.note) {
            ticketEncoder = ticketEncoder
                .font('B')
                .line(`  > ${product.note}`)
                .font('A');
        }
    });

    return ticketEncoder;
};

/**
 * Construye la sección de la venta de mesa de billar (opcional)
 * @param {Object} encoder - Instancia del encoder
 * @param {Object} billiard - Datos de la venta de mesa
 * @returns {Object} encoder actualizado
 */
const buildBilliardSection = (encoder, billiard) => {
    return encoder
        .align('left')
        .line(`Mesa: ${billiard.tableName}`)
        .line(`Tiempo: ${billiard.elapsedMinutes} min (${money(billiard.hourlyRate)}/h)`)
        .align('right')
        .line(`Subtotal mesa: ${money(billiard.cost)}`)
        .align('left');
};

/**
 * Resumen antes del total: cuántos productos, domicilio y con qué pagó.
 * @param {Object} encoder - Instancia del encoder
 * @param {Object} ticketData - Datos del ticket
 * @returns {Object} encoder actualizado
 */
const buildSummarySection = (encoder, { metadata, deliveryCost, paymentMethods }) => {
    let ticketEncoder = dashedRule(encoder.align('left'));

    if (metadata.totalArticles) {
        ticketEncoder = amountLine(ticketEncoder, 'Productos', String(metadata.totalArticles));
    }

    if (deliveryCost) {
        ticketEncoder = amountLine(ticketEncoder, 'Domicilio', money(deliveryCost));
    }

    if (paymentMethods?.length) {
        ticketEncoder = ticketEncoder.line(`Pagó con: ${paymentMethods.join(' + ')}`);
    }

    return ticketEncoder.newline();
};

/**
 * El total grande dentro de una franja negra. A doble tamaño caben la mitad de caracteres.
 * @param {Object} encoder - Instancia del encoder
 * @param {Number} total - Total de la venta
 * @returns {Object} encoder actualizado
 */
const buildTotalSection = (encoder, total) => {
    const width = config.printer.paper.columns / 2;
    const amount = money(total);
    const label = 'TOTAL';
    const gap = Math.max(1, width - label.length - amount.length - 2);

    return encoder
        .align('left')
        .invert(true)
        .bold(true)
        .size(2, 2)
        .line(` ${label}${' '.repeat(gap)}${amount} `)
        .size(1, 1)
        .bold(false)
        .invert(false)
        .newline();
};

/**
 * Agradecimiento y código de barras con el número corto de la venta.
 * @param {Object} encoder - Instancia del encoder
 * @param {String|null} saleCode - Número corto de la venta (últimos 10 caracteres del id)
 * @returns {Object} encoder actualizado
 */
const buildThanksSection = (encoder, saleCode) => {
    let ticketEncoder = encoder
        .align('center')
        .bold(true)
        .size(1, 2)
        .line('¡Gracias por su compra!')
        .size(1, 1)
        .bold(false);

    if (saleCode) {
        ticketEncoder = ticketEncoder
            .newline()
            .barcode(saleCode, 'code128', { height: 60, width: 2, text: false })
            .line(`Venta ${saleCode}`);
    }

    return ticketEncoder.newline();
};

/**
 * Aviso de Pensil.Pos en un recuadro y, debajo, el QR que abre pensildevs.com.
 * (La impresora no pone un QR dentro de un recuadro ni al lado de un texto.)
 * @param {Object} encoder - Instancia del encoder
 * @returns {Object} encoder actualizado
 */
const buildFooterSection = (encoder) => {
    return encoder
        .align('center')
        .box({ style: 'single', align: 'center', paddingLeft: 1, paddingRight: 1 }, (box) => box
            .line('¿Tienes un negocio? Vende fácil con')
            .bold(true)
            .size(1, 2)
            .line('Pensil.Pos')
            .size(1, 1)
            .bold(false)
            .line('Hecho por Pensil.Devs')
            .bold(true)
            .text('pensildevs.com')
            .bold(false))
        .align('center')
        .qrcode(AD_URL, { model: 2, size: 5, errorlevel: 'm' });
};

/**
 * Construye el ticket completo (diseño B)
 * @param {Object} ticketData - Datos del ticket desde req.ticket, más `logo` (canvas o null)
 * @returns {Uint8Array} Datos codificados del ticket
 */
const buildTicket = (ticketData) => {
    const encoder = new ReceiptPrinterEncoder({
        language: 'esc-pos',
        columns: config.printer.paper.columns,
        feedBeforeCut: 4,
        createCanvas: createCanvas
    });

    let ticketEncoder = encoder
        .initialize()
        .codepage('auto')
        // Fuerza el envío de initialize()/codepage() antes de imprimir cualquier
        // línea. Sin esto, esos comandos quedan pendientes junto con el primer
        // .align('center'), y al llegar ESC@ a la impresora esta limpia su buffer
        // y descarta el padding de centrado, dejando el nombre del establecimiento
        // pegado a la izquierda.
        .newline();

    // [1] Logo del negocio (si lo tiene)
    ticketEncoder = buildLogoSection(ticketEncoder, ticketData.logo);

    // [2] Información del establecimiento
    ticketEncoder = buildEstablishmentSection(ticketEncoder, ticketData.establishment);

    // [3] Franja «DETALLE DE LA VENTA», fecha, quién atendió y cliente
    ticketEncoder = buildMetadataSection(ticketEncoder, ticketData.metadata);

    // [4] Productos (opcional, puede ser una venta de solo tiempo)
    if (ticketData.products.length > 0) {
        ticketEncoder = buildProductsSection(ticketEncoder, ticketData.products);
    }

    // [5] Venta de mesa de billar (opcional)
    if (ticketData.billiard) {
        ticketEncoder = buildBilliardSection(ticketEncoder, ticketData.billiard);
    }

    // [6] Resumen: productos, domicilio, medio de pago
    ticketEncoder = buildSummarySection(ticketEncoder, ticketData);

    // [7] Total en franja negra
    ticketEncoder = buildTotalSection(ticketEncoder, ticketData.total);

    // [8] Gracias y código de barras de la venta
    ticketEncoder = buildThanksSection(ticketEncoder, ticketData.saleCode);

    // [9] Aviso de Pensil.Pos con QR
    ticketEncoder = buildFooterSection(ticketEncoder);

    // [10] Finalizar y codificar
    return ticketEncoder.cut().encode();
};

module.exports = {
    AD_URL,
    saleBand,
    buildTicket,
    buildLogoSection,
    buildEstablishmentSection,
    buildMetadataSection,
    buildProductsSection,
    buildBilliardSection,
    buildSummarySection,
    buildTotalSection,
    buildThanksSection,
    buildFooterSection
};
