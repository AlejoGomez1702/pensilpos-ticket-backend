/**
 * Perfiles de tamaño de papel soportados.
 *
 * Cada perfil define las medidas (en columnas de la fuente A) que usan los
 * generadores de tickets. Para soportar un nuevo tamaño basta con agregar
 * un perfil aquí y seleccionarlo con la variable de entorno PAPER_SIZE.
 *
 * Reglas de un perfil:
 * - columns: caracteres por línea con fuente A (ej. 48 para 80mm).
 * - dots: ancho de impresión en puntos (80mm = 576), múltiplo de 8; lo usan las
 *   partes que se imprimen como imagen (franjas negras y QR).
 * - lineTable: columnas de las líneas con monto del ticket de venta (detalle a la
 *   izquierda, monto a la derecha). La suma de los anchos debe ser igual a columns.
 */
const PAPER_SIZES = {
    '80mm': {
        columns: 48,
        dots: 576,
        lineTable: [
            { width: 34, align: 'left' },
            { width: 14, align: 'right' }
        ]
    }
};

/**
 * Obtiene el perfil de un tamaño de papel, validando que exista y sea consistente
 * @param {string} name - Nombre del tamaño (ej. '80mm')
 * @returns {Object} Perfil del tamaño de papel
 */
const getPaperSize = (name) => {
    const paper = PAPER_SIZES[name];

    if (!paper) {
        throw new Error(`Tamaño de papel "${name}" no soportado. Opciones: ${Object.keys(PAPER_SIZES).join(', ')}`);
    }

    const tableWidth = paper.lineTable.reduce((sum, column) => sum + column.width, 0);
    if (tableWidth !== paper.columns) {
        throw new Error(`Tamaño de papel "${name}": la tabla de líneas suma ${tableWidth} columnas y debe sumar ${paper.columns}`);
    }

    return { name, ...paper };
};

module.exports = {
    PAPER_SIZES,
    getPaperSize
};
