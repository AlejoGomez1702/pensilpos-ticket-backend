// SC-402: el ticket sale en hora de Colombia aunque el PC tenga otra zona. Las pruebas corren en una
// zona distinta: en un equipo en Colombia pasarían aunque el código usara la hora local.
process.env.TZ = 'Asia/Tokyo';

module.exports = {
    testEnvironment: 'node',
    clearMocks: true,
    restoreMocks: true,
    testMatch: ['<rootDir>/tests/**/*.test.js'],
    // Las rutas solo se ejercitan de verdad en la suite de integración (supertest sobre la app real).
    collectCoverageFrom: [
        'src/**/*.js',
        '!src/app.js',
        '!src/routes/**',
    ],
    coverageDirectory: 'coverage',
};
