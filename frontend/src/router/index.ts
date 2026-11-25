import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router'
import LoginPage from '../pages/LoginPage.vue'
import SignupPage from '../pages/SignupPage.vue'
import OnboardingPage from '../pages/OnboardingPage.vue'
import PairingPage from '../pages/PairingPage.vue'
import AppShell from '../layouts/AppShell.vue'
import HomePage from '../pages/HomePage.vue'
import RoundPage from '../pages/RoundPage.vue'
import CheckInPage from '../pages/CheckInPage.vue'
import HistoryPage from '../pages/HistoryPage.vue'
import ProfilePage from '../pages/ProfilePage.vue'
import ProfileEditPage from '../pages/ProfileEditPage.vue'
import AchievementsPage from '../pages/AchievementsPage.vue'
import { authGuard } from './route-guard'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    requiresProfile?: boolean
    requiresPaired?: boolean
    // Bottom tab this screen belongs to (highlights it).
    tab?: 'home' | 'round' | 'history' | 'profile'
    // Shown in the header instead of the app name, with a back button.
    title?: string
    backTo?: string
  }
}

const APP = { requiresAuth: true, requiresProfile: true, requiresPaired: true } as const

export const routes: RouteRecordRaw[] = [
  // Before the app: full-screen, no tabs.
  { path: '/login', name: 'login', component: LoginPage },
  { path: '/signup', name: 'signup', component: SignupPage },
  { path: '/onboarding', name: 'onboarding', component: OnboardingPage, meta: { requiresAuth: true } },
  { path: '/pair', name: 'pairing', component: PairingPage, meta: { requiresAuth: true, requiresProfile: true } },
  {
    path: '/join/:code',
    name: 'join',
    component: PairingPage,
    props: true,
    meta: { requiresAuth: true, requiresProfile: true }
  },

  // The app: header + bottom tabs.
  {
    path: '/',
    component: AppShell,
    meta: APP,
    children: [
      { path: '', redirect: { name: 'home' } },
      { path: 'home', name: 'home', component: HomePage, meta: { ...APP, tab: 'home' } },
      { path: 'round', name: 'round', component: RoundPage, meta: { ...APP, tab: 'round' } },
      {
        path: 'check-in',
        name: 'check-in',
        component: CheckInPage,
        meta: { ...APP, tab: 'round', title: 'Check in', backTo: 'round' }
      },
      { path: 'history', name: 'history', component: HistoryPage, meta: { ...APP, tab: 'history' } },
      { path: 'profile', name: 'profile', component: ProfilePage, meta: { ...APP, tab: 'profile' } },
      {
        path: 'profile/edit',
        name: 'profile-edit',
        component: ProfileEditPage,
        meta: { ...APP, tab: 'profile', title: 'Edit profile', backTo: 'profile' }
      },
      {
        path: 'achievements',
        name: 'achievements',
        component: AchievementsPage,
        meta: { ...APP, tab: 'profile', title: 'Achievements', backTo: 'profile' }
      }
    ]
  },

  // Old addresses still work.
  { path: '/dashboard', redirect: { name: 'home' } },
  { path: '/:pathMatch(.*)*', redirect: { name: 'home' } }
]

export default function () {
  const router = createRouter({
    history: createWebHistory(),
    routes,
    scrollBehavior: () => ({ top: 0 })
  })

  router.beforeEach(authGuard)

  return router
}
