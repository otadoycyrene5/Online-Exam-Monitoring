/* Never read form answers, page text, or passwords. This script does not detect submissions. */
(async () => {
  if(!/^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform\/?$/.test(location.pathname))return;
  const send=message=>chrome.runtime.sendMessage(message).catch(()=>null);
  const permission=await send({type:'form-ready'});
  if(!permission?.ok||permission.data?.monitoring!==true)return;
  let wasFullscreen=!!document.fullscreenElement;
  const stop=()=>document.removeEventListener('fullscreenchange',onFullscreen);
  const onFullscreen=async event=>{
    const fullscreen=!!document.fullscreenElement;
    if(wasFullscreen!==fullscreen&&event.isTrusted){const response=await send({type:fullscreen?'fullscreen-enter':'fullscreen-exit',trusted:true});if(!response?.data?.monitoring)stop();}
    wasFullscreen=fullscreen;
  };
  document.addEventListener('fullscreenchange',onFullscreen);
  if(wasFullscreen)await send({type:'fullscreen-enter',trusted:true});
  chrome.runtime.onMessage.addListener(message=>{if(message.type==='stop-monitoring')stop();});
})();
