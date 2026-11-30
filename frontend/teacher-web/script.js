/* Teacher accounts are authenticated through the API. */
(() => {
  'use strict';
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const getSession = () => TeacherBackend.snapshot ? TeacherBackend.user() : null;
  const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  let page='login';
  let toastTimer;
  const showToast=message=>{toastEl.textContent=message;toastEl.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.hidden=true,3600)};
  function renderDashboard(){ window.EWatch.render(); }
  const validatedForms=new WeakSet();
  const errorMessages={
    required:'This field is required.',
    emailRequired:'Email address is required.',
    emailFormat:'Enter a valid email address.',
    passwordRequired:'Password is required.',
    passwordStrength:'Password must contain at least 12 characters, uppercase, lowercase, and a number.',
    passwordMatch:'Passwords do not match.'
  };
  function validationErrors(form){
    const v=values(form),errors={},registration=form.id==='register-form';
    const email=(v.email||'').trim();
    if(!email)errors.email=registration?errorMessages.required:errorMessages.emailRequired;
    else if(!emailPattern.test(email))errors.email=errorMessages.emailFormat;
    if(registration){
      for(const name of ['firstName','lastName','school']){
        if(!(v[name]||'').trim())errors[name]=errorMessages.required;
      }
      if(!v.password)errors.password=errorMessages.required;
      else if(v.password.length<12||!/(?=.*[A-Z])(?=.*[a-z])(?=.*\d)/.test(v.password))errors.password=errorMessages.passwordStrength;
      if(!v.confirm)errors.confirm=errorMessages.required;
      else if(v.confirm!==v.password)errors.confirm=errorMessages.passwordMatch;
    }else if(form.id==='login-form'&&!v.password){
      errors.password=errorMessages.passwordRequired;
    }
    return errors;
  }
  function setErrors(errors,{focus=true}={}){
    const section=document.getElementById(page+'-page');
    const summary=section.querySelector('.notice');
    summary.hidden=true;
    summary.textContent='';
    let firstInvalid;
    section.querySelectorAll('.field input').forEach(input=>{
      const message=errors[input.name]||'';
      input.setAttribute('aria-invalid',String(!!message));
      const node=section.querySelector(`[data-dom-id="error-${input.name}"]`);
      if(node&&node.textContent!==message)node.textContent=message;
      if(message&&!firstInvalid)firstInvalid=input;
    });
    if(focus)firstInvalid?.focus();
  }
  function notice(message,success=false){
    const el=document.getElementById('form-notice');
    if(!el)return;
    el.setAttribute('role',success?'status':'alert');
    el.setAttribute('aria-live',success?'polite':'assertive');
    el.hidden=false;
    el.className=`notice${success?' success':''}`;
    el.textContent=message;
    if(!success)el.focus();
  }
  function resetEmptyPassword(input){
    if(!input.matches('.auth-panel .password-wrap input')||input.value)return;
    input.type='password';
    const toggle=input.parentElement.querySelector('[data-eye]');
    toggle.setAttribute('aria-label','Show password');
    toggle.setAttribute('aria-pressed','false');
  }
  function updateValidation(event){
    const input=event.target;
    resetEmptyPassword(input);
    const form=input.closest('.auth-panel form');
    if(form&&validatedForms.has(form))setErrors(validationErrors(form),{focus:false});
  }
  app.addEventListener('input',updateValidation);
  app.addEventListener('change',updateValidation);
  app.addEventListener('reset',event=>{
    if(event.target.closest('.auth-panel')){
      validatedForms.delete(event.target);
      queueMicrotask(()=>event.target.querySelectorAll('.password-wrap input').forEach(resetEmptyPassword));
    }
  });
  function values(form){return Object.fromEntries(new FormData(form).entries())}
  function validateSubmission(form){
    validatedForms.add(form);
    const errors=validationErrors(form);
    setErrors(errors);
    return Object.keys(errors).length===0;
  }
  async function backendAuth(form,kind){
    if(form.dataset.pending||!validateSubmission(form))return;
    const v=values(form),button=form.querySelector('[type=submit]');form.dataset.pending='true';button.disabled=true;
    try{
      const payload=kind==='register'?{firstName:v.firstName.trim(),lastName:v.lastName.trim(),school:v.school.trim(),email:v.email.trim(),password:v.password}:{email:v.email.trim(),password:v.password};
      await TeacherBackend.authenticate(kind,payload);
      form.elements.password.value='';location.hash='dashboard';render();
    }catch(error){if(error.details?.length)setErrors(Object.fromEntries(error.details.map(d=>[d.field,d.message])));notice(error.message)}
    finally{delete form.dataset.pending;button.disabled=false}
  }
  const handleLogin=form=>backendAuth(form,'login');
  const handleRegister=form=>backendAuth(form,'register');
  async function handleForgot(form){if(!validateSubmission(form))return;try{await TeacherBackend.api.request('/auth/password-reset/request',{method:'POST',body:{email:values(form).email.trim()}})}catch(error){notice(error.message)}}
  function render(){const loggedIn=!!getSession();const requested=(location.hash||'#login').slice(1);if(loggedIn){if(['login','register','forgot'].includes(requested)){location.hash='dashboard';return}renderDashboard();return}page=['register','forgot','login'].includes(requested)?requested:'login';UI.auth(page)}
  app.addEventListener('submit',event=>{event.preventDefault();if(event.target.id==='login-form')handleLogin(event.target);if(event.target.id==='register-form')handleRegister(event.target);if(event.target.id==='forgot-form')handleForgot(event.target)});
  app.addEventListener('click',async event=>{const eye=event.target.closest('[data-eye]');if(eye){const input=document.getElementById(eye.dataset.eye);input.type=input.type==='password'?'text':'password';eye.setAttribute('aria-label',input.type==='password'?'Show password':'Hide password');eye.setAttribute('aria-pressed',String(input.type==='text'));return}if(event.target.closest('[data-profile-logout]')){try{await TeacherBackend.logout();location.hash='login';render()}catch(error){showToast(error.message)}return}if(event.target.closest('#mobile-menu')){document.getElementById('sidebar').classList.add('open');document.getElementById('overlay').classList.add('open');return}if(event.target.closest('#overlay')){document.getElementById('sidebar').classList.remove('open');document.getElementById('overlay').classList.remove('open');return}const nav=event.target.closest('[data-nav]');if(nav){event.preventDefault();const target=nav.dataset.nav;location.hash=target;document.getElementById('sidebar')?.classList.remove('open');document.getElementById('overlay')?.classList.remove('open')}});
  window.addEventListener('hashchange',render);
  window.addEventListener('ewatch-signed-out',()=>{location.hash='login';render();});
  window.addEventListener('ewatch-session-expired',()=>{location.hash='login';render();showToast('Your session expired. Please log in again.');});
  TeacherBackend.restore().then(()=>render()).catch(error=>{UI.auth('login');notice(error.message)});
})();
