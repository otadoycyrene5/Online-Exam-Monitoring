/* Open the popup inside the extension. Show the install guide in a regular tab. */
(() => {
  'use strict';
  if(globalThis.chrome?.runtime?.id){location.replace(chrome.runtime.getURL('popup.html'));return;}
  document.getElementById('backup-preview').addEventListener('click',()=>{
    const status=document.getElementById('backup-status');
    try{
      const records={};
      for(let i=0;i<localStorage.length;i++){
        const key=localStorage.key(i);
        // Leave out Teacher account data. Copy Student records as saved without clearing them.

        if(/^ewatch_student_(?:session_v1$|runs_v1$|exam_)/.test(key)||/^ewatch_workspace_v1_/.test(key)||['ewatch_active_workspace','ewatch_imported_workspace'].includes(key))records[key]=localStorage.getItem(key);
      }
      if(!Object.keys(records).length){status.textContent='No legacy browser records were found at this origin.';return;}
      const url=URL.createObjectURL(new Blob([JSON.stringify({format:'ewatch-browser-preview-backup',version:1,exportedAt:new Date().toISOString(),records},null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='E-Watch-browser-preview-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
      status.textContent='Backup downloaded. Existing records remain unchanged. This backup is not an extension workspace import.';
    }catch{status.textContent='Browser storage could not be read. No records have been changed.';}
  });
})();
