
## Easy visual configuration

All common visual settings are now centralized in:

```text
config.js
```

You should not need to edit `styles.css` for the normal branding changes.

Example:

```javascript
window.HeadlessMessengerConfig = {
  fontFamily: "Arial, sans-serif",
  fontSize: "15px",
  fontColor: "#222222",

  uiBackground: "#ffffff",

  customerBubbleBackground: "#005eb8",
  customerBubbleTextColor: "#ffffff",

  agentBubbleBackground: "#eef3f8",
  agentBubbleTextColor: "#222222",

  floatingButtonBackground: "#005eb8",
  floatingButtonIcon: "💬",
  floatingButtonIconColor: "#ffffff"
};
```

### Configurable items

| Setting | Purpose |
|---|---|
| `fontFamily` | Font used by the Messenger UI |
| `fontSize` | Base font size |
| `fontColor` | Default UI text color |
| `uiBackground` | Main chat panel background |
| `customerBubbleBackground` | Customer message bubble background |
| `customerBubbleTextColor` | Customer bubble text color |
| `agentBubbleBackground` | Agent/bot bubble background |
| `agentBubbleTextColor` | Agent/bot bubble text color |
| `floatingButtonBackground` | Floating button background |
| `floatingButtonIcon` | Floating button icon/text |
| `floatingButtonIconColor` | Floating button icon color |

`floatingButtonIcon` can be an emoji or short text, for example:

```javascript
floatingButtonIcon: "💬"
```

or:

```javascript
floatingButtonIcon: "?"
```

or:

```javascript
floatingButtonIcon: "Chat"
```


# Genesys Cloud Headless Messenger — Plain JavaScript

A framework-free reference implementation for building a custom Genesys Cloud
Web Messaging UI.

There is no React, TypeScript, Node runtime, bundler, or npm dependency.

## Files

```text
genesys-headless-messenger-js/
├── index.html
├── styles.css
├── genesysMessenger.js
├── app.js
└── README.md
```

## Architecture

```text
HTML / CSS / JavaScript UI
        |
        v
genesysMessenger.js
        |
        v
Genesys Messenger JavaScript SDK
        |
        v
Genesys Cloud Web Messaging
        |
        +--> Architect inbound message flow
        +--> Bot
        +--> Queue / Agent
```

## 1. Configure Genesys Cloud

Use a Messenger Configuration and Messenger Deployment for Web Messaging.

For a headless implementation, configure Messenger so the standard Genesys
Messenger UI/launcher is not shown. The page supplies the UI itself while the
Genesys Messenger SDK remains loaded in the browser.

Copy the deployment snippet from your Messenger Deployment and paste it into
the `<head>` of `index.html`.

## 2. Serve the files

Because browsers and SDKs behave more reliably when files are served over HTTP,
use any web server rather than opening `index.html` directly as `file://`.

Python:

```bash
python -m http.server 8080
```

Then browse to:

```text
http://localhost:8080
```

IIS, Apache, nginx, Node, S3/CloudFront, Azure Static Web Apps, and similar
static hosting also work.

## Genesys commands used

The adapter currently wraps:

```javascript
MessagingService.startConversation
MessagingService.sendMessage
MessagingService.clearConversation
Database.set
```

## Genesys events used

The adapter subscribes to:

```javascript
MessagingService.ready
MessagingService.started
MessagingService.restored
MessagingService.messagesReceived
MessagingService.typingReceived
MessagingService.typingTimeout
MessagingService.conversationDisconnected
MessagingService.conversationCleared
```

## Sending a message

The UI calls:

```javascript
GenesysHeadlessMessenger.sendMessage("Hello");
```

The adapter translates that to:

```javascript
Genesys(
  "command",
  "MessagingService.sendMessage",
  {
    message: "Hello"
  },
  successCallback,
  errorCallback
);
```

## Receiving messages

The UI registers:

```javascript
GenesysHeadlessMessenger.onMessages(function (messages) {
  console.log(messages);
});
```

The adapter handles the raw SDK subscription:

```javascript
Genesys(
  "subscribe",
  "MessagingService.messagesReceived",
  function (event) {
    // Normalize event.data and send it to the UI.
  }
);
```


## Quick replies / button selections

This version renders Genesys quick replies as clickable buttons below the
message.

In Architect, a quick reply can have a customer-facing **label** and a
**value/postback** sent to the bot.

