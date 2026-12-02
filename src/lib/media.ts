// Local camera/mic. We always send exactly one video track: the camera when it's
// on, otherwise a tiny blank canvas track. Turning the camera off really stops
// it (the camera light goes out); turning it on swaps the track on every call.

export class LocalMedia {
  readonly stream = new MediaStream();
  private cam: MediaStreamTrack | null = null;
  private mic: MediaStreamTrack | null = null;
  private placeholder: MediaStreamTrack;

  private constructor() {
    const canvas = Object.assign(document.createElement('canvas'), { width: 160, height: 120 });
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#1c1927';
    g.fillRect(0, 0, 160, 120);
    this.placeholder = canvas.captureStream(1).getVideoTracks()[0];
  }

  static async create(wantCam: boolean) {
    const m = new LocalMedia();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      m.mic = s.getAudioTracks()[0];
      m.mic.enabled = false; // everyone starts muted
      m.stream.addTrack(m.mic);
    } catch { /* no mic or denied; fine */ }
    m.stream.addTrack(m.placeholder);
    if (wantCam) await m.setCam(true).catch(() => {});
    return m;
  }

  get camOn() { return !!this.cam; }
  get hasMic() { return !!this.mic; }
  get micOn() { return !!this.mic?.enabled; }

  /** Returns the new outgoing video track so the room can swap it on live calls. */
  async setCam(on: boolean): Promise<MediaStreamTrack> {
    if (on && !this.cam) {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, frameRate: 15 } });
      this.cam = s.getVideoTracks()[0];
      this.swap(this.cam);
    } else if (!on && this.cam) {
      this.cam.stop();
      this.cam = null;
      this.swap(this.placeholder);
    }
    return this.cam ?? this.placeholder;
  }

  setMic(on: boolean) { if (this.mic) this.mic.enabled = on; }

  private swap(track: MediaStreamTrack) {
    this.stream.getVideoTracks().forEach((t) => this.stream.removeTrack(t));
    this.stream.addTrack(track);
  }

  stop() {
    this.cam?.stop();
    this.mic?.stop();
    this.placeholder.stop();
  }
}
