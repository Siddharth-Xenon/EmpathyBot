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
const originalXMLHttpRequest = global.XMLHttpRequest;

afterEach(() => {
    global.fetch = originalFetch;
    global.XMLHttpRequest = originalXMLHttpRequest;
    delete global.window;
});

test('createAudioUploadUrl posts file metadata', async () => {
    global.window = { localStorage: { getItem: () => 'test-token' } };

    let capturedUrl = null;
    let capturedOptions = null;
    global.fetch = async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return Response.json({
            upload_url: 'https://gcs/put',
            transcription_id: 't1',
            gs_uri: 'gs://b/a.mp3',
            expires_at: '2026-11-04T00:00:00Z',
        });
    };

    const res = await transcribeService.createAudioUploadUrl(
        's1',
        new File(['abc'], 'a.mp3', { type: 'audio/mpeg' })
    );

    assert.equal(capturedUrl, 'http://127.0.0.1:8001/sessions/s1/audio-upload-url');
    assert.equal(capturedOptions.method, 'POST');
    assert.equal(capturedOptions.headers.Authorization, 'Bearer test-token');
    assert.deepEqual(JSON.parse(capturedOptions.body), {
        filename: 'a.mp3',
        content_type: 'audio/mpeg',
        size_bytes: 3,
    });
    assert.equal(res.transcription_id, 't1');
    assert.equal(res.upload_url, 'https://gcs/put');
});

test('finalizeAudioUpload posts to the finalize endpoint', async () => {
    global.window = { localStorage: { getItem: () => 'test-token' } };

    let capturedUrl = null;
    let capturedOptions = null;
    global.fetch = async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return Response.json({
            status: 'accepted',
            session_id: 's1',
            transcription_id: 't1',
            provider: 'sarvam',
            transcription_status: 'queued',
        });
    };

    const res = await transcribeService.finalizeAudioUpload('s1', 't1');

    assert.equal(
        capturedUrl,
        'http://127.0.0.1:8001/sessions/s1/transcriptions/t1/finalize'
    );
    assert.equal(capturedOptions.method, 'POST');
    assert.equal(res.provider, 'sarvam');
    assert.equal(res.transcription_status, 'queued');
});

test('uploadSessionAudio falls back to multipart on 501', async () => {
    global.window = { localStorage: { getItem: () => 'test-token' } };

    const calls = [];
    global.fetch = async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/audio-upload-url')) {
            return Response.json(
                { detail: 'Direct audio uploads are disabled' },
                { status: 501 }
            );
        }
        if (url.endsWith('/upload-audio')) {
            return Response.json(
                {
                    status: 'accepted',
                    session_id: 's1',
                    transcription_id: 't-legacy',
                    audio_path: 'gs://b/legacy.mp3',
                    provider: 'sarvam',
                    transcription_status: 'queued',
                },
                { status: 202 }
            );
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    const res = await transcribeService.uploadSessionAudio(
        's1',
        new File(['abc'], 'a.mp3', { type: 'audio/mpeg' })
    );

    assert.equal(calls.length, 2);
    assert.ok(calls[0].url.endsWith('/sessions/s1/audio-upload-url'));
    assert.ok(calls[0].options.body instanceof FormData === false);
    assert.ok(calls[1].url.endsWith('/sessions/s1/upload-audio'));
    assert.ok(calls[1].options.body instanceof FormData);
    assert.equal(res.transcription_id, 't-legacy');
    assert.equal(res.transcription_status, 'queued');
});

