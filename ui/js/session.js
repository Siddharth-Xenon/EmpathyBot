const urlParams = new URLSearchParams(window.location.search);
const sessionId = urlParams.get('id');

// DOM Elements
const loadingState = document.getElementById('loading-state');
const errorState = document.getElementById('error-state');
const sessionContent = document.getElementById('session-content');
const aiFeaturesCard = document.getElementById('ai-features-card');
const uploadBtn = document.getElementById('upload-btn');
const audioFileInput = document.getElementById('audio-file');
const fileNameDisplay = document.getElementById('file-name-display');
const uploadProgress = document.getElementById('upload-progress');
const processingModal = document.getElementById('processingModal');
const artifactTabs = document.getElementById('artifact-tabs');
const artifactContent = document.getElementById('artifact-content');
const templateSelect = document.getElementById('template-select');

let currentSession = null;
let currentTranscript = null;
let leftSpeakerId = '0';


document.addEventListener('DOMContentLoaded', () => {
    if (!sessionId) {
        showError("No session ID provided in the URL.");
        return;
    }
    loadSessionDetails();
});

/**
 * Fetch and display single session details
 */
async function loadSessionDetails() {
    try {
        const response = await EmpathyAPI.getSession(sessionId);
        currentSession = response.session;
        renderSessionDetails(currentSession);

        // Only load artifacts if transcription is completed (implied by status)
        if (currentSession.status === 'transcribed' || currentSession.status === 'completed') {
            await loadArtifacts(); // Initial load of all artifacts
            await loadTemplates(); // Load available templates for documentation dropdown
        }

    } catch (error) {
        showError(`Failed to load session details: ${error.message}`);
    }
}

/**
 * Update UI with session data
 */
function renderSessionDetails(session) {
    loadingState.classList.add('hidden');
    sessionContent.classList.remove('hidden');

    document.getElementById('nav-client-name').textContent = session.client_name;
    document.getElementById('client-name').textContent = session.client_name;

    // Status Badge Colors
    const statusEl = document.getElementById('session-status');
    statusEl.textContent = session.status.charAt(0).toUpperCase() + session.status.slice(1);

    // Reset classes
    statusEl.className = 'px-3 py-1 rounded-full text-xs font-medium border';

    if (session.status === 'created') {
        statusEl.classList.add('bg-slate-100', 'text-slate-700', 'border-slate-200');
        aiFeaturesCard.classList.add('opacity-50', 'pointer-events-none');
    } else if (session.status === 'transcribed' || session.status === 'completed') {
        statusEl.classList.add('bg-emerald-100', 'text-emerald-800', 'border-emerald-200');
        aiFeaturesCard.classList.remove('opacity-50', 'pointer-events-none');
        // Hide upload section to indicate completion
        document.getElementById('upload-section').innerHTML = `
            <i class="fa-solid fa-circle-check text-4xl text-emerald-500 mb-2"></i>
            <p class="text-sm font-medium text-slate-800">Audio Transcribed Successfully</p>
        `;
        document.getElementById('upload-section').classList.remove('cursor-pointer', 'border-dashed', 'hover:bg-slate-50');
        document.getElementById('upload-section').classList.add('border-solid', 'bg-emerald-50', 'border-emerald-200');
        uploadBtn.classList.add('hidden');
    } else if (session.status === 'failed') {
        statusEl.classList.add('bg-red-100', 'text-red-800', 'border-red-200');
        aiFeaturesCard.classList.add('opacity-50', 'pointer-events-none');
    }

    const dateObj = new Date(session.session_date);
    document.getElementById('session-date').textContent = dateObj.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    document.getElementById('session-time').textContent = dateObj.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

    document.getElementById('session-notes').textContent = session.notes || 'No initial notes provided for this session.';
}

/**
 * Handle custom file input selection
 */
function handleFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        fileNameDisplay.textContent = file.name;
        fileNameDisplay.classList.add('text-primary', 'font-medium');
        uploadBtn.disabled = false;
        uploadBtn.classList.remove('disabled:bg-slate-300', 'disabled:cursor-not-allowed');
    } else {
        fileNameDisplay.textContent = 'WAV, MP3, M4A up to 50MB';
        fileNameDisplay.classList.remove('text-primary', 'font-medium');
        uploadBtn.disabled = true;
    }
}

