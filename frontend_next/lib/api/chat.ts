import { fetchClient, API_BASE_URL } from './client';
import { getToken } from '../auth';
import { ChatRequest, ChatResponse } from '../types/api';

export const chatService = {
    /**
     * Send a standard chat message
     */
    async sendMessage(request: ChatRequest): Promise<ChatResponse> {
        return fetchClient<ChatResponse>('/chat/', {
            method: 'POST',
            body: JSON.stringify(request),
        });
    },

    /**
     * Initialize a WebSocket connection for real-time chat
     * @param onMessage Callback for incoming messages
     * @param onError Callback for connection errors
     * @param onClose Callback when connection is closed
     * @returns WebSocket instance
     */
    connectWebSocket(
        onMessage: (data: any) => void,
        onError: (error: Event) => void,
        onClose: () => void
    ): WebSocket {
        // Determine the WS URL (ws:// or wss:// depending on API_BASE_URL)
        const wsProtocol = API_BASE_URL.startsWith('https') ? 'wss' : 'ws';
        const wsUrl = new URL('/chat/ws', API_BASE_URL);
        wsUrl.protocol = wsProtocol;

        // Browsers can't set Authorization headers on a WebSocket handshake, so
        // the backend validates the JWT from a ?token= query parameter instead.
        const token = getToken();
        if (token) wsUrl.searchParams.set('token', token);

        const ws = new WebSocket(wsUrl.toString());

        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                onMessage(data);
            } catch (err) {
                console.error('Error parsing WebSocket message:', err);
            }
        };

        ws.onerror = onError;
        ws.onclose = onClose;

        return ws;
    }
};
