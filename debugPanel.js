(function () {
  'use strict';
  var cfg = window.HeadlessMessengerConfig || {};
  if (cfg.debugPanelEnabled !== true) return;
  var entries = [], sequence = 0, paused = false;
  var limit = Math.max(1, Math.min(5000, Number(cfg.debugPanelMaxEntries) || 500));
  var start = performance.now();
  var panel = document.createElement('aside');
  panel.id = 'hm-debug-panel';
  panel.innerHTML = '<header><strong>Genesys SDK debug</strong><button type="button" data-action="toggle" aria-expanded="false">Open</button></header><section hidden><div class="hm-debug-tools"><select aria-label="Event type"><option value="">All types</option><option>Event</option><option>Command</option><option>Response</option><option>Error</option><option>Transport</option><option>State</option></select><input type="search" placeholder="Filter events or payloads" aria-label="Filter debug entries"><button type="button" data-action="pause">Pause</button><button type="button" data-action="clear">Clear</button><button type="button" data-action="export">Export JSON</button></div><small class="hm-debug-count"></small><div class="hm-debug-log"></div><small>Raw SDK data may contain sensitive customer information. Use only in controlled testing.</small></section>';
  document.body.appendChild(panel);
  var section = panel.querySelector('section'), log = panel.querySelector('.hm-debug-log'), filter = panel.querySelector('input'), type = panel.querySelector('select'), count = panel.querySelector('.hm-debug-count'), toggle = panel.querySelector('[data-action="toggle"]');
  function setOpen(open) { section.hidden = !open; toggle.textContent = open ? 'Close' : 'Open'; toggle.setAttribute('aria-expanded', String(open)); if(open) render(); }
  function snapshot(value) {
    var seen = new WeakSet();
    try { var json = JSON.stringify(value, function (key, v) {
      if (typeof v === 'bigint') return String(v);
      if (v instanceof Error) return {name:v.name,message:v.message,stack:v.stack};
      if (typeof File !== 'undefined' && v instanceof File) return {name:v.name,size:v.size,type:v.type,lastModified:v.lastModified};
      if (v && typeof v === 'object') { if (seen.has(v)) return '[Repeated or circular reference]'; seen.add(v); }
      return v;
    }); return json === undefined ? null : JSON.parse(json); } catch(e) { return {serializationError:String(e)}; }
  }
  function render() {
    count.textContent = entries.length + ' retained / ' + sequence + ' captured' + (paused ? ' · capture paused' : '');
    if(section.hidden) return;
    var query = filter.value.toLowerCase(), kind = type.value;
    log.replaceChildren();
    entries.forEach(function(e) {
      var payload = JSON.stringify(e.payload, null, 2);
      if ((kind && e.kind !== kind) || (query && (e.name+' '+payload).toLowerCase().indexOf(query) < 0)) return;
      var row = document.createElement('details'), summary = document.createElement('summary'), pre = document.createElement('pre');
      summary.textContent = '#' + e.sequence + ' · ' + e.timestamp.slice(11,23) + 'Z · +' + e.elapsedMs.toFixed(1) + 'ms · ' + e.kind + ' · ' + e.name;
      pre.textContent = payload; row.append(summary,pre); log.appendChild(row);
    });
  }
  // Preserve expanded payloads during live capture by appending only new rows when possible.
  function refresh() { var opened = Array.from(log.querySelectorAll('details[open]')).map(function(d){return d.firstChild.textContent;}); render(); Array.from(log.querySelectorAll('details')).forEach(function(d){if(opened.indexOf(d.firstChild.textContent)>=0)d.open=true;}); }
  window.HeadlessMessengerDebug = {record:function(kind,name,payload){if(paused)return; entries.push({sequence:++sequence,timestamp:new Date().toISOString(),elapsedMs:performance.now()-start,kind:kind,name:name,payload:snapshot(payload)}); if(entries.length>limit)entries.shift(); refresh();}};
  filter.addEventListener('input',render); type.addEventListener('change',render);
  panel.addEventListener('click',function(e){var action=e.target.dataset.action; if(action==='toggle')setOpen(section.hidden); if(action==='pause'){paused=!paused;e.target.textContent=paused?'Resume':'Pause';refresh();} if(action==='clear'){entries=[];render();} if(action==='export'){var url=URL.createObjectURL(new Blob([JSON.stringify(entries,null,2)],{type:'application/json'}));var a=document.createElement('a');a.href=url;a.download='genesys-sdk-debug-'+Date.now()+'.json';a.click();setTimeout(function(){URL.revokeObjectURL(url);},1000);}});
  if (window.HeadlessMessengerTransportFlush) window.HeadlessMessengerTransportFlush();
  setOpen(cfg.debugPanelInitiallyOpen === true);
}());
