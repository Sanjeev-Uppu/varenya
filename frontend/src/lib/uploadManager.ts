
import * as tus from "tus-js-client";

import {
  cancelUploadSession,
  completeUploadSession,
  createUploadSession,
  failUploadSession,
  getUploadPartUrl,
  markUploadStarted,
  type CreateUploadSessionRequest,
  type MultipartUploadPart,
  type UploadSession,
  type UploadType,
} from "./api";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const SUPABASE_CHUNK_SIZE = 6 * 1024 * 1024;
const BUNNY_CHUNK_SIZE = 8 * 1024 * 1024;

const MAX_CONCURRENT_PARTS = 2;
const MAX_PART_RETRIES = 5;

const RETRY_DELAYS = [
  0,
  3000,
  5000,
  10000,
  20000,
  30000,
  60000,
];

export type UploadStatus =
  | "preparing"
  | "uploading"
  | "paused"
  | "finalizing"
  | "completed"
  | "failed"
  | "cancelled";

export interface UploadProgress {
  bytesUploaded: number;
  bytesTotal: number;
  percentage: number;
  speedBytesPerSecond: number;
  remainingSeconds: number | null;
}

export interface UploadTaskCallbacks {
  onStatusChange?: (status: UploadStatus) => void;
  onProgress?: (progress: UploadProgress) => void;
  onCompleted?: (session: UploadSession) => void;
  onError?: (error: Error) => void;
}

export interface UploadTaskOptions extends UploadTaskCallbacks {
  lessonId: string;
  file: File;
  uploadType: UploadType;
  title?: string;
}

export interface UploadTask {
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): void;
  cancel(): Promise<void>;
  getSession(): UploadSession | null;
  getStatus(): UploadStatus;
}

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function getFileContentType(file: File): string {
  if (file.type) return file.type;

  const extension = file.name.split(".").pop()?.toLowerCase();

  const mimeTypes: Record<string, string> = {
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    mkv: "video/x-matroska",
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    txt: "text/plain",
    zip: "application/zip",
  };

  return extension
    ? mimeTypes[extension] ?? "application/octet-stream"
    : "application/octet-stream";
}

function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  throw new Error(
    "Secure ID generation is unavailable in this browser."
  );
}

