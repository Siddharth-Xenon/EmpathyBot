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
 * Standard Chat API
 */
async function chat(messages, promptVersion = null) {
    const payload = { messages };
    if (promptVersion) {
        payload.prompt_version = promptVersion;
    }
    const response = await fetch('/chat/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    return handleResponse(response);
}

/**
 * WebSocket Chat Manager
 */
class ChatWebSocket {
    constructor(url = `ws://${window.location.host}/chat/ws`) {
        this.url = url;
        this.ws = null;
        this.onMessageCallback = null;
        this.onErrorCallback = null;
        this.onCloseCallback = null;
    }

    connect() {
        if (this.ws && this.ws.readyState !== WebSocket.CLOSED) return;
        this.ws = new WebSocket(this.url);

        this.ws.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (this.onMessageCallback) this.onMessageCallback(data);
        };

        this.ws.onerror = (error) => {
            console.error("WebSocket error:", error);
            if (this.onErrorCallback) this.onErrorCallback(error);
        };

        this.ws.onclose = () => {
            console.warn("WebSocket closed. Reconnecting in 3s...");
            if (this.onCloseCallback) this.onCloseCallback();
            setTimeout(() => this.connect(), 3000);
        };
    }

    send(messages, promptVersion = null) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            const payload = { messages };
            if (promptVersion) payload.prompt_version = promptVersion;
            this.ws.send(JSON.stringify(payload));
        } else {
            console.error("WebSocket is not open.");
        }
    }

    onMessage(callback) {
        this.onMessageCallback = callback;
    }

    onError(callback) {
        this.onErrorCallback = callback;
    }

    onClose(callback) {
        this.onCloseCallback = callback;
    }

    close() {
        if (this.ws) {
            this.ws.onclose = null; // Prevent auto-reconnection
            this.ws.close();
        }
    }
}

/**
 * Upload Audio explicitly for Transcription
 */
async function transcribeAudio(file) {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch('/transcribe/', {
        method: 'POST',
        body: formData // Note: Content-Type is set automatically by fetch when using FormData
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

/**
 * Create Template
 */
async function createTemplate(templateData) {
    const response = await fetch('/templates/', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(templateData)
    });
    return handleResponse(response);
}

/**
 * Fetch a specific template
 */
async function getTemplate(templateId) {
    const response = await fetch(`/templates/${templateId}`);
    return handleResponse(response);
}

/**
 * Update Template
 */
async function updateTemplate(templateId, templateData) {
    const response = await fetch(`/templates/${templateId}`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(templateData)
    });
    return handleResponse(response);
}

/**
 * Delete Template
 */
async function deleteTemplate(templateId) {
    const response = await fetch(`/templates/${templateId}`, {
        method: 'DELETE'
    });
    return handleResponse(response);
}

// Export for global usage if needed (though just linking script works for this simple MVP)
window.EmpathyAPI = {
    getSessions,
    createSession,
    getSession,
    uploadAudio,
    runFeature,
    chat,
    ChatWebSocket,
    transcribeAudio,
    getTranscript,
    getArtifacts,
    getTemplates,
    createTemplate,
    getTemplate,
    updateTemplate,
    deleteTemplate
};
