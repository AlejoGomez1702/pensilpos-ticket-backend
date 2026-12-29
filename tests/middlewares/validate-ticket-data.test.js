const { validateTicketData } = require('../../src/middlewares/validate-ticket-data');

const createReq = (body) => ({ body, ticket: { printer: { name: 'Pensilpos' } } });

describe('validateTicketData', () => {
    it('transforma el body de la venta al formato del ticket', () => {
        const req = createReq({
            establishment_name: 'El Sultan',
            establishment_nit: '123-4',
            establishment_phone: '3001234567',
            establishment_email: 'caja@sultan.com',
            establishment_address: 'Cali',
            waiter_name: 'Luis',
            sale_data: {
                products: [
                    { product_name: 'Perro', count: 2, sale_price: 15000, total_item_value: 30000, product_note: 'sin cebolla' },
                    { product_name: 'Gaseosa', count: 1, sale_price: 4000, total_item_value: 4000 },
                ],
                notes: 'Mesa del fondo',
                total: 34000,
                delivery_cost: 5000,
                client: { name: 'Ana' },
            },
        });
        const next = jest.fn();

        validateTicketData(req, {}, next);

        expect(req.ticket.printer).toEqual({ name: 'Pensilpos' });
        expect(req.ticket.establishment).toEqual({
            name: 'El Sultan', nit: '123-4', phone: '3001234567', email: 'caja@sultan.com', address: 'Cali',
        });
        expect(req.ticket.products).toEqual([
            { name: 'Perro', quantity: 2, unitPrice: 15000, total: 30000, note: 'sin cebolla' },
            { name: 'Gaseosa', quantity: 1, unitPrice: 4000, total: 4000, note: null },
        ]);
        expect(req.ticket.metadata).toEqual(expect.objectContaining({
            waiter: 'Luis', observations: 'Mesa del fondo', totalArticles: 3, clientName: 'Ana',
        }));
        expect(req.ticket.total).toBe(34000);
        expect(req.ticket.deliveryCost).toBe(5000);
        expect(req.ticket.billiard).toBeNull();
        expect(next).toHaveBeenCalled();
    });

    it('aplica valores por defecto a los datos opcionales del establecimiento', () => {
        const req = createReq({ establishment_name: 'El Sultan', waiter_name: 'Luis', sale_data: { products: [], total: 0 } });

        validateTicketData(req, {}, jest.fn());

        expect(req.ticket.establishment).toEqual({
            name: 'El Sultan', nit: 'xxx.xxx.xxx-x', phone: '3xx-xxx-xxxx', email: null, address: 'Colombia',
        });
        expect(req.ticket.metadata.clientName).toBeNull();
        expect(req.ticket.deliveryCost).toBeNull();
    });

    it('calcula el costo de una venta de billar a partir de la tarifa y los minutos', () => {
        const req = createReq({
            establishment_name: 'El Sultan',
            waiter_name: 'Luis',
            sale_data: {
                total: 15000,
                billiard_sale: { table_name: 'Mesa 3', elapsed_minutes: 90, hourly_rate: 10000 },
            },
        });

        validateTicketData(req, {}, jest.fn());

        expect(req.ticket.products).toEqual([]);
        expect(req.ticket.metadata.totalArticles).toBe(0);
        expect(req.ticket.billiard).toEqual({ tableName: 'Mesa 3', elapsedMinutes: 90, hourlyRate: 10000, cost: 15000 });
    });
});

describe('validateTicketData: productos por peso (SPEC-051)', () => {
    it('marca la línea por peso y la cuenta como un artículo', () => {
        const req = createReq({
            establishment_name: 'Mi Fruver',
            sale_data: {
                products: [
                    { product_name: 'Manzana Roja', count: 1250, sale_unit: 'WEIGHT', sale_price: 9800, total_item_value: 12250 },
                    { product_name: 'Pulpa De Mora', count: 2, sale_price: 5500, total_item_value: 11000 },
                ],
                total: 23250,
            },
        });

        validateTicketData(req, {}, jest.fn());

        expect(req.ticket.products).toEqual([
            { name: 'Manzana Roja', quantity: 1250, saleUnit: 'WEIGHT', unitPrice: 9800, total: 12250, note: null },
            { name: 'Pulpa De Mora', quantity: 2, unitPrice: 5500, total: 11000, note: null },
        ]);
        expect(req.ticket.metadata.totalArticles).toBe(3);
    });
});

// Spec `sales-server-time` de pensilpos-frontend (SC-402)
describe('validateTicketData: fecha y hora del ticket (SC-402)', () => {
    // 28/12/2026, 8:05 a. m. en Colombia
    const PC_NOW = new Date('2026-12-28T13:05:00.000Z');

    const metadataOf = (saleData) => {
        const req = createReq({ establishment_name: 'El Sultan', waiter_name: 'Luis', sale_data: { products: [], total: 0, ...saleData } });
        validateTicketData(req, {}, jest.fn());
        return req.ticket.metadata;
    };

    beforeEach(() => {
        jest.useFakeTimers({ now: PC_NOW });
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('CA-05: usa la hora de la venta en hora de Colombia, no la del PC', () => {
        // En UTC ya es 16 de marzo; en Colombia sigue siendo el 15.
        const { date, time } = metadataOf({ created_at: '2026-03-16T02:30:00.000Z' });

        expect(date).toBe('15/03/2026');
        expect(time).toMatch(/^0?9:30\sp\.\sm\.$/);
    });

    it.each([
        ['no llega', undefined],
        ['llega null', null],
        ['llega vacía', ''],
        ['no es una fecha', 'ayer'],
        ['no es un texto', 0],
    ])('CA-06: si la hora de la venta %s, usa la del PC', (_, createdAt) => {
        const { date, time } = metadataOf({ created_at: createdAt });

        expect(date).toBe('28/12/2026');
        expect(time).toMatch(/^0?8:05\sa\.\sm\.$/);
    });
});
