export {};

declare global {
  interface Window {
    rpgDesktop?: {
      platform: string;
      versions: {
        electron: string;
        chrome: string;
        node: string;
      };
      readSave(slot: number): Promise<string | null>;
      writeSave(slot: number, data: string): Promise<boolean>;
      deleteSave(slot: number): Promise<boolean>;
    };
  }
}
