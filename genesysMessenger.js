/**
 * Genesys Messenger adapter.
 *
 * The rest of the application should not call window.Genesys directly.
 * Keeping Genesys-specific commands/events in this file makes future SDK
 * changes much easier to manage.
 */
(function (global) {
  "use strict";

  var SDK_TIMEOUT_MS = 15000;

  var state = {
    sdkReady: false,
    conversationActive: false,
    restored: false,
    remoteTyping: false,
    readOnly: false
  };

  var listeners = {
    state: [],
    messages: [],
    error: [],
    upload: []
  };

  var initialized = false;
  var remoteTypingTimer = null;
  var disconnectedSessionNeedsClear = false;
  var pendingDownloads = {};
  var ended = false;
  var starting = false;
  var sessionStatus = null;
  var historyPending = false;
  var sessionWaiter = null;
  var historyWaiter = null;
  var lastDisconnectId = null;
  var disconnectGeneration = 0;

  function emit(type, payload) {
    listeners[type].forEach(function (listener) {
      listener(payload);
    });
  }

  function setTransportEnded(value) {
    if (typeof global.HeadlessMessengerSetTransportEnded === "function") global.HeadlessMessengerSetTransportEnded(value);
  }

  function patchState(patch) {
    var before = Object.assign({}, state);
    Object.assign(state, patch);
    if (ended || state.readOnly) setTransportEnded(true);
    else if (starting && state.conversationActive) setTransportEnded(false);
    debug("State", "adapter.patchState", {before:before, after:Object.assign({},state), ended:ended, starting:starting});
    emit("state", Object.assign({}, state));
  }

  function emitError(error) {
    var normalized =
      error instanceof Error
        ? error
        : new Error(
            typeof error === "string" ? error : JSON.stringify(error)
          );

    emit("error", normalized);
  }

  function waitForGenesys(timeoutMs) {
    timeoutMs = timeoutMs || SDK_TIMEOUT_MS;

    return new Promise(function (resolve, reject) {
      var started = Date.now();

      function check() {
        if (typeof global.Genesys === "function") {
          resolve();
          return;
        }

        if (Date.now() - started >= timeoutMs) {
          reject(
            new Error(
              "Timed out waiting for the Genesys Messenger SDK. " +
              "Verify that your Messenger deployment snippet is installed in index.html."
            )
          );
          return;
        }

        setTimeout(check, 50);
      }

      check();
    });
  }

  function debug(kind, name, data) {
    try { if (global.HeadlessMessengerDebug) global.HeadlessMessengerDebug.record(kind, name, data); } catch (_) {}
  }

  function command(name, payload) {
    debug("Command", name, payload);
    return new Promise(function (resolve, reject) {
      if (typeof global.Genesys !== "function") {
        reject(new Error("Genesys SDK is not loaded."));
        return;
      }

      global.Genesys(
        "command",
        name,
        payload,
        function (data) {
          debug("Response", name, data);
          resolve(data);
        },
        function (error) {
          debug("Error", name, error);
          reject(
            error instanceof Error
              ? error
              : new Error(
                  typeof error === "string"
                    ? error
                    : JSON.stringify(error)
                )
          );
        }
      );
    });
  }

  function subscribe(name, handler) {
    if (typeof global.Genesys !== "function") {
      throw new Error("Genesys SDK is not loaded.");
    }

    global.Genesys("subscribe", name, function (event) {
      debug("Event", name, event);
      if (
        event &&
        typeof event === "object" &&
        Object.prototype.hasOwnProperty.call(event, "data")
      ) {
        handler(event.data);
      } else {
        handler(event);
      }
    });
  }

  function asObject(value) {
    return value && typeof value === "object" ? value : null;
  }

  function asString(value) {
    return typeof value === "string" && value.trim()
      ? value
      : null;
  }

  function getMessageText(message) {
    var direct = asString(message.text);
    if (direct) return direct;

    var content = asObject(message.content);
    if (content) {
      var body = asString(content.body);
      if (body) return body;

      var text = asString(content.text);
      if (text) return text;
    }

    return null;
  }

  function getTimestamp(message) {
    var channel = asObject(message.channel);

    var candidates = [
      message.timestamp,
      message.serverTimestamp,
      message.utcTime,
      message.createdAt,
      channel && channel.time
    ];

    for (var i = 0; i < candidates.length; i++) {
      var value = candidates[i];

      if (typeof value === "number") {
        var numberDate = new Date(value);
        if (!isNaN(numberDate.getTime())) {
          return numberDate;
        }
      }

      if (typeof value === "string") {
        var stringDate = new Date(value);
        if (!isNaN(stringDate.getTime())) {
          return stringDate;
        }
      }
    }

    return new Date();
  }

  function getAuthor(message) {
    var direction = asString(message.direction);
    var entity = asString(message.originatingEntity);

    direction = direction ? direction.toLowerCase() : "";
    entity = entity ? entity.toLowerCase() : "";

    if (entity === "bot") return "bot";

    if (
      entity === "human" ||
      entity === "agent" ||
      entity === "workflow" ||
      entity === "system"
    ) {
      return "agent";
    }

    // Guest API direction is from the Genesys service perspective:
    // inbound  = customer -> Genesys
    // outbound = Genesys -> customer
    if (direction === "inbound") return "customer";
    if (direction === "outbound") return "agent";

    return "system";
  }

  function getDisplayName(message) {
    var channel = asObject(message.channel);
    var from = channel ? asObject(channel.from) : null;

    return (
      (from && (
        asString(from.nickname) ||
        asString(from.name) ||
        asString(from.displayName)
      )) ||
      asString(message.nickname) ||
      asString(message.name) ||
      asString(message.displayName) ||
      null
    );
  }

  function getMessageId(message, index) {
    return (
      asString(message.id) ||
      asString(message.messageId) ||
      asString(message.eventId) ||
      getTimestamp(message).getTime() + "-" + index
    );
  }

  function normalizeQuickReply(raw, index) {
    var reply = asObject(raw);

    if (!reply) {
      if (typeof raw === "string" && raw.trim()) {
        return {
          id: "quick-reply-" + index + "-" + raw,
          label: raw,
          value: raw,
          type: "postback"
        };
      }

      return null;
    }

    var label =
      asString(reply.label) ||
      asString(reply.title) ||
      asString(reply.displayText) ||
      asString(reply.text) ||
      asString(reply.name);

    var value =
      asString(reply.value) ||
      asString(reply.postback) ||
      asString(reply.payload) ||
      asString(reply.data) ||
      asString(reply.text) ||
      label;

    if (!label && value) {
      label = value;
    }

    if (!label || !value) {
      return null;
    }

    return {
      id:
        asString(reply.id) ||
        "quick-reply-" + index + "-" + value,
      label: label,
      value: value,
      type: asString(reply.type) || "postback",
      raw: raw
    };
  }

  function extractQuickReplies(message) {
    var content = message.content;

    // Actual Genesys Web Messaging structure observed in the browser:
    //
    // content: [
    //   {
    //     contentType: "QuickReply",
    //     quickReply: {
    //       text: "Claims",
    //       payload: "0",
    //       action: "Message"
    //     }
    //   }
    // ]
    if (Array.isArray(content)) {
      return content
        .filter(function (item) {
          var entry = asObject(item);
          return (
            entry &&
            asString(entry.contentType) === "QuickReply" &&
            asObject(entry.quickReply)
          );
        })
        .map(function (item, index) {
          var quickReply = item.quickReply;

          return normalizeQuickReply(
            {
              id: quickReply.id,
              label: quickReply.text,
              value: quickReply.payload,
              type: quickReply.action || "Message"
            },
            index
          );
        })
        .filter(Boolean);
    }

    // Keep fallback support for alternate/older object shapes.
    var contentObject = asObject(content);
    var candidates = [
      message.quickReplies,
      contentObject && contentObject.quickReplies,
      contentObject && contentObject.buttons
    ];

    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i];

      if (Array.isArray(candidate)) {
        return candidate.map(normalizeQuickReply).filter(Boolean);
      }

      var objectCandidate = asObject(candidate);
      if (objectCandidate) {
        var nested =
          objectCandidate.buttons ||
          objectCandidate.replies ||
          objectCandidate.items ||
          objectCandidate.quickReplies;

        if (Array.isArray(nested)) {
          return nested.map(normalizeQuickReply).filter(Boolean);
        }
      }
    }

    return [];
  }

  function extractAttachments(message) {
    var content = message.content;

    if (!Array.isArray(content)) {
      return [];
    }

    return content
      .map(function (item) {
        var entry = asObject(item);

        if (
          !entry ||
          asString(entry.contentType) !== "Attachment" ||
          !asObject(entry.attachment)
        ) {
          return null;
        }

        var attachment = entry.attachment;

        return {
          id: asString(attachment.id) || "",
          name:
            asString(attachment.fileName) ||
            asString(attachment.filename) ||
            "Attachment",
          size:
            typeof attachment.fileSize === "number"
              ? attachment.fileSize
              : Number(attachment.fileSize) || 0,
          mime:
            asString(attachment.mime) ||
            asString(attachment.mediaType) ||
            asString(attachment.fileType) ||
            "application/octet-stream",
          downloadUrl:
            asString(attachment.url) ||
            asString(attachment.downloadUrl) ||
            "",
          raw: attachment
        };
      })
      .filter(Boolean);
  }

  function normalizeSingleMessage(raw, index) {
    var message = asObject(raw);
    if (!message) return null;

    var text = getMessageText(message) || "";
    var attachments = extractAttachments(message);

    // Keep attachment-only messages. Ignore objects that contain neither text
    // nor attachments.
    if (!text && !attachments.length) return null;

    return {
      id: getMessageId(message, index),
      text: text,
      author: getAuthor(message),
      displayName: getDisplayName(message),
      timestamp: getTimestamp(message),
      quickReplies: extractQuickReplies(message),
      attachments: attachments,
      raw: raw
    };
  }

  function collectRawMessages(value, output, depth) {
    if (depth > 6 || value == null) {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach(function (item) {
        collectRawMessages(item, output, depth + 1);
      });
      return;
    }

    var objectValue = asObject(value);
    if (!objectValue) {
      return;
    }

    // A real Web Messaging message has one or more of these fields.
    // Once found, preserve the whole object and do not unwrap it further.
    if (
      asString(objectValue.type) ||
      asString(objectValue.text) ||
      asString(objectValue.direction) ||
      asString(objectValue.originatingEntity) ||
      Array.isArray(objectValue.content) ||
      Array.isArray(objectValue.events)
    ) {
      output.push(objectValue);
      return;
    }

    // Messenger SDK / transport wrappers seen across live delivery,
    // restoration and Web Messaging history responses.
    [
      "messages",
      "originalMessages",
      "message",
      "body",
      "entities",
      "data"
    ].forEach(function (key) {
      if (objectValue[key] != null) {
        collectRawMessages(objectValue[key], output, depth + 1);
      }
    });
  }

  function normalizeMessages(eventData) {
    var rawMessages = [];

    collectRawMessages(eventData, rawMessages, 0);

    return rawMessages
      .map(function (item, index) {
        return normalizeSingleMessage(item, index);
      })
      .filter(Boolean);
  }

  function clearRemoteTyping() {
    if (remoteTypingTimer) {
      clearTimeout(remoteTypingTimer);
      remoteTypingTimer = null;
    }

    if (state.remoteTyping) {
      patchState({ remoteTyping: false });
    }
  }

  function startRemoteTyping(durationMs) {
    if (remoteTypingTimer) {
      clearTimeout(remoteTypingTimer);
      remoteTypingTimer = null;
    }

    patchState({ remoteTyping: true });

    var timeout =
      typeof durationMs === "number" && durationMs > 0
        ? durationMs
        : 6000;

    remoteTypingTimer = setTimeout(function () {
      remoteTypingTimer = null;
      patchState({ remoteTyping: false });
    }, timeout);
  }

  function getTypingDuration(data) {
    var eventData = asObject(data);

    if (!eventData) {
      return 6000;
    }

    var events = Array.isArray(eventData.events)
      ? eventData.events
      : [];

    for (var i = 0; i < events.length; i++) {
      var event = asObject(events[i]);

      if (
        event &&
        asString(event.eventType) === "Typing" &&
        asObject(event.typing)
      ) {
        var duration = Number(event.typing.duration);

        if (isFinite(duration) && duration > 0) {
          return duration;
        }
      }
    }

    return 6000;
  }

  function containsReadOnlyOrDisconnect(value) {
    if (!value) {
      return false;
    }

    if (Array.isArray(value)) {
      return value.some(containsReadOnlyOrDisconnect);
    }

    if (typeof value !== "object") {
      return false;
    }

    if (
      value.readOnly === true ||
      value.readOnly === "true"
    ) {
      return true;
    }

    if (
      value.eventType === "Presence" &&
      value.presence &&
      value.presence.type === "Disconnect"
    ) {
      return true;
    }

    return Object.keys(value).some(function (key) {
      return containsReadOnlyOrDisconnect(value[key]);
    });
  }

  function initialize() {
    if (initialized) {
      return Promise.resolve();
    }

    return waitForGenesys()
      .then(function () {
        initialized = true;

        subscribe("MessagingService.ready", function () {
          patchState({ sdkReady: true });
        });

        subscribe("MessagingService.started", function (data) {
          sessionStatus = data || {};
          historyPending = sessionStatus.newSession === false;
          if (sessionWaiter) sessionWaiter(sessionStatus);
          if (data && (data.readOnly === true || data.readOnly === "true")) {
            ended = true; disconnectedSessionNeedsClear = true;
            patchState({conversationActive:false, readOnly:true});
            return;
          }
          if (starting) return;
          if (ended && !starting) { debug("State", "ignored.started", {}); return; }
          ended = false;
          disconnectedSessionNeedsClear = false;
          patchState({
            conversationActive: state.conversationActive,
            readOnly: false
          });
        });

        subscribe("MessagingService.restored", function (data) {
          historyPending = false;
          if (historyWaiter) historyWaiter();
          var restoredReadOnly = containsReadOnlyOrDisconnect(data);
          if (ended || restoredReadOnly) {
            ended = true; disconnectedSessionNeedsClear = true;
            clearRemoteTyping();
            patchState({sdkReady:true, conversationActive:false, readOnly:true, restored:false});
            debug("State", "ignored.endedHistory", {restoredReadOnly:restoredReadOnly});
            return;
          }

          disconnectedSessionNeedsClear = restoredReadOnly;

          patchState({
            sdkReady: true,
            conversationActive: state.conversationActive || normalizeMessages(data).length > 0 || (data && Array.isArray(data.messages) && data.messages.some(function(m) { return (m.events || []).some(function(e) { return e.eventType === "Presence" && e.presence && e.presence.type === "Join"; }); })),
            restored: true,
            readOnly: restoredReadOnly
          });

          var restoredMessages = normalizeMessages(data);
          if (restoredMessages.length) {
            emit("messages", restoredMessages);
          }
        });

        subscribe("MessagingService.messagesReceived", function (data) {
          if (containsReadOnlyOrDisconnect(data)) {
            ended = true;
            disconnectedSessionNeedsClear = true;

            patchState({
              conversationActive: false,
              readOnly: true
            });
          }

          if (ended) return;
          var messages = normalizeMessages(data);

          // A real agent/bot message means the remote party is no longer
          // merely typing, so clear the indicator immediately.
          if (
            messages.some(function (message) {
              return message.author === "agent" || message.author === "bot";
            })
          ) {
            clearRemoteTyping();
          }

          if (messages.length) {
            patchState({conversationActive:true});
            emit("messages", messages);
          }
        });

        subscribe("MessagingService.uploadApproved", function (data) {
          // Do not call MessagingService.uploadFile here.
          //
          // The Genesys Web Messaging transport automatically performs the
          // binary upload when it receives the PresignedUrlResponse. The HAR
          // confirms this lifecycle:
          //
          // requestUpload -> onAttachment -> PresignedUrlResponse
          //              -> transport upload -> UploadSuccessEvent
          //
          // This event is kept only as an observable status notification.
          emit("upload", {
            status: "approved",
            data: data
          });
        });

        subscribe("MessagingService.uploading", function (data) {
          emit("upload", {
            status: "uploading",
            data: data
          });
        });

        subscribe("MessagingService.fileUploaded", function (data) {
          emit("upload", {
            status: "uploaded",
            data: data
          });

          // Uploading the binary file and sending the attachment into the
          // conversation are separate steps in Messenger.
          //
          // requestUpload queues the attachment. Once fileUploaded fires,
          // sendMessage with no message payload sends the queued attachment.
          command("MessagingService.sendMessage")
            .then(function (result) {
              emit("upload", {
                status: "sent",
                data: data
              });

              return result;
            })
            .catch(function (error) {
              emit("upload", {
                status: "error",
                data: data
              });

              emitError(error);
            });
        });

        subscribe("MessagingService.fileUploadError", function (data) {
          var message =
            data && data.message
              ? data.message
              : "The file could not be uploaded.";

          emit("upload", {
            status: "error",
            data: data
          });

          emitError(new Error(message));
        });

        subscribe("MessagingService.fileDownloadError", function (data) {
          emitError(
            new Error(
              data && data.message
                ? data.message
                : "The attachment could not be downloaded."
            )
          );
        });

        subscribe("MessagingService.fileReceived", function (data) {
          var fileData = asObject(data) || {};
          var attachmentId = asString(fileData.attachmentId);
          var downloadUrl = asString(fileData.downloadUrl);

          if (
            attachmentId &&
            downloadUrl &&
            pendingDownloads[attachmentId]
          ) {
            var name = pendingDownloads[attachmentId];
            delete pendingDownloads[attachmentId];

            command("MessagingService.downloadFile", {
              downloadUrl: downloadUrl,
              name: name
            }).catch(function (error) {
              emitError(error);
            });
          }
        });

        subscribe("MessagingService.typingReceived", function (data) {
          if (!ended) startRemoteTyping(getTypingDuration(data));
        });

        // Keep this subscription for SDK versions that emit it, but do not
        // depend on it. The HAR showed Typing On + duration with no Off event.
        subscribe("MessagingService.typingTimeout", function () {
          clearRemoteTyping();
        });

        subscribe("MessagingService.conversationDisconnected", function (data) {
          var id = data && data.message && data.message.id;
          if (ended && id && id === lastDisconnectId) { debug("State", "ignored.duplicateDisconnect", {id:id}); return; }
          lastDisconnectId = id || lastDisconnectId;
          disconnectGeneration++;
          ended = true;
          clearRemoteTyping();

          // The HAR shows Genesys ending the conversation with Presence:
          // Disconnect and metadata.readOnly=true. At that point the routing
          // conversation is over, but Messenger still retains the session.
          // startConversation() will otherwise report that a conversation is
          // already active.
          disconnectedSessionNeedsClear = true;

          patchState({
            conversationActive: false,
            remoteTyping: false,
            readOnly: true
          });
        });

        subscribe("MessagingService.conversationCleared", function () {
          sessionStatus = null; historyPending = false; ended = false; lastDisconnectId = null;
          clearRemoteTyping();
          disconnectedSessionNeedsClear = false;

          patchState({
            conversationActive: false,
            restored: false,
            remoteTyping: false,
            readOnly: false
          });
        });

      })
      .catch(function (error) {
        emitError(error);
        throw error;
      });
  }

  function run(name, payload) {
    return command(name, payload).catch(function (error) {
      emitError(error);
      throw error;
    });
  }

  function waitForSignal(kind) {
    return new Promise(function(resolve, reject) {
      var timer = setTimeout(function() {
        if (kind === "session") sessionWaiter = null; else historyWaiter = null;
        reject(new Error("Timed out waiting for Genesys " + kind));
      }, SDK_TIMEOUT_MS);
      var done = function(data) {
        clearTimeout(timer);
        if (kind === "session") sessionWaiter = null; else historyWaiter = null;
        resolve(data);
      };
      if (kind === "session") sessionWaiter = done; else historyWaiter = done;
    });
  }

  function awaitHistory() {
    if (!historyPending) return Promise.resolve();
    debug("State", "explicit.awaitRestoration", {});
    return waitForSignal("history");
  }

  function prepareAttributes() {
    var attributes = (global.HeadlessMessengerConfig || {}).customAttributes;
    if (!attributes || !Object.keys(attributes).length) {
      debug("State", "explicit.customAttributesNotConfigured", {});
      return Promise.resolve();
    }
    debug("State", "explicit.customAttributesConfigured", {count:Object.keys(attributes).length});
    return setCustomAttributes(attributes);
  }

  function resetForLauncher() {
    // Preserve the ended latch and session status until reset succeeds.
    // A rejected reset must not accidentally enable post-disconnect echoes.
    var generation = disconnectGeneration;
    function attempt(retry) {
      return awaitHistory().then(function() {
        return prepareAttributes();
      }).then(function() {
        generation = disconnectGeneration;
        return command("MessagingService.resetConversation");
      }).catch(function(error) {
        if (!retry && /conversation reset is not allowed/i.test(error.message)) {
          debug("State", "explicit.resetRetry", {reason:error.message});
          return new Promise(function(resolve) { setTimeout(resolve, 250); }).then(function() { return attempt(true); });
        }
        throw error;
      });
    }
    return attempt(false).then(function(result) {
      // A reset automatically sends Join; do not send another one.
      if (disconnectGeneration !== generation) throw new Error("Conversation disconnected during reset");
      ended = false; lastDisconnectId = null;
      sessionStatus = {newSession:true, readOnly:false};
      disconnectedSessionNeedsClear = false;
      setTransportEnded(false);
      patchState({conversationActive:true, restored:false, readOnly:false});
      return result;
    });
  }

  function startConversation() {
    if (starting) return Promise.reject(new Error("Conversation start already pending"));
    starting = true;
    debug("State", "explicit.startRequested", {ended:ended});
    return awaitHistory().then(function() {
      if (state.conversationActive && !ended) return;
      if (ended || disconnectedSessionNeedsClear) return resetForLauncher();
      var configured = sessionStatus ? Promise.resolve(sessionStatus) : (function() {
        var signal = waitForSignal("session");
        var configure = command("MessagingService.configureConversation").catch(function(error) {
          if (/already an active conversation/i.test(error.message)) {
            debug("State", "explicit.awaitExistingSession", {reason:error.message});
            return;
          }
          throw error;
        });
        return Promise.all([signal, configure]).then(function(results) { return results[0]; });
      })();
      return configured.then(function(status) {
        return awaitHistory().then(function() { return status; });
      }).then(function(status) {
        if (ended || status.readOnly) return resetForLauncher();
        if (state.conversationActive) return;
        return prepareAttributes().then(function() {
          setTransportEnded(false);
          debug("State", "explicit.joinRequested", {newSession:status.newSession});
          return command("MessagingService.joinConversation");
        }).then(function(result) {
          if (!ended) patchState({conversationActive:true, readOnly:false});
          return result;
        });
      });
    }).catch(function(error) { if (ended || state.readOnly) setTransportEnded(true); emitError(error); throw error; }).finally(function(){starting=false;});
  }

  function sendMessage(text) {
    if (ended) return Promise.reject(new Error("Conversation ended"));
    var message = String(text || "").trim();

    if (!message) {
      return Promise.resolve();
    }

    return run("MessagingService.sendMessage", {
      message: message
    }).then(function (result) {
      if (!ended) patchState({ conversationActive: true });
      return result;
    });
  }

  function sendQuickReply(selection) {
    if (!selection || typeof selection !== "object") {
      return Promise.reject(new Error("Invalid quick-reply selection."));
    }

    var value = String(selection.value || "").trim();

    if (!value) {
      return Promise.reject(
        new Error("Quick-reply selection does not contain a postback value.")
      );
    }

    return sendMessage(value);
  }

  function uploadFile(file) {
    if (!(file instanceof File)) {
      return Promise.reject(new Error("A valid File is required."));
    }

    // MessagingService.requestUpload expects an array-like file payload; the
    // Messenger transport queues file[0], requests a signed upload target, then
    // uploadApproved triggers uploadFile above.
    return run("MessagingService.requestUpload", {
      file: [file]
    });
  }

  function getFile(attachment) {
    if (!attachment || !attachment.id) {
      return Promise.reject(new Error("Attachment ID is required."));
    }

    return run("MessagingService.getFile", {
      id: attachment.id
    });
  }

  function downloadFile(attachment) {
    if (!attachment) {
      return Promise.reject(new Error("Attachment data is required."));
    }

    if (attachment.downloadUrl) {
      return run("MessagingService.downloadFile", {
        downloadUrl: attachment.downloadUrl,
        name: attachment.name || "Attachment"
      });
    }

    // Ask Messenger for a signed download URL. fileReceived will continue
    // the download automatically when that URL arrives.
    pendingDownloads[attachment.id] =
      attachment.name || "Attachment";

    return getFile(attachment).catch(function (error) {
      delete pendingDownloads[attachment.id];
      throw error;
    });
  }

  function clearConversation() {
    return run("MessagingService.clearConversation").then(function (result) {
      disconnectedSessionNeedsClear = false;
      pendingDownloads = {};
      sessionStatus = null; historyPending = false; ended = false; lastDisconnectId = null;

      patchState({
        conversationActive: false,
        restored: false,
        remoteTyping: false
      });

      return result;
    });
  }

  /**
   * Use this before the first customer message if Architect needs custom
   * participant data immediately.
   */
  function setCustomAttributes(attributes) {
    return run("Database.set", {
      messaging: {
        customAttributes: attributes
      }
    });
  }

  function onState(listener) {
    listeners.state.push(listener);
    listener(Object.assign({}, state));

    return function unsubscribe() {
      listeners.state = listeners.state.filter(function (item) {
        return item !== listener;
      });
    };
  }

  function onMessages(listener) {
    listeners.messages.push(listener);

    return function unsubscribe() {
      listeners.messages = listeners.messages.filter(function (item) {
        return item !== listener;
      });
    };
  }

  function onUpload(listener) {
    listeners.upload.push(listener);

    return function unsubscribe() {
      listeners.upload = listeners.upload.filter(function (item) {
        return item !== listener;
      });
    };
  }

  function onError(listener) {
    listeners.error.push(listener);

    return function unsubscribe() {
      listeners.error = listeners.error.filter(function (item) {
        return item !== listener;
      });
    };
  }

  global.GenesysHeadlessMessenger = {
    initialize: initialize,
    startConversation: startConversation,
    sendMessage: sendMessage,
    sendQuickReply: sendQuickReply,
    uploadFile: uploadFile,
    getFile: getFile,
    downloadFile: downloadFile,
    clearConversation: clearConversation,
    setCustomAttributes: setCustomAttributes,
    onState: onState,
    onMessages: onMessages,
    onUpload: onUpload,
    onError: onError,
    normalizeMessages: normalizeMessages
  };
})(window);
