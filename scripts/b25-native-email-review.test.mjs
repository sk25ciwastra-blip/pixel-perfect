import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='DOKUMEN_PROYEK/email-native-review/';
const cfg=JSON.parse(readFileSync(dir+'templates.REVIEW_ONLY.json','utf8'));
const events=["password_changed","email_changed","phone_changed","identity_linked","identity_unlinked","mfa_factor_enrolled","mfa_factor_unenrolled"];
assert.equal(Object.keys(cfg).length,14);
for(const event of events){
 const html=readFileSync(dir+event+'_notification.html','utf8').trim();
 assert.equal(cfg['mailer_templates_'+event+'_notification_content'],html);
 assert.ok(cfg['mailer_subjects_'+event+'_notification']);
 assert.ok(html.includes('https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/47305d91e3b42e25997fd9d7ed790798037f9144/email/b25-management-sticker-170.png'));
 assert.doesNotMatch(html,/\{\{|<script|<iframe|pixel-perfect\//i);
}
assert.ok(Object.keys(cfg).every(k=>!k.endsWith('_enabled')));
console.log('PASS seven native security notification templates, config contains no activation flags');
