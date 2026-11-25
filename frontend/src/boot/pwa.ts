import { boot } from 'quasar/wrappers'
import { useInstallStore } from '../stores/install'

// Listens as early as possible: Chrome can fire `beforeinstallprompt`
// before any page component mounts, and it fires only once.
export default boot(() => {
  const install = useInstallStore()

  window.addEventListener('beforeinstallprompt', (event) => install.capture(event))
  window.addEventListener('appinstalled', () => install.markInstalled())
  window.addEventListener('online', () => install.setOnline(true))
  window.addEventListener('offline', () => install.setOnline(false))
})