function getError(error: unknown): Error {
  return error instanceof Error
    ? error
    : new Error("The upload could not be completed.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// --------------------------------------------------
// UPLOAD TASK
// --------------------------------------------------

class LessonUploadTask implements UploadTask {
  private readonly options: UploadTaskOptions;

  private session: UploadSession | null = null;
  private upload: tus.Upload | null = null;

  private status: UploadStatus = "preparing";

  private startPromise: Promise<void> | null = null;
  private resolveStart: (() => void) | null = null;
  private rejectStart: ((error: Error) => void) | null = null;

  private paused = false;
  private cancelled = false;
  private finalized = false;

  private lastProgressTime = 0;
  private lastUploadedBytes = 0;

  private activeControllers = new Set<AbortController>();

  private uploadedParts = new Map<number, MultipartUploadPart>();
  private partProgress = new Map<number, number>();

  private pauseWaiters = new Set<() => void>();

  private nextPartNumber = 1;

  private multipartTotalParts = 0;
  private multipartPartSize = 0;

  private multipartWorkers: Promise<void> | null = null;

  constructor(options: UploadTaskOptions) {
    this.options = options;
  }

  getSession(): UploadSession | null {
    return this.session;
  }

  getStatus(): UploadStatus {
    return this.status;
  }

  private setStatus(status: UploadStatus): void {
    this.status = status;
    this.options.onStatusChange?.(status);
  }

  // --------------------------------------------------
  // SESSION
  // --------------------------------------------------

  private async prepareSession(): Promise<void> {
    const { lessonId, file, uploadType } = this.options;

    if (!file || file.size <= 0) {
      throw new Error("Please select a valid file.");
    }

    const payload: CreateUploadSessionRequest = {
      upload_type: uploadType,
      filename: file.name,
      content_type: getFileContentType(file),
      size_bytes: file.size,
      idempotency_key: createIdempotencyKey(),
    };

    this.session = await createUploadSession(
      lessonId,
      payload
    );

    if (!this.session.session_id || !this.session.upload) {
      throw new Error(
        "The server returned invalid upload credentials."
      );
    }

    if (this.session.upload_type !== uploadType) {
      throw new Error(
        "The server returned an unexpected upload type."
      );
    }

    if (
      uploadType === "video" &&
      this.session.provider !== "bunny"
    ) {
      throw new Error("Invalid provider for video upload.");
    }

    if (
      uploadType === "document" &&
      this.session.provider !== "bunny_storage" &&
      this.session.provider !== "supabase"
    ) {
      throw new Error("Invalid provider for document upload.");
    }
  }

  // --------------------------------------------------
  // BUNNY STREAM VIDEO
  // --------------------------------------------------

  private createBunnyUpload(): tus.Upload {
    if (!this.session || this.session.provider !== "bunny") {
      throw new Error(
        "Bunny upload credentials are unavailable."
      );
    }

    const credentials = this.session.upload;

    if (!("video_id" in credentials)) {
      throw new Error("Invalid Bunny upload credentials.");
    }

    return new tus.Upload(this.options.file, {
      endpoint: credentials.endpoint,
      chunkSize: BUNNY_CHUNK_SIZE,
      retryDelays: RETRY_DELAYS,

      headers: {
        AuthorizationSignature: credentials.signature,
        AuthorizationExpire: String(credentials.expires),
        VideoId: credentials.video_id,
        LibraryId: credentials.library_id,
      },

      metadata: {
        filetype: getFileContentType(this.options.file),
        title: this.options.title || this.options.file.name,
      },

      storeFingerprintForResuming: true,
      removeFingerprintOnSuccess: true,

      onProgress: (uploaded, total) => {
        this.reportProgress(uploaded, total);
      },

      onSuccess: () => {
        void this.finalizeUpload();
      },

      onError: (error) => {
        void this.handleUploadError(error);
      },
    });
  }

  // --------------------------------------------------
  // LEGACY SUPABASE TUS
  // --------------------------------------------------

  private createSupabaseUpload(): tus.Upload {
    if (!this.session || this.session.provider !== "supabase") {
      throw new Error(
        "Supabase upload credentials are unavailable."
      );
    }

    const credentials = this.session.upload;

    if (!("token" in credentials)) {
      throw new Error("Invalid Supabase upload credentials.");
    }

    return new tus.Upload(this.options.file, {
      endpoint: credentials.endpoint,
      chunkSize: SUPABASE_CHUNK_SIZE,
      retryDelays: RETRY_DELAYS,

      headers: {
        "x-signature": credentials.token,
        "x-upsert": "false",
      },

      metadata: {
        bucketName: credentials.bucket,
        objectName: credentials.object_key,
        contentType: getFileContentType(this.options.file),
        cacheControl: "3600",
      },

      storeFingerprintForResuming: true,
      removeFingerprintOnSuccess: true,

      onProgress: (uploaded, total) => {
        this.reportProgress(uploaded, total);
      },

      onSuccess: () => {
        void this.finalizeUpload();
      },

      onError: (error) => {
        void this.handleUploadError(error);
      },
    });
  }

  // --------------------------------------------------
  // PROGRESS
  // --------------------------------------------------

  private reportProgress(
    bytesUploaded: number,
    bytesTotal: number
  ): void {
    const now = Date.now();

    const elapsedSeconds = this.lastProgressTime
      ? (now - this.lastProgressTime) / 1000
      : 0;

    const difference =
      bytesUploaded - this.lastUploadedBytes;

    const speed =
      elapsedSeconds > 0 && difference >= 0
        ? difference / elapsedSeconds
        : 0;

    const remainingBytes = Math.max(
      0,
      bytesTotal - bytesUploaded
    );

    this.lastProgressTime = now;
    this.lastUploadedBytes = bytesUploaded;

    this.options.onProgress?.({
      bytesUploaded,
      bytesTotal,
      percentage:
        bytesTotal > 0
          ? Math.min(100, (bytesUploaded / bytesTotal) * 100)
          : 0,
      speedBytesPerSecond: speed,
      remainingSeconds:
        speed > 0 ? remainingBytes / speed : null,
    });
  }

  private reportMultipartProgress(): void {
    let uploaded = 0;

    for (const value of this.partProgress.values()) {
      uploaded += value;
    }

    this.reportProgress(
      Math.min(uploaded, this.options.file.size),
      this.options.file.size
    );
  }

  // --------------------------------------------------
  // PAUSE / RESUME GATE
  // --------------------------------------------------

  private async waitUntilResumed(): Promise<void> {
    while (this.paused && !this.cancelled) {
      await new Promise<void>((resolve) => {
        this.pauseWaiters.add(resolve);
      });
    }
  }

  private wakePausedWorkers(): void {
    for (const resolve of this.pauseWaiters) {
      resolve();
    }

    this.pauseWaiters.clear();
  }

  // --------------------------------------------------
  // MULTIPART PART UPLOAD
  // --------------------------------------------------

  private async uploadPart(
    partNumber: number,
    start: number,
    end: number
  ): Promise<void> {
    if (!this.session || this.session.provider !== "bunny_storage") {
      throw new Error("Bunny Storage session is unavailable.");
    }

    const blob = this.options.file.slice(start, end);

    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= MAX_PART_RETRIES; attempt++) {
      if (this.cancelled) {
        throw new Error("Upload was cancelled.");
      }

      await this.waitUntilResumed();

      if (this.uploadedParts.has(partNumber)) {
        return;
      }

      const controller = new AbortController();
      this.activeControllers.add(controller);

      try {
        const { upload_url } = await getUploadPartUrl(
          this.session.session_id,
          partNumber
        );

        if (this.cancelled) {
          throw new Error("Upload was cancelled.");
        }

        if (this.paused) {
          continue;
        }

const response = await this.uploadBlobWithProgress(
  upload_url,
  blob,
  controller,
  partNumber
);

        const etag = response.headers.get("ETag");

        if (!etag) {
          throw new Error(
            "ETag was not returned. Check Bunny Storage CORS settings."
          );
        }

        this.uploadedParts.set(partNumber, {
          PartNumber: partNumber,
          ETag: etag,
        });

        this.partProgress.set(partNumber, blob.size);
        this.reportMultipartProgress();

        return;
      } catch (error) {
        if (this.cancelled) {
          throw new Error("Upload was cancelled.");
        }

        if (this.paused || controller.signal.aborted) {
          continue;
        }

        lastError = getError(error);

        if (attempt < MAX_PART_RETRIES) {
          await sleep(
            RETRY_DELAYS[
              Math.min(attempt + 1, RETRY_DELAYS.length - 1)
            ]
          );
        }
      } finally {
        this.activeControllers.delete(controller);
      }
    }

    throw lastError || new Error(`Part ${partNumber} failed.`);
  }

  // --------------------------------------------------
  // BROWSER UPLOAD WITH PROGRESS
  // --------------------------------------------------

private uploadBlobWithProgress(
  url: string,
  blob: Blob,
  controller: AbortController,
  partNumber: number
): Promise<Response> {

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      const abort = () => xhr.abort();

      controller.signal.addEventListener(
        "abort",
        abort,
        { once: true }
      );

      xhr.open("PUT", url, true);

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;

        this.partProgress.set(
          partNumber,
          Math.min(event.loaded, blob.size)
        );

        this.reportMultipartProgress();
      };

      xhr.onload = () => {
        controller.signal.removeEventListener("abort", abort);

        const headers = new Headers();

        const rawHeaders = xhr.getAllResponseHeaders();

        rawHeaders.trim().split(/[\r\n]+/).forEach((line) => {
          const separator = line.indexOf(":");

          if (separator > 0) {
            headers.append(
              line.slice(0, separator).trim(),
              line.slice(separator + 1).trim()
            );
          }
        });

        resolve(
          new Response(null, {
            status: xhr.status,
            statusText: xhr.statusText,
            headers,
          })
        );
      };

      xhr.onerror = () => {
        controller.signal.removeEventListener("abort", abort);
        reject(new Error(`Network error uploading part ${partNumber}.`));
      };

      xhr.onabort = () => {
        controller.signal.removeEventListener("abort", abort);
        reject(new Error("Upload request was interrupted."));
      };

      xhr.ontimeout = () => {
        controller.signal.removeEventListener("abort", abort);
        reject(new Error(`Upload timed out for part ${partNumber}.`));
      };

      if (controller.signal.aborted) {
        xhr.abort();
        return;
      }

      xhr.send(blob);
    });
  }

  // --------------------------------------------------
  // MULTIPART WORKERS
  // --------------------------------------------------

  private async multipartWorker(): Promise<void> {
    while (!this.cancelled) {
      await this.waitUntilResumed();

      if (this.cancelled) return;

      const partNumber = this.nextPartNumber++;

      if (partNumber > this.multipartTotalParts) {
        return;
      }

      const start =
        (partNumber - 1) * this.multipartPartSize;

      const end = Math.min(
        start + this.multipartPartSize,
        this.options.file.size
      );

      await this.uploadPart(partNumber, start, end);
    }
  }

  private async uploadMultipartDocument(): Promise<void> {
    if (!this.session || this.session.provider !== "bunny_storage") {
      throw new Error("Bunny Storage credentials are unavailable.");
    }

    const credentials = this.session.upload;

    if (!("part_size_bytes" in credentials)) {
      throw new Error("Invalid Bunny Storage credentials.");
    }

    const partSize = credentials.part_size_bytes;

    if (!Number.isFinite(partSize) || partSize <= 0) {
      throw new Error("Invalid multipart part size.");
    }

    this.multipartPartSize = partSize;

    this.multipartTotalParts = Math.ceil(
      this.options.file.size / partSize
    );

    if (
      this.multipartTotalParts <= 0 ||
      this.multipartTotalParts > credentials.max_parts
    ) {
      throw new Error("The file exceeds the multipart upload limit.");
    }

    this.nextPartNumber = 1;

    this.setStatus("uploading");

    const workers = Array.from(
      {
        length: Math.min(
          MAX_CONCURRENT_PARTS,
          this.multipartTotalParts
        ),
      },
      () => this.multipartWorker()
    );

    this.multipartWorkers = Promise.all(workers).then(
      () => undefined
    );

    await this.multipartWorkers;

    if (this.cancelled) {
      throw new Error("Upload was cancelled.");
    }

    if (this.uploadedParts.size !== this.multipartTotalParts) {
      throw new Error("Some document parts were not uploaded.");
    }

    const parts = Array.from(
      this.uploadedParts.values()
    ).sort((a, b) => a.PartNumber - b.PartNumber);

    await this.finalizeMultipartUpload(parts);
  }

  // --------------------------------------------------
  // MULTIPART COMPLETION
  // --------------------------------------------------

  private async finalizeMultipartUpload(
    parts: MultipartUploadPart[]
  ): Promise<void> {
    if (this.finalized || this.cancelled || !this.session) {
      return;
    }

    this.finalized = true;
    this.setStatus("finalizing");

    try {
      await completeUploadSession(
        this.session.session_id,
        {
          title: this.options.title || this.options.file.name,
          parts,
        }
      );

      this.setStatus("completed");

      this.options.onCompleted?.(this.session);
      this.resolveStart?.();
    } catch (error) {
      this.finalized = false;

      const finalizationError = getError(error);

      this.rejectStart?.(finalizationError);
      this.options.onError?.(finalizationError);
    }
  }

  // --------------------------------------------------
  // TUS COMPLETION
  // --------------------------------------------------

  private async finalizeUpload(): Promise<void> {
    if (this.finalized || this.cancelled || !this.session) {
      return;
    }

    this.finalized = true;
    this.setStatus("finalizing");

    try {
      await completeUploadSession(
        this.session.session_id,
        this.options.uploadType === "document"
          ? {
              title:
                this.options.title || this.options.file.name,
            }
          : {}
      );

      this.setStatus("completed");

      this.options.onCompleted?.(this.session);
      this.resolveStart?.();
    } catch (error) {
      this.finalized = false;

      const finalizationError = getError(error);

      this.rejectStart?.(finalizationError);
      this.options.onError?.(finalizationError);
    }
  }

  // --------------------------------------------------
  // FAILURE
  // --------------------------------------------------

  private async handleUploadError(error: Error): Promise<void> {
    if (this.cancelled || this.paused) return;

    this.setStatus("failed");

    if (this.session) {
      try {
        await failUploadSession(this.session.session_id, {
          error_message: error.message,
        });
      } catch {
        // Preserve original upload error.
      }
    }

    this.rejectStart?.(error);
    this.options.onError?.(error);
  }

  // --------------------------------------------------
  // START
  // --------------------------------------------------

  start(): Promise<void> {
    if (this.startPromise) {
      return this.startPromise;
    }

    this.startPromise = new Promise<void>((resolve, reject) => {
      this.resolveStart = resolve;
      this.rejectStart = reject;
    });

    void this.initializeAndStart();

    return this.startPromise;
  }

  private async initializeAndStart(): Promise<void> {
    try {
      this.setStatus("preparing");

      await this.prepareSession();

      if (this.cancelled) return;

      if (!this.session) {
        throw new Error("Upload session was not created.");
      }

      await markUploadStarted(this.session.session_id);

      if (this.cancelled) return;

      if (this.session.provider === "bunny_storage") {
        await this.uploadMultipartDocument();
        return;
      }

      this.upload =
        this.session.provider === "bunny"
          ? this.createBunnyUpload()
          : this.createSupabaseUpload();

      const previousUploads =
        await this.upload.findPreviousUploads();

      if (previousUploads.length > 0) {
        this.upload.resumeFromPreviousUpload(
          previousUploads[0]
        );
      }

      if (this.cancelled) return;

      if (!this.paused) {
        this.setStatus("uploading");
        this.upload.start();
      }
    } catch (error) {
      if (this.cancelled) return;

      const uploadError = getError(error);

      this.setStatus("failed");
      this.rejectStart?.(uploadError);
      this.options.onError?.(uploadError);
    }
  }

  // --------------------------------------------------
  // PAUSE
  // --------------------------------------------------

  async pause(): Promise<void> {
    if (
      this.status !== "uploading" ||
      this.cancelled
    ) {
      return;
    }

    this.paused = true;

    if (this.upload) {
      await this.upload.abort(false);
    } else {
      for (const controller of this.activeControllers) {
        controller.abort();
      }
    }

    this.setStatus("paused");
  }

  // --------------------------------------------------
  // RESUME
  // --------------------------------------------------

  resume(): void {
    if (!this.paused || this.cancelled) return;

    this.paused = false;

    this.wakePausedWorkers();

    if (this.upload) {
      this.setStatus("uploading");
      this.upload.start();
    } else if (this.session?.provider === "bunny_storage") {
      this.setStatus("uploading");
    }
  }

  // --------------------------------------------------
  // CANCEL
  // --------------------------------------------------

  async cancel(): Promise<void> {
    if (this.cancelled || this.status === "completed") {
      return;
    }

    this.cancelled = true;

    this.wakePausedWorkers();

    for (const controller of this.activeControllers) {
      controller.abort();
    }

    try {
      if (this.upload) {
        await this.upload.abort(true);
      }
    } catch {
      // Continue with backend cancellation.
    }

    if (this.session) {
      try {
        await cancelUploadSession(this.session.session_id);
      } catch (error) {
        console.error(
          "Unable to cancel upload session:",
          error
        );
      }
    }

    this.setStatus("cancelled");

    this.rejectStart?.(
      new Error("Upload was cancelled.")
    );
  }
}

// --------------------------------------------------
// PUBLIC FACTORY
// --------------------------------------------------

export function createLessonUploadTask(
  options: UploadTaskOptions
): UploadTask {
  return new LessonUploadTask(options);
}
