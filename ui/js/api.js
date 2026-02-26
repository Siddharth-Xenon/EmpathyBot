const API_BASE_URL = '/sessions';

/**
 * Helper to handle API responses and errors uniformly.
 */
async function handleResponse(response) {
    if (!response.ok) {
        let errorData;
        try {
            errorData = await response.json();
        } catch (e) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        throw new Error(errorData.detail || 'An error occurred');
    }
    return response.json();
}

/**
 * Fetch all sessions
 */
async function getSessions() {
    const response = await fetch(`${API_BASE_URL}/`);
    return handleResponse(response);
}

/**
 * Create a new session
 */
async function createSession(sessionData) {
    const response = await fetch(`${API_BASE_URL}/`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(sessionData)
    });
    return handleResponse(response);
}

/**
 * Get a specific session by ID
 */
async function getSession(sessionId) {
    const response = await fetch(`${API_BASE_URL}/${sessionId}`);
    return handleResponse(response);
}

/**
 * Upload audio for a session
 */
async function uploadAudio(sessionId, file) {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_BASE_URL}/${sessionId}/upload-audio`, {
        method: 'POST',
        body: formData // Note: Content-Type is set automatically by fetch when using FormData
    });
    return handleResponse(response);
}

/**
 * Trigger an AI feature run on a transcript
 */
async function runFeature(sessionId, featureName, templateId = null) {
    // Feature name should be one of: analysis, summary, documentation, transcription
    let url = `${API_BASE_URL}/${sessionId}/run-feature?feature=${featureName}`;
    if (templateId) {
        url += `&template_id=${templateId}`;
    }
    const response = await fetch(url, {
        method: 'POST'
    });
    return handleResponse(response);
}


/**
 * Get the transcript for a session
 */
async function getTranscript(sessionId) {
    const response = await fetch(`${API_BASE_URL}/${sessionId}/transcript`);
    return handleResponse(response);
}


/**
 * Get generated artifacts for a session
 */
async function getArtifacts(sessionId, type = null) {
    let url = `${API_BASE_URL}/${sessionId}/artifacts`;
    if (type) {
        url += `?artifact_type=${type}`;
    }
    const response = await fetch(url);
    return handleResponse(response);
}

/**
 * Fetch all available templates
 */
async function getTemplates() {
    const response = await fetch('/templates/');
    return handleResponse(response);
}

// Export for global usage if needed (though just linking script works for this simple MVP)
window.EmpathyAPI = {
    getSessions,
    createSession,
    getSession,
    uploadAudio,
    runFeature,
    getTranscript,
    getArtifacts,
    getTemplates
};
