// Records the canvas to a video file with MediaRecorder (WebM or MP4, whatever the browser supports).

const MAX_SECONDS = 15;
const TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'];

export class Recorder {
  constructor(canvas, { onStart, onStop, onError }) {
    this.canvas = canvas;
    this.cb = { onStart, onStop, onError };
    this.rec = null;
  }

  toggle() { this.rec ? this.stop() : this.start(); }

  start() {
    if (!window.MediaRecorder || !this.canvas.captureStream) {
      this.cb.onError('Enregistrement vidéo non supporté par ce navigateur');
      return;
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const stream = this.canvas.captureStream(60);
    const chunks = [];
    try {
      this.rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
    } catch (e) {
      this.cb.onError('Impossible de démarrer l\'enregistrement');
      return;
    }
    this.rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    this.rec.onstop = () => {
      const type = this.rec.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunks, { type });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `blob-${Date.now()}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      stream.getTracks().forEach((t) => t.stop());
      this.rec = null;
      clearTimeout(this.timer);
      this.cb.onStop();
    };
    this.rec.start(250);
    this.timer = setTimeout(() => this.stop(), MAX_SECONDS * 1000);
    this.cb.onStart();
  }

  stop() {
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
  }
}
