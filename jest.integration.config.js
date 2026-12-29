// SC-402: el ticket sale en hora de Colombia aunque el PC tenga otra zona. Las pruebas corren en una
// zona distinta: en un equipo en Colombia pasarían aunque el código usara la hora local.
process.env.TZ = 'Asia/Tokyo';

module.exports = {
    testEnvironment: 'node',
    clearMocks: true,
    testMatch: ['<rootDir>/tests-integration/**/*.integration.test.js'],
    setupFiles: ['<rootDir>/tests-integration/setup-env.js'],
    testTimeout: 30000,
    maxWorkers: 1,
    collectCoverageFrom: [
        'src/**/*.js',
        '!src/app.js',
    ],
    coverageDirectory: 'coverage-integration',
};