Example:

```text
Label: Check order status
Value: ORDER_STATUS
```

The browser displays `Check order status`. When clicked, the adapter sends
`ORDER_STATUS` through `MessagingService.sendMessage`.

The buttons are removed after a selection, matching normal quick-reply behavior.

The normalizer accepts several shapes, including:

```javascript
{
  quickReplies: [
    { label: "Sales", value: "SALES" },
    { label: "Support", value: "SUPPORT" }
  ]
}
```

and:

```javascript
{
  content: {
    quickReplies: {
      buttons: [
        { label: "Sales", value: "SALES" },
        { label: "Support", value: "SUPPORT" }
      ]
    }
  }
}
```

If your deployment returns another raw structure, log
`MessagingService.messagesReceived` and extend `extractQuickReplies()` in
`genesysMessenger.js`.

## Custom participant data

If your Architect inbound message flow needs custom data, set it before the
first customer message:

```javascript
GenesysHeadlessMessenger.setCustomAttributes({
  customerId: "12345",
  authenticated: false,
  source: "custom-web-ui"
});
```

The adapter calls `Database.set` and keeps Genesys-specific storage logic out of
the application UI.

## Message normalization

`genesysMessenger.js` contains a `normalizeMessages()` function.

That boundary is intentional. Web Messaging can carry more than plain text,
including structured content and events. Add support there for things such as:

- quick replies
- cards
- carousels
- attachments
- bot content
- agent metadata
- delivery/read state

The DOM code in `app.js` should not have to understand the raw Genesys event
format.

## Production additions

For a production client, consider adding:

- authenticated Web Messaging / AuthProvider
- reconnect/offline handling
- file upload
- rich message rendering
- quick replies
- accessibility review
- telemetry and logging
- retry policies
- CSP configuration
- localization
- proactive messaging

## Debugging

Verify in the browser console:

```javascript
typeof window.Genesys
```

It should return:

```text
function
```

You can also temporarily log raw events inside `genesysMessenger.js`:

```javascript
subscribe("MessagingService.messagesReceived", function (data) {
  console.log("RAW GENESYS MESSAGE EVENT", data);
});
```

If no connection is established, verify:

1. The correct Messenger deployment snippet is installed.
2. The deployment is associated with the expected configuration.
3. The deployment's allowed domains include your development/production host.
4. Browser CSP rules are not blocking Genesys resources.
5. Your Web Messaging deployment points to the expected Architect inbound
   message flow.

## Design goal

The most important file is `genesysMessenger.js`.

It is intentionally usable independently of this demo UI. You can move it into
an existing web application and replace `app.js`/`index.html` with your own UI.


## HAR-verified quick-reply structure

The parser in this build has been updated to match an actual Genesys Cloud
Web Messaging browser trace.

Genesys delivered the bot prompt as:

```javascript
{
  type: "Structured",
  text: "We're here to help you...",
  content: [
    {
      contentType: "QuickReply",
      quickReply: {
        text: "Claims",
        payload: "0",
        action: "Message"
      }
    }
  ],
  direction: "Outbound",
  originatingEntity: "Bot"
}
```

The custom UI therefore uses:

- `quickReply.text` as the button label
- `quickReply.payload` as the value sent back to Genesys

The trace also showed that after selecting a quick reply, Genesys echoes the
payload back as a normal inbound text message. For example, choosing **Claims**
sends and echoes `"0"`. `app.js` now suppresses that expected payload echo so
only **Claims** is displayed in the customer transcript.


## Clear conversation confirmation

The **Clear** button now uses an in-page confirmation step.

Selecting **Clear** first shows:

```text
End this conversation?
This will disconnect and clear the current messaging session.

[ Cancel ] [ Clear conversation ]
```

Only **Clear conversation** calls `MessagingService.clearConversation`.

Pressing **Cancel** or the **Escape** key leaves the current conversation intact.


## Mixed-version / browser-cache protection

`app.js` now creates the clear-confirmation markup dynamically if it is not
already present in `index.html`.

This prevents a JavaScript crash if a browser, CDN, proxy, or web server serves
a newer `app.js` together with an older cached HTML page.

After deploying a new build, a hard refresh is still recommended so all files
come from the same version.


## Genesys Messenger rich-text markdown

This build renders the markdown subset documented by Genesys Messenger:

