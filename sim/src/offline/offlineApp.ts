import { SERVICE_WORKER_FILE } from './precache';

/**
 * The simulator as an app that is installed and flies without a network: asks the
 * browser to keep the simulator's files (a service worker) and passes on the browser's
 * offer to install. Told about the browser through `OfflineParts`, so it is tested with
 * stand-ins.
 */

/**
 * `unsupported`: this browser cannot keep the files. `off`: not asked to (a development
 * server). `preparing`: the files are being fetched. `ready`: it flies without a
 * network. `failed`: the browser refused.
 */
export type OfflineState = 'unsupported' | 'off' | 'preparing' | 'ready' | 'failed';

/** The browser's offer to install, as far as it is used. */
export interface InstallOffer {
  prompt(): Promise<unknown>;
  userChoice?: Promise<{ outcome: string }>;
}

/** The parts of the browser this needs. */
export interface OfflineParts {
  /** Registers the service worker and resolves once it has every file; null: not there. */
  register: ((file: string) => Promise<void>) | null;
  /** True when the page runs as an installed app, in a window of its own. */
  standalone: boolean;
  /** Calls back when the browser offers to install, and when the app has been installed. */
  onInstallOffer(handler: (offer: InstallOffer) => void): void;
  onInstalled(handler: () => void): void;
}

export class OfflineApp {
  private current: OfflineState = 'off';
  private offer: InstallOffer | null = null;
  private wasInstalled: boolean;
  private listener: () => void = () => undefined;

  constructor(private readonly parts: OfflineParts) {
    this.wasInstalled = parts.standalone;
    parts.onInstallOffer((offer) => {
      this.offer = offer;
      this.listener();
    });
    parts.onInstalled(() => {
      this.offer = null;
      this.wasInstalled = true;
      this.listener();
    });
  }

  get state(): OfflineState {
    return this.current;
  }

  /** True while the browser offers to install the app. */
  get canInstall(): boolean {
    return this.offer !== null;
  }

  /** True when the app is installed, as far as the page can tell. */
  get installed(): boolean {
    return this.wasInstalled;
  }

  /** Calls back whenever something here changes. */
  onChange(listener: () => void): void {
    this.listener = listener;
  }

  /**
   * Has the browser keep the simulator's files.
   * @param wanted false on a development server, where files change all the time
   */
  start(wanted: boolean): void {
    if (!this.parts.register) {
      this.current = 'unsupported';
      this.listener();
      return;
    }
    if (!wanted) {
      return;
    }
    this.current = 'preparing';
    this.listener();
    this.parts.register(SERVICE_WORKER_FILE).then(
      () => {
        this.current = 'ready';
        this.listener();
      },
      () => {
        this.current = 'failed';
        this.listener();
      },
    );
  }

  /**
   * Shows the browser's own question whether to install. An offer can be used once.
   * @returns whether the pilot said yes
   */
  async install(): Promise<boolean> {
    const offer = this.offer;
    if (!offer) {
      return false;
    }
    this.offer = null;
    this.listener();
    try {
      await offer.prompt();
      const choice = await offer.userChoice;
      return choice?.outcome === 'accepted';
    } catch {
      return false;
    }
  }
}

/** The words of the settings screen about flying without a network. */
export function offlineText(state: OfflineState): string {
  switch (state) {
    case 'ready':
      return 'Ready: the simulator starts and flies without a network';
    case 'preparing':
      return 'Fetching the files for flying without a network…';
    case 'failed':
      return 'This browser would not keep the files, so a network is needed';
    case 'unsupported':
      return 'This browser cannot keep the files, so a network is needed';
    case 'off':
      return 'Switched off on a development server';
  }
}

/** The words of the settings screen about installing, and of its button. */
export function installText(app: Pick<OfflineApp, 'canInstall' | 'installed'>): {
  note: string;
  button: string;
} {
  if (app.installed) {
    return { note: 'Installed on this computer', button: 'Installed' };
  }
  if (app.canInstall) {
    return {
      note: 'Puts the simulator among your apps, in a window of its own',
      button: 'Install',
    };
  }
  return {
    note: 'In Chrome or Edge: the install symbol at the end of the address bar, or the menu ⋮',
    button: 'Install',
  };
}

/** The browser's own parts. */
export function browserOfflineParts(): OfflineParts {
  const container = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  return {
    register: container
      ? async (file) => {
          await container.register(file);
          await container.ready;
        }
      : null,
    standalone: window.matchMedia('(display-mode: standalone)').matches,
    onInstallOffer: (handler) => {
      window.addEventListener('beforeinstallprompt', (event) => {
        // The browser's own small banner stays away; the settings screen has the button.
        event.preventDefault();
        handler(event as unknown as InstallOffer);
      });
    },
    onInstalled: (handler) => {
      window.addEventListener('appinstalled', handler);
    },
  };
}