/**
 * Upload Audio Action
 */
async function uploadAudio() {
    const file = audioFileInput.files[0];
    if (!file) return;

    // UI Updates for uploading
    uploadBtn.disabled = true;
    audioFileInput.disabled = true;
    document.getElementById('upload-section').classList.add('opacity-50', 'pointer-events-none');
    uploadProgress.classList.remove('hidden');
    document.getElementById('progress-text').textContent = "Uploading & transcribing (this may take a minute)...";

    try {
        await EmpathyAPI.uploadAudio(sessionId, file);
        // Reload details to get updated status
        await loadSessionDetails();
        showToast("Audio processed successfully!", "success");
    } catch (error) {
        showToast(`Upload failed: ${error.message}`, "error");
        // Revert UI on failure
        uploadBtn.disabled = false;
        audioFileInput.disabled = false;
        document.getElementById('upload-section').classList.remove('opacity-50', 'pointer-events-none');
        uploadProgress.classList.add('hidden');
    }
}

/**
 * Run a specific AI feature
 */
async function runFeature(featureName) {
    showProcessingModal(`Generating ${featureName}...`);
    try {
        const response = await EmpathyAPI.runFeature(sessionId, featureName);
        hideProcessingModal();
        showToast(`Feature complete!`, "success");

        // Reload artifacts to show the new one
        await loadArtifacts();

        // Auto-select the newly generated artifact type tab
        renderArtifacts(window.currentArtifacts || [], featureName);

    } catch (error) {
        hideProcessingModal();
        showToast(`Feature execution failed: ${error.message}`, "error");
    }
}

/**
 * Run documentation specific feature with template
 */
async function runDocumentationFeature() {
    if (!templateSelect) return;
    const templateId = templateSelect.value;
    if (!templateId) {
        showToast("Please select a template first.", "error");
        return;
    }
    showProcessingModal(`Generating clinical documentation...`);
    try {
        const response = await EmpathyAPI.runFeature(sessionId, 'documentation', templateId);
        hideProcessingModal();
        showToast(`Documentation generated successfully!`, "success");

        await loadArtifacts();
        renderArtifacts(window.currentArtifacts || [], 'documentation');
    } catch (error) {
        hideProcessingModal();
        showToast(`Documentation generation failed: ${error.message}`, "error");
    }
}

/**
 * Fetch and display templates
 */
async function loadTemplates() {
    if (!templateSelect) return;
    try {
        const templates = await EmpathyAPI.getTemplates();
        templateSelect.innerHTML = '';
        if (!templates || templates.length === 0) {
            templateSelect.innerHTML = '<option value="">No templates available</option>';
            return;
        }
        templates.forEach(t => {
            const option = document.createElement('option');
            option.value = t._id;
            if (t.is_default) option.selected = true;
            option.textContent = t.name;
            templateSelect.appendChild(option);
        });
    } catch (error) {
        templateSelect.innerHTML = '<option value="">Failed to load templates</option>';
        console.error("Failed to load templates:", error);
    }
}

/**
 * Fetch and display the full transcript specifically
 */
async function fetchTranscript() {
    showProcessingModal(`Loading transcript...`);
    try {
        const response = await EmpathyAPI.getTranscript(sessionId);
        hideProcessingModal();

        currentTranscript = response.transcription;
        renderTranscriptChat();

    } catch (error) {
        hideProcessingModal();
        showToast(`Failed to load transcript: ${error.message}`, "error");
    }
}

