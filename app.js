(function () {
  "use strict";

  var messenger = window.GenesysHeadlessMessenger;

  function applyVisualConfiguration() {
    var config = window.HeadlessMessengerConfig || {};
    var root = document.documentElement;

    var variables = {
      "--hm-font-family": config.fontFamily,
      "--hm-font-size": config.fontSize,
      "--hm-font-color": config.fontColor,
      "--hm-ui-background": config.uiBackground,
      "--hm-customer-bubble-background": config.customerBubbleBackground,
      "--hm-customer-bubble-text": config.customerBubbleTextColor,
      "--hm-agent-bubble-background": config.agentBubbleBackground,
      "--hm-agent-bubble-text": config.agentBubbleTextColor,
      "--hm-launcher-background":
        config.floatingButtonBackground || config.launcherBackground,
      "--hm-launcher-icon-color":
        config.floatingButtonIconColor || config.launcherIconColor,
      "--hm-launcher-toast-background":
        config.floatingButtonToastBackground,
      "--hm-launcher-toast-text":
        config.floatingButtonToastTextColor
    };

    Object.keys(variables).forEach(function (name) {
      var value = variables[name];

      if (typeof value === "string" && value.trim()) {
        root.style.setProperty(name, value);
      }
    });

    var launcherIcon = document.querySelector(".chat-launcher-icon");
    var configuredIcon =
      config.floatingButtonIcon || config.launcherIcon || "chat";

    if (launcherIcon && typeof configuredIcon === "string") {
      launcherIcon.replaceChildren();

      if (configuredIcon.toLowerCase() === "chat") {
        var svg = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg"
        );

        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "28");
        svg.setAttribute("height", "28");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        svg.classList.add("chat-launcher-svg");

        var path = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "path"
        );

        path.setAttribute(
          "d",
          "M12 3C6.48 3 2 6.81 2 11.5c0 2.55 1.33 4.84 3.45 6.4L4.5 21l3.66-1.63c1.19.4 2.48.63 3.84.63 5.52 0 10-3.81 10-8.5S17.52 3 12 3Z"
        );
        path.setAttribute("fill", "currentColor");

        svg.appendChild(path);
        launcherIcon.appendChild(svg);
      } else {
        // Emoji/text remains supported. Note that multicolor emoji glyphs
        // do not respond to CSS color.
        launcherIcon.textContent = configuredIcon;
      }
    }

    var launcherToast = document.getElementById("chatLauncherToast");

    if (launcherToast) {
      launcherToast.textContent =
        typeof config.floatingButtonToastText === "string"
          ? config.floatingButtonToastText
          : "Chat with us";
    }

    var attachButton = document.getElementById("attachButton");

    if (attachButton) {
      var icon =
        typeof config.attachmentButtonIcon === "string"
          ? config.attachmentButtonIcon
          : "📎";

      var title =
        typeof config.attachmentButtonTitle === "string"
          ? config.attachmentButtonTitle
          : "Attach a file";

      attachButton.textContent = icon;
      attachButton.title = title;
      attachButton.setAttribute("aria-label", title);
    }
  }

  applyVisualConfiguration();

  var notificationAudio = null;
  var notificationAudioUnlocked = false;

  function initializeNotificationAudio() {
    var config = window.HeadlessMessengerConfig || {};
    var url = config.agentMessageToneUrl;

    if (typeof url !== "string" || !url.trim()) {
      notificationAudio = null;
      return;
    }

    notificationAudio = new Audio(url);
    notificationAudio.preload = "auto";

    var volume = Number(config.agentMessageToneVolume);

    notificationAudio.volume =
      isFinite(volume) && volume >= 0 && volume <= 1
        ? volume
        : 0.6;

    try {
      notificationAudio.load();
    } catch (error) {
      // Lazy loading on first playback is acceptable.
    }
  }

  function unlockNotificationAudio() {
    if (!notificationAudio || notificationAudioUnlocked) {
      return Promise.resolve();
    }

    var configuredVolume = notificationAudio.volume;

    // Run this directly from a real customer gesture (launcher click).
    // A near-silent playback is more reliable than a muted playback for
    // unlocking HTMLMediaElement audio on Safari/iOS and Chromium browsers.
    notificationAudio.volume = 0.001;
    notificationAudio.currentTime = 0;

    var playPromise;

    try {
      playPromise = notificationAudio.play();
    } catch (error) {
      notificationAudio.volume = configuredVolume;
      return Promise.reject(error);
    }

    if (!playPromise || typeof playPromise.then !== "function") {
      notificationAudio.pause();
      notificationAudio.currentTime = 0;
      notificationAudio.volume = configuredVolume;
      notificationAudioUnlocked = true;
      return Promise.resolve();
    }

    return playPromise
      .then(function () {
        notificationAudio.pause();
        notificationAudio.currentTime = 0;
        notificationAudio.volume = configuredVolume;
        notificationAudioUnlocked = true;
      })
      .catch(function (error) {
        notificationAudio.volume = configuredVolume;
        throw error;
      });
  }

  function playNotificationTone() {
    if (!notificationAudio) {
      return;
    }

    try {
      // Clone the already-loaded media element so rapid agent messages can
      // each play without fighting over currentTime on the same element.
      var player = notificationAudio.cloneNode(true);
      player.volume = notificationAudio.volume;
      player.currentTime = 0;

      var playPromise = player.play();

      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function () {
          // Never interrupt messaging if browser policy blocks audio.
        });
      }
    } catch (error) {
      // Notification audio must never interrupt messaging.
    }
  }

  initializeNotificationAudio();

  function ensureClearConfirmationMarkup() {
    var clearConfirm = document.getElementById("clearConfirm");
    var cancelButton = document.getElementById("cancelClearButton");
    var confirmButton = document.getElementById("confirmClearButton");

    if (clearConfirm && cancelButton && confirmButton) {
      return;
    }

    var composer = document.getElementById("composer");
    if (!composer) {
      return;
    }

    clearConfirm = document.createElement("div");
    clearConfirm.id = "clearConfirm";
    clearConfirm.className = "clear-confirm";
    clearConfirm.hidden = true;

    var messageBlock = document.createElement("div");

    var title = document.createElement("strong");
    title.textContent = "End this conversation?";

    var description = document.createElement("span");
    description.textContent =
      "This will disconnect and clear the current messaging session.";

    messageBlock.appendChild(title);
    messageBlock.appendChild(description);

    var actions = document.createElement("div");
    actions.className = "clear-confirm-actions";

    cancelButton = document.createElement("button");
    cancelButton.id = "cancelClearButton";
    cancelButton.className = "secondary-button";
    cancelButton.type = "button";
    cancelButton.textContent = "Cancel";

    confirmButton = document.createElement("button");
    confirmButton.id = "confirmClearButton";
    confirmButton.className = "danger-button";
    confirmButton.type = "button";
    confirmButton.textContent = "Clear conversation";

    actions.appendChild(cancelButton);
    actions.appendChild(confirmButton);

    clearConfirm.appendChild(messageBlock);
    clearConfirm.appendChild(actions);

    composer.parentNode.insertBefore(clearConfirm, composer);
  }

  ensureClearConfirmationMarkup();

  var elements = {
    connectionStatus: document.getElementById("connectionStatus"),
    messages: document.getElementById("messages"),
    typingIndicator: document.getElementById("typingIndicator"),
    errorBanner: document.getElementById("errorBanner"),
    composer: document.getElementById("composer"),
    fileInput: document.getElementById("fileInput"),
    attachButton: document.getElementById("attachButton"),
    messageInput: document.getElementById("messageInput"),
    sendButton: document.getElementById("sendButton"),
    clearButton: document.getElementById("clearButton"),
    clearConfirm: document.getElementById("clearConfirm"),
    cancelClearButton: document.getElementById("cancelClearButton"),
    confirmClearButton: document.getElementById("confirmClearButton"),
    chatShell: document.getElementById("chatShell"),
    chatLauncher: document.getElementById("chatLauncher"),
    chatLauncherToast: document.getElementById("chatLauncherToast"),
    closeChatButton: document.getElementById("closeChatButton")
  };

  [
    "connectionStatus",
    "messages",
    "typingIndicator",
    "errorBanner",
    "composer",
    "fileInput",
    "attachButton",
    "messageInput",
    "sendButton",
    "clearButton",
    "clearConfirm",
    "cancelClearButton",
    "confirmClearButton",
    "chatShell",
    "chatLauncher",
    "chatLauncherToast",
    "closeChatButton"
  ].forEach(function (name) {
    if (!elements[name]) {
      throw new Error(
        "Required UI element is missing: " + name +
        ". Refresh the page without cache and verify index.html/app.js are from the same build."
      );
    }
  });

  var messages = [];
  var sending = false;

  // Genesys echoes the quick-reply payload back as an inbound customer text
  // message (for example "0"). We render the friendly label optimistically,
  // then suppress that payload echo so the customer only sees the label.
  var pendingQuickReplyEchoes = [];
  var pendingCustomerEchoes = [];
  var latestMessagingState = {
    sdkReady: false,
    conversationActive: false,
    restored: false,
    remoteTyping: false,
    readOnly: false
  };
  var conversationStartedFromLauncher = false;
  var launcherStartPending = false;

  function showError(message) {
    elements.errorBanner.textContent = message;
    elements.errorBanner.hidden = false;
  }

  function clearError() {
    elements.errorBanner.hidden = true;
    elements.errorBanner.textContent = "";
  }

  function appendText(parent, text) {
    parent.appendChild(document.createTextNode(text));
  }

  function isSafeUrl(url) {
    try {
      var parsed = new URL(url, window.location.href);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch (error) {
      return false;
    }
  }

  function findClosing(text, token, start) {
    var index = start;

    while (index < text.length) {
      index = text.indexOf(token, index);

      if (index === -1) {
        return -1;
      }

      var backslashes = 0;
      var cursor = index - 1;

      while (cursor >= 0 && text[cursor] === "\\") {
        backslashes += 1;
        cursor -= 1;
      }

      if (backslashes % 2 === 0) {
        return index;
      }

      index += token.length;
    }

    return -1;
  }

  function renderInlineMarkdown(parent, text, allowHighlight) {
    var i = 0;
    var buffer = "";

    function flush() {
      if (buffer) {
        appendText(parent, buffer);
        buffer = "";
      }
    }

    while (i < text.length) {
      if (text[i] === "\\" && i + 1 < text.length) {
        buffer += text[i + 1];
        i += 2;
        continue;
      }

      if (text[i] === "[") {
        var labelEnd = findClosing(text, "]", i + 1);

        if (labelEnd !== -1 && text[labelEnd + 1] === "(") {
          var urlEnd = findClosing(text, ")", labelEnd + 2);

          if (urlEnd !== -1) {
            var label = text.slice(i + 1, labelEnd);
            var url = text.slice(labelEnd + 2, urlEnd);

            if (isSafeUrl(url)) {
              flush();

              var link = document.createElement("a");
              link.href = url;
              link.target = "_blank";
              link.rel = "noopener noreferrer";

              renderInlineMarkdown(link, label, allowHighlight);
              parent.appendChild(link);

              i = urlEnd + 1;
              continue;
            }
          }
        }
      }

      if (allowHighlight && text.slice(i, i + 2) === "==") {
        var highlightEnd = findClosing(text, "==", i + 2);

        if (highlightEnd !== -1) {
          flush();

          var mark = document.createElement("mark");
          renderInlineMarkdown(
            mark,
            text.slice(i + 2, highlightEnd),
            allowHighlight
          );
          parent.appendChild(mark);

          i = highlightEnd + 2;
          continue;
        }
      }

      var tokenMap = {
        "*": "strong",
        "_": "em",
        "~": "s",
        "`": "code"
      };

      var token = text[i];
      var tagName = tokenMap[token];

      if (tagName) {
        var end = findClosing(text, token, i + 1);

        if (end !== -1 && end > i + 1) {
          flush();

          var element = document.createElement(tagName);
          var inner = text.slice(i + 1, end);

          if (tagName === "code") {
            appendText(element, inner);
          } else {
            renderInlineMarkdown(element, inner, allowHighlight);
          }

          parent.appendChild(element);
          i = end + 1;
          continue;
        }
      }

      buffer += text[i];
      i += 1;
    }

    flush();
  }

  function renderGenesysMarkdown(parent, text, allowHighlight) {
    var source = String(text || "");
    var lines = source.split(/\r?\n/);
    var inCodeBlock = false;
    var codeLines = [];
    var paragraphLines = [];

    function flushParagraph() {
      if (!paragraphLines.length) {
        return;
      }

      var paragraph = document.createElement("div");
      paragraph.className = "rich-text-line";

      paragraphLines.forEach(function (line, index) {
        if (index > 0) {
          paragraph.appendChild(document.createElement("br"));
        }

        renderInlineMarkdown(paragraph, line, allowHighlight);
      });

      parent.appendChild(paragraph);
      paragraphLines = [];
    }

    function flushCodeBlock() {
      var pre = document.createElement("pre");
      var code = document.createElement("code");

      appendText(code, codeLines.join("\n"));
      pre.appendChild(code);
      parent.appendChild(pre);

      codeLines = [];
    }

    lines.forEach(function (line) {
      if (line.trim().startsWith("```")) {
        if (inCodeBlock) {
          flushCodeBlock();
          inCodeBlock = false;
        } else {
          flushParagraph();
          inCodeBlock = true;
        }

        return;
      }

      if (inCodeBlock) {
        codeLines.push(line);
      } else {
        paragraphLines.push(line);
      }
    });

    if (inCodeBlock) {
      paragraphLines.push("```" + (codeLines.length ? "\n" + codeLines.join("\n") : ""));
    }

    flushParagraph();
  }

  function formatFileSize(bytes) {
    var size = Number(bytes) || 0;

    if (!size) return "";
    if (size < 1024) return size + " B";
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
    return (size / (1024 * 1024)).toFixed(1) + " MB";
  }

  function createMessageElement(message) {
    var row = document.createElement("div");
    var mine = message.author === "customer";

    row.className = "message-row" + (mine ? " message-row--mine" : "");

    var bubble = document.createElement("div");
    bubble.className =
      "message-bubble" + (mine ? " message-bubble--mine" : "");

    if (!mine) {
      var author = document.createElement("div");
      author.className = "message-author";
      author.textContent =
        message.displayName ||
        (message.author === "bot"
          ? "Bot"
          : message.author === "agent"
          ? "Agent"
          : "System");

      bubble.appendChild(author);
    }

    var text = document.createElement("div");
    text.className = "message-text";

    renderGenesysMarkdown(
      text,
      message.text,
      message.author === "agent" || message.author === "bot"
    );

    bubble.appendChild(text);

    if (Array.isArray(message.attachments) && message.attachments.length) {
      var attachmentList = document.createElement("div");
      attachmentList.className = "message-attachments";

      message.attachments.forEach(function (attachment) {
        var attachmentButton = document.createElement("button");
        attachmentButton.type = "button";
        attachmentButton.className = "message-attachment";
        attachmentButton.title = "Download " + attachment.name;

        var icon = document.createElement("span");
        icon.className = "message-attachment-icon";
        icon.textContent = "📎";

        var details = document.createElement("span");
        details.className = "message-attachment-details";

        var name = document.createElement("strong");
        name.textContent = attachment.name;

        var meta = document.createElement("span");
        meta.textContent = formatFileSize(attachment.size);

        details.appendChild(name);

        if (attachment.size) {
          details.appendChild(meta);
        }

        attachmentButton.appendChild(icon);
        attachmentButton.appendChild(details);

        attachmentButton.addEventListener("click", function () {
          clearError();

          messenger.downloadFile(attachment).catch(function () {
            // Adapter displays the error. If the first request only refreshed
            // the signed URL, the updated message can be clicked again.
          });
        });

        attachmentList.appendChild(attachmentButton);
      });

      bubble.appendChild(attachmentList);
    }

    var time = document.createElement("time");
    time.textContent = message.timestamp.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit"
    });

    bubble.appendChild(time);

    if (
      !mine &&
      Array.isArray(message.quickReplies) &&
      message.quickReplies.length
    ) {
      var choices = document.createElement("div");
      choices.className = "quick-replies";
      choices.setAttribute("role", "group");
      choices.setAttribute("aria-label", "Reply options");

      message.quickReplies.forEach(function (reply) {
        var button = document.createElement("button");

        button.type = "button";
        button.className = "quick-reply-button";
        button.textContent = reply.label;
        button.dataset.quickReplyValue = reply.value;

        button.addEventListener("click", function () {
          selectQuickReply(reply);
        });

        choices.appendChild(button);
      });

      bubble.appendChild(choices);
    }

    row.appendChild(bubble);

    return row;
  }

  function renderMessages() {
    Array.from(elements.messages.querySelectorAll(".message-row")).forEach(
      function (element) {
        element.remove();
      }
    );


    messages.forEach(function (message) {
      var node = createMessageElement(message);
      elements.messages.insertBefore(node, elements.typingIndicator);
    });

    elements.messages.scrollTop = elements.messages.scrollHeight;
  }

  function suppressOptimisticCustomerEchoes(incoming) {
    var now = Date.now();

    pendingCustomerEchoes = pendingCustomerEchoes.filter(function (item) {
      return item.expiresAt > now;
    });

    return incoming.filter(function (message) {
      if (message.author !== "customer") {
        return true;
      }

      var matchIndex = pendingCustomerEchoes.findIndex(function (pending) {
        return (
          pending.text === message.text &&
          Math.abs(message.timestamp.getTime() - pending.timestamp) < 20000
        );
      });

      if (matchIndex === -1) {
        return true;
      }

      pendingCustomerEchoes.splice(matchIndex, 1);
      return false;
    });
  }

  function suppressQuickReplyPayloadEchoes(incoming) {
    var now = Date.now();

    pendingQuickReplyEchoes = pendingQuickReplyEchoes.filter(function (item) {
      return item.expiresAt > now;
    });

    return incoming.filter(function (message) {
      if (message.author !== "customer") {
        return true;
      }

      var matchIndex = pendingQuickReplyEchoes.findIndex(function (pending) {
        return pending.value === message.text;
      });

      if (matchIndex === -1) {
        return true;
      }

      // Consume this expected Genesys echo and do not render the raw payload.
      pendingQuickReplyEchoes.splice(matchIndex, 1);
      return false;
    });
  }

  function mergeMessages(incoming) {
    var map = new Map();

    messages.concat(incoming).forEach(function (message) {
      map.set(message.id, message);
    });

    messages = Array.from(map.values()).sort(function (a, b) {
      return a.timestamp.getTime() - b.timestamp.getTime();
    });

    renderMessages();
  }

  function removeMessage(id) {
    messages = messages.filter(function (message) {
      return message.id !== id;
    });

    renderMessages();
  }

  function consumeQuickReplies() {
    messages = messages.map(function (message) {
      if (!Array.isArray(message.quickReplies) || !message.quickReplies.length) {
        return message;
      }

      return Object.assign({}, message, {
        quickReplies: []
      });
    });

    renderMessages();
  }

  function selectQuickReply(reply) {
    if (sending) {
      return;
    }

    clearError();
    setSending(true);
    consumeQuickReplies();

    var optimistic = {
      id:
        "local-quick-reply-" +
        Date.now() +
        "-" +
        Math.random().toString(16).slice(2),
      text: reply.label,
      author: "customer",
      displayName: "You",
      timestamp: new Date(),
      quickReplies: [],
      raw: {
        selectedQuickReply: reply
      }
    };

    mergeMessages([optimistic]);

    pendingQuickReplyEchoes.push({
      value: String(reply.value),
      expiresAt: Date.now() + 15000
    });

    messenger
      .sendQuickReply(reply)
      .catch(function () {
        removeMessage(optimistic.id);

        pendingQuickReplyEchoes = pendingQuickReplyEchoes.filter(function (item) {
          return item.value !== String(reply.value);
        });

        showError("The selection could not be sent. Please try again.");
      })
      .finally(function () {
        setSending(false);
        elements.messageInput.focus();
      });
  }

  function setSending(value) {
    sending = value;
    updateComposerState();
  }

  function updateComposerState() {
    var sdkReady =
      elements.connectionStatus.dataset.sdkReady === "true";

    elements.messageInput.disabled = !sdkReady || sending || launcherStartPending || !latestMessagingState.conversationActive;
    elements.attachButton.disabled =
      !sdkReady ||
      sending || launcherStartPending || !latestMessagingState.conversationActive ||
      latestMessagingState.readOnly;
    elements.sendButton.disabled =
      !sdkReady ||
      sending || launcherStartPending || !latestMessagingState.conversationActive ||
      !elements.messageInput.value.trim();

    elements.clearButton.disabled = !sdkReady;
  }

  function openChat() {
    hideLauncherToast();

    unlockNotificationAudio().catch(function () {
      // The tone is optional; chat must still open if audio cannot be unlocked.
    });
    elements.chatShell.classList.remove("chat-shell--hidden");
    elements.chatLauncher.hidden = true;
    elements.chatLauncher.setAttribute("aria-expanded", "true");

    if (!latestMessagingState.conversationActive && !launcherStartPending) {
      conversationStartedFromLauncher = true;
      launcherStartPending = true;
      clearError();
      updateComposerState();

      messenger
        .startConversation()
        .catch(function () {
          conversationStartedFromLauncher = false;
        }).finally(function () {
          launcherStartPending = false;
          updateComposerState();
          if (latestMessagingState.conversationActive && !elements.chatShell.classList.contains("chat-shell--hidden")) elements.messageInput.focus();
        });
    } else {
      // The deployment may have autoStart enabled. If Genesys already has a
      // usable active session, simply reveal the UI instead of starting again.
      conversationStartedFromLauncher = true;
    }

    setTimeout(function () {
      elements.messageInput.focus();
    }, 0);
  }

  function closeChat() {
    elements.chatShell.classList.add("chat-shell--hidden");
    elements.chatLauncher.hidden = !latestMessagingState.sdkReady;
    elements.chatLauncher.setAttribute("aria-expanded", "false");

    if (latestMessagingState.sdkReady) {
      elements.chatLauncher.focus();
    }
  }

  function resetLauncherForEndedConversation() {
    conversationStartedFromLauncher = false;
    pendingQuickReplyEchoes = [];
    closeChat();
  }

  elements.chatLauncher.addEventListener("click", function () {
    openChat();
  });

  elements.closeChatButton.addEventListener("click", function () {
    closeChat();
  });

  var previousConversationActive = false;

  function showLauncherToast() {
    if (
      latestMessagingState.sdkReady &&
      !elements.chatLauncher.hidden &&
      elements.chatLauncherToast.textContent.trim()
    ) {
      elements.chatLauncherToast.hidden = false;
    }
  }

  function hideLauncherToast() {
    elements.chatLauncherToast.hidden = true;
  }

  elements.chatLauncher.addEventListener("mouseenter", showLauncherToast);
  elements.chatLauncher.addEventListener("mouseleave", hideLauncherToast);
  elements.chatLauncher.addEventListener("focus", showLauncherToast);
  elements.chatLauncher.addEventListener("blur", hideLauncherToast);

  messenger.onState(function (state) {
    latestMessagingState = Object.assign({}, state);

    if (
      state.sdkReady &&
      elements.chatShell.classList.contains("chat-shell--hidden")
    ) {
      elements.chatLauncher.hidden = false;
    }

    if (!state.sdkReady) {
      elements.chatLauncher.hidden = true;
    }

    if (previousConversationActive && !state.conversationActive) {
      resetLauncherForEndedConversation();
    }

    previousConversationActive = state.conversationActive;
    elements.connectionStatus.dataset.sdkReady = String(state.sdkReady);

    if (!state.sdkReady) {
      elements.connectionStatus.textContent = "Connecting…";
    } else if (state.readOnly) {
      elements.connectionStatus.textContent = "Previous conversation ended";
    } else if (state.conversationActive) {
      elements.connectionStatus.textContent = state.restored
        ? "Connected · restored"
        : "Connected";
    } else {
      elements.connectionStatus.textContent = "Ready";
    }

    elements.typingIndicator.hidden = !state.remoteTyping;

    updateComposerState();
  });

  messenger.onMessages(function (incoming) {
    var filtered = suppressQuickReplyPayloadEchoes(incoming);
    filtered = suppressOptimisticCustomerEchoes(filtered);

    var hasNewAgentMessage = filtered.some(function (message) {
      return message.author === "agent";
    });

    mergeMessages(filtered);

    if (
      hasNewAgentMessage &&
      (window.HeadlessMessengerConfig || {}).playToneOnAgentMessage !== false
    ) {
      playNotificationTone();
    }
  });

  messenger.onError(function (error) {
    showError(error.message);
  });

  messenger.onUpload(function (event) {
    if (!event) return;

    if (event.status === "uploading") {
      elements.attachButton.disabled = true;
      elements.attachButton.classList.add("attach-button--busy");
      elements.attachButton.setAttribute("aria-busy", "true");
    } else {
      elements.attachButton.classList.remove("attach-button--busy");
      elements.attachButton.removeAttribute("aria-busy");
      updateComposerState();
    }
  });

  elements.attachButton.addEventListener("click", function () {
    if (!elements.attachButton.disabled) {
      elements.fileInput.click();
    }
  });

  elements.fileInput.addEventListener("change", function () {
    var file = elements.fileInput.files && elements.fileInput.files[0];

    if (!file) {
      return;
    }

    clearError();
    elements.attachButton.disabled = true;
    elements.attachButton.classList.add("attach-button--busy");
    elements.attachButton.setAttribute("aria-busy", "true");

    messenger
      .uploadFile(file)
      .catch(function () {
        elements.attachButton.classList.remove("attach-button--busy");
        elements.attachButton.removeAttribute("aria-busy");
        updateComposerState();
      })
      .finally(function () {
        // Allow selecting the same file again later.
        elements.fileInput.value = "";
      });
  });

  elements.composer.addEventListener("submit", function (event) {
    event.preventDefault();

    var text = elements.messageInput.value.trim();

    if (!text || sending) {
      return;
    }

    clearError();
    setSending(true);

    var optimistic = {
      id:
        "local-" +
        Date.now() +
        "-" +
        Math.random().toString(16).slice(2),
      text: text,
      author: "customer",
      displayName: "You",
      timestamp: new Date(),
      raw: null
    };

    elements.messageInput.value = "";
    mergeMessages([optimistic]);

    pendingCustomerEchoes.push({
      text: text,
      timestamp: optimistic.timestamp.getTime(),
      expiresAt: Date.now() + 20000
    });

    messenger
      .sendMessage(text)
      .then(function () {
        if (
          (window.HeadlessMessengerConfig || {}).playToneOnCustomerSend !== false
        ) {
          playNotificationTone();
        }
      })
      .catch(function () {
        removeMessage(optimistic.id);

        pendingCustomerEchoes = pendingCustomerEchoes.filter(function (item) {
          return !(
            item.text === text &&
            item.timestamp === optimistic.timestamp.getTime()
          );
        });

        elements.messageInput.value = text;
      })
      .finally(function () {
        setSending(false);
        elements.messageInput.focus();
      });
  });

  elements.messageInput.addEventListener("input", function () {
    updateComposerState();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !elements.clearConfirm.hidden) {
      hideClearConfirmation();
      elements.messageInput.focus();
    }
  });

  elements.messageInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();

      if (!elements.sendButton.disabled) {
        elements.composer.requestSubmit();
      }
    }
  });

  function showClearConfirmation() {
    clearError();
    elements.clearConfirm.hidden = false;
    elements.clearButton.disabled = true;
    elements.messageInput.disabled = true;
    elements.sendButton.disabled = true;
    elements.confirmClearButton.focus();
  }

  function hideClearConfirmation() {
    elements.clearConfirm.hidden = true;
    updateComposerState();
  }

  elements.clearButton.addEventListener("click", function () {
    showClearConfirmation();
  });

  elements.cancelClearButton.addEventListener("click", function () {
    hideClearConfirmation();
    elements.messageInput.focus();
  });

  elements.confirmClearButton.addEventListener("click", function () {
    clearError();

    elements.confirmClearButton.disabled = true;
    elements.cancelClearButton.disabled = true;

    messenger
      .clearConversation()
      .then(function () {
        messages = [];
        pendingQuickReplyEchoes = [];
        pendingCustomerEchoes = [];
        conversationStartedFromLauncher = false;
        renderMessages();
        hideClearConfirmation();
        closeChat();
      })
      .catch(function () {
        // Error is displayed by the adapter.
      })
      .finally(function () {
        elements.confirmClearButton.disabled = false;
        elements.cancelClearButton.disabled = false;
      });
  });

  // Example:
  // Set participant/custom data BEFORE the first customer message if your
  // Architect inbound message flow needs it.
  //
  // messenger.setCustomAttributes({
  //   customerId: "12345",
  //   source: "custom-web-ui"
  // });

  messenger.initialize().catch(function () {
    // Error is already surfaced through onError.
  });

  updateComposerState();
})();
