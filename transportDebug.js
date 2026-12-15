/* Same-window transport observer and optional experimental echo filter. Install before Genesys bootstrap. */
(function (w) {
  'use strict';
  var cfg = w.HeadlessMessengerConfig || {};
  var diagnostics = cfg.debugPanelEnabled && cfg.debugTransportEnabled;
  if (!diagnostics && !cfg.suppressEchoAfterDisconnect) return;
  var sessionEnded = false;
  w.HeadlessMessengerSetTransportEnded = function(value) { sessionEnded = !!value; };
  var backlog = [], nextId = 0;
  function record(name, data) {
    if (!diagnostics) return;
    try {
      if (w.HeadlessMessengerDebug) w.HeadlessMessengerDebug.record('Transport', name, data);
      else { backlog.push([name, data, new Date().toISOString()]); if (backlog.length > 100) backlog.shift(); }
    } catch (_) { /* diagnostics must not interrupt transport */ }
  }
  w.HeadlessMessengerTransportFlush = function () {
    backlog.splice(0).forEach(function (e) { record(e[0], { capturedAt:e[2], data:e[1] }); });
  };
  function safeUrl(url) { try { var u = new URL(url, location.href); return u.origin + u.pathname; } catch (_) { return '[unknown URL]'; } }
  function relevant(url) { try { var host = new URL(url, location.href).hostname; return /(^|\.)(pure\.cloud|mypurecloud\.com|mypurecloud\.ie|mypurecloud\.de|mypurecloud\.jp|mypurecloud\.com\.au|genesys\.cloud)$/.test(host); } catch (_) { return false; } }
  function redact(k,v) { return /token|jwt|authorization|password|secret|cookie|signature|credential/i.test(k) ? '[redacted]' : v; }
  function frame(data) {
    if (typeof data !== 'string') return { binary:true, size:data && (data.size || data.byteLength) };
    if (!cfg.debugTransportPayloads) return { length:data.length };
    try { return JSON.parse(JSON.stringify(JSON.parse(data), redact)); } catch (_) { return { length:data.length, nonJson:true }; }
  }
  if (w.WebSocket) {
    var Native = w.WebSocket;
    w.WebSocket = new Proxy(Native, {construct:function(target,args,newTarget){
      var socket = Reflect.construct(target,args,newTarget);
      if (!relevant(args[0])) return socket;
      var id = ++nextId, url = safeUrl(args[0]);
      function log(event, detail) { record('WebSocket.'+event, Object.assign({socketId:id,url:url},detail)); }
      log('CREATE',{});
      socket.addEventListener('open',function(){log('OPEN',{});});
      socket.addEventListener('close',function(e){log('CLOSE',{code:e.code,reason:e.reason,wasClean:e.wasClean});});
      socket.addEventListener('error',function(){log('ERROR',{});});
      socket.addEventListener('message',function(e){log('RECEIVE',{frame:frame(e.data)});});
      var send = socket.send;
      socket.send = function(data){
        if (cfg.suppressEchoAfterDisconnect && sessionEnded && /^wss:\/\/webmessaging\./i.test(url) && typeof data === 'string') {
          var parsed;
          try { parsed = JSON.parse(data); } catch (_) { /* pass unknown frames unchanged */ }
          if (parsed && parsed.action === 'echo') {
            log('BLOCKED',{reason:'Echo suppressed after disconnect',action:'echo'});
            return;
          }
        }
        var result = send.apply(this,arguments); log('SEND',{frame:frame(data)}); return result;
      };
      return socket;
    }});
  }
  if (diagnostics && w.fetch) {
    var fetch = w.fetch;
    w.fetch = function(input,init){
      var url = typeof input === 'string' || input instanceof URL ? String(input) : input && input.url;
      if (!relevant(url)) return fetch.apply(this,arguments);
      var id=++nextId, start=performance.now(), method=(init && init.method)||(input && input.method)||'GET';
      record('HTTP.REQUEST',{id:id,url:safeUrl(url),method:method});
      return fetch.apply(this,arguments).then(function(r){record('HTTP.RESPONSE',{id:id,status:r.status,elapsedMs:performance.now()-start});return r;},function(e){record('HTTP.ERROR',{id:id,message:String(e)});throw e;});
    };
  }
  if (diagnostics && w.XMLHttpRequest) {
    var p=w.XMLHttpRequest.prototype, open=p.open, send=p.send, requests=new WeakMap();
    p.open=function(method,url){var result=open.apply(this,arguments);requests.set(this,relevant(url)?{id:++nextId,method:method,url:safeUrl(url)}:null);return result;};
    p.send=function(){var info=requests.get(this), xhr=this;if(info){var start=performance.now();record('HTTP.REQUEST',info);xhr.addEventListener('loadend',function(){record('HTTP.RESPONSE',{id:info.id,status:xhr.status,elapsedMs:performance.now()-start});},{once:true});}return send.apply(this,arguments);};
  }
  record('Observer.installed',{payloads:!!cfg.debugTransportPayloads,suppressEchoAfterDisconnect:!!cfg.suppressEchoAfterDisconnect});
}(window));
