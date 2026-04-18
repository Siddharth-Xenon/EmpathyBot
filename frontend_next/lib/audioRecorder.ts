const DB_NAME = "empathy_audio_db";
const STORE_NAME = "recordings";

export interface SavedRecording {
  sessionId: string;
  blob: Blob;
  timestamp: number;
}

/**
 * Initializes and returns the IndexedDB instance for audio recovery.
 */
function getDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "sessionId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Saves an audio blob to IndexedDB for a specific session.
 */
export async function saveRecordingToIDB(sessionId: string, blob: Blob) {
  const db = await getDB();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const data: SavedRecording = { sessionId, blob, timestamp: Date.now() };
    const request = store.put(data);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Retrieves a saved recording from IndexedDB.
 */
export async function getSavedRecording(sessionId: string): Promise<SavedRecording | null> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(sessionId);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Retrieves all orphaned recordings (useful for a global recovery banner).
 */
export async function getAllSavedRecordings(): Promise<SavedRecording[]> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Deletes a saved recording from IndexedDB after successful upload.
 */
export async function clearSavedRecording(sessionId: string) {
  const db = await getDB();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(sessionId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export class AudioRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stream: MediaStream | null = null;
  private saveInterval: NodeJS.Timeout | null = null;

  constructor(private sessionId: string) {}

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    this.mediaRecorder = new MediaRecorder(this.stream);
    this.chunks = [];

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    // Request data every 5 seconds so we constantly have chunks to save
    this.mediaRecorder.start(5000);

    // Periodically save the current merged blob to IndexedDB
    this.saveInterval = setInterval(async () => {
      if (this.chunks.length > 0) {
        const currentBlob = new Blob(this.chunks, { type: this.chunks[0].type });
        try {
          await saveRecordingToIDB(this.sessionId, currentBlob);
        } catch (err) {
          console.error("Failed to backup recording to IndexedDB:", err);
        }
      }
    }, 10000);
  }

  async stop(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        return reject(new Error("No active recording"));
      }

      this.mediaRecorder.onstop = async () => {
        if (this.saveInterval) clearInterval(this.saveInterval);
        
        // Stop all tracks to release the microphone
        if (this.stream) {
          this.stream.getTracks().forEach((track) => track.stop());
        }

        const finalBlob = new Blob(this.chunks, { type: this.chunks[0]?.type || 'audio/webm' });
        
        // Final save to IndexedDB just in case it crashes during upload
        await saveRecordingToIDB(this.sessionId, finalBlob);
        
        resolve(finalBlob);
      };

      this.mediaRecorder.stop();
    });
  }

  pause() {
    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      this.mediaRecorder.pause();
    }
  }

  resume() {
    if (this.mediaRecorder && this.mediaRecorder.state === "paused") {
      this.mediaRecorder.resume();
    }
  }
}
