import { describe, expect, it } from 'vitest';
import {
  createDefaultModel,
  normalizeFocusedConfig,
  serializeFocusedConfig,
} from '../../src/focused/config';

describe('focused configuration', () => {
  it('keeps controls touch accessible while preserving larger configured sizes', () => {
    expect(
      normalizeFocusedConfig({ focused: { button_size: 24 } }).settings.button_size,
    ).toBe(44);
    expect(
      normalizeFocusedConfig({ focused: { button_size: 60 } }).settings.button_size,
    ).toBe(60);
  });
  it('defaults to Automatic and round-trips explicit WebRTC-only playback', () => {
    expect(createDefaultModel('camera.main').settings.live_transport).toBe('auto');
    const model = normalizeFocusedConfig({ focused: { live_transport: 'webrtc' } });
    expect(serializeFocusedConfig(model).focused?.live_transport).toBe('webrtc');
    expect(
      normalizeFocusedConfig({ focused: { live_transport: 'bad' as 'auto' } }).settings
        .live_transport,
    ).toBe('auto');
  });
  it('reads main and HD cameras as one pair', () => {
    const model = normalizeFocusedConfig({
      type: 'custom:camera-card',
      cameras: [
        {
          camera_entity: 'camera.main',
          title: 'Driveway',
          dependencies: { cameras: ['driveway_hd'] },
        },
        {
          camera_entity: 'camera.hd',
          id: 'driveway_hd',
          capabilities: { disable_except: ['substream'] },
        },
      ],
    });

    expect(model.cameras).toEqual([
      { title: 'Driveway', main: 'camera.main', hd: 'camera.hd' },
    ]);
  });

  it('serializes only the focused runtime configuration', () => {
    const model = createDefaultModel('camera.main');
    model.cameras[0].title = 'Front';
    model.cameras[0].hd = 'camera.hd';
    model.settings.preset_groups.push({
      camera: 'camera.main',
      device_id: 'device-1',
      x: 50,
      y: 88,
      spacing: 12,
      presets: [{ name: 'Home', icon: 'mdi:home' }],
    });

    const config = serializeFocusedConfig(model);

    expect(config).toEqual({
      type: 'custom:camera-card',
      cameras: [
        {
          camera_entity: 'camera.main',
          title: 'Front',
          live_provider: 'ha',
          dependencies: { cameras: ['focused_camera_1_hd'] },
        },
        {
          camera_entity: 'camera.hd',
          id: 'focused_camera_1_hd',
          title: 'Front HD',
          live_provider: 'ha',
          capabilities: { disable_except: ['substream'] },
        },
      ],
      focused: model.settings,
    });
  });

  it('keeps incomplete preset rows while they are edited', () => {
    const model = normalizeFocusedConfig({
      type: 'custom:camera-card',
      cameras: [{ camera_entity: 'camera.main' }],
      focused: {
        preset_groups: [
          {
            camera: 'camera.main',
            device_id: '',
            x: 50,
            y: 88,
            spacing: 12,
            presets: [{ name: 'Home', icon: 'mdi:home' }],
          },
        ],
      },
    });

    expect(model.settings.preset_groups).toHaveLength(1);
    expect(model.settings.preset_groups[0].device_id).toBe('');
  });

  it('preserves blank and partial percentage drafts', () => {
    const model = normalizeFocusedConfig({
      type: 'custom:camera-card',
      cameras: [{ camera_entity: 'camera.main' }],
      focused: {
        controls: {
          x: '',
          y: '89',
          spacing: '1',
        },
      },
    });

    expect(model.settings.controls).toEqual({ x: '', y: '89', spacing: '1' });
  });

  it('adds listen and talk buttons to existing configurations and keeps changes', () => {
    const existing = normalizeFocusedConfig({
      focused: { substream: { enabled: false } },
    });
    expect(existing.settings.listen).toEqual({
      enabled: true,
      icon: 'mdi:volume-off',
      active_icon: 'mdi:volume-high',
    });
    expect(existing.settings.talk).toEqual({
      enabled: true,
      icon: 'mdi:microphone-off',
      active_icon: 'mdi:microphone',
    });
    const changed = normalizeFocusedConfig({
      focused: { listen: { icon: 'mdi:ear-hearing' }, talk: { enabled: false } },
    });
    const saved = normalizeFocusedConfig(serializeFocusedConfig(changed)).settings;
    expect(saved.listen.icon).toBe('mdi:ear-hearing');
    expect(saved.talk.enabled).toBe(false);
  });

  it('enables recording playback with customizable icons by default', () => {
    const model = createDefaultModel('camera.main');

    expect(model.settings.recording).toEqual({
      enabled: true,
      icon: 'mdi:history',
      active_icon: 'mdi:video',
    });
  });
});
