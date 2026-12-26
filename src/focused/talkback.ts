import type { HomeAssistant } from './types.js';

/** Companion integration that owns the camera side: bitosome/ha-protect-talkback. */
export const TALKBACK_DOMAIN = 'protect_talkback';

const FRAME_SECONDS = 0.02;
const WORKLET_NAME = 'camera-card-microphone';

// Runs on the audio thread: collects 20 ms of the microphone as 16-bit PCM.
const WORKLET_SOURCE = `
registerProcessor('${WORKLET_NAME}', class extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.size = options.processorOptions.size;
    this.frame = new Int16Array(this.size);
    this.filled = 0;
  }
  process(inputs) {
    const samples = inputs[0] && inputs[0][0];
    if (samples) {
      for (let i = 0; i < samples.length; i += 1) {
        const value = Math.max(-1, Math.min(1, samples[i]));
        this.frame[this.filled] = value * 32767;
        this.filled += 1;
        if (this.filled === this.size) {
          this.port.postMessage(this.frame.buffer, [this.frame.buffer]);
          this.frame = new Int16Array(this.size);
          this.filled = 0;
        }
      }
    }
    return true;
  }
});
`;

export type TalkState = 'off' | 'connecting' | 'on';

type TalkEvent =
  | { type: 'started'; handler_id: number }
  | { type: 'ended'; reason: string; message?: string };

/** One press of the talk button, with everything that must be released after it. */
interface TalkRun {
  active: boolean;
  release: Array<() => void>;
}

export const hasTalkback = (hass: HomeAssistant | undefined): boolean => {
  const components = hass?.config?.components;
  return Array.isArray(components) && components.includes(TALKBACK_DOMAIN);
};

export const canTalkThrough = async (
  hass: HomeAssistant,
  cameraEntity: string,
): Promise<boolean> => {
  const info = await hass.callWS<{ supported?: boolean }>({
    type: `${TALKBACK_DOMAIN}/info`,
    entity_id: cameraEntity,
  });
  return info?.supported === true;
};

const talkErrorMessage = (error: unknown): string => {
  switch ((error as { name?: string } | undefined)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Microphone access is blocked. Allow it for Home Assistant in the browser or app settings.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No microphone was found on this device.';
    case 'NotReadableError':
      return 'The microphone is in use by another app.';
  }
  // Home Assistant rejects commands with a plain { code, message } object.
  const message = (error as { message?: unknown } | undefined)?.message;
  return typeof message === 'string' && message ? message : 'Could not start talking.';
};

/**
 * Sends the microphone to a camera speaker while it is on. The microphone is
 * always released when talking stops, whoever or whatever stopped it.
 */
export class TalkbackController {
  private _state: TalkState = 'off';
  private _run?: TalkRun;

  public constructor(
    private readonly _onChange: (state: TalkState, error: string) => void,
  ) {}

  public get state(): TalkState {
    return this._state;
  }

  public stop(error = ''): void {
    const run = this._run;
    if (!run) {
      return;
    }
    this._run = undefined;
    run.active = false;
    this._release(run);
    this._setState('off', error);
  }

  public async start(hass: HomeAssistant, cameraEntity: string): Promise<void> {
    if (this._run) {
      return;
    }
    const run: TalkRun = { active: true, release: [] };
    this._run = run;
    this._setState('connecting');
    try {
      await this._connect(run, hass, cameraEntity);
    } catch (error) {
      if (run.active) {
        this.stop(talkErrorMessage(error));
      }
    } finally {
      // Stopped while waiting: release what was obtained after that.
      if (!run.active) {
        this._release(run);
      }
    }
  }

  private async _connect(
    run: TalkRun,
    hass: HomeAssistant,
    cameraEntity: string,
  ): Promise<void> {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Browsers allow the microphone only over HTTPS. Open Home Assistant at its https:// address to talk.',
      );
    }
    const connection = hass.connection;
    if (!connection) {
      throw new Error('Home Assistant is not connected.');
    }

    // Created before anything is awaited: iOS starts audio only inside the tap.
    const context = new AudioContext();
    run.release.push(() => void context.close().catch(() => undefined));
    void context.resume().catch(() => undefined);

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    run.release.push(() => stream.getTracks().forEach((track) => track.stop()));
    if (!run.active) {
      return;
    }
    stream.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (run.active) {
        this.stop('The microphone was disconnected.');
      }
    });

    const moduleUrl = URL.createObjectURL(
      new Blob([WORKLET_SOURCE], { type: 'text/javascript' }),
    );
    try {
      await context.audioWorklet.addModule(moduleUrl);
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    if (!run.active) {
      return;
    }

    const microphone = new AudioWorkletNode(context, WORKLET_NAME, {
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: { size: Math.round(context.sampleRate * FRAME_SECONDS) },
    });
    const source = context.createMediaStreamSource(stream);
    run.release.push(() => {
      microphone.port.onmessage = null;
      source.disconnect();
    });

    const disconnected = () => {
      if (run.active) {
        this.stop('Talking stopped because Home Assistant disconnected.');
      }
    };
    connection.addEventListener('disconnected', disconnected);
    run.release.push(() => connection.removeEventListener('disconnected', disconnected));

    const unsubscribe = await connection.subscribeMessage<TalkEvent>(
      (event) => {
        if (!run.active) {
          return;
        }
        if (event.type === 'ended') {
          this.stop(event.message || 'The camera ended the talk session.');
          return;
        }
        microphone.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
          const socket = connection.socket;
          if (socket?.readyState !== WebSocket.OPEN) {
            return;
          }
          const message = new Uint8Array(data.byteLength + 1);
          message[0] = event.handler_id;
          message.set(new Uint8Array(data), 1);
          socket.send(message);
        };
        source.connect(microphone);
        // A page nobody looks at must not keep an open microphone. Watched only
        // from here on, because a permission prompt can hide the page too.
        const hidden = () => {
          if (document.hidden) {
            this.stop();
          }
        };
        document.addEventListener('visibilitychange', hidden);
        run.release.push(() => document.removeEventListener('visibilitychange', hidden));
        this._setState('on');
      },
      {
        type: `${TALKBACK_DOMAIN}/talk`,
        entity_id: cameraEntity,
        sample_rate: context.sampleRate,
      },
      // A reconnect must never turn the microphone back on by itself.
      { resubscribe: false },
    );
    run.release.push(() => void unsubscribe().catch(() => undefined));
  }

  private _release(run: TalkRun): void {
    for (const release of run.release.splice(0).reverse()) {
      release();
    }
  }

  private _setState(state: TalkState, error = ''): void {
    this._state = state;
    this._onChange(state, error);
  }
}