- `*bold*`
- `_italics_`
- `~strikethrough~`
- `[link text](https://example.com)`
- `==highlight==`
- `` `monospace` ``
- fenced code blocks using triple backticks
- backslash escaping such as `\*not bold*`

The renderer uses DOM nodes rather than assigning message content to
`innerHTML`, so message text cannot inject arbitrary HTML.

Links are restricted to HTTP/HTTPS and open in a new tab with
`noopener noreferrer`.

Genesys documents highlight syntax as outbound-only, so the sample renders
`==highlight==` only for bot/agent messages.


## Typing indicator behavior

A browser trace showed Genesys sending typing as an event like:

```javascript
{
  type: "Event",
  events: [
    {
      eventType: "Typing",
      typing: {
        type: "On",
        duration: 6000
      }
    }
  ]
}
```

No matching Typing Off event was present in that trace.

The adapter now:

1. reads the Genesys `typing.duration` value
2. starts a local timeout for that duration
3. clears the typing indicator immediately when an agent/bot message arrives
4. still listens for `MessagingService.typingTimeout` for SDK versions that
   emit it
5. cancels the timer if the conversation is disconnected or cleared

This prevents **Agent is typing…** from remaining visible indefinitely.


## Floating launcher

The chat UI now starts hidden.

A floating button appears in the lower-right corner of the page. Selecting it:

1. reveals the custom chat UI
2. hides the launcher button
3. automatically calls `MessagingService.startConversation` the first time the
   chat is opened

The close button in the chat header hides the UI without clearing or
disconnecting the active conversation. Selecting the launcher again reopens the
same conversation.

The existing **Clear** action still uses its confirmation step and is the only
action that clears the conversation.


The redundant **Start conversation** button has been removed from the empty-state UI. Opening the floating launcher is now the only normal UI action that starts the conversation.


## Conversation-end launcher behavior

When Genesys reports that an active conversation is no longer active, the UI now:

1. hides the chat panel
2. leaves the floating launcher visible
3. resets the launcher start-state

Selecting the floating launcher again calls
`MessagingService.startConversation` again.

That allows Genesys Messenger to restore an existing restorable session when
available, or start a new conversation when the prior one has fully ended.

The close (`×`) button still only hides the UI and does not end the active
conversation.


## Read-only ended-session fix

A browser trace showed that when the bot ends a conversation, Genesys sends:

```javascript
{
  type: "Event",
  direction: "Outbound",
  events: [
    {
      eventType: "Presence",
      presence: {
        type: "Disconnect"
      }
    }
  ],
  metadata: {
    readOnly: "true"
  }
}
```

At this point the Genesys routing conversation is ended, but Messenger can
still retain a read-only browser session. Calling
`MessagingService.startConversation` immediately against that retained session
can return an "already active conversation" error.

This build now marks a disconnected session as requiring cleanup. On the next
launcher click it performs:

```text
MessagingService.clearConversation
        |
        v
MessagingService.startConversation
```

This removes the ended read-only Messenger session and then starts a new Web
Messaging conversation.

A normal UI close (`×`) does not set this flag and therefore does not clear or
restart an active conversation.


## Launcher UI visibility fix

The launcher now always opens the chat panel immediately.

Previously, if `MessagingService.startConversation()` rejected, the catch
handler hid the panel again. That made the launcher appear to do nothing.

This build keeps the UI visible even when Genesys returns a start/restore
error. Session cleanup and retry remain separate from UI visibility.


## Correct read-only session restart

The Messenger SDK bundled in the browser trace shows that
`MessagingService.startConversation` rejects whenever its internal active-session
flag is still set:

```text
There is already an active conversation.
```

For a session that ended through **Conversation Disconnect** with
`readOnly: true`, the SDK exposes a separate command:

```javascript
MessagingService.resetConversation
```

The SDK's own implementation uses this command to clear/reset the retained
read-only session and internally starts the next conversation with
`startNew: true`.

The launcher now uses:

```text
Normal first launch
    -> MessagingService.startConversation

After read-only conversation disconnect
    -> MessagingService.resetConversation
```

It no longer performs `clearConversation` followed by `startConversation` for
this state.


## Session-state fix for autoStart + read-only restores

The HAR for this build showed the deployment configuration includes:

```json
"autoStart": {
  "enabled": true
}
```

and the WebSocket reconnect returned:

