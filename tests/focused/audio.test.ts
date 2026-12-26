// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraCard } from '../../src/focused/card';
import type { HomeAssistant, RawFocusedConfig } from '../../src/focused/types';

for (const tag of ['ha-camera-stream', 'ha-web-rtc-player']) {
  if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {});
}

type TalkMessage = { type: string; [key: string]: unknown };
type Player = HTMLElement & { muted: boolean; entityid: string };

const streaming = (entity_id: string) => ({
  entity_id,
  state: 'recording',
  attributes: { supported_features: 2 },
});

/** Home Assistant with a controllable WebSocket connection. */
const createHass = (options: { talkback?: boolean; supported?: boolean } = {}) => {
  let emit: (message: TalkMessage) => void = () => undefined;
  const listeners = new Map<string, () => void>();
  const unsubscribe = vi.fn().mockResolvedValue(undefined);
  const connection = {
    socket: { readyState: 1, send: vi.fn() },
    subscribeMessage: vi.fn(async (callback: (message: TalkMessage) => void) => {
      emit = callback;
      return unsubscribe;
    }),
    addEventListener: vi.fn((type: string, listener: () => void) =>
      listeners.set(type, listener),
    ),
    removeEventListener: vi.fn((type: string) => listeners.delete(type)),
  };
  const hass = {
    states: Object.fromEntries(
      ['camera.one', 'camera.one_hd', 'camera.two'].map((id) => [id, streaming(id)]),
    ),
    config: { components: options.talkback === false ? [] : ['protect_talkback'] },
    callWS: vi.fn(async () => ({ supported: options.supported ?? true })),
    callService: vi.fn(),
    connection,
  } as unknown as HomeAssistant;
  return {
    hass,
    connection,
    unsubscribe,
    listeners,
    emit: (message: TalkMessage) => emit(message),
  };
};

const config = (focused: RawFocusedConfig['focused'] = {}): RawFocusedConfig => ({
  cameras: [
    { camera_entity: 'camera.one', title: 'One', dependencies: { cameras: ['hd'] } },
    { camera_entity: 'camera.one_hd', id: 'hd' },
    { camera_entity: 'camera.two', title: 'Two' },
  ],
  focused: { live_transport: 'webrtc', ...focused },
});

const settle = async (card: CameraCard) => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
  await card.updateComplete;
};

const renderCard = async (
  hass: HomeAssistant,
  focused: RawFocusedConfig['focused'] = {},
) => {
  const card = new CameraCard();
  card.hass = hass;
  card.setConfig(config(focused));
  document.body.append(card);
  await settle(card);
  return card;
};

const button = (card: CameraCard, label: string) =>
  card.shadowRoot!.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const press = async (card: CameraCard, label: string) => {
  const target = button(card, label);
  expect(target, label).not.toBeNull();
  target!.click();
  await settle(card);
};
const player = (card: CameraCard) =>
  card.shadowRoot!.querySelector<Player>('ha-web-rtc-player, ha-camera-stream')!;
const errorText = (card: CameraCard) =>
  card.shadowRoot!.querySelector('.error span')?.textContent ?? '';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('listening', () => {
  it.each(['webrtc', 'auto'] as const)(
    'starts muted and toggles sound on the same %s player',
    async (live_transport) => {
      const card = await renderCard(createHass().hass, { live_transport });
      const original = player(card);
      expect(original.muted).toBe(true);

      await press(card, 'Listen to camera');
      expect(player(card)).toBe(original);
      expect(original.muted).toBe(false);

      await press(card, 'Mute camera');
      expect(original.muted).toBe(true);
    },
  );

  it('starts muted again for another camera, quality, recordings and reattachment', async () => {
    const { hass } = createHass();
    hass.callWS = vi.fn().mockRejectedValue(new Error('No recording'));
    const card = await renderCard(hass);
    const leave: Array<() => Promise<unknown>> = [
      () => press(card, 'Use HD stream'),
      () => press(card, 'Next camera'),
      async () => {
        await press(card, 'View recordings');
        expect(button(card, 'Listen to camera')).toBeNull();
        expect(button(card, 'Mute camera')).toBeNull();
        await press(card, 'Return to live view');
      },
      async () => {
        card.remove();
        document.body.append(card);
        await settle(card);
      },
    ];
    for (const action of leave) {
      await press(card, 'Listen to camera');
      expect(player(card).muted).toBe(false);
      await action();
      expect(player(card).muted).toBe(true);
      expect(button(card, 'Listen to camera')).not.toBeNull();
    }
  });

  it('does not come back with sound after the player was replaced', async () => {
    const { hass } = createHass();
    const card = await renderCard(hass, { live_transport: 'auto' });
    await press(card, 'Listen to camera');
    const unavailable = { ...streaming('camera.one'), state: 'unavailable' };
    card.hass = { ...hass, states: { ...hass.states, 'camera.one': unavailable } };
    await settle(card);
    expect(player(card)).toBeNull();
    expect(button(card, 'Listen to camera')?.disabled).toBe(true);
    card.hass = hass;
    await settle(card);
    expect(player(card).muted).toBe(true);
  });

  it('says so when the playing stream has no sound', async () => {
    const card = await renderCard(createHass().hass);
    player(card).dispatchEvent(
      new CustomEvent('streams', { detail: { hasVideo: true, hasAudio: false } }),
    );
    await settle(card);
    expect(button(card, 'This stream has no sound')?.disabled).toBe(true);
    await press(card, 'Use HD stream');
    expect(button(card, 'Listen to camera')?.disabled).toBe(false);
  });

  it('follows the sound status of the automatic player', async () => {
    const card = await renderCard(createHass().hass, { live_transport: 'auto' });
    const report = async (detail: Record<string, unknown>) => {
      player(card).dispatchEvent(
        new CustomEvent('camera-stream-status-changed', { detail }),
      );
      await settle(card);
    };
    await report({ connecting: true, hasAudio: false });
    expect(button(card, 'Listen to camera')).not.toBeNull();
    await report({ connecting: false, hasAudio: false });
    expect(button(card, 'This stream has no sound')).not.toBeNull();
    await report({ connecting: false, hasAudio: true });
    expect(button(card, 'Listen to camera')).not.toBeNull();
  });

  it('can be removed from the card', async () => {
    const card = await renderCard(createHass().hass, { listen: { enabled: false } });
    expect(button(card, 'Listen to camera')).toBeNull();
  });
});

