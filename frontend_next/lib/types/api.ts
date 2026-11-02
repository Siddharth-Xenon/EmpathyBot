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

export type TranscriptionStatus = 'pending' | 'completed' | 'failed';

export interface Transcription {
    _id?: string;
    session_id: string;
    provider: string;
    transcript: TranscriptSegment[];
    raw_audio_path?: string;
    status?: string;
    error?: string | null;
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

// ── Case Conceptualization ──────────────────────────────────────────
// Mirrors app/models/case_conceptualization.py (the locked schema). Slice 01
// renders these as structured text; later slices use evidence/links/ids.

export type ConceptConfidence = "tentative" | "supported" | "well_established";
export type ConceptSourceType = "transcript" | "note" | "memory";
export type ConceptStatus = "ai_draft" | "therapist_reviewed";
export type RiskIndicatorType = "SI" | "SH" | "abuse" | "substance";
export type RiskSource = "profile" | "session_risk_flag";
export type ChangeType = "add" | "strengthen" | "contradict" | "modify";
export type RevisionStatus = "pending" | "accepted" | "rejected";

export interface Evidence {
    quote?: string | null;
    source_type: ConceptSourceType;
    session_id?: string | null;
    segment_id?: string | null;
}

export interface Hypothesis {
    id?: string | null;
    text: string;
    confidence: ConceptConfidence;
    evidence: Evidence[];
    edited_by_therapist: boolean;
}

export interface BeliefNode extends Hypothesis {
    links: string[];
}

export interface MaintenanceCycle extends Hypothesis {
    name: string;
    steps: string[];
}

export interface SituationLink extends Hypothesis {
    situation: string;
    automatic_thought: string;
    meaning: string;
    emotion: string;
    behaviour: string;
}

export interface RiskIndicator {
    type: RiskIndicatorType;
    source: RiskSource;
    session_id?: string | null;
    detail?: string | null;
}

export interface RiskFormulation {
    indicators: RiskIndicator[];
    understanding: string;
    linked_factor_ids: string[];
}

export interface FivePs {
    predisposing: Hypothesis[];
    precipitating: Hypothesis[];
    perpetuating: MaintenanceCycle[];
    protective: Hypothesis[];
}

export interface CognitiveModel {
    core_beliefs: BeliefNode[];
    intermediate_beliefs: BeliefNode[];
    coping_strategies: Hypothesis[];
    situations: SituationLink[];
}

export interface CaseConceptualization {
    version: number;
    status: ConceptStatus;
    generated_at: string;
    model_used?: string | null;
    source_fingerprint?: string | null;
    disclaimer: string;
    presenting_problems: Hypothesis[];
    five_ps: FivePs;
    cognitive_model: CognitiveModel;
    risk: RiskFormulation;
}

/** A single AI-proposed change to an existing formulation (slices 07–08). */
export interface ProposedRevision {
    target_id: string;                 // element id, or the literal "new"
    target_section?: string | null;    // which list a "new" element joins
    change_type: ChangeType;
    text: string;
    rationale: string;
    evidence: Evidence[];
    status: RevisionStatus;
}

/**
 * GET /clients/{id}/conceptualization → current version.
 * `stale` (slice 06) flags that new sessions exist since this was generated;
 * `version` mirrors content.version.
 */
export interface CaseConceptualizationResponse {
    status: string;
    conceptualization: CaseConceptualization;
    stale?: boolean;
    version?: number;
}

/**
 * POST /clients/{id}/conceptualization may return EITHER a freshly generated
 * formulation (no current version / force=true) OR a set of proposed revisions
 * (a current version exists and we're refreshing — slice 07). The frontend
 * must handle both shapes per the locked contract.
 */
export interface GenerateConceptualizationResponse {
    status: string;
    conceptualization?: CaseConceptualization;
    stale?: boolean;
    version?: number;
    revisions?: ProposedRevision[];
    based_on_version?: number;
}

/**
 * POST /clients/{id}/conceptualization/revisions → accepted revisions merged
 * into a NEW version (slice 08); the prior version is retained.
 */
export interface ApplyRevisionsResponse {
    status: string;
    conceptualization: CaseConceptualization;
    version?: number;
}

/** GET /clients/{id}/conceptualization/versions → history, newest-first (slice 08). */
export interface ConceptualizationVersionsResponse {
    status: string;
    versions: CaseConceptualization[];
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
