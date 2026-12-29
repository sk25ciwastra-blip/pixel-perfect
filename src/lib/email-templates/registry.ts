import type { ComponentType } from 'react'
import { WelcomeEmail, PasswordChangedEmail, EmailChangedEmail, AccountSecurityEmail, EmployeeDeactivatedEmail, EmployeeReactivatedEmail } from './b25-app'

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
  'employee-deactivated': { component: EmployeeDeactivatedEmail, subject: 'Pemberitahuan Penonaktifan Akun | Baturaden 25 Management', displayName: 'Penonaktifan Akun', previewData: {name:'Karyawan Contoh',employeeCode:'B25EMP-000',position:'Receptionist',changedAt:'2026-12-29T05:00:00Z'} },
  'employee-reactivated': { component: EmployeeReactivatedEmail, subject: 'Pemberitahuan Pengaktifan Kembali Akun | Baturaden 25 Management', displayName: 'Pengaktifan Kembali Akun', previewData: {name:'Karyawan Contoh',employeeCode:'B25EMP-000',position:'Receptionist',changedAt:'2026-12-29T05:00:00Z'} },
  'employee-welcome': { component: WelcomeEmail, subject: 'Selamat Bergabung | Baturaden 25 Management', displayName: 'Selamat Bergabung', previewData: {} },
  'password-changed': { component: PasswordChangedEmail, subject: 'Password Berhasil Diubah | Baturaden 25 Management', displayName: 'Password Berhasil Diubah', previewData: {} },
  'email-changed': { component: EmailChangedEmail, subject: 'Alamat Email Akun Berubah | Baturaden 25 Management', displayName: 'Alamat Email Berubah', previewData: {} },
  'account-security': { component: AccountSecurityEmail, subject: 'Pemberitahuan Keamanan Akun | Baturaden 25 Management', displayName: 'Keamanan Akun', previewData: {} },
}