function renderTranscriptChat() {
    if (!currentTranscript || !currentTranscript.transcript || !currentTranscript.transcript.length) {
        updateArtifactView(`<p class="text-slate-500 italic">No transcript data available.</p>`, 'Transcription (Diarized)');
        return;
    }

    const transcriptNodes = currentTranscript.transcript;
    const dateStr = new Date(currentTranscript.created_at).toLocaleString();
    const providerStr = currentTranscript.provider || '';

    let chatHtml = `
        <div class="bg-white border rounded-lg p-5 mb-6 shadow-sm border-slate-200 flex flex-col h-[600px]">
            <div class="flex justify-between items-center mb-6 pb-4 border-b border-slate-100 flex-shrink-0">
                <div class="flex items-center gap-3">
                    <span class="text-xs font-bold text-slate-500 tracking-wider bg-slate-100 px-2 py-1 rounded">TRANSCRIPTION</span>
                    <button onclick="toggleSpeakerAlignment()" class="text-xs border border-slate-200 hover:border-primary hover:text-primary text-slate-600 px-3 py-1 rounded-md transition-colors shadow-sm flex items-center">
                        <i class="fa-solid fa-arrows-left-right mr-1.5"></i> Swap Alignment
                    </button>
                </div>
                <div class="flex items-center text-xs text-slate-400 space-x-3">
                    ${providerStr ? `<span title="Provider"><i class="fa-solid fa-server mr-1"></i>${providerStr}</span>` : ''}
                    <span title="Generated At"><i class="fa-regular fa-clock mr-1"></i>${dateStr}</span>
                </div>
            </div>
            <div class="space-y-4 overflow-y-auto px-2 pb-4 hide-scrollbar flex-grow">
    `;

    transcriptNodes.forEach(node => {
        let speakerId = node.speaker ? node.speaker.replace('Speaker ', '').trim() : '';
        if (node.speaker_id) speakerId = node.speaker_id;

        const isLeft = speakerId === leftSpeakerId;

        let timeStr = '';
        if (node.start_time != null) {
            const date = new Date(node.start_time * 1000);
            timeStr = date.toISOString().substr(14, 5);
        } else if (node.start_time_seconds != null) {
            const date = new Date(node.start_time_seconds * 1000);
            timeStr = date.toISOString().substr(14, 5);
        }

        const alignClass = isLeft ? 'items-start' : 'items-end';
        const bubbleBg = isLeft
            ? 'bg-slate-100 text-slate-800 rounded-tr-2xl rounded-br-2xl rounded-bl-2xl'
            : 'bg-primary text-white rounded-tl-2xl rounded-tr-2xl rounded-bl-2xl';

        chatHtml += `
            <div class="flex flex-col ${alignClass} mb-4">
                <div class="max-w-[75%] block text-${isLeft ? 'left' : 'right'}">
                    <span class="text-[10px] text-slate-400 mb-1 px-1 font-medium tracking-wide uppercase inline-block">
                        ${node.speaker || 'Speaker ' + speakerId} ${timeStr ? '• ' + timeStr : ''}
                    </span>
                    <br>
                    <div class="px-4 py-2.5 shadow-sm ${bubbleBg} inline-block text-left text-sm leading-relaxed">
                        ${(node.text || node.transcript || '').trim()}
                    </div>
                </div>
            </div>
        `;
    });

    chatHtml += `
            </div>
        </div>
    `;

    updateArtifactView(chatHtml, 'Transcription (Diarized)');
}

function toggleSpeakerAlignment() {
    leftSpeakerId = leftSpeakerId === '0' ? '1' : '0';
    if (currentTranscript) {
        renderTranscriptChat();
    }
}

/**
 * Fetch and display artifacts
 */
async function loadArtifacts() {
    try {
        const response = await EmpathyAPI.getArtifacts(sessionId);
        window.currentArtifacts = response.artifacts;
        renderArtifactTabs(window.currentArtifacts);
        renderArtifacts(window.currentArtifacts); // Show all by default initially
    } catch (error) {
        console.error("Failed to load artifacts:", error);
    }
}

/**
 * Render artifact filter tabs based on available data
 */
function renderArtifactTabs(artifacts) {
    if (!artifacts || artifacts.length === 0) return;

    // Get unique types
    const types = [...new Set(artifacts.map(a => a.artifact_type))];

    let tabsHtml = `<button class="px-3 py-1.5 text-sm font-medium rounded-md bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors focus:ring-2 focus:ring-primary focus:outline-none" onclick="renderArtifacts(window.currentArtifacts)">All Output</button>`;

    types.forEach(type => {
        const label = type.charAt(0).toUpperCase() + type.slice(1);
        tabsHtml += `<button class="px-3 py-1.5 text-sm font-medium rounded-md bg-white border border-slate-200 text-slate-700 hover:border-primary hover:text-primary transition-colors focus:ring-2 focus:ring-primary focus:outline-none" onclick="renderArtifacts(window.currentArtifacts, '${type}')">${label}</button>`;
    });

    artifactTabs.innerHTML = tabsHtml;
}

