export interface ChatMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
}

export interface ChatRequest {
    messages: ChatMessage[];
    prompt_version?: string;
}

export interface ChatResponse {
    response: string;
    model_used: string;
    prompt_version_used: string;
}

export interface TranscriptSegment {
    speaker: string;
    text: string;
    start: number;
    end: number;
}

export interface TranscribeResponse {
    status: string;
    provider_used: string;
    transcript: TranscriptSegment[];
}

export interface SessionCreateRequest {
    client_name: string;
    session_date?: string;
    notes?: string;
}

export interface Session {
    _id: string;
    client_name: string;
    status: string;
    session_date?: string;
    notes?: string;
    audio_file_path?: string;
    created_at?: string;
    updated_at?: string;
}

export interface SessionResponse {
    status: string;
    session: Session;
}

export interface ListSessionsResponse {
    status: string;
    sessions: Session[];
}

export interface TranscriptionFeatureResponse {
    status: string;
    session_id: string;
    provider: string;
    transcript: TranscriptSegment[];
}

export interface UploadAudioResponse {
    status: string;
    session_id: string;
    provider_used: string;
    transcript: TranscriptSegment[];
}

export interface RunFeatureResponse {
    status: string;
    artifact_id: string;
    // Dynamic fields may follow, but typically it returns artifact data
    [key: string]: any;
}

export interface Artifact {
    type: string;
    content: string;
}

export interface ArtifactsResponse {
    status: string;
    artifacts: Artifact[];
}

export interface TemplateSection {
    title: string;
    instructions?: string;
}

export interface TemplateCreateRequest {
    name: string;
    description?: string;
    sections: TemplateSection[];
    is_default: boolean;
}

export interface NoteTemplate extends TemplateCreateRequest {
    _id: string;
}

export interface DeleteResponse {
    status: string;
}
