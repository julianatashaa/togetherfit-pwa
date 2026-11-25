import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router'
import LoginPage from '../pages/LoginPage.vue'
import SignupPage from '../pages/SignupPage.vue'
import OnboardingPage from '../pages/OnboardingPage.vue'
import DashboardPage from '../pages/DashboardPage.vue'
import CheckInPage from '../pages/CheckInPage.vue'
import PairingPage from '../pages/PairingPage.vue'
import RoundPage from '../pages/RoundPage.vue'
import { authGuard } from './route-guard'

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'login',
    component: LoginPage
  },
  {
    path: '/signup',
    name: 'signup',
    component: SignupPage
  },
  {
    path: '/onboarding',
    name: 'onboarding',
    component: OnboardingPage,
    meta: { requiresAuth: true }
  },
  {
    path: '/dashboard',
    name: 'dashboard',
    component: DashboardPage,
    meta: { requiresAuth: true, requiresProfile: true }
  },
  {
    path: '/check-in',
    name: 'check-in',
    component: CheckInPage,
    meta: { requiresAuth: true, requiresProfile: true }
  },
  {
    path: '/round',
    name: 'round',
    component: RoundPage,
    meta: { requiresAuth: true, requiresProfile: true }
  },
  {
    path: '/pair',
    name: 'pairing',
    component: PairingPage,
    meta: { requiresAuth: true, requiresProfile: true }
  },
  {
    path: '/join/:code',
    name: 'join',
    component: PairingPage,
    props: true,
    meta: { requiresAuth: true, requiresProfile: true }
  }
]

export default function () {
  const router = createRouter({
    history: createWebHistory(),
    routes
  })

  router.beforeEach(authGuard)

  return router
}
