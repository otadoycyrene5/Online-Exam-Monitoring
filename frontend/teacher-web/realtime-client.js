/* Keep tokens out of URLs, logs, and notifications. */
globalThis.EWatchRealtime=Object.freeze({connect(base,token){return io(new URL(base).origin,{transports:['websocket'],auth:{token},reconnection:true,reconnectionDelay:1000,reconnectionDelayMax:15000,randomizationFactor:0.5,timeout:10000,autoConnect:true})}});