```json
{
  "connected": true,
  "newSession": false,
  "readOnly": true,
  "autoStarted": true
}
```

That means Messenger can create or restore a session before the floating
launcher is clicked.

This build now distinguishes three cases:

```text
No active session
    -> startConversation()

Usable session already auto-started
    -> show the UI only; do not start again

Restored/disconnected read-only session
    -> resetConversation()
```

The adapter also scans restored/message event data for either:

```text
readOnly: true
```

or a Presence/Disconnect event, so a read-only restored session is recognized
even when the current page did not witness the original disconnect event.

### Recommended Genesys configuration

If the floating launcher is intended to be the action that truly starts the
conversation, set Messenger **Auto Start** to off in the Genesys Messenger
configuration. The code now tolerates Auto Start being enabled, but disabling
it gives the cleanest launcher-driven lifecycle.


## Launcher waits for MessagingService.ready

The floating launcher is now hidden in the initial HTML.

It is only displayed after the adapter receives the actual:

```javascript
MessagingService.ready
```

event from the Genesys Messenger SDK.

The previous shortcut that marked the SDK ready merely because `window.Genesys`
was present has been removed.

This prevents the customer from opening the UI before Messenger is actually
ready to accept messaging commands.


## Floating button configuration

The floating launcher settings are grouped together near the bottom of
`config.js`:

```javascript
// ------------------------------------------------------------
// FLOATING CHAT BUTTON
// ------------------------------------------------------------
floatingButtonBackground: "#111827",
floatingButtonIcon: "💬",
floatingButtonIconColor: "#ffffff"
```

Examples:

```javascript
floatingButtonIcon: "?"
```

```javascript
floatingButtonIcon: "Chat"
```

```javascript
floatingButtonBackground: "#005EB8",
floatingButtonIconColor: "#FFFFFF"
```

The older `launcherBackground`, `launcherIcon`, and `launcherIconColor`
property names are still accepted for backward compatibility, but the new
`floatingButton...` names are preferred.


## Floating button color fix

The launcher background now uses the configured CSS variable directly:

```javascript
floatingButtonBackground: "#CAFAFF"
```

For an icon whose color can be controlled, use the built-in monochrome icon:

```javascript
floatingButtonIcon: "chat",
floatingButtonIconColor: "#111827"
```

This renders an SVG using `currentColor`, so `floatingButtonIconColor` works.

You can still use:

```javascript
floatingButtonIcon: "💬"
```

but operating systems and browsers render emoji as multicolor image glyphs, so
CSS cannot reliably recolor the emoji with `floatingButtonIconColor`.


## Floating button hover toast

The floating launcher now shows a small toast when the customer hovers over it
or focuses it with the keyboard.

Configure the text and colors in `config.js`:

```javascript
floatingButtonToastText: "Chat with us",
floatingButtonToastBackground: "#111827",
floatingButtonToastTextColor: "#ffffff"
```

Set the text to an empty string to effectively disable the toast:

```javascript
floatingButtonToastText: ""
```


## Live agent message normalization

The supplied HAR did not contain a WebSocket frame with
`originatingEntity: "Human"`; it ended after the bot transferred the interaction
and sent the queue-position message.

The live-message parser has nevertheless been hardened so Messenger messages
are accepted through these SDK/transport envelope shapes:

```text
messages[]
originalMessages[]
message
body
entities[]
data
```

It also recognizes these originating entities as agent-side messages:

```text
Human
Agent
Workflow
System
```

and now uses `channel.time` as a timestamp fallback, matching the raw Web
Messaging messages visible in the HAR.

This prevents a live agent message from being silently dropped when the SDK
delivers it in a different wrapper than bot/restored messages.


## File attachments

This build supports customer-to-agent and agent-to-customer file attachments.

### Genesys configuration required

In the Messenger Configuration, **Attachments** must be enabled. The Messenger
Deployment must also use a **Supported Content Profile** that permits the MIME
types you want to exchange.

### Customer upload

The paperclip button starts the upload with:

```text
MessagingService.requestUpload
```

The HAR confirmed the complete runtime lifecycle is:

```text
requestUpload
    ↓
WebSocket onAttachment
    ↓
PresignedUrlResponse
    ↓
Genesys transport automatically uploads the binary file
    ↓
UploadSuccessEvent
    ↓
MessagingService.fileUploaded
```