/**
 * Display artifact content in the right pane
 */
function renderArtifacts(artifacts, filterType = null) {
    if (!artifacts || artifacts.length === 0) {
        updateArtifactView(`
            <div class="h-full flex flex-col items-center justify-center text-slate-400 py-12">
                <i class="fa-solid fa-folder-open text-4xl mb-4 opacity-50"></i>
                <p>No insights generated yet. Run a feature on the left.</p>
            </div>
        `);
        return;
    }

    let filtered = artifacts;
    if (filterType) {
        filtered = artifacts.filter(a => a.artifact_type === filterType);
    }

    if (filtered.length === 0) {
        updateArtifactView(`<p class="text-slate-500 italic">No ${filterType} artifacts found.</p>`, 'Detailed View');
        return;
    }

    // Sort newest first
    filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    let html = '';
    filtered.forEach(artifact => {
        html += renderArtifactContent(artifact);
    });

    const title = filterType ? filterType.charAt(0).toUpperCase() + filterType.slice(1) : 'All Generated Output';
    updateArtifactView(html, title);
}

/**
 * Format a single artifact node
 */
function renderArtifactContent(artifact) {
    const dateStr = new Date(artifact.created_at).toLocaleString();
    const typeLabel = artifact.artifact_type.toUpperCase();

    // Parse markdown content safely, or handle JSON objects for specific artifacts
    let parsedContent = "";
    try {
        if (typeof artifact.content === 'object' && artifact.content !== null) {
            // Handle documentation structured format specially
            if (artifact.artifact_type === 'documentation' && artifact.content.content) {
                const docContent = artifact.content.content;
                const riskHtml = artifact.content.risk_flags && artifact.content.risk_flags.risk_detected
                    ? `<div class="bg-amber-50 border-l-4 border-amber-500 p-3 mb-4 text-sm text-amber-800">
                           <p class="font-bold flex items-center mb-1"><i class="fa-solid fa-triangle-exclamation mr-2"></i> Risk Detected: ${artifact.content.risk_flags.risk_type.join(', ')}</p>
                           <p>${artifact.content.risk_flags.explanation}</p>
                       </div>`
                    : '';

                let docHtml = `
                    <div class="mb-4">
                        <span class="inline-block px-2 py-1 bg-slate-200 text-slate-700 text-xs font-semibold rounded mr-2">Format: ${artifact.content.document_format || 'Custom'}</span>
                        <span class="inline-block px-2 py-1 bg-slate-200 text-slate-700 text-xs font-semibold rounded">Template ID: ${artifact.content.metadata?.template_id || 'N/A'}</span>
                    </div>
                `;

                if (Array.isArray(docContent)) {
                    docContent.forEach(section => {
                        docHtml += `<h3 class="text-md font-bold text-slate-800 mt-4 mb-2 border-b border-slate-100 pb-1">${section.section_name}</h3>`;
                        if (section.content_blocks && Array.isArray(section.content_blocks)) {
                            let textContent = section.content_blocks.map(block => block.text).join(' ');
                            if (!textContent) textContent = '<span class="italic text-slate-400">Not discussed in session.</span>';
                            docHtml += `<p class="text-sm text-slate-600 mb-2 leading-relaxed">${textContent}</p>`;
                        } else {
                            docHtml += `<p class="text-sm text-slate-600 mb-2 italic">Empty section</p>`;
                        }
                    });
                } else {
                    docHtml += `<pre class="whitespace-pre-wrap font-sans text-sm">${JSON.stringify(docContent, null, 2)}</pre>`;
                }

                parsedContent = riskHtml + docHtml;

            } else {
                parsedContent = `<pre class="whitespace-pre-wrap font-sans text-sm bg-slate-50 p-2 rounded border border-slate-100">${JSON.stringify(artifact.content, null, 2)}</pre>`;
            }
        } else {
            parsedContent = marked.parse(artifact.content);
        }
    } catch (e) {
        // Fallback if parsing fails
        console.error("Failed to parse artifact content", e);
        parsedContent = `<pre class="whitespace-pre-wrap font-sans text-sm">${typeof artifact.content === 'object' ? JSON.stringify(artifact.content) : artifact.content}</pre>`;
    }

    return `
        <div class="bg-white border rounded-lg p-5 mb-6 shadow-sm border-slate-200">
            <div class="flex justify-between items-center mb-4 pb-2 border-b border-slate-100">
                <span class="text-xs font-bold text-slate-500 tracking-wider bg-slate-100 px-2 py-1 rounded">${typeLabel}</span>
                <div class="flex items-center text-xs text-slate-400 space-x-3">
                    ${artifact.provider ? `<span title="Provider"><i class="fa-solid fa-server mr-1"></i>${artifact.provider}</span>` : ''}
                    <span title="Generated At"><i class="fa-regular fa-clock mr-1"></i>${dateStr}</span>
                </div>
            </div>
            <div class="prose prose-sm prose-slate max-w-none prose-headings:font-bold prose-headings:text-slate-800 prose-p:text-slate-600 prose-a:text-primary hover:prose-a:text-sky-700">
                ${parsedContent}
            </div>
        </div>
    `;
}

