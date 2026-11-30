
(() => {
  'use strict';
  // Let Chrome restore scrolling on reload or history navigation.
  history.scrollRestoration = 'auto';
  let currentWorkspacePage;
  let profileMenuRoute='';
  const profileItems=()=>[...document.querySelectorAll('#profile-dropdown [role="menuitem"]')];
  const profileMenuOpen=()=>document.getElementById('profile-menu-toggle')?.getAttribute('aria-expanded')==='true';
  function positionProfileMenu(){
    const menu=document.getElementById('profile-dropdown'),toggle=document.getElementById('profile-menu-toggle');
    if(!menu||!toggle||!profileMenuOpen())return;
    const anchor=toggle.getBoundingClientRect(),bounds=menu.getBoundingClientRect();
    menu.style.left=Math.max(12,Math.min(anchor.right-bounds.width,innerWidth-bounds.width-12))+'px';
    menu.style.top=Math.max(12,Math.min(anchor.bottom+8,innerHeight-bounds.height-12))+'px';
  }
  function closeProfileMenu(restoreFocus=false){
    const menu=document.getElementById('profile-dropdown'),toggle=document.getElementById('profile-menu-toggle');
    if(!menu||!toggle)return;
    if(menu.matches(':popover-open'))menu.hidePopover();
    menu.hidden=true;toggle.setAttribute('aria-expanded','false');
    window.removeEventListener('resize',positionProfileMenu);window.removeEventListener('scroll',positionProfileMenu,true);
    if(restoreFocus)toggle.focus({preventScroll:true});
  }
  function openProfileMenu(focusIndex=0){
    const menu=document.getElementById('profile-dropdown'),toggle=document.getElementById('profile-menu-toggle');
    if(!menu||!toggle)return;
    profileMenuRoute=location.hash;menu.hidden=false;toggle.setAttribute('aria-expanded','true');
    if(menu.showPopover)menu.showPopover();
    positionProfileMenu();
    window.addEventListener('resize',positionProfileMenu);window.addEventListener('scroll',positionProfileMenu,true);
    if(focusIndex!==null)profileItems()[focusIndex]?.focus({preventScroll:true});
  }
  document.addEventListener('click',event=>{
    if(event.target.closest('#profile-menu-toggle')){if(profileMenuOpen())closeProfileMenu(true);else openProfileMenu();return}
    if(event.target.closest('[data-profile-logout]')){closeProfileMenu(false);return}
    if(event.target.closest('#profile-dropdown [role="menuitem"]')){closeProfileMenu(false);return}
    if(profileMenuOpen()&&!event.target.closest('#profile-dropdown'))closeProfileMenu(false);
  });
  document.addEventListener('keydown',event=>{
    if(event.target.closest('#profile-menu-toggle')&&['ArrowDown','ArrowUp'].includes(event.key)){
      event.preventDefault();openProfileMenu(event.key==='ArrowUp'?profileItems().length-1:0);return;
    }
    if(!profileMenuOpen())return;
    if(event.key==='Escape'){event.preventDefault();closeProfileMenu(true);return}
    if(event.key==='Tab'){closeProfileMenu(true);return}
    const items=profileItems(),index=items.indexOf(document.activeElement);
    if(index<0||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
    items[next].focus({preventScroll:true});
  });
  document.addEventListener('focusin',event=>{if(profileMenuOpen()&&!event.target.closest('#profile-dropdown,#profile-menu-toggle'))closeProfileMenu(false)});
  window.addEventListener('hashchange',()=>closeProfileMenu(false));

  const scrollKey = 'ewatch_teacher_reload_scroll';
  const initialRoute = location.hash;
  const isReload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  let reloadPosition;
  try {
    reloadPosition = isReload ? JSON.parse(sessionStorage.getItem(scrollKey)) : null;
    sessionStorage.removeItem(scrollKey);
  } catch {}
  window.addEventListener('pagehide', () => {
    if (!currentWorkspacePage) return;
    try { sessionStorage.setItem(scrollKey, JSON.stringify({route:location.hash,x:scrollX,y:scrollY})); } catch {}
  });
  if (reloadPosition?.route === initialRoute) {
    window.addEventListener('load', async () => {
      await document.fonts.ready;
      requestAnimationFrame(() => {
        if (currentWorkspacePage && location.hash === initialRoute) {
          window.scrollTo({left:reloadPosition.x,top:reloadPosition.y,behavior:'instant'});
        }
      });
    }, {once:true});
  }
  const partials = new Map();
  function html(id, values = []) {
    if (!partials.has(id)) {
      const source = document.getElementById(id);
      if (!source) throw new Error('Missing HTML component: ' + id);
      partials.set(id, source.textContent.replace(/^\n|\n$/g, ''));
    }
    return partials.get(id).replace(/__EW_SLOT_(\d+)__/g, (_, i) => String(values[Number(i)] ?? ''));
  }
  function fragment(markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    return template.content;
  }
  // Update elements in place to keep forms and controls intact.
  function patch(target, source) {
    if (target.nodeType !== source.nodeType || target.nodeName !== source.nodeName) {
      target.replaceWith(source.cloneNode(true));
      return;
    }
    if (target.nodeType !== Node.ELEMENT_NODE) {
      if (target.nodeValue !== source.nodeValue) target.nodeValue = source.nodeValue;
      return;
    }
    for (const attribute of [...target.attributes]) {
      if (!source.hasAttribute(attribute.name)) target.removeAttribute(attribute.name);
    }
    for (const attribute of source.attributes) {
      if (target.getAttribute(attribute.name) !== attribute.value) target.setAttribute(attribute.name, attribute.value);
    }
    children(target, source);
    if (target instanceof HTMLInputElement) {
      target.value = source.value;
      target.checked = source.checked;
    } else if (target instanceof HTMLTextAreaElement) target.value = source.value;
    else if (target instanceof HTMLSelectElement) target.value = source.value;
  }
  function children(target, source) {
    const desired = [...source.childNodes];
    desired.forEach((node, i) => {
      const current = target.childNodes[i];
      if (current) patch(current, node);
      else target.append(node.cloneNode(true));
    });
    while (target.childNodes.length > desired.length) target.lastChild.remove();
  }
  function update(target, markup) { if (target) children(target, fragment(markup)); }
  function scope(section, active) {
    for (const node of section.querySelectorAll('[data-dom-id]')) {
      node.id = active ? node.dataset.domId : section.dataset.page + '-' + node.dataset.domId;
    }
    for (const node of section.querySelectorAll('*')) {
      for (const attr of ['for', 'data-eye', 'aria-labelledby', 'aria-describedby']) {
        const value = node.getAttribute('data-dom-' + attr);
        if (value !== null) node.setAttribute(attr, active ? value : value.split(' ').map(id => section.dataset.page + '-' + id).join(' '));
      }
    }
  }
  function show(host, route, markup) {
    const section = [...host.children].find(node => node.dataset.page === route);
    if (!section) throw new Error('Missing static page: ' + route);
    for (const node of host.children) if (node.dataset.page) {
      scope(node, false);
      node.hidden = true;
    }

    update(section, markup);
    for (const node of section.querySelectorAll('[id]')) {
      node.dataset.domId = node.id;
    }
    for (const node of section.querySelectorAll('*')) for (const attr of ['for', 'data-eye', 'aria-labelledby', 'aria-describedby']) {
      if (node.hasAttribute(attr)) node.setAttribute('data-dom-' + attr, node.getAttribute(attr));
    }
    scope(section, true);
    section.hidden = false;
  }
  function activate(host, route) {
    for (const section of host.children) if (section.dataset.page) {
      const active = section.dataset.page === route;
      scope(section, active);
      section.hidden = !active;
    }
  }
  function auth(route) {
    document.getElementById('teacher-auth-shell').hidden = false;
    document.getElementById('teacher-workspace').hidden = true;
    const host = document.querySelector('.auth-main');
    activate(host, route);
    const section = document.getElementById(route + '-page');
    section.querySelector('form').reset();
    section.querySelectorAll('.error').forEach(node => node.textContent = '');
    section.querySelectorAll('[aria-invalid]').forEach(node => node.setAttribute('aria-invalid', 'false'));
    section.querySelector('.notice').hidden = true;
    section.querySelectorAll('[data-eye]').forEach(button => {
      document.getElementById(button.dataset.eye).type = 'password';
      button.setAttribute('aria-label', 'Show password');
      button.setAttribute('aria-pressed', 'false');
    });
  }
  function prepareDialog(dialog){
    if(dialog.querySelector('.confirmation-form'))dialog.classList.add('confirmation-dialog');
    dialog.querySelectorAll('.dialog-body form').forEach(form=>{
      prepareForm(form);
      let footer=form.querySelector(':scope > .actions');
      if(!footer){
        const buttons=[...form.querySelectorAll(':scope > button')];
        if(!buttons.length)return;
        footer=document.createElement('div');footer.className='actions';buttons.forEach(button=>footer.append(button));
      }
      footer.classList.add('dialog-footer');form.append(footer);
    });
  }
  function workspace(page, title, initials, name, body, profileImage='') {
    document.getElementById('teacher-auth-shell').hidden = true;
    const shell = document.getElementById('teacher-workspace');
    shell.hidden = false;
    const menuWasOpen=profileMenuOpen()&&profileMenuRoute===location.hash;
    const menuFocus=profileItems().indexOf(document.activeElement);
    closeProfileMenu(false);
    const store = shell.querySelector('#workspace-control-store');
    const controls = shell.querySelector('.profile-mini');
    const mobileMenu = shell.querySelector('#mobile-menu');
    // Move shared controls aside before updating the page.
    store.append(controls, mobileMenu);
    const avatar=shell.querySelector('.profile-mini .avatar');
    if(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(profileImage)){const image=document.createElement('img');image.src=profileImage;image.alt='';avatar.replaceChildren(image)}else avatar.textContent=initials;
    shell.querySelectorAll('nav a').forEach(link => {
      const active = link.hash === '#' + (page === 'class-details' ? 'classes' : page === 'exam-report' ? 'reports' : ['exam-details','exam-history'].includes(page) ? 'examinations' : page);
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    shell.querySelector('#sidebar').classList.remove('open');
    shell.querySelector('#overlay').classList.remove('open');
    show(shell.querySelector('[data-page-host]'), page, body);
    const heading = shell.querySelector('#' + page + '-page .workspace-heading');
    heading.prepend(mobileMenu);
    heading.querySelector('.workspace-header-actions').append(controls);
    if(menuWasOpen)openProfileMenu(menuFocus<0?null:menuFocus);
    // Reset scrolling only when the page changes.
    const scrollPage = ['exam-history','exam-report'].includes(page) ? page+'/'+location.hash.split('/')[1] : ['class-details','exam-details'].includes(page) ? location.hash.split('/').slice(0,2).join('/') : page;
    if (currentWorkspacePage && currentWorkspacePage !== scrollPage) {
      window.scrollTo({top:0,left:0,behavior:'instant'});
    }
    currentWorkspacePage = scrollPage;
  }
  function fieldError(form,name,message){
    const input=form.elements.namedItem(name);if(!input||!input.tagName)return;
    const id=input.id+'-validation';let error=(input.getAttribute('aria-describedby')||'').split(' ').map(id=>document.getElementById(id)).find(e=>e?.classList.contains('error'))||form.querySelector('#'+CSS.escape(id));
    if(!error){error=document.createElement('span');error.id=id;error.className='error';error.setAttribute('aria-live','polite');(input.closest('.field')||input.closest('label')||input.parentElement).append(error)}
    const ids=new Set((input.getAttribute('aria-describedby')||'').split(' ').filter(Boolean));ids.add(error.id);input.setAttribute('aria-describedby',[...ids].join(' '));
    input.setAttribute('aria-invalid',String(!!message));error.textContent=message;
  }
  function validateForm(form){
    let first;
    for(const input of form.querySelectorAll('input:not([type=hidden]),select,textarea')){
      if(input.disabled||input.readOnly)continue;
      let message='';
      if(input.required&&(input.type==='checkbox'?!input.checked:!input.value.trim()))message='This field is required.';
      else if(input.validity.typeMismatch)message=input.type==='email'?'Enter a valid email address.':'Enter a valid URL.';
      else if(!input.validity.valid)message=input.validationMessage;
      fieldError(form,input.name,message);if(message&&!first)first=input;
    }
    first?.focus({preventScroll:false});return !first;
  }
  const preparedForms=new WeakSet();
  function prepareForm(form){
    if(form.hasAttribute('novalidate'))form.dataset.customValidation='true';
    form.noValidate=true;
    for(const input of form.querySelectorAll('[name]'))if(!input.id)input.id=(form.id||'dialog-form')+'-'+input.name;
    for(const input of form.querySelectorAll('[required]')){
      const label=form.querySelector('label[for="'+CSS.escape(input.id)+'"]');
      if(label&&!label.textContent.includes('*')){const mark=document.createElement('span');mark.textContent=' *';mark.setAttribute('aria-hidden','true');label.append(mark)}
    }
    if(preparedForms.has(form))return;preparedForms.add(form);
    form.addEventListener('input',event=>{if(event.target.getAttribute('aria-invalid')==='true'&&event.target.validity.valid&&(!event.target.required||event.target.value.trim()))fieldError(form,event.target.name,'')});
  }
  window.UI = Object.freeze({html, update, auth, workspace, prepareDialog, prepareForm, validateForm, fieldError});
})();
