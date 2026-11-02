// UI smoke test with synthetic API responses; real API persistence is covered by pytest.
// Run with the app on localhost:3000 and Playwright available through NODE_PATH.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const output = path.join(__dirname, 'verification');
fs.mkdirSync(output, { recursive: true });
const clientId = '000000000000000000000123';
const sessionId = '000000000000000000000456';
const hypothesis = (id, text) => ({ id, text, confidence: 'tentative', evidence: [], edited_by_therapist: false });
const original = {
    version: 1, status: 'ai_draft', generated_at: '2026-09-14T09:00:00Z',
    disclaimer: 'AI-drafted hypothesis — requires clinical review. Synthetic QA example.',
    presenting_problems: [{ ...hypothesis('cc-1', 'Synthetic example: worry before presentations'), evidence: [
        { quote: 'I worry before presentations.', source_type: 'transcript', session_id: sessionId, segment_id: 'segment-1' },
    ] }],
    five_ps: { predisposing: [], precipitating: [], perpetuating: [], protective: [hypothesis('cc-2', 'Support from friends')] },
    cognitive_model: { core_beliefs: [], intermediate_beliefs: [], coping_strategies: [], situations: [] },
    risk: { indicators: [], understanding: 'Risk indicators were not identified in the available material. This is not a risk assessment; use your own clinical judgement.', linked_factor_ids: [] },
};
const client = { id: clientId, name: 'Synthetic QA Client', phone: '555-0100', status: 'active', session_count: 1, risk_flags: [], diagnosis: [], created_at: '2026-09-14T09:00:00Z', updated_at: '2026-09-14T09:00:00Z' };