/**
 * Update the main artifact view container
 */
function updateArtifactView(contentHtml, overrideTitle = null) {
    artifactContent.innerHTML = contentHtml;
    if (overrideTitle && artifactContent.parentElement.querySelector('h2')) {
        // Find existing H2 and text node to keep icon but update text
        const h2 = artifactContent.parentElement.querySelector('h2');
        h2.innerHTML = `<i class="fa-solid fa-file-invoice text-slate-400 mr-2"></i> ${overrideTitle}`;
    }
}

/**
 * UI helpers
 */
function showError(message) {
    loadingState.classList.add('hidden');
    sessionContent.classList.add('hidden');
    errorState.classList.remove('hidden');
    document.getElementById('error-message').textContent = message;
}

function showProcessingModal(title) {
    document.getElementById('processing-title').textContent = title;
    processingModal.classList.remove('hidden');
}

function hideProcessingModal() {
    processingModal.classList.add('hidden');
}

// Reuse toast logic from index.js (simplification for MVP without bundler)
let toastTimeout;
function showToast(message, type = 'error') {
    // Create toast container if it doesn't exist (since it's not in session.html by default)
    let toast = document.getElementById('toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast';
        toast.className = 'fixed bottom-5 right-5 transform transition-all duration-300 translate-y-full opacity-0 z-50';
        document.body.appendChild(toast);
    }

    const isError = type === 'error';
    const bgColor = isError ? 'bg-red-50' : 'bg-emerald-50';
    const borderColor = isError ? 'border-red-500' : 'border-emerald-500';
    const iconColor = isError ? 'text-red-500' : 'text-emerald-500';
    const textColor = isError ? 'text-red-700' : 'text-emerald-700';
    const iconClass = isError ? 'fa-circle-exclamation' : 'fa-circle-check';

    toast.innerHTML = `
        <div class="${bgColor} border-l-4 ${borderColor} p-4 rounded shadow-lg max-w-sm flex items-start">
            <div class="flex-shrink-0">
                <i class="fa-solid ${iconClass} ${iconColor} mt-0.5"></i>
            </div>
            <div class="ml-3 w-0 flex-1">
                <p class="text-sm ${textColor} font-medium">${message}</p>
            </div>
            <div class="ml-4 flex-shrink-0 flex">
                <button onclick="document.getElementById('toast').classList.add('translate-y-full', 'opacity-0')" class="${iconColor} hover:opacity-75 focus:outline-none">
                    <span class="sr-only">Close</span>
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        </div>
    `;

    // Show toast
    setTimeout(() => {
        toast.classList.remove('translate-y-full', 'opacity-0');
    }, 10);

    // Auto hide
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        toast.classList.add('translate-y-full', 'opacity-0');
    }, 5000);
}
