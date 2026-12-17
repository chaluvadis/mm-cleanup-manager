// Plugin registration functions provided by the Mattermost host webapp at runtime.
// These are not npm packages - they are injected by the Mattermost server plugin system.

declare function registerAdminConsoleCustomSetting(key: string, component: React.ComponentType<any>, options?: { showTitle?: boolean }): void;
declare function registerPostHeaderComponent(component: React.ComponentType<any>): void;
declare function registerPopoverUserAttributesComponent(component: React.ComponentType<any>): void;
declare function registerReducer(key: string, reducer: (state: any, action: any) => any): void;
declare function registerWebSocketEventHandler(event: string, handler: (event: any) => void): void;
declare function registerTranslations(locale: string, translations: Record<string, string>): void;

// Host-provided shared components (loaded via window.loadSharedDependency at runtime)
declare namespace SharedComponents {
  function WithTooltip(props: { content?: string; children: React.ReactNode }): React.ReactElement;
}

declare const __MATTERMOST_PLUGIN_ID__: string;

// Host-provided shared component: WithTooltip (loaded via window.loadSharedDependency at runtime)
declare module '@mattermost/shared/components/tooltip' {
  export function WithTooltip(props: { content?: string; children: React.ReactNode }): React.ReactElement;
}
