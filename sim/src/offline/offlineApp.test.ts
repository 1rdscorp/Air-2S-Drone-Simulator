import { describe, expect, it } from 'vitest';
import {
  type InstallOffer,
  installText,
  OfflineApp,
  type OfflineParts,
  offlineText,
} from './offlineApp';

function standIn(register: OfflineParts['register'], standalone = false) {
  const hooks: { offer: (offer: InstallOffer) => void; installed: () => void } = {
    offer: () => undefined,
    installed: () => undefined,
  };
  const parts: OfflineParts = {
    register,
    standalone,
    onInstallOffer: (handler) => {
      hooks.offer = handler;
    },
    onInstalled: (handler) => {
      hooks.installed = handler;
    },
  };
  return { parts, hooks };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('the app that flies without a network', () => {
  it('is ready once the browser has every file', async () => {
    const asked: string[] = [];
    const { parts } = standIn((file) => {
      asked.push(file);
      return Promise.resolve();
    });
    const app = new OfflineApp(parts);
    let changes = 0;
    app.onChange(() => {
      changes += 1;
    });
    expect(app.state).toBe('off');
    app.start(true);
    expect(app.state).toBe('preparing');
    await settle();
    expect(app.state).toBe('ready');
    expect(asked).toEqual(['sw.js']);
    expect(changes).toBe(2);
  });

  it('says so when the browser refuses or cannot', async () => {
    const refused = new OfflineApp(standIn(() => Promise.reject(new Error('no'))).parts);
    refused.start(true);
    await settle();
    expect(refused.state).toBe('failed');
    const without = new OfflineApp(standIn(null).parts);
    without.start(true);
    expect(without.state).toBe('unsupported');
  });

  it('keeps nothing on a development server', () => {
    let asked = 0;
    const app = new OfflineApp(
      standIn(() => {
        asked += 1;
        return Promise.resolve();
      }).parts,
    );
    app.start(false);
    expect(app.state).toBe('off');
    expect(asked).toBe(0);
  });

  it('passes on the offer to install, once', async () => {
    const { parts, hooks } = standIn(() => Promise.resolve());
    const app = new OfflineApp(parts);
    expect(app.canInstall).toBe(false);
    expect(await app.install()).toBe(false);
    let prompts = 0;
    hooks.offer({
      prompt: () => {
        prompts += 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    expect(app.canInstall).toBe(true);
    expect(await app.install()).toBe(true);
    expect(prompts).toBe(1);
    expect(app.canInstall).toBe(false);
    hooks.installed();
    expect(app.installed).toBe(true);
  });

  it('takes a no, and a browser that throws, as a no', async () => {
    const { parts, hooks } = standIn(() => Promise.resolve());
    const app = new OfflineApp(parts);
    hooks.offer({
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    expect(await app.install()).toBe(false);
    hooks.offer({ prompt: () => Promise.reject(new Error('gone')) });
    expect(await app.install()).toBe(false);
  });

  it('knows that it runs as an installed app', () => {
    const app = new OfflineApp(standIn(null, true).parts);
    expect(app.installed).toBe(true);
    expect(installText(app).button).toBe('Installed');
  });

  it('has words for every state', () => {
    for (const state of ['unsupported', 'off', 'preparing', 'ready', 'failed'] as const) {
      expect(offlineText(state).length).toBeGreaterThan(10);
    }
    expect(installText({ canInstall: true, installed: false }).note).toContain('window');
    expect(installText({ canInstall: false, installed: false }).note).toContain('address bar');
  });
});
