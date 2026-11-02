const assert = require('node:assert/strict');
const fs = require('node:fs');
const { afterEach, test } = require('node:test');
const ts = require('typescript');

// Load the real API client without adding a separate TypeScript test runtime.
require.extensions['.ts'] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    module._compile(outputText, filename);
};

const { clientsService } = require('../lib/api/clients.ts');
const originalFetch = global.fetch;
afterEach(() => {
    global.fetch = originalFetch;
    delete global.window;
});

for (const method of ['getConceptualization', 'generateConceptualization']) {
    test(`${method} distinguishes an empty result from a server failure`, async () => {
        global.fetch = async () => new Response(null, { status: 204 });
        assert.equal(await clientsService[method]('client-1'), null);

        global.fetch = async () => new Response(JSON.stringify({ detail: 'Generation unavailable' }), {
            status: 502, headers: { 'Content-Type': 'application/json' },
        });
        await assert.rejects(() => clientsService[method]('client-1'));
    });

    test(`${method} preserves the response and authenticates the request`, async () => {
        const payload = { status: 'success', conceptualization: { version: 1 } };
        global.window = { localStorage: { getItem: () => 'test-token' } };
        global.fetch = async (_url, options) => {
            assert.equal(options.headers.Authorization, 'Bearer test-token');
            return Response.json(payload);
        };
        assert.deepEqual(await clientsService[method]('client-1'), payload);
    });

    test(`${method} clears expired authentication and redirects to login`, async () => {
        const removed = [];
        global.window = {
            localStorage: { getItem: () => 'expired-token', removeItem: (key) => removed.push(key) },
            location: { pathname: '/clients/client-1', href: '' },
        };
        global.fetch = async () => Response.json({ detail: 'Expired token' }, { status: 401 });
        await assert.rejects(() => clientsService[method]('client-1'));
        assert.deepEqual(removed, ['empathy_token', 'empathy_user']);
        assert.equal(window.location.href, '/login');
    });
}
