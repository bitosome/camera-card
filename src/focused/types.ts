export interface HomeAssistantState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

/** The parts of home-assistant-js-websocket's Connection that talking needs. */
export interface HomeAssistantConnection {
  socket?: WebSocket;
  subscribeMessage<T>(
    callback: (message: T) => void,
    message: Record<string, unknown>,
    options?: { resubscribe?: boolean },
  ): Promise<() => Promise<void>>;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface HomeAssistant {
  states: Record<string, HomeAssistantState>;
  config?: {
    time_zone?: string;
    components?: string[];
    [key: string]: unknown;
  };
  connection?: HomeAssistantConnection;
  locale?: {
    language?: string;
    time_format?: 'language' | 'system' | '12' | '24';
    date_format?: 'language' | 'system' | 'DMY' | 'MDY' | 'YMD';
    time_zone?: 'local' | 'server';
  };
  language?: string;
  callWS<T>(message: Record<string, unknown>): Promise<T>;
  callService(
    domain: string,
    service: string,
    data?: Record<string, unknown>,
  ): Promise<void>;
  [key: string]: unknown;
}

export type FocusedPosition = number | string;

export interface FocusedCameraPair {
  title: string;
  main: string;
  hd: string;
}

export interface FocusedOverlayButton {
  enabled: boolean;
  icon: string;
  active_icon: string;
}

export type FocusedButtonKey =
  | 'listen'
  | 'talk'
  | 'substream'
  | 'recording'
  | 'fullscreen';

export interface FocusedControlGroup {
  x: FocusedPosition;
  y: FocusedPosition;
  spacing: FocusedPosition;
}

export interface FocusedPreset {
  name: string;
  icon: string;
}

export interface FocusedPresetGroup {
  camera: string;
  device_id: string;
  x: FocusedPosition;
  y: FocusedPosition;
  spacing: FocusedPosition;
  presets: FocusedPreset[];
}

export interface FocusedSettings extends Record<FocusedButtonKey, FocusedOverlayButton> {
  live_transport: 'auto' | 'webrtc';
  button_size: number;
  controls: FocusedControlGroup;
  preset_groups: FocusedPresetGroup[];
}

export interface FocusedModel {
  cameras: FocusedCameraPair[];
  settings: FocusedSettings;
}

export interface RawFocusedCamera {
  camera_entity?: string;
  id?: string;
  title?: string;
  live_provider?: string;
  dependencies?: {
    cameras?: string[];
  };
  capabilities?: {
    disable_except?: string[];
  };
}

export interface RawFocusedSettings
  extends Partial<Record<FocusedButtonKey, Partial<FocusedOverlayButton>>> {
  live_transport?: 'auto' | 'webrtc';
  button_size?: number;
  controls?: Partial<FocusedControlGroup>;
  preset_groups?: FocusedPresetGroup[];
}

export interface RawFocusedConfig {
  type?: string;
  cameras?: RawFocusedCamera[];
  focused?: RawFocusedSettings;
  [key: string]: unknown;
}

export interface CameraCardEditor extends HTMLElement {
  hass?: HomeAssistant;
  setConfig(config: RawFocusedConfig): void;
}
