/**
 * ================================================================
 * HEADLESS MESSENGER VISUAL CONFIGURATION
 * ================================================================
 *
 * Edit ONLY this file for the most common visual customizations.
 *
 * Supported settings:
 *   fontFamily
 *   fontSize
 *   fontColor
 *   uiBackground
 *   customerBubbleBackground
 *   customerBubbleTextColor
 *   agentBubbleBackground
 *   agentBubbleTextColor
 *   floatingButtonBackground
 *   floatingButtonIcon
 *   floatingButtonIconColor
 *   floatingButtonToastText
 *   floatingButtonToastBackground
 *   floatingButtonToastTextColor
 *
 * Colors can be any valid CSS color:
 *   "#111827"
 *   "white"
 *   "rgb(17, 24, 39)"
 *
 * floatingButtonIcon can be:
 *   - "chat" for the built-in monochrome chat SVG
 *   - an emoji, e.g. "💬" (emoji colors cannot be changed with CSS)
 *   - a text character, e.g. "?"
 *   - short text, e.g. "Chat"
 */
window.HeadlessMessengerConfig = {
  debugPanelEnabled: true,
  debugPanelInitiallyOpen: false,
  debugPanelMaxEntries: 2000,
  debugTransportEnabled: true,
  debugTransportPayloads: true,
  suppressEchoAfterDisconnect: true,
  // Supply real portal attributes required by your Architect flow.
  customAttributes: {},

  fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  fontSize: "16px",
  fontColor: "#1f2937",

  uiBackground: "#ffffff",

  // ------------------------------------------------------------
  // FILE ATTACHMENTS
  // ------------------------------------------------------------
  attachmentButtonIcon: "📎",
  attachmentButtonTitle: "Attach a file",

  // ------------------------------------------------------------
  // AGENT MESSAGE NOTIFICATION SOUND
  // ------------------------------------------------------------
  // Use an HTTPS URL to an audio file hosted on your website/CDN.
  // MP3 is broadly supported across modern browsers.
  agentMessageToneUrl: "/sounds/message-notification.mp3",
  agentMessageToneVolume: 0.6,

  // Control which messaging events play the tone.
  playToneOnAgentMessage: true,
  playToneOnCustomerSend: true,

  customerBubbleBackground: "#1f2937",
  customerBubbleTextColor: "#ffffff",

  agentBubbleBackground: "#f3f4f6",
  agentBubbleTextColor: "#1f2937",

  // ------------------------------------------------------------
  // FLOATING CHAT BUTTON
  // ------------------------------------------------------------
  floatingButtonBackground: "#CAFAFF",
  floatingButtonIcon: "chat",
  floatingButtonIconColor: "#111827",

  // Hover/focus toast shown beside the floating button
  floatingButtonToastText: "Chat with us",
  floatingButtonToastBackground: "#111827",
  floatingButtonToastTextColor: "#ffffff"
};