describe('talking', () => {
  let track: EventTarget & { stop: ReturnType<typeof vi.fn> };
  let port: { onmessage: ((event: { data: ArrayBuffer }) => void) | null };
  let closeContext: ReturnType<typeof vi.fn>;
  let getUserMedia: ReturnType<typeof vi.fn>;
  let secure: boolean;

  beforeEach(() => {
    track = Object.assign(new EventTarget(), { stop: vi.fn() });
    port = { onmessage: null };
    closeContext = vi.fn().mockResolvedValue(undefined);
    getUserMedia = vi.fn(async () => ({
      getTracks: () => [track],
      getAudioTracks: () => [track],
    }));
    secure = true;
    vi.stubGlobal(
      'AudioContext',
      class {
        sampleRate = 48000;
        audioWorklet = { addModule: vi.fn().mockResolvedValue(undefined) };
        resume = vi.fn().mockResolvedValue(undefined);
        close = closeContext;
        createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() });
      },
    );
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = port;
      },
    );
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      get: () => secure,
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    URL.createObjectURL = vi.fn(() => 'blob:worklet');
    URL.revokeObjectURL = vi.fn();
  });

  const startTalking = async (focused: RawFocusedConfig['focused'] = {}) => {
    const home = createHass();
    const card = await renderCard(home.hass, focused);
    await press(card, 'Talk through camera');
    home.emit({ type: 'started', handler_id: 7 });
    await settle(card);
    expect(button(card, 'Stop talking')?.classList).toContain('active');
    return { ...home, card };
  };
  const expectReleased = (home: { unsubscribe: ReturnType<typeof vi.fn> }) => {
    expect(track.stop).toHaveBeenCalled();
    expect(closeContext).toHaveBeenCalledOnce();
    expect(port.onmessage).toBeNull();
    expect(home.unsubscribe).toHaveBeenCalledOnce();
  };

  it('stays hidden, without asking, when the integration is not installed', async () => {
    const { hass } = createHass({ talkback: false });
    const card = await renderCard(hass);
    expect(button(card, 'Talk through camera')).toBeNull();
    expect(hass.callWS).not.toHaveBeenCalled();
  });

  it('stays hidden for a camera that cannot talk and asks again only later', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const { hass } = createHass({ supported: false });
    const card = await renderCard(hass);
    card.hass = { ...hass };
    await settle(card);
    expect(button(card, 'Talk through camera')).toBeNull();
    expect(hass.callWS).toHaveBeenCalledOnce();
    expect(hass.callWS).toHaveBeenCalledWith({
      type: 'protect_talkback/info',
      entity_id: 'camera.one',
    });

    vi.mocked(Date.now).mockReturnValue(1_061_000);
    hass.callWS = vi.fn().mockResolvedValue({ supported: true });
    card.hass = { ...hass };
    await settle(card);
    expect(button(card, 'Talk through camera')).not.toBeNull();
  });

  it('can be removed from the card', async () => {
    const { hass } = createHass();
    const card = await renderCard(hass, { talk: { enabled: false } });
    expect(button(card, 'Talk through camera')).toBeNull();
    expect(hass.callWS).not.toHaveBeenCalled();
  });

  it('streams the microphone after the camera is ready and releases it on stop', async () => {
    const home = createHass();
    const card = await renderCard(home.hass);
    expect(getUserMedia).not.toHaveBeenCalled();

    await press(card, 'Talk through camera');
    expect(button(card, 'Stop talking')?.getAttribute('aria-busy')).toBe('true');
    expect(home.connection.subscribeMessage).toHaveBeenCalledWith(
      expect.any(Function),
      { type: 'protect_talkback/talk', entity_id: 'camera.one', sample_rate: 48000 },
      { resubscribe: false },
    );
    expect(port.onmessage).toBeNull();

    home.emit({ type: 'started', handler_id: 7 });
    await settle(card);
    expect(button(card, 'Stop talking')?.hasAttribute('aria-busy')).toBe(false);
    port.onmessage!({ data: new Uint8Array([1, 2, 3, 4]).buffer });
    expect(home.connection.socket.send).toHaveBeenCalledWith(
      new Uint8Array([7, 1, 2, 3, 4]),
    );

    await press(card, 'Stop talking');
    expectReleased(home);
    expect(home.listeners.size).toBe(0);
    expect(button(card, 'Talk through camera')).not.toBeNull();
    expect(errorText(card)).toBe('');
  });

  it('drops audio while the connection is not open', async () => {
    const { connection } = await startTalking();
    connection.socket.readyState = 2;
    port.onmessage!({ data: new ArrayBuffer(4) });
    expect(connection.socket.send).not.toHaveBeenCalled();
  });

  it('explains that the microphone needs HTTPS', async () => {
    secure = false;
    const { hass, connection } = createHass();
    const card = await renderCard(hass);
    await press(card, 'Talk through camera');
    expect(errorText(card)).toContain('HTTPS');
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(connection.subscribeMessage).not.toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError', 'blocked'],
    ['NotFoundError', 'No microphone'],
    ['NotReadableError', 'in use'],
  ])('explains a %s and does not contact the camera', async (name, text) => {
    getUserMedia.mockRejectedValue(new DOMException('raw browser text', name));
    const { hass, connection } = createHass();
    const card = await renderCard(hass);
    await press(card, 'Talk through camera');
    expect(errorText(card)).toContain(text);
    expect(closeContext).toHaveBeenCalledOnce();
    expect(connection.subscribeMessage).not.toHaveBeenCalled();
    expect(button(card, 'Talk through camera')).not.toBeNull();
  });

  it('shows why the camera refused and clears it on the next attempt', async () => {
    const { hass, connection } = createHass();
    const card = await renderCard(hass);
    connection.subscribeMessage.mockRejectedValueOnce({
      code: 'busy',
      message: 'Someone is already talking on this camera.',
    });
    await press(card, 'Talk through camera');
    expect(errorText(card)).toBe('Someone is already talking on this camera.');
    expect(track.stop).toHaveBeenCalled();
    await press(card, 'Talk through camera');
    expect(errorText(card)).toBe('');
  });

  it.each<[string, (home: Awaited<ReturnType<typeof startTalking>>) => void, string]>([
    [
      'the camera ends it',
      (home) => home.emit({ type: 'ended', reason: 'failed', message: 'Lost it.' }),
      'Lost it.',
    ],
    [
      'Home Assistant disconnects',
      (home) => home.listeners.get('disconnected')!(),
      'disconnected',
    ],
    [
      'the microphone is unplugged',
      () => track.dispatchEvent(new Event('ended')),
      'microphone was disconnected',
    ],
    [
      'the page is hidden',
      () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        document.dispatchEvent(new Event('visibilitychange'));
      },
      '',
    ],
    ['the card is removed', (home) => home.card.remove(), ''],
    ['the camera changes', (home) => button(home.card, 'Next camera')!.click(), ''],
    ['recordings open', (home) => button(home.card, 'View recordings')!.click(), ''],
    ['the card is reconfigured', (home) => home.card.setConfig(config()), ''],
  ])('releases the microphone when %s', async (_name, interrupt, message) => {
    const home = await startTalking();
    interrupt(home);
    await settle(home.card);
    expectReleased(home);
    expect(button(home.card, 'Stop talking')).toBeNull();
    if (message) {
      expect(errorText(home.card)).toContain(message);
    }
  });

  it('keeps talking while the quality or sound changes', async () => {
    const { card, unsubscribe } = await startTalking();
    await press(card, 'Use HD stream');
    await press(card, 'Listen to camera');
    expect(button(card, 'Stop talking')).not.toBeNull();
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(track.stop).not.toHaveBeenCalled();
  });

  it('never opens the camera when stopped during the permission question', async () => {
    let allow: (stream: unknown) => void = () => undefined;
    getUserMedia.mockReturnValue(new Promise((resolve) => (allow = resolve)));
    const { hass, connection } = createHass();
    const card = await renderCard(hass);
    await press(card, 'Talk through camera');
    await press(card, 'Stop talking');
    allow({ getTracks: () => [track], getAudioTracks: () => [track] });
    await settle(card);
    expect(track.stop).toHaveBeenCalled();
    expect(connection.subscribeMessage).not.toHaveBeenCalled();
    expect(button(card, 'Talk through camera')).not.toBeNull();
  });

  it('ends a session that the camera accepts after stopping', async () => {
    const home = createHass();
    let accept: () => void = () => undefined;
    home.connection.subscribeMessage.mockImplementation(
      () =>
        new Promise((resolve) => {
          accept = () => resolve(home.unsubscribe);
        }),
    );
    const card = await renderCard(home.hass);
    await press(card, 'Talk through camera');
    await press(card, 'Stop talking');
    accept();
    await settle(card);
    expectReleased(home);
  });
});
