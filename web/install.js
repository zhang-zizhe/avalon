// The bootstrap is embedded in the HTML. An older service worker can otherwise
// keep serving its original install.js even after a new release is published.
(() => {
  const entry=document.currentScript;
  const release=entry.dataset.release;
  const updating=entry.hasAttribute('data-update');
  const home='./?v='+encodeURIComponent(release);
  const finish=()=>{if(updating)location.replace(home)};
  if(!('serviceWorker' in navigator)||location.protocol!=='https:')return finish();
  if(updating)setTimeout(finish,15000);
  navigator.serviceWorker.register('./sw.js?release='+encodeURIComponent(release),{updateViaCache:'none'})
    .then(reg=>{
      // Never reload the normal game page. Only update.html waits for activation.
      if(!updating)return;
      const worker=reg.installing||reg.waiting;
      if(!worker)return finish();
      const ready=()=>{if(worker.state==='activated'||worker.state==='redundant')finish()};
      worker.addEventListener('statechange',ready);
      ready();
    }).catch(finish);
})();
