
import {
  createLessonUploadTask,
  type UploadTask,
  type UploadTaskOptions,
  type UploadStatus,
} from "./uploadManager";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const DEFAULT_CONCURRENCY = 2;

export type QueueItemStatus =
  | UploadStatus
  | "queued";

export interface UploadQueueItem {
  id: string;
  options: UploadTaskOptions;
  task: UploadTask | null;
  status: QueueItemStatus;
  error: string | null;
}

type QueueListener = (items: UploadQueueItem[]) => void;

// --------------------------------------------------
// UPLOAD QUEUE
// --------------------------------------------------

export class UploadQueue {
  private items = new Map<string, UploadQueueItem>();

  private listeners = new Set<QueueListener>();

  private activeCount = 0;

  private readonly concurrency: number;

  constructor(concurrency = DEFAULT_CONCURRENCY) {
    this.concurrency = Math.max(1, concurrency);
  }

  // --------------------------------------------------
  // SUBSCRIBE
  // --------------------------------------------------

  subscribe(listener: QueueListener): () => void {
    this.listeners.add(listener);
    listener(this.getItems());

    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.getItems();

    this.listeners.forEach((listener) => {
      listener(snapshot);
    });
  }

  // --------------------------------------------------
  // GET ITEMS
  // --------------------------------------------------

  getItems(): UploadQueueItem[] {
    return Array.from(this.items.values());
  }

  getItem(id: string): UploadQueueItem | undefined {
    return this.items.get(id);
  }

  // --------------------------------------------------
  // ADD UPLOAD
  // --------------------------------------------------

  add(options: UploadTaskOptions): string {
    const id = crypto.randomUUID();

    const item: UploadQueueItem = {
      id,
      options,
      task: null,
      status: "queued",
      error: null,
    };

    this.items.set(id, item);

    this.notify();
    this.processQueue();

    return id;
  }

  // --------------------------------------------------
  // PROCESS QUEUE
  // --------------------------------------------------

  private processQueue(): void {
    while (this.activeCount < this.concurrency) {
      const next = this.getItems().find(
        (item) => item.status === "queued"
      );

      if (!next) return;

      this.runItem(next);
    }
  }

  // --------------------------------------------------
  // RUN UPLOAD
  // --------------------------------------------------

  private async runItem(item: UploadQueueItem): Promise<void> {
    this.activeCount++;

    item.error = null;

    item.task = createLessonUploadTask({
      ...item.options,

      onStatusChange: (status) => {
        item.status = status;
        item.options.onStatusChange?.(status);
        this.notify();
      },

      onProgress: (progress) => {
        item.options.onProgress?.(progress);
      },

      onCompleted: (session) => {
        item.options.onCompleted?.(session);
        this.notify();
      },

      onError: (error) => {
        item.error = error.message;
        item.options.onError?.(error);
        this.notify();
      },
    });

    item.status = "preparing";
    this.notify();

    try {
      await item.task.start();

      item.status = "completed";
    } catch (error) {
if (item.task?.getStatus() !== "cancelled") {
  item.status = "failed";
  item.error =
    error instanceof Error
      ? error.message
      : "Upload failed.";
}
    } finally {
      this.activeCount = Math.max(0, this.activeCount - 1);

      this.notify();
      this.processQueue();
    }
  }

  // --------------------------------------------------
  // PAUSE
  // --------------------------------------------------

  async pause(id: string): Promise<void> {
    const item = this.items.get(id);

    if (!item) return;

    if (item.status === "queued") {
      item.status = "paused";
      this.notify();
      return;
    }

    if (item.status !== "uploading") return;

    await item.task?.pause();

    this.notify();
  }

  // --------------------------------------------------
  // RESUME
  // --------------------------------------------------

  resume(id: string): void {
    const item = this.items.get(id);

    if (!item || item.status !== "paused") return;

    if (item.task) {
      item.task.resume();
      return;
    }

    item.status = "queued";

    this.notify();
    this.processQueue();
  }

  // --------------------------------------------------
  // CANCEL
  // --------------------------------------------------

  async cancel(id: string): Promise<void> {
    const item = this.items.get(id);

    if (!item) return;

    if (item.status === "completed" || item.status === "cancelled") {
      return;
    }

    if (item.task) {
      await item.task.cancel();
    }

    item.status = "cancelled";

    this.notify();
  }

  // --------------------------------------------------
  // RETRY
  // --------------------------------------------------

  retry(id: string): void {
    const item = this.items.get(id);

    if (!item || item.status !== "failed") return;

    item.task = null;
    item.error = null;
    item.status = "queued";

    this.notify();
    this.processQueue();
  }

  // --------------------------------------------------
  // REMOVE COMPLETED / FAILED ITEMS
  // --------------------------------------------------

  remove(id: string): void {
    const item = this.items.get(id);

    if (!item) return;

    if (
      item.status === "uploading" ||
      item.status === "preparing" ||
      item.status === "finalizing"
    ) {
      return;
    }

    this.items.delete(id);
    this.notify();
  }

  // --------------------------------------------------
  // CLEAR FINISHED ITEMS
  // --------------------------------------------------

  clearFinished(): void {
    for (const [id, item] of this.items) {
      if (
        item.status === "completed" ||
        item.status === "failed" ||
        item.status === "cancelled"
      ) {
        this.items.delete(id);
      }
    }

    this.notify();
  }
}

// --------------------------------------------------
// SHARED QUEUE INSTANCE
// --------------------------------------------------

export const uploadQueue = new UploadQueue(2);
