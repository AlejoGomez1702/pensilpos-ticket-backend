const ReceiptPrinterEncoder = require('@point-of-sale/receipt-printer-encoder');
const { createCanvas } = require('canvas');
const {
    buildTicket,
    buildEstablishmentSection,
    buildProductsSection,
    buildLogoSection,
    PENSILPOS_URL,
} = require('../../src/helpers/ticket-builder.helper');
const art = require('../../src/helpers/ticket-art.helper');
const config = require('../../src/config/config');

// Los textos ASCII viajan tal cual dentro de los bytes ESC/POS.
const toText = (data) => Buffer.from(data).toString('latin1');
const GS = 0x1d;
const ESC = 0x1b;

/** Cuántas imágenes (ESC * 33, una por cada banda de 24 puntos) lleva el ticket. */
const imageCommands = (data) => {
    const bytes = Array.from(data);
    return bytes.filter((byte, i) => byte === ESC && bytes[i + 1] === 0x2a && bytes[i + 2] === 0x21).length;
};

/** ¿Aparece esta secuencia de bytes dentro de los datos? */
const containsBytes = (data, sequence) => {
    const bytes = Array.from(data);
    return bytes.some((_, i) => sequence.every((byte, j) => bytes[i + j] === byte));
};

const createTicketData = (overrides = {}) => ({
    establishment: { name: 'El Sultan', nit: '123-4', phone: '3001234567', email: null, address: 'Cali', logoUrl: null, storeUrl: null },
    metadata: { date: '07/10/2026', time: '10:30 a. m.', waiter: 'Luis', clientName: null, totalArticles: 2 },
    products: [{ name: 'Perro Ranchero', quantity: 2, unitPrice: 15000, total: 30000, note: null }],
    billiard: null,
    total: 30000,
    deliveryCost: null,
    paymentMethods: [],
    saleCode: null,
    logo: null,
    ...overrides,
});