The application must **not** call `MessagingService.uploadFile` after
`uploadApproved`. That command routes into an internal transport method that is
not exposed in this runtime and caused the error:

```text
M.uploadFile is not a function
```

The Genesys transport performs that step automatically after it receives the
presigned upload URL.

### Agent attachment

Incoming Web Messaging attachment content is normalized from:

```javascript
{
  contentType: "Attachment",
  attachment: {
    id: "...",
    fileName: "...",
    fileSize: 12345,
    mime: "...",
    url: "..."
  }
}
```

Attachments appear as downloadable file cards in the transcript.

If an attachment does not yet have a valid signed download URL, the UI calls
`MessagingService.getFile`. When Messenger emits `fileReceived` with the signed
URL, the adapter automatically continues with
`MessagingService.downloadFile`; the customer does not need to click twice.

### Attachment UI configuration

The attachment button text/icon is configurable in `config.js`:

```javascript
attachmentButtonIcon: "📎",
attachmentButtonTitle: "Attach a file"
```


## HAR-verified upload correction

The supplied HAR shows a successful attachment negotiation:

```text
send:    onAttachment
receive: PresignedUrlResponse
receive: UploadSuccessEvent
```

The previous implementation incorrectly called
`MessagingService.uploadFile` from the `uploadApproved` event. That extra call
has been removed.


## Customer attachment delivery fix

The HAR showed this sequence:

```text
onAttachment
    ↓
PresignedUrlResponse
    ↓
UploadSuccessEvent
```

but no subsequent `onMessage` containing the attachment. This means the file
was uploaded to Genesys storage but was never posted into the Web Messaging
conversation.

Genesys Messenger treats these as two separate actions:

```text
MessagingService.requestUpload
    ↓
fileUploaded
    ↓
MessagingService.sendMessage
```

After `MessagingService.fileUploaded`, this build now calls:

```javascript
Genesys(
  "command",
  "MessagingService.sendMessage"
);
```

with no text payload. Messenger then sends the internally queued attachment as
a message, which makes it visible to the agent.

This behavior follows Genesys' documented/developer guidance for the headless
Messenger SDK attachment flow.


## Agent message notification tone

When a new **agent** message arrives, the customer browser plays a notification
tone.

Configure it in `config.js`:

```javascript
agentMessageToneUrl: "/sounds/message-notification.mp3",
agentMessageToneVolume: 0.6
```

### Hosting recommendation

Host the audio file on the same website or CDN as the Messenger page and use an
HTTPS URL, for example:

```javascript
agentMessageToneUrl: "https://www.example.com/assets/message-notification.mp3"
```

or a same-origin path:

```javascript
agentMessageToneUrl: "/assets/message-notification.mp3"
```

Using a normal web-hosted MP3 avoids browser-specific audio APIs and provides
broad compatibility across Chrome, Edge, Firefox, and Safari.

The browser preloads the audio file. On the customer's first click, key press,
or touch, the code also performs a muted unlock attempt so later agent-message
notifications are less likely to be blocked by browser autoplay policies.

Set the URL to an empty string to disable the tone:

```javascript
agentMessageToneUrl: ""
```

Volume is from `0` to `1`:

```javascript
agentMessageToneVolume: 0.4
```

The tone is triggered only for newly received messages normalized as
`author === "agent"`; customer messages and bot messages do not play it.


## Notification tone and duplicate-message fix

### Notification sound

The notification audio is now explicitly unlocked from the floating launcher
click, which is a real user gesture. The unlock performs a near-silent playback
and immediately pauses it. This is more reliable across Safari/iOS and Chromium
than attempting muted autoplay.

For each agent message, the code clones the preloaded audio element and plays
the clone. This avoids rapid messages interfering with one another.

### Duplicate customer messages

The UI uses optimistic rendering so the customer's message appears immediately.
Genesys then echoes the same customer message back through
`MessagingService.messagesReceived`.

The application now tracks recently sent customer text for 20 seconds and
suppresses the matching Genesys echo, so the customer sees the message only
once.


## Notification tone event controls

The supplied HAR confirms the configured MP3 is loading successfully:

```text
206 audio/mpeg
```

The messages in that capture are all customer-originated (`direction:
"Inbound"`). There is no agent-originated message in the HAR, so the previous
agent-only trigger never fired.

The sound can now be enabled independently for each direction in `config.js`:

```javascript
playToneOnAgentMessage: true,
playToneOnCustomerSend: true
```

Use:

```javascript
playToneOnAgentMessage: true,
playToneOnCustomerSend: false
```

if you only want the original behavior: sound when the agent sends a message.

Customer-send audio is triggered only after
`MessagingService.sendMessage` succeeds.

## Built-in SDK debug panel

Set `debugPanelEnabled: true` in config.js to show the lower-left debug control. `debugPanelInitiallyOpen` controls initial expansion and `debugPanelMaxEntries` limits retained entries (default 500). Captures full callback envelopes for the adapter's existing SDK subscriptions before normalization, plus SDK commands and success/error callbacks. UTC timestamps and elapsed milliseconds are included. Filter, expand, pause capture, clear, or export retained entries as JSON. This is not a WebSocket packet capture and does not subscribe to undocumented SDK events. Data is retained in page memory only, but exports may contain message text, identifiers, URLs and other sensitive information. Disable the panel in production. No automatic upload is performed.

## Reconnection diagnostics
Install `config.js` and `transportDebug.js` in the head **before** the Genesys deployment snippet. Do not load config twice. Transport capture observes same-window Genesys-domain WebSocket creation/open/close/error/send/receive and fetch/XHR request metadata (no HTTP bodies). JSON WebSocket frames are captured with best-effort credential-key redaction; messages and other sensitive information remain. Workers, iframes, previously created sockets and unlisted domains are not observed. Disable both debug flags in production. The adapter retains an ended-session latch in page memory, ignores historical restoration and duplicate disconnects, and permits explicit launcher restart. It does not issue automatic clear/reset commands on disconnect. This cannot prevent SDK-internal reconnects or backend interactions by itself. Disable Messenger Auto Start for the controlled test and compare with standard Messenger. Leave the page open for at least 25 minutes after disconnect, then export JSON. Existing deployment snippet and site-specific configuration must be retained.

## Launcher-triggered bot greeting (latest build)
Enable Automatically Start Conversations for Presence Join to trigger the inbound flow. The launcher waits for MessagingService.started rather than interpreting the configure command callback as session status. A writable session with empty restored history is not considered an active interaction; explicit launcher activation issues joinConversation. Existing conversations with history are resumed. Read-only sessions retain the explicit resetConversation path. No synthetic text or background Join is issued. The message area is blank until messages arrive. Live SDK validation is required.

### Launcher race correction
The SDK can initialize or restore its transport before the launcher is clicked. This is not itself a routed interaction. If explicit configure returns “There is already an active conversation”, wait for the existing started event and any pending history retrieval instead of surfacing the error. Join only on explicit launcher activation and only when no active interaction is found. Reset remains the explicit restart path for read-only sessions. No automatic Join is issued on page load or restoration. This does not defer SDK transport initialization itself. Live deployment validation is required.

### Experimental post-disconnect echo filter

`suppressEchoAfterDisconnect: true` in config.js enables a same-window WebSocket send filter for Genesys webmessaging endpoints. After the adapter detects a disconnected/read-only session, only JSON frames with action `echo` are suppressed. Explicit reset/join releases the filter; clearing history alone does not. Other actions, including configureSession, closeSession and getJwt, remain unchanged. The filter works independently of debug logging. With diagnostics enabled, suppressed frames appear as `Transport / WebSocket.BLOCKED`. No synthetic response is generated. Keep transportDebug.js before the Genesys bootstrap. Set the option to false to revert to observation only. This is an unsupported diagnostic experiment; missing echo responses may cause SDK recovery or reconnection. Test active chat, disconnect, 60 seconds idle, 25 minutes idle, and explicit restart. Compare Genesys interaction records with the exported timestamps. This does not establish or guarantee elimination of backend ghost interactions.

### Restoration/reset race fix
Existing sessions (including read-only sessions) now wait for MessagingService.restored before launcher-driven reset or join. One reset retry is permitted after a 250 ms delay for the specific reset-not-allowed error. No automatic clear is performed. Successful reset relies on SDK automatic Join. Echo suppression remains enabled. Configure `customAttributes` in config.js with actual portal values; no sample identity is injected. The adapter awaits Database.set before reset or explicit Join when attributes are configured. Verify that attributes appear on the wire, especially after reset. Debug logs can contain customer data. Live SDK behavior requires deployment testing.
