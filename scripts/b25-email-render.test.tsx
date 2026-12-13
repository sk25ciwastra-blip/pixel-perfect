import assert from 'node:assert/strict';
import { render } from '@react-email/render';
import { AuthLinkEmail, ReauthenticationEmail, AUTH_COPY, type LinkAction } from '../src/lib/email-templates/b25-auth';
import { TEMPLATES } from '../src/lib/email-templates/registry';
import React from 'react';

const synthetic='https://example.invalid/auth/v1/verify?token=synthetic-test-only&type=recovery&redirect_to=https%3A%2F%2Fapp.baturaden25.com%2Freset-password%3Fflow%3Drecovery';
for(const action of Object.keys(AUTH_COPY) as LinkAction[]){
 const element=<AuthLinkEmail action={action} url={synthetic}/>;
 const html=await render(element);
 const plain=await render(element,{plainText:true});
 assert.ok(html.includes('https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/47305d91e3b42e25997fd9d7ed790798037f9144/email/b25-management-sticker-170.png'));
 assert.doesNotMatch(html,/raw\.githubusercontent\.com\/sk25ciwastra-blip\/pixel-perfect\//i);
 assert.ok(html.includes(synthetic.replaceAll('&','&amp;')));
 assert.ok(html.includes(AUTH_COPY[action].button));
 assert.ok(plain.includes(AUTH_COPY[action].button));
 assert.doesNotMatch(html,/<script|<iframe/i);
}
await assert.rejects(()=>render(<AuthLinkEmail action="recovery" url="javascript:alert(1)"/>));
const code=await render(<ReauthenticationEmail token="12345678"/>);
assert.ok(code.includes('12345678'));
assert.ok(code.includes('https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/47305d91e3b42e25997fd9d7ed790798037f9144/email/b25-management-sticker-170.png'));
assert.doesNotMatch(code,/raw\.githubusercontent\.com\/sk25ciwastra-blip\/pixel-perfect\//i);
await assert.rejects(()=>render(<ReauthenticationEmail token="invalid"/>));
for(const entry of Object.values(TEMPLATES)){
 const element=React.createElement(entry.component,entry.previewData??{});
 const html=await render(element);
 const plain=await render(element,{plainText:true});
 assert.ok(html.includes('https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/47305d91e3b42e25997fd9d7ed790798037f9144/email/b25-management-sticker-170.png'));
 assert.doesNotMatch(html,/raw\.githubusercontent\.com\/sk25ciwastra-blip\/pixel-perfect\//i);
 assert.ok(plain.includes('hello@baturaden25.com'));
 assert.doesNotMatch(html,/<script|<iframe/i);
}
console.log('PASS: 6 auth and 4 app email HTML/plain-text render checks, invalid link and invalid token rejection');