describe('ticket-builder.helper (diseño B)', () => {
    describe('encabezado del negocio', () => {
        it('imprime el nombre y los datos de contacto del negocio', () => {
            const text = toText(buildTicket(createTicketData({
                establishment: { name: 'El Sultan', nit: '123-4', phone: '3001234567', email: 'caja@sultan.com', address: 'Cali' },
            })));

            expect(text).toContain('El Sultan');
            expect(text).toContain('NIT: 123-4');
            expect(text).toContain('Cali');
            expect(text).toContain('WhatsApp 3001234567');
            expect(text).toContain('caja@sultan.com');
        });

        it('sin logo imprime el nombre del negocio en texto', () => {
            const logoSpy = jest.spyOn(ReceiptPrinterEncoder.prototype, 'image');

            const text = toText(buildTicket(createTicketData()));

            expect(text).toContain('El Sultan');
            // Las imágenes del ticket sin logo son solo las franjas y los QR, nunca un logo.
            expect(logoSpy.mock.calls.every(([, , , algorithm]) => algorithm !== 'atkinson')).toBe(true);
        });

        it('con logo no repite el nombre en texto: el logo ya lo dice', () => {
            const text = toText(buildTicket(createTicketData({ logo: createCanvas(64, 32) })));

            expect(text).not.toContain('El Sultan');
            expect(text).toContain('NIT: 123-4');
        });

        it('por defecto el encabezado lleva el nombre del negocio', () => {
            const encoder = new ReceiptPrinterEncoder({ columns: config.printer.paper.columns });
            const lineSpy = jest.spyOn(encoder, 'line');

            buildEstablishmentSection(encoder, createTicketData().establishment);

            expect(lineSpy).toHaveBeenCalledWith('El Sultan');
        });

        it('no deja una línea en blanco entre el logo y los datos del negocio', () => {
            const encoder = new ReceiptPrinterEncoder({ columns: config.printer.paper.columns, createCanvas });
            const newlineSpy = jest.spyOn(encoder, 'newline');

            buildLogoSection(encoder, createCanvas(64, 32));

            expect(newlineSpy).not.toHaveBeenCalled();
        });

        it('el logo no suma papel arriba: antes de él va un solo salto de línea, como sin logo', () => {
            const withLogo = Buffer.from(buildTicket(createTicketData({ logo: createCanvas(64, 32) })));
            const firstImage = withLogo.indexOf(Buffer.from([ESC, 0x2a, 0x21]));

            expect([...withLogo.subarray(0, firstImage)].filter((byte) => byte === 0x0a)).toHaveLength(1);
        });

        it('imprime el logo centrado arriba cuando viene en los datos', () => {
            const logo = createCanvas(64, 32);
            const encoder = new ReceiptPrinterEncoder({ columns: config.printer.paper.columns, createCanvas });
            const imageSpy = jest.spyOn(encoder, 'image');

            buildLogoSection(encoder, logo);

            expect(imageSpy).toHaveBeenCalledWith(logo, 64, 32, 'atkinson');
        });

        it('el ticket con logo lleva el comando de imagen', () => {
            const data = buildTicket(createTicketData({ logo: createCanvas(64, 32) }));

            expect(containsBytes(data, [ESC, 0x2a, 0x21])).toBe(true);
        });
    });

    describe('detalle de la venta', () => {
        it('separa el detalle con una franja negra sólida dibujada, de todo el ancho del papel', () => {
            const bandSpy = jest.spyOn(art, 'drawBand');

            const data = buildTicket(createTicketData());

            expect(bandSpy).toHaveBeenCalledWith('DETALLE DE LA VENTA', { width: config.printer.paper.dots });
            // Ya no usa el texto invertido de la impresora (GS B), que salía con textura.
            expect(containsBytes(data, [GS, 0x42, 0x01])).toBe(false);
        });

        it('muestra fecha, hora, quién atendió y el cliente si lo hay', () => {
            const text = toText(buildTicket(createTicketData({
                metadata: { date: '07/10/2026', time: '10:30 a. m.', waiter: 'Luis', clientName: 'Ana', totalArticles: 2 },
            })));

            expect(text).toContain('07/10/2026');
            expect(text).toContain('10:30 a. m.');
            expect(text).toMatch(/Atendi.: Luis/);
            expect(text).toContain('Cliente: Ana');
        });

        it('pone cada producto en dos líneas: el nombre completo y debajo cantidad, precio y total', () => {
            const encoder = new ReceiptPrinterEncoder({ columns: config.printer.paper.columns });
            const tableSpy = jest.spyOn(encoder, 'table');
            const lineSpy = jest.spyOn(encoder, 'line');

            buildProductsSection(encoder, [
                { name: 'Aguila Light Botella 330', quantity: 1, unitPrice: 5000, total: 5000, note: null },
            ]);

            expect(lineSpy).toHaveBeenCalledWith('Aguila Light Botella 330');
            expect(tableSpy).toHaveBeenCalledWith(config.printer.paper.lineTable, [['  1 x $5.000', '$5.000']]);
        });

        it('imprime la nota del producto debajo', () => {
            const text = toText(buildTicket(createTicketData({
                products: [{ name: 'Perro', quantity: 1, unitPrice: 15000, total: 15000, note: 'sin cebolla' }],
            })));

            expect(text).toContain('> sin cebolla');
        });

        it('muestra cuántos productos lleva y con qué pagó', () => {
            const text = toText(buildTicket(createTicketData({ paymentMethods: ['Efectivo', 'Nequi'] })));

            expect(text).toContain('Productos');
            expect(text).toMatch(/Productos\s+2/);
            expect(text).toMatch(/Pag. con: Efectivo \+ Nequi/);
        });

        it('omite quién atendió y la cuenta de productos cuando no vienen', () => {
            const text = toText(buildTicket(createTicketData({
                metadata: { date: '07/10/2026', time: '10:30 a. m.', waiter: null, clientName: null, totalArticles: 0 },
            })));

            expect(text).not.toMatch(/Atendi/);
            expect(text).not.toContain('Productos');
        });

        it('no muestra "Pagó con" cuando la venta no trae medio de pago (fiada)', () => {
            const text = toText(buildTicket(createTicketData({ paymentMethods: [] })));

            expect(text).not.toMatch(/Pag. con/);
        });

        it('muestra el domicilio y la mesa de billar cuando vienen', () => {
            const text = toText(buildTicket(createTicketData({
                billiard: { tableName: 'Mesa 3', elapsedMinutes: 90, hourlyRate: 10000, cost: 15000 },
                deliveryCost: 5000,
            })));

            expect(text).toContain('Mesa: Mesa 3');
            expect(text).toContain('Tiempo: 90 min ($10.000/h)');
            expect(text).toContain('Subtotal mesa: $15.000');
            expect(text).toMatch(/Domicilio\s+\$5\.000/);
        });

        it('omite los productos en una venta de solo tiempo', () => {
            const text = toText(buildTicket(createTicketData({
                products: [],
                billiard: { tableName: 'Mesa 3', elapsedMinutes: 60, hourlyRate: 10000, cost: 10000 },
                total: 10000,
            })));

            expect(text).not.toContain('Perro');
            expect(text).toContain('Mesa: Mesa 3');
        });

        it('imprime el total grande dentro de una franja negra sólida dibujada', () => {
            const totalSpy = jest.spyOn(art, 'drawTotalBand');

            buildTicket(createTicketData());

            expect(totalSpy).toHaveBeenCalledWith('$30.000', { width: config.printer.paper.dots });
        });
    });

    describe('cierre', () => {
        it('agradece la compra', () => {
            expect(toText(buildTicket(createTicketData()))).toContain('Gracias por su compra!');
        });

        it('imprime el código de barras de la venta con su número debajo', () => {
            const data = buildTicket(createTicketData({ saleCode: '6A1F3C9E2B' }));

            // GS k: comando de código de barras
            expect(containsBytes(data, [GS, 0x6b])).toBe(true);
            expect(toText(data)).toContain('6A1F3C9E2B');
            expect(toText(data)).toContain('Venta 6A1F3C9E2B');
        });

        it('no imprime código de barras si la venta no tiene número', () => {
            const data = buildTicket(createTicketData({ saleCode: null }));

            expect(containsBytes(data, [GS, 0x6b])).toBe(false);
        });

        it('cierra con dos QR lado a lado: la tienda del negocio y Pensil.Pos', () => {
            const panelSpy = jest.spyOn(art, 'drawQrPanel');
            const establishment = { ...createTicketData().establishment, storeUrl: 'https://tequilazo.pensilpos.com' };

            const text = toText(buildTicket(createTicketData({ establishment })));

            expect(panelSpy).toHaveBeenCalledWith(
                [
                    { url: 'https://tequilazo.pensilpos.com', caption: ['Conoce nuestros', 'productos'] },
                    { url: PENSILPOS_URL, caption: ['Hecho con', 'Pensil.Pos'] },
                ],
                { width: config.printer.paper.dots }
            );
            expect(PENSILPOS_URL).toBe('https://pensilpos.com');
            // Ya no lleva el recuadro grande «¿Tienes un negocio?…»
            expect(text).not.toMatch(/Tienes un negocio/);
        });

        it('sin tienda en línea deja solo el QR de Pensil.Pos', () => {
            const panelSpy = jest.spyOn(art, 'drawQrPanel');

            buildTicket(createTicketData());

            expect(panelSpy).toHaveBeenCalledWith(
                [{ url: PENSILPOS_URL, caption: ['Hecho con', 'Pensil.Pos'] }],
                { width: config.printer.paper.dots }
            );
        });

        it('las franjas y los QR se imprimen como imágenes de todo el ancho', () => {
            const imageSpy = jest.spyOn(ReceiptPrinterEncoder.prototype, 'image');

            buildTicket(createTicketData());

            const widths = imageSpy.mock.calls.map(([, width]) => width);
            expect(widths).toEqual([576, 576, 576]);
        });

        it('corta el papel al final', () => {
            const data = buildTicket(createTicketData());

            expect(containsBytes(data, [GS, 0x56])).toBe(true);
            expect(data[0]).toBe(ESC);
        });
    });
});

describe('ticket-builder.helper: productos por peso (SPEC-051 CA-17)', () => {
    const apple = { name: 'Manzana Roja', quantity: 1250, saleUnit: 'WEIGHT', unitPrice: 9800, total: 12250, note: null };

    it('imprime el peso en kg, el precio por kg y el total de la línea', () => {
        const text = toText(buildTicket(createTicketData({ products: [apple], total: 12250 })));

        expect(text).toContain('Manzana Roja');
        expect(text).toContain('1,250 kg x $9.800/kg');
        expect(text).toContain('$12.250');
    });

    it('la línea de detalle de un producto por peso lleva el peso y el precio por kg', () => {
        const encoder = new ReceiptPrinterEncoder({ columns: config.printer.paper.columns });
        const tableSpy = jest.spyOn(encoder, 'table');

        buildProductsSection(encoder, [apple]);

        expect(tableSpy).toHaveBeenCalledWith(config.printer.paper.lineTable, [
            ['  1,250 kg x $9.800/kg', '$12.250'],
        ]);
    });
});
