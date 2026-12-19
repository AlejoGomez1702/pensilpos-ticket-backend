const { buildOpenCashDrawer } = require('../../src/helpers/cash-drawer.helper');

// ESC p m t1 t2: pulso al pin 2 del conector del cajón (100 ms encendido, 500 ms apagado).
const PULSE = [0x1b, 0x70, 0x00, 50, 250];

const containsSequence = (data, sequence) => {
    const bytes = Array.from(data);
    return bytes.some((_, i) => sequence.every((byte, j) => bytes[i + j] === byte));
};

describe('cash-drawer.helper', () => {
    describe('buildOpenCashDrawer', () => {
        it('genera el pulso ESC/POS que abre el cajón de dinero', () => {
            const data = buildOpenCashDrawer();

            expect(data).toBeInstanceOf(Uint8Array);
            expect(containsSequence(data, PULSE)).toBe(true);
        });

        it('manda solo el pulso: no imprime, no avanza el papel ni lo corta', () => {
            const data = Array.from(buildOpenCashDrawer());

            expect(data).toEqual(PULSE);
        });
    });
});
