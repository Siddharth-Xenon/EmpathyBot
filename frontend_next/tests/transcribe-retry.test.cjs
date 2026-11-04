const assert = require('node:assert/strict');
const fs = require('node:fs');
const { afterEach, test } = require('node:test');
const ts = require('typescript');

process.env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:8001';

require.extensions['.ts'] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    module._compile(outputText, filename);
};

const { transcribeService } = require('../lib/api/transcribe.ts');
const originalFetch = global.fetch;

afterEach(() => {
    global.fetch = originalFetch;
    delete global.window;
});

test('retryTranscription posts to the retry endpoint with auth', async () => {
    global.window = { localStorage: { getItem: () => 'test-token' } };

    let capturedUrl = null;
    let capturedOptions = null;
    global.fetch = async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return Response.json({ status: 'accepted' });
    };

    const result = await transcribeService.retryTranscription('s1', 't1');

    assert.equal(
        capturedUrl,
        'http://127.0.0.1:8001/sessions/s1/transcriptions/t1/retry'
    );
    assert.equal(capturedOptions.method, 'POST');
    assert.equal(capturedOptions.headers.Authorization, 'Bearer test-token');
    assert.deepEqual(result, { status: 'accepted' });
});
