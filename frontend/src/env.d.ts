/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

declare module 'quasar/wrappers' {
  import type { App } from 'vue'
  import type { Router } from 'vue-router'

  interface BootFileParams {
    app: App
    router: Router
  }

  export function boot(
    callback: (params: BootFileParams) => void | Promise<void>
  ): (params: BootFileParams) => void | Promise<void>
}
