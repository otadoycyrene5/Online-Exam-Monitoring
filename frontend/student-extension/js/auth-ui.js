(() => {
  'use strict';
  const eye='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const field=(id,name,label,type,placeholder,autocomplete,hint='')=>`<div class="field"><label for="${id}">${label}</label><div class="${type==='password'?'auth-password-wrap':''}"><input id="${id}" name="${name}" type="${type}" placeholder="${placeholder}" autocomplete="${autocomplete}" required maxlength="${type==='password'?128:150}" aria-invalid="false" aria-describedby="${id}-error${hint?' '+id+'-hint':''}">${type==='password'?`<button type="button" class="auth-eye" data-password-toggle="${id}" aria-label="Show password" aria-pressed="false">${eye}</button>`:''}</div><small class="error" id="${id}-error" aria-live="polite"></small>${hint?`<small class="auth-hint" id="${id}-hint">${hint}</small>`:''}</div>`;
  const link=(route,label)=>`<a href="#${route}" data-auth-route="${route}">${label}</a>`;
  const notify=(message,type='warning')=>document.dispatchEvent(new CustomEvent('student-notification',{detail:{message,type}}));
  const login=()=>`<section class="auth-screen" aria-labelledby="auth-heading"><h1 id="auth-heading" tabindex="-1">Welcome back!</h1><p class="auth-subtext">Log in to access your examinations.</p><form id="login-form" data-auth="login" novalidate>${field('email','email','Email address','email','name@school.edu','username')}${field('password','password','Password','password','Enter your password','current-password')}<div class="auth-recovery">${link('forgot','Forgot password?')}</div><button class="btn full" type="submit">Log in to E-Watch</button></form><p class="auth-bottom">New to E-Watch? ${link('register','Create an account')}</p></section>`;
  const register=()=>`<section class="auth-screen" aria-labelledby="auth-heading"><h1 id="auth-heading" tabindex="-1">Create your account</h1><p class="auth-subtext">Create your student account to get started.</p><form id="registration-form" data-auth="register" novalidate>${field('register-firstName','firstName','First Name','text','First name','given-name')}${field('register-lastName','lastName','Last Name','text','Last name','family-name')}${field('register-number','number','Student Number','text','Your student number','off')}${field('register-section','section','Section','text','Your section','off')}${field('register-email','email','School Email Address','email','name@school.edu','email')}${field('register-password','password','Password','password','Create a strong password','new-password','At least 12 characters, uppercase, lowercase and a number.')}${field('register-confirm','confirmPassword','Confirm Password','password','Repeat your password','new-password')}<button class="btn full" type="submit">Create student account</button></form><p class="auth-bottom">Already have an account? ${link('login','Log in')}</p></section>`;
  const forgot=()=>`<section class="auth-screen" aria-labelledby="auth-heading"><h1 id="auth-heading" tabindex="-1">Forgot your password?</h1><p class="auth-subtext">Enter your school email to request password reset instructions.</p><form id="recovery-form" data-auth="forgot" novalidate>${field('recovery-email','email','Email address','email','name@school.edu','email')}<button class="btn full" type="submit">Request reset</button></form><div class="auth-return"><a href="#login" data-auth-route="login" class="home-back-link"><span aria-hidden="true">&larr;</span><span>Back to Login</span></a></div></section>`;
  function submit(form,onBackend) {
    if(!form.dataset.auth)return false;
    const inputs=[...form.querySelectorAll('input')];let first;
    const error=(input,message)=>{document.getElementById(input.id+'-error').textContent=message;input.setAttribute('aria-invalid',String(!!message));if(message&&!first)first=input;};
    for(const input of inputs){
      let message='';
      if(!input.value.trim())message=input.type==='password'?'Enter your password.':'This field is required.';
      else if(input.type==='email'&&!/^\S+@\S+\.\S+$/.test(input.value.trim()))message='Enter a valid email address.';
      else if(form.dataset.auth==='register'&&input.name==='password'&&(!/^.{12,128}$/.test(input.value)||!/[A-Z]/.test(input.value)||!/[a-z]/.test(input.value)||!/[0-9]/.test(input.value)))message='Use at least 12 characters, uppercase, lowercase and a number.';
      else if(input.name==='confirmPassword'&&input.value!==form.elements.namedItem('password').value)message='Passwords do not match.';
      error(input,message);
    }
    if(first){first.focus();return true;}
    const values=Object.fromEntries(new FormData(form));
    for(const input of inputs.filter(input=>input.name==='password'||input.name==='confirmPassword')){input.value='';input.type='password';}
    for(const button of form.querySelectorAll('[data-password-toggle]')){button.setAttribute('aria-pressed','false');button.setAttribute('aria-label','Show password');}
    onBackend(form.dataset.auth,values);
    return true;
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-password-toggle]');if(!button)return;
    const input=document.getElementById(button.dataset.passwordToggle);if(!input)return;
    const show=input.type==='password';input.type=show?'text':'password';button.setAttribute('aria-pressed',String(show));button.setAttribute('aria-label',show?'Hide password':'Show password');
  });
  document.addEventListener('input',event=>{
    const input=event.target.closest('.auth-screen input');if(!input)return;
    document.getElementById(input.id+'-error').textContent='';input.setAttribute('aria-invalid','false');
    notify('');
  });
  globalThis.EWatchAuthUI=Object.freeze({render:view=>view==='register'?register():view==='forgot'?forgot():login(),submit});
})();
