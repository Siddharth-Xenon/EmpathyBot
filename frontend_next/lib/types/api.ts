export interface User {
    id: string;
    email: string;
    name: string;
    created_at: string;
}

export interface AuthResponse {
    access_token: string;
    token_type: string;
    user: User;
}

export interface LoginRequest {
    email: string;
    password: string;
}

export interface RegisterRequest {
    name: string;
    email: string;
    password: string;
}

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
    id: string;
    speaker: string;
    text: string;
    start_time?: number;
    end_time?: number;
}

export interface TranscribeResponse {
    status: string;
    provider_used: string;
    transcript: TranscriptSegment[];
}

export interface SessionCreateRequest {
    client_name: string;
    client_id?: string;
    session_date?: string;
    notes?: string;
}

export interface Session {
    _id: string;
    client_name: string;
    client_id?: string;
    status: string;
    session_date?: string;
    notes?: string;
    audio_file_path?: string;
    is_archived?: boolean;
    archived_at?: string;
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

export type TranscriptionStatus =
    | 'pending'
    | 'queued'
    | 'submitting'
    | 'provider_processing'
    | 'completed'
    | 'failed';

export interface Transcription {
    _id?: string;
    session_id: string;
    provider: string;
    transcript: TranscriptSegment[];
    raw_audio_path?: string;
    status?: TranscriptionStatus;
    error?: string | null;
    attempts?: number;
    poll_attempts?: number;
    provider_job_id?: string | null;
    provider_state?: string | null;
    next_poll_at?: string;
    last_error?: string | null;
    queued_at?: string;
    started_at?: string;
    finished_at?: string;
    created_at?: string;
}

export interface TranscriptionResponse {
    status: string;
    transcription: Transcription;
}

export interface UploadAudioResponse {
    status: string;
    session_id: string;
    transcription_id: string;
    audio_path: string;
    provider: string;
    transcription_status: TranscriptionStatus;
}

export interface TranscriptionStatusResponse {
    status: string;
    transcription: Transcription;
}

/** Body for POST /sessions/{id}/audio-upload-url (direct-to-GCS upload). */
export interface AudioUploadUrlRequest {
    filename: string;
    content_type: string;
    size_bytes: number;
}

/** Response for POST /sessions/{id}/audio-upload-url. */
export interface AudioUploadUrlResponse {
    upload_url: string;
    gs_uri: string;
    transcription_id: string;
    expires_at: string;
}

/** Response for POST /sessions/{id}/transcriptions/{tid}/finalize. */
export interface FinalizeUploadResponse {
    status: string;
    session_id: string;
    transcription_id: string;
    provider: string;
    transcription_status: TranscriptionStatus;
}

export interface RunFeatureResponse {
    status: string;
    artifact_id: string;
    [key: string]: any;
}

export interface ContentBlock {
    text: string;
    source_line_ids?: Record<string, string>;
    has_unverified_claims?: boolean;
}

export interface ArtifactContentSection {
    section_name: string;
    content_blocks: string | ContentBlock[];
}

export interface ArtifactContent {
    type: string;
    session_id: string;
    document_format?: string;
    content?: ArtifactContentSection[];
    risk_flags?: {
        risk_detected: boolean;
        risk_type: string[];
        explanation: string;
        flagged_line_ids: string[];
    };
    metadata?: {
        model_used: string;
        template_id?: string;
    };
    [key: string]: any;
}

export interface Artifact {
    _id: string;
    session_id: string;
    artifact_type: string;
    content: ArtifactContent;
    status: string;
    created_at: string;
}

export interface ArtifactsResponse {
    status: string;
    artifacts: Artifact[];
}

export interface LastSessionInfo {
    date?: string;
    days_ago?: number;
    summary?: string;
}

export interface HomeworkStatus {
    assigned?: string;
    from_session_date?: string;
}

export interface BriefRiskHistory {
    flags: string[];
    last_mentioned?: string;
    context?: string;
}

export interface BriefMedication {
    name: string;
    dosage?: string;
    notes?: string;
}

export interface BriefTreatmentContext {
    modality?: string;
    diagnosis: string[];
    session_count?: number;
}

export interface PreSessionBrief {
    client_name: string;
    last_session?: LastSessionInfo;
    active_threads: string[];
    homework_status?: HomeworkStatus;
    risk_history?: BriefRiskHistory;
    medications: BriefMedication[];
    treatment_context?: BriefTreatmentContext;
}

export interface PreSessionBriefResponse {
    status: string;
    brief: PreSessionBrief;
}

export interface ClientChatMessage {
    role: 'user' | 'assistant';
    content: string;
}

export interface ClientChatSourceSession {
    session_id: string;
    session_date?: string | null;
}

export interface ClientChatResponse {
    answer: string;
    sources: {
        memories_used: number;
        transcript_sessions: ClientChatSourceSession[];
    };
}

export interface ClientMemory {
    id: string;
    memory: string;
    user_id: string;
    created_at: string;
    updated_at: string;
    categories?: string[] | null;
    metadata: {
        client_id?: string;
        session_id?: string;
        session_date?: string;
        edited_by_therapist?: boolean;
    };
}

export interface ClientMemorySearchResult {
    id: string;
    memory: string;
    score: number;
    categories?: string[] | null;
    metadata: {
        client_id?: string;
        session_id?: string;
        session_date?: string;
        edited_by_therapist?: boolean;
    };
    created_at: string;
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

export interface Medication {
    name: string;
    dosage?: string;
    notes?: string;
}

export interface EmergencyContact {
    name: string;
    phone: string;
    relationship?: string;
}

export interface Client {
    id: string;
    name: string;
    phone: string;
    email?: string;
    date_of_birth?: string;
    status: string;
    created_at?: string;
    updated_at?: string;
    gender?: string;
    pronouns?: string;
    diagnosis?: string[];
    treatment_modality?: string;
    medications?: Medication[];
    risk_flags?: string[];
    emergency_contact?: EmergencyContact;
    referral_source?: string;
    insurance_reference?: string;
    intake_notes?: string;
}

export interface ClientCreateRequest {
    name: string;
    phone: string;
    email?: string;
    date_of_birth?: string;
    gender?: string;
    pronouns?: string;
    diagnosis?: string[];
    treatment_modality?: string;
    medications?: Medication[];
    risk_flags?: string[];
    emergency_contact?: EmergencyContact;
    referral_source?: string;
    insurance_reference?: string;
    intake_notes?: string;
}

export interface ClientUpdateRequest {
    name?: string;
    phone?: string;
    email?: string;
    date_of_birth?: string;
    gender?: string;
    pronouns?: string;
    diagnosis?: string[];
    treatment_modality?: string;
    medications?: Medication[];
    risk_flags?: string[];
    emergency_contact?: EmergencyContact;
    referral_source?: string;
    insurance_reference?: string;
    intake_notes?: string;
}
