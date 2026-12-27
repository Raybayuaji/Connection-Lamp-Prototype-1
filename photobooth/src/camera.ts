import type { GrayImage } from './dither.ts';
import { toGray } from './tone.ts';

export type CameraProblem = 'denied' | 'missing' | 'busy' | 'insecure' | 'lost' | 'unknown';

export class CameraError extends Error {
  constructor(
    readonly problem: CameraProblem,
    cause?: unknown,
  ) {
    super(`Camera unavailable: ${problem}`, { cause });
    this.name = 'CameraError';
  }
}

export function classifyCameraError(err: unknown): CameraProblem {
  switch ((err as { name?: string } | null)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    default:
      return 'unknown';
  }
}

export class Camera {
  private stream: MediaStream | null = null;
  private pending: Promise<void> | null = null;
  private readonly scratch = document.createElement('canvas');

  constructor(private readonly video: HTMLVideoElement) {}

  get live(): boolean {
    return (
      this.stream?.getVideoTracks()[0]?.readyState === 'live' &&
      this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
    );
  }

  /** Start the camera if needed. Rejects with a CameraError. */
  start(): Promise<void> {
    if (this.live) return Promise.resolve();
    this.pending ??= this.open().finally(() => (this.pending = null));
    return this.pending;
  }

  private async open(): Promise<void> {
    // Browsers hide mediaDevices entirely on plain http:// addresses.
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new CameraError(window.isSecureContext ? 'missing' : 'insecure');
    }
    this.stop();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      this.video.srcObject = this.stream;
      await this.video.play();
    } catch (err) {
      this.stop();
      throw new CameraError(classifyCameraError(err), err);
    }
  }

  private stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  /** Current frame, centre-cropped to the requested shape. */
  grab(width: number, height: number, mirror = false): GrayImage {
    if (!this.live) throw new CameraError('lost');
    const { videoWidth: vw, videoHeight: vh } = this.video;
    const scale = Math.max(width / vw, height / vh);
    const sw = width / scale;
    const sh = height / scale;
    const { scratch } = this;
    if (scratch.width !== width) scratch.width = width;
    if (scratch.height !== height) scratch.height = height;
    const ctx = scratch.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? width : 0, 0);
    ctx.drawImage(this.video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, width, height);
    return toGray(ctx.getImageData(0, 0, width, height).data, width, height);
  }
}
