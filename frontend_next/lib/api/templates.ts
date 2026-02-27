import { fetchClient } from './client';
import {
    NoteTemplate,
    TemplateCreateRequest,
    DeleteResponse
} from '../types/api';

export const templatesService = {
    /**
     * Create a new documentation note template
     */
    async createTemplate(data: TemplateCreateRequest): Promise<NoteTemplate> {
        return fetchClient<NoteTemplate>('/templates/', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    /**
     * List all templates
     */
    async listTemplates(): Promise<NoteTemplate[]> {
        return fetchClient<NoteTemplate[]>('/templates/', {
            method: 'GET',
        });
    },

    /**
     * Get a single template details
     */
    async getTemplate(templateId: string): Promise<NoteTemplate> {
        return fetchClient<NoteTemplate>(`/templates/${templateId}`, {
            method: 'GET',
        });
    },

    /**
     * Update fields in an existing template
     */
    async updateTemplate(templateId: string, data: Partial<TemplateCreateRequest>): Promise<NoteTemplate> {
        return fetchClient<NoteTemplate>(`/templates/${templateId}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    /**
     * Delete a template
     */
    async deleteTemplate(templateId: string): Promise<DeleteResponse> {
        return fetchClient<DeleteResponse>(`/templates/${templateId}`, {
            method: 'DELETE',
        });
    }
};