test('uploadSessionAudio completes a direct upload', async () => {
    global.window = { localStorage: { getItem: () => 'test-token' } };

    const calls = [];
    const putCalls = [];

    class FakeXMLHttpRequest {
        constructor() {
            this.headers = {};
            this.upload = {};
        }
        open(method, url) {
            this.method = method;
            this.url = url;
        }
        setRequestHeader(name, value) {
            this.headers[name] = value;
        }
        send(body) {
            putCalls.push({ method: this.method, url: this.url, headers: this.headers, body });
            this.status = 200;
            if (this.onload) this.onload();
        }
    }
    global.XMLHttpRequest = FakeXMLHttpRequest;

    global.fetch = async (url) => {
        calls.push(url);
        if (url.endsWith('/audio-upload-url')) {
            return Response.json({
                upload_url: 'https://gcs/put',
                transcription_id: 't-direct',
                gs_uri: 'gs://b/a.mp3',
                expires_at: '2026-11-04T00:00:00Z',
            });
        }
        if (url.endsWith('/finalize')) {
            return Response.json(
                {
                    status: 'accepted',
                    session_id: 's1',
                    transcription_id: 't-direct',
                    provider: 'sarvam',
                    transcription_status: 'queued',
                },
                { status: 202 }
            );
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    const res = await transcribeService.uploadSessionAudio(
        's1',
        new File(['abc'], 'a.mp3', { type: 'audio/mpeg' })
    );

    assert.deepEqual(calls, [
        'http://127.0.0.1:8001/sessions/s1/audio-upload-url',
        'http://127.0.0.1:8001/sessions/s1/transcriptions/t-direct/finalize',
    ]);
    assert.equal(putCalls.length, 1);
    assert.equal(putCalls[0].method, 'PUT');
    assert.equal(putCalls[0].url, 'https://gcs/put');
    assert.equal(res.transcription_id, 't-direct');
    assert.equal(res.audio_path, 'gs://b/a.mp3');
    assert.equal(res.provider, 'sarvam');
    assert.equal(res.transcription_status, 'queued');
});

test('putFileToGcs sends Content-Type and x-goog-content-length-range', async () => {
    const captured = {};
    let reportedProgress = null;

    class FakeXMLHttpRequest {
        constructor() {
            this.headers = {};
            this.upload = {};
            this.status = 0;
        }
        open(method, url) {
            captured.method = method;
            captured.url = url;
        }
        setRequestHeader(name, value) {
            this.headers[name] = value;
        }
        send(body) {
            captured.headers = this.headers;
            captured.body = body;
            if (this.upload.onprogress) {
                this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
            }
            this.status = 200;
            if (this.onload) this.onload();
        }
    }
    global.XMLHttpRequest = FakeXMLHttpRequest;

    const file = new File(['abc'], 'a.mp3', { type: 'audio/mpeg' });
    await transcribeService.putFileToGcs('https://gcs/put', file, (percent) => {
        reportedProgress = percent;
    });

    assert.equal(captured.method, 'PUT');
    assert.equal(captured.url, 'https://gcs/put');
    assert.equal(captured.headers['Content-Type'], 'audio/mpeg');
    assert.equal(captured.headers['x-goog-content-length-range'], '0,3');
    assert.equal(captured.body, file);
    assert.equal(reportedProgress, 50);
});

test('uploadSessionAudio normalizes codec parameters for the signed URL and PUT', async () => {
    global.window = { localStorage: { getItem: () => 'test-token' } };

    const metadataBodies = [];
    const putCalls = [];

    class FakeXMLHttpRequest {
        constructor() {
            this.headers = {};
            this.upload = {};
            this.status = 0;
        }
        open(method, url) {
            this.method = method;
            this.url = url;
        }
        setRequestHeader(name, value) {
            this.headers[name] = value;
        }
        send(body) {
            putCalls.push({ method: this.method, url: this.url, headers: this.headers, body });
            this.status = 200;
            if (this.onload) this.onload();
        }
    }
    global.XMLHttpRequest = FakeXMLHttpRequest;

    global.fetch = async (url, options) => {
        if (url.endsWith('/audio-upload-url')) {
            metadataBodies.push(JSON.parse(options.body));
            return Response.json({
                upload_url: 'https://gcs/put',
                transcription_id: 't-codec',
                gs_uri: 'gs://b/rec.webm',
                expires_at: '2026-11-04T00:00:00Z',
            });
        }
        if (url.endsWith('/finalize')) {
            return Response.json(
                {
                    status: 'accepted',
                    session_id: 's1',
                    transcription_id: 't-codec',
                    provider: 'sarvam',
                    transcription_status: 'queued',
                },
                { status: 202 }
            );
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    const file = new File(['abcd'], 'rec.webm', { type: 'audio/webm;codecs=opus' });
    await transcribeService.uploadSessionAudio('s1', file);

    // Browsers report recorded audio with codec parameters, but the backend
    // only signs the base MIME type. Both the metadata POST and the PUT header
    // must use it, or GCS's signature check fails.
    assert.equal(metadataBodies.length, 1);
    assert.equal(metadataBodies[0].content_type, 'audio/webm');
    assert.equal(putCalls.length, 1);
    assert.equal(putCalls[0].headers['Content-Type'], 'audio/webm');
    assert.equal(putCalls[0].headers['x-goog-content-length-range'], `0,${file.size}`);
});

test('uploadSessionAudio rethrows non-501 errors without falling back', async () => {
    global.window = { localStorage: { getItem: () => 'test-token' } };

    const calls = [];
    global.fetch = async (url) => {
        calls.push(url);
        if (url.endsWith('/audio-upload-url')) {
            return Response.json(
                { detail: 'Unsupported audio content type: application/pdf' },
                { status: 400 }
            );
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };
    global.XMLHttpRequest = class {
        open() {}
        setRequestHeader() {}
        send() {
            throw new Error('The PUT must not run when upload URL creation fails');
        }
    };

    await assert.rejects(
        () =>
            transcribeService.uploadSessionAudio(
                's1',
                new File(['abc'], 'a.pdf', { type: 'application/pdf' })
            ),
        (e) => e && e.status === 400
    );

    assert.equal(calls.length, 1);
    assert.ok(calls[0].endsWith('/sessions/s1/audio-upload-url'));
    assert.ok(!calls.some((url) => url.endsWith('/upload-audio')));
});
