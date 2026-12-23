import assert from 'node:assert/strict';
import React from 'react';
import { render } from '@react-email/render';
import { readFileSync } from 'node:fs';
import { SignupEmail } from '../src/lib/email-templates/signup';
import { InviteEmail } from '../src/lib/email-templates/invite';
import { MagicLinkEmail } from '../src/lib/email-templates/magic-link';
import { RecoveryEmail } from '../src/lib/email-templates/recovery';
import { EmailChangeEmail } from '../src/lib/email-templates/email-change';
import { ReauthenticationEmail } from '../src/lib/email-templates/reauthentication';
import { checkedAuthUrl, checkedAuthCode } from '../src/lib/email-templates/native-auth-validation';
const siteName='Baturaden 25 Management', siteUrl='https://example.test';
const confirmationUrl='https://auth.example.test/verify?token=synthetic&redirect_to=https%3A%2F%2Fexample.test%2Freset-password%3Fflow%3Drecovery';
const recipient='uji@example.test';
const samples=[
  [<SignupEmail {...{siteName,siteUrl,recipient,confirmationUrl}}/>, 'Verifikasi Email'],
  [<InviteEmail {...{siteName,siteUrl,confirmationUrl}}/>, 'Terima Undangan'],
  [<MagicLinkEmail {...{siteName,confirmationUrl}}/>, 'Masuk ke Akun'],
  [<RecoveryEmail {...{siteName,confirmationUrl}}/>, 'Atur Ulang Password'],
  [<EmailChangeEmail {...{siteName,confirmationUrl,oldEmail:'lama@example.test',email:recipient,newEmail:recipient}}/>, 'Konfirmasi Perubahan Email'],
  [<ReauthenticationEmail token="123456"/>, '123456'],
] as const;
for (const [index,[element,label]] of samples.entries()) {
  const html=await render(element), plain=await render(element,{plainText:true});
  assert.ok(html.includes(label)); assert.ok(plain.includes(label));
  assert.match(html,/b25-management-sticker-170\.png/);
  assert.match(html,/hello@baturaden25\.com/);
  assert.doesNotMatch(html,/STAGING|<script|<iframe/i);
  if(index<5) assert.ok(html.includes(confirmationUrl.replaceAll('&','&amp;')));
  else assert.doesNotMatch(html,/class="dm-btn"/);
  if(index===0) assert.ok(html.includes(recipient));
  if(index===4) assert.ok(html.includes('lama@example.test')&&html.includes(recipient));
}
assert.equal(checkedAuthUrl(confirmationUrl),confirmationUrl);
assert.throws(()=>checkedAuthUrl('javascript:alert(1)'));
assert.throws(()=>checkedAuthUrl('https://user:password@example.test'));
assert.equal(checkedAuthCode('123456'),'123456');
assert.throws(()=>checkedAuthCode(''));
assert.throws(()=>checkedAuthCode('ABCDEF'));
const handler=readFileSync('src/lib/email-templates/b25-auth-handler.server.tsx','utf8');
assert.match(handler,/B25_AUTH_EMAIL_ENABLED/);
assert.match(handler,/senderDomain: SENDER_DOMAIN/);
assert.match(handler,/createAuthEmailHandler/);
assert.match(handler,/checkedAuthUrl\(data\.url\)/);
const webhook=readFileSync('src/routes/lovable/email/auth/webhook.ts','utf8');
assert.match(webhook,/B25_AUTH_EMAIL_ENABLED.*503/);
const preview=readFileSync('src/routes/lovable/email/auth/preview.ts','utf8');
assert.match(preview,/Authorization/); assert.match(preview,/Object\.hasOwn/);
assert.match(preview,/status: 401/); assert.doesNotMatch(preview,/createAuthEmailHandler|sendEmail/);
console.log('PASS native auth: 6 HTML/plain-text renders, original provider values, gate and preview contracts');
