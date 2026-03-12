declare module 'chrome-remote-interface' {
  interface CDPOptions {
    host?: string;
    port?: number;
    target?: string;
  }

  interface CDPClient {
    Network: any;
    Page: any;
    Runtime: any;
    Security: any;
    Browser: any;
    DOM: any;
    close(): Promise<void>;
  }

  function CDP(options?: CDPOptions): Promise<CDPClient>;
  export = CDP;
}
