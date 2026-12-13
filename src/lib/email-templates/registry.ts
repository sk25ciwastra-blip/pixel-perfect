import type { ComponentType } from 'react'
import { WelcomeEmail, PasswordChangedEmail, EmailChangedEmail, AccountSecurityEmail } from './b25-app'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'employee-welcome': { component: WelcomeEmail, subject: 'Selamat Bergabung | Baturaden 25 Management', displayName: 'Selamat Bergabung', previewData: {} },
  'password-changed': { component: PasswordChangedEmail, subject: 'Password Berhasil Diubah | Baturaden 25 Management', displayName: 'Password Berhasil Diubah', previewData: {} },
  'email-changed': { component: EmailChangedEmail, subject: 'Alamat Email Akun Berubah | Baturaden 25 Management', displayName: 'Alamat Email Berubah', previewData: {} },
  'account-security': { component: AccountSecurityEmail, subject: 'Pemberitahuan Keamanan Akun | Baturaden 25 Management', displayName: 'Keamanan Akun', previewData: {} },
}