async function main() {
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await context.addInitScript(() => {
        localStorage.setItem('empathy_token', 'synthetic-qa-token');
        localStorage.setItem('empathy_user', JSON.stringify({ id: 'qa', name: 'QA Therapist', email: 'qa@example.com' }));
    });
    let current = null;
    let versions = [];
    let failGeneration = false;
    let emptyRevisions = false;
    const requests = [];
    await page.route('**/*', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const apiPath = url.pathname.replace(/^\/api/, '');
        if (!['fetch', 'xhr'].includes(request.resourceType()) || !/^\/(clients|sessions|auth)\//.test(apiPath)) return route.continue();
        requests.push(`${request.method()} ${apiPath}`);
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        const empty = () => route.fulfill({ status: 204 });
        const root = `/clients/${clientId}`;
        if (apiPath === root) return json(client);
        if (apiPath === `${root}/sessions`) return json([]);
        if (apiPath === `${root}/pre-session-brief`) return empty();
        if (apiPath === `/sessions/${sessionId}`) return json({ status: 'success', session: {
            _id: sessionId, client_id: clientId, client_name: client.name, status: 'transcribed', session_date: '2026-09-14T09:00:00Z',
        } });
        if (apiPath === `/sessions/${sessionId}/transcript`) return json({ status: 'success', transcription: {
            session_id: sessionId, status: 'completed', provider: 'synthetic', transcript: [
                { id: 'segment-1', speaker: 'CLIENT', text: 'I worry before presentations.', start_time: 10, end_time: 20 },
            ],
        } });
        if (apiPath === `/sessions/${sessionId}/artifacts`) return json({ status: 'success', artifacts: [] });
        if (apiPath === `${root}/conceptualization/versions`) return json({ status: 'success', versions });
        if (apiPath === `${root}/conceptualization/revisions`) {
            const { revisions } = request.postDataJSON();
            current = structuredClone(current);
            current.version += 1;
            for (const revision of revisions.filter((r) => r.status === 'accepted')) {
                current.five_ps.protective.find((item) => item.id === revision.target_id).text = revision.text;
            }
            versions.unshift(structuredClone(current));
            return json({ status: 'success', conceptualization: current, version: current.version });
        }
        if (apiPath === `${root}/conceptualization`) {
            if (request.method() === 'GET') return current ? json({ status: 'success', conceptualization: current, stale: false }) : empty();
            if (request.method() === 'PATCH') {
                current = request.postDataJSON().conceptualization;
                current.status = 'therapist_reviewed';
                current.presenting_problems[0].edited_by_therapist = true;
                versions[0] = structuredClone(current);
                return json({ status: 'success', conceptualization: current });
            }
            if (failGeneration) return json({ detail: 'Synthetic generation failure' }, 502);
            if (!current) {
                current = structuredClone(original);
                versions = [structuredClone(current)];
                return json({ status: 'success', conceptualization: current, stale: false });
            }
            return json({ status: 'success', based_on_version: current.version, revisions: emptyRevisions ? [] : [
                { target_id: 'cc-2', change_type: 'strengthen', text: 'Friends provide regular support', rationale: 'Synthetic new session evidence', evidence: [], status: 'pending' },
            ] });
        }
        return json({ detail: `Unhandled synthetic API request: ${apiPath}` }, 404);
    });
    try {
        await page.goto(`http://127.0.0.1:3000/clients/${clientId}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.getByRole('button', { name: /Conceptualization/ }).click();
        assert.equal(new URL(page.url()).pathname, `/clients/${clientId}`);
        await page.getByRole('heading', { name: 'No Conceptualization Yet' }).waitFor();
        await page.getByRole('button', { name: /Generate Conceptualization/ }).click();
        await page.getByText(original.presenting_problems[0].text, { exact: true }).waitFor();
        assert.match(await page.locator('body').innerText(), /This is not a risk assessment/);
        assert.equal(await page.getByTitle('Open this moment in the transcript').getAttribute('href'), `/session?id=${sessionId}&segment=segment-1&tab=transcript`);
        await page.getByRole('button', { name: /\bEdit$/ }).last().click();
        await page.getByPlaceholder('Presenting problem…').fill('Therapist correction retained');
        await page.getByRole('button', { name: /Save Changes/ }).click();
        await page.getByText('Therapist correction retained', { exact: true }).waitFor();
        await page.getByRole('button', { name: /\bRefresh$/ }).click();
        await page.getByText('Proposed Changes', { exact: true }).waitFor();
        await page.getByRole('button', { name: /\bAccept$/ }).click();
        await page.getByRole('button', { name: /Apply Decisions/ }).click();
        await page.getByText('Friends provide regular support', { exact: true }).waitFor();
        await page.getByText('Therapist correction retained', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'history History', exact: true }).click();
        await page.getByText('Version History', { exact: true }).waitFor();
        await page.getByRole('button', { name: /^v1 / }).waitFor();
        await page.getByRole('button', { name: /Hide History/ }).click();
        await page.getByRole('button', { name: /\bCopy$/ }).click();
        await page.getByRole('button', { name: /Copied!/ }).waitFor();
        await page.screenshot({ path: path.join(output, 'conceptualization-desktop.png'), fullPage: true });
        console.log('PASS: empty state, generation, evidence link, edit, accept revision, retained edit, history, copy');

        failGeneration = true;
        await page.getByRole('button', { name: /\bRefresh$/ }).click();
        await page.getByText('Failed to generate the case conceptualization.', { exact: true }).waitFor();
        await page.getByText('Therapist correction retained', { exact: true }).waitFor();
        console.log('PASS: failed refresh shows an error and retains the saved formulation');

        failGeneration = false;
        emptyRevisions = true;
        await page.getByRole('button', { name: /\bRefresh$/ }).click();
        await page.getByText('No changes proposed. Your formulation is unchanged.', { exact: true }).waitFor();
        console.log('PASS: a refresh with no proposals gives visible feedback');
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
        await page.screenshot({ path: path.join(output, 'conceptualization-mobile.png'), fullPage: true });
        await page.getByTitle('Open this moment in the transcript').click();
        await page.locator('[data-segment-id="segment-1"]').waitFor();
        assert.match(await page.locator('[data-segment-id="segment-1"]').getAttribute('class'), /ring/);
        assert.equal(new URL(page.url()).searchParams.get('segment'), 'segment-1');
        console.log('PASS: evidence opens the matching transcript segment and highlights it');

        // Repeated direct loads must retain the requested route during hydration.
        for (let i = 0; i < 3; i++) {
            await page.goto(`http://127.0.0.1:3000/clients/${clientId}`, { waitUntil: 'networkidle' });
            await page.getByRole('button', { name: /Conceptualization/ }).waitFor();
            assert.equal(new URL(page.url()).pathname, `/clients/${clientId}`);
        }
        const signedOut = await browser.newContext();
        const signedOutPage = await signedOut.newPage();
        await signedOutPage.goto(`http://127.0.0.1:3000/clients/${clientId}`, { waitUntil: 'domcontentloaded' });
        await signedOutPage.waitForURL('**/login');
        await signedOutPage.getByRole('heading', { name: 'Welcome back' }).waitFor();
        await signedOut.close();
        console.log('PASS: signed-in direct loads retain the client route; signed-out access redirects to login');
        assert.deepEqual(errors, []);
        fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify({ passed: true, requests, errors }, null, 2));
    } catch (error) {
        await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true });
        fs.writeFileSync(path.join(output, 'failure.txt'), `${error.stack}\n${await page.locator('body').innerText()}`);
        throw error;
    } finally {
        await browser.close();
    }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
