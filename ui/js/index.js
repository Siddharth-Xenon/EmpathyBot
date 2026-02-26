// DOM Elements
const sessionsContainer = document.getElementById('sessions-container');
const createSessionForm = document.getElementById('createSessionForm');
const modal = document.getElementById('createSessionModal');
const submitBtn = document.getElementById('submitBtn');

// Load sessions on init
document.addEventListener('DOMContentLoaded', loadSessions);

/**
 * Fetch and display all sessions
 */
async function loadSessions() {
    try {
        const response = await EmpathyAPI.getSessions();
        const sessions = response.sessions;

        sessionsContainer.innerHTML = ''; // Clear loading state

        if (sessions.length === 0) {
            sessionsContainer.innerHTML = `
                <div class="col-span-1 md:col-span-2 lg:col-span-3 text-center py-12 bg-white rounded-xl border border-slate-200 shadow-sm">
                    <i class="fa-solid fa-folder-open text-4xl text-slate-300 mb-4"></i>
                    <h3 class="text-lg font-medium text-slate-900 mb-2">No sessions yet</h3>
                    <p class="text-slate-500 mb-4">Create your first therapy session to get started.</p>
                </div>
            `;
            return;
        }

        sessions.forEach(session => {
            const card = document.createElement('a');
            card.href = `/ui/session.html?id=${session._id}`;
            card.className = 'bg-white rounded-xl shadow-sm border border-slate-200 p-5 hover:shadow-md hover:border-primary transition-all duration-200 block group';

            const dateStr = session.session_date ? new Date(session.session_date).toLocaleDateString(undefined, {
                year: 'numeric', month: 'short', day: 'numeric',
                hour: '2-digit', minute: '2-digit'
            }) : 'No date set';

            // Status Badge Colors
            const sid = session._id || session.id;
            let statusClass = 'bg-slate-100 text-slate-800';
            if (session.status === 'created') statusClass = 'bg-slate-100 text-slate-700';
            else if (session.status === 'transcribed') statusClass = 'bg-blue-100 text-blue-800';
            else if (session.status === 'completed') statusClass = 'bg-emerald-100 text-emerald-800';
            else if (session.status === 'failed') statusClass = 'bg-red-100 text-red-800';

            // Trim Notes
            let notesPreview = session.notes || 'No notes provided.';
            if (notesPreview.length > 80) notesPreview = notesPreview.substring(0, 80) + '...';

            card.innerHTML = `
                <div class="flex justify-between items-start mb-3">
                    <h3 class="font-semibold text-lg text-slate-900 group-hover:text-primary transition-colors">${session.client_name}</h3>
                    <span class="px-2.5 py-0.5 rounded-full text-xs font-medium ${statusClass}">
                        ${session.status}
                    </span>
                </div>
                <div class="text-sm text-slate-500 mb-3 flex items-center">
                    <i class="fa-regular fa-calendar mr-2"></i> ${dateStr}
                </div>
                <p class="text-sm text-slate-600 italic line-clamp-2">${notesPreview}</p>
                <div class="mt-4 flex justify-end">
                     <span class="text-primary text-sm font-medium group-hover:underline">View Details <i class="fa-solid fa-arrow-right ml-1 text-xs"></i></span>
                </div>
            `;
            sessionsContainer.appendChild(card);
        });

    } catch (error) {
        sessionsContainer.innerHTML = `
            <div class="col-span-1 md:col-span-2 lg:col-span-3 text-center py-12 text-red-500">
                <i class="fa-solid fa-triangle-exclamation text-3xl mb-4"></i>
                <p>Failed to load sessions. Is the backend running?</p>
                <p class="text-sm mt-2 text-slate-500">${error.message}</p>
            </div>
        `;
        showToast(error.message);
    }
}

/**
 * Handle session creation
 */
createSessionForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Disable button, show loading
    const originalText = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-2"></i> Creating...';
    submitBtn.classList.add('opacity-75', 'cursor-not-allowed');

    const formData = new FormData(createSessionForm);
    const dateInput = formData.get('session_date');

    const sessionData = {
        client_name: formData.get('client_name'),
        notes: formData.get('notes') || null
    };

    if (dateInput) {
        // Convert to ISO string for backend
        sessionData.session_date = new Date(dateInput).toISOString();
    }

    try {
        await EmpathyAPI.createSession(sessionData);
        // Reset and hide form
        createSessionForm.reset();
        modal.classList.add('hidden');
        // Reload list
        await loadSessions();
    } catch (error) {
        showToast(`Failed to create session: ${error.message}`);
    } finally {
        // Reset button
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalText;
        submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
    }
});

// Toast notification logic
let toastTimeout;
function showToast(message) {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    toastMessage.textContent = message;

    // Show toast
    toast.classList.remove('translate-y-full', 'opacity-0');

    // Auto hide after 5 seconds
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(hideToast, 5000);
}

function hideToast() {
    const toast = document.getElementById('toast');
    toast.classList.add('translate-y-full', 'opacity-0');
}
