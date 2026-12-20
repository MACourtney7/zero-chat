// @ts-check
/**
 * ZeroChatWidget - Reusable Glassmorphic Chat Widget
 *
 * Provides a canonical, modular chat interface supporting both standalone
 * and embedded modes with ephemeral aging, dissolve animation, per-message
 * flame burn, peer-color indicators, and distributed session burn.
 */

/**
 * Presentation mode for the chat widget.
 * @typedef {'embedded'|'standalone'} ZeroChatWidgetMode
 */

/**
 * Metadata describing a nearby chat peer.
 * @typedef {Object} ZeroChatPeerMeta
 * @property {string} [name] Human-readable display name
 * @property {string} [color] Hex color override for peer indicators
 */

/**
 * Mapping of peer IDs to their metadata, accepting a Map or plain object.
 * @typedef {Map<string, ZeroChatPeerMeta>|Record<string, ZeroChatPeerMeta>} ZeroChatPeerMetaInput
 */

/**
 * @callback ZeroChatSendMessageHandler
 * @param {string} text The submitted message text
 * @returns {void}
 */

/**
 * @callback ZeroChatBurnMessageHandler
 * @param {string} messageUuid The ID of the message to burn
 * @returns {void}
 */

/**
 * @callback ZeroChatBurnSessionHandler
 * @returns {void}
 */

/**
 * @callback ZeroChatUnreadCountChangeHandler
 * @param {number} unreadCount Current unread message count
 * @returns {void}
 */

/**
 * Options accepted by the {@link ZeroChatWidget} constructor.
 * @typedef {Object} ZeroChatWidgetOptions
 * @property {HTMLElement|string|null} [container] Parent container element or selector
 * @property {ZeroChatWidgetMode} [mode] Presentation mode (defaults to 'embedded')
 * @property {ZeroChatSendMessageHandler|null} [onSendMessage] Callback for outgoing messages
 * @property {ZeroChatBurnMessageHandler|null} [onBurnMessage] Callback for per-message burns
 * @property {ZeroChatBurnSessionHandler|null} [onBurnSession] Callback for full session burn
 * @property {ZeroChatUnreadCountChangeHandler|null} [onUnreadCountChange] Callback for unread count updates
 * @property {number} [agingMs] Delay before messages begin aging (ms)
 * @property {number} [dissolveMs] Delay before messages dissolve (ms)
 * @property {boolean} [enableGlobalBurn] Whether the header global burn button is enabled (default true)
 * @property {string} [placeholder] Input placeholder text (default '')
 */

/**
 * Inbound options for {@link ZeroChatWidget#appendMessage}.
 * @typedef {Object} ZeroChatAppendMessageOptions
 * @property {string} [senderId] Peer or local sender identifier
 * @property {string} [name] Display name of the sender
 * @property {string} [senderName] Fallback display name of the sender
 * @property {string} [text] Message text content
 * @property {boolean} [isSelf] Whether the message was sent by the local user
 * @property {boolean} [isLocal] Fallback flag for {@link ZeroChatAppendMessageOptions#isSelf}
 * @property {string} [messageUuid] Unique message identifier (generated if omitted)
 * @property {string} [uuid] Fallback unique message identifier
 * @property {string} [id] Fallback unique message identifier
 * @property {number} [timestamp] Timestamp in milliseconds since epoch
 */

/**
 * Internal dissolve/timer bookkeeping attached to a message element.
 * `nodeType` anchors this shape structurally to DOM nodes.
 * @typedef {Object} ZeroChatAgingElement
 * @property {number} nodeType DOM node type discriminator
 * @property {boolean} [_isDissolving] Guard flag to prevent duplicate dissolve
 * @property {ReturnType<typeof setTimeout>|null} [_agingTimer] Aging timer handle
 * @property {ReturnType<typeof setTimeout>|null} [_dissolveTimer] Dissolve timer handle
 */

/**
 * A message bubble element augmented with dissolve bookkeeping.
 * @typedef {Element & ZeroChatAgingElement} ZeroChatMessageElement
 */

/**
 * Internal record tracking a rendered (or headless) chat message.
 * @typedef {Object} ZeroChatMessageRecord
 * @property {string} senderId Peer or local sender identifier
 * @property {string} name Display name of the sender
 * @property {string} text Message text content
 * @property {boolean} isSelf Whether the message was sent by the local user
 * @property {string} messageUuid Unique message identifier
 * @property {number} timestamp Timestamp in milliseconds since epoch
 * @property {HTMLElement|null} element Rendered bubble element, if any
 * @property {ReturnType<typeof setTimeout>|null} [agingTimer] Aging timer handle
 * @property {ReturnType<typeof setTimeout>|null} [dissolveTimer] Dissolve timer handle
 * @property {boolean} [isDissolving] Guard flag to prevent duplicate dissolve
 */

/** @type {string[]} */
export const PEER_COLOR_PALETTE = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f59e0b', // amber
  '#ec4899', // pink
  '#8b5cf6', // violet
  '#06b6d4', // cyan
  '#14b8a6', // teal
  '#f97316'  // orange
];

/**
 * @returns {string} A unique message identifier.
 */
function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'msg-' + Math.random().toString(36).substring(2, 10) + '-' + Date.now().toString(36);
}

/**
 * @param {unknown} str
 * @returns {string}
 */
function _escapeHTML(str) {
  if (typeof str !== 'string') return String(str ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export class ZeroChatWidget {
  /**
   * @param {ZeroChatWidgetOptions} [options] Widget configuration options
   */
  constructor(options = {}) {
    const {
      container = null,
      mode = 'embedded',
      onSendMessage = null,
      onBurnMessage = null,
      onBurnSession = null,
      onUnreadCountChange = null,
      agingMs = 70000,
      dissolveMs = 90000,
      enableGlobalBurn = true,
      placeholder = ''
    } = options;

    this.mode = mode;
    this.enableGlobalBurn = enableGlobalBurn !== false;
    this.placeholder = typeof placeholder === 'string' ? placeholder : '';
    this.onSendMessage = onSendMessage;
    this.onBurnMessage = onBurnMessage;
    this.onBurnSession = onBurnSession;
    this.onUnreadCountChange = onUnreadCountChange;
    this.agingMs = typeof agingMs === 'number' ? agingMs : 70000;
    this.dissolveMs = typeof dissolveMs === 'number' ? dissolveMs : 90000;

    /** @type {Map<string, string>} */
    this.peerColorMap = new Map();
    /** @type {Map<string, ZeroChatPeerMeta>} */
    this.peerMetaMap = new Map(); // peerId -> { name, color }
    /** @type {Map<string, ZeroChatMessageRecord>} */
    this.messagesMap = new Map(); // messageUuid -> record
    /** @type {string[]} */
    this.currentPeers = [];
    this.currentPeerCount = 0;
    this.unreadCount = 0;

    /** @type {Element|string|null} */
    this.container = typeof container === 'string' && typeof document !== 'undefined'
      ? document.querySelector(container)
      : (container || null);

    /** @type {HTMLElement|null} */
    this.element = null;
    /** @type {Element|null} */
    this.header = null;
    /** @type {Element|null} */
    this.statusEl = null;
    /** @type {Element|null} */
    this.peerCountEl = null;
    /** @type {Element|null} */
    this.peerStripEl = null;
    /** @type {Element|null} */
    this.burnHeaderBtn = null;
    /** @type {Element|null} */
    this.messagesContainer = null;
    /** @type {HTMLFormElement|null} */
    this.form = null;
    /** @type {HTMLTextAreaElement|null} */
    this.input = null;
    /** @type {Element|null} */
    this.sendBtn = null;

    this._initDOM();
  }

  /**
   * Builds the widget DOM tree and wires up internal DOM event handlers.
   * @returns {void}
   */
  _initDOM() {
    if (typeof document === 'undefined') return;

    const widgetEl = document.createElement('div');
    widgetEl.className = `zero-chat-widget zero-chat-${this.mode}`;

    widgetEl.innerHTML = `
      <div class="zero-chat-header">
        <div class="peer-pill" id="proximity-chat-status">
          <span class="peer-lock-icon">🔒</span>
          <span class="peer-count" id="peer-count">0 nearby</span>
          <span class="peer-strip" id="peer-strip"></span>
        </div>
        <button type="button" class="btn-header-burn" title="Burn all messages" aria-label="Burn all messages">🔥</button>
      </div>
      <div class="zero-chat-messages" id="proximity-chat-messages"></div>
      <form class="zero-chat-input-bar" id="proximity-chat-form">
        <textarea rows="1" class="zero-chat-input" id="proximity-chat-input" placeholder="${_escapeHTML(this.placeholder)}" maxlength="200" autocomplete="off"></textarea>
        <button type="submit" class="btn-send-emerald btn-icon" id="proximity-chat-send" aria-label="Send">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="22" y1="2" x2="11" y2="13"></line>
            <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
          </svg>
        </button>
      </form>
    `;

    this.element = widgetEl;
    this.header = widgetEl.querySelector('.zero-chat-header');
    this.statusEl = widgetEl.querySelector('#proximity-chat-status');
    this.peerCountEl = widgetEl.querySelector('#peer-count');
    this.peerStripEl = widgetEl.querySelector('#peer-strip');
    this.burnHeaderBtn = widgetEl.querySelector('.btn-header-burn');
    this.messagesContainer = widgetEl.querySelector('#proximity-chat-messages');
    this.form = /** @type {HTMLFormElement|null} */ (widgetEl.querySelector('#proximity-chat-form'));
    this.input = /** @type {HTMLTextAreaElement|null} */ (widgetEl.querySelector('#proximity-chat-input'));
    this.sendBtn = widgetEl.querySelector('#proximity-chat-send');

    if (this.burnHeaderBtn) {
      if (!this.enableGlobalBurn) {
        /** @type {HTMLButtonElement} */ (this.burnHeaderBtn).disabled = true;
        this.burnHeaderBtn.setAttribute('hidden', '');
        this.burnHeaderBtn.setAttribute('aria-hidden', 'true');
        /** @type {HTMLElement} */ (this.burnHeaderBtn).style.display = 'none';
      }
      this.burnHeaderBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.enableGlobalBurn) return;
        this.burnAllMessages();
      });
    }

    const MAX_INPUT_HEIGHT = 82;
    const resizeInput = () => {
      if (!this.input || !this.input.style) return;
      this.input.style.height = 'auto';
      const rawH = typeof this.input.scrollHeight === 'number' ? this.input.scrollHeight : 42;
      const nextH = Math.max(42, Math.min(rawH, MAX_INPUT_HEIGHT));
      this.input.style.height = `${nextH}px`;
      this.input.style.overflowY = rawH > MAX_INPUT_HEIGHT ? 'auto' : 'hidden';
    };

    const syncSendState = () => {
      if (!this.sendBtn || !this.sendBtn.classList) return;
      const hasText = Boolean(this.input && this.input.value.trim().length > 0);
      this.sendBtn.classList.toggle('has-text', hasText);
    };
    syncSendState();

    const submitForm = () => {
      if (this.form && typeof this.form.requestSubmit === 'function') {
        this.form.requestSubmit();
      } else if (this.form && typeof this.form.dispatchEvent === 'function' && typeof Event === 'function') {
        this.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    };

    let lastValue = this.input ? (this.input.value || '') : '';
    let submittedFromEnter = false;

    if (this.input && typeof this.input.addEventListener === 'function') {
      let lastKeyShift = false;
      this.input.addEventListener('input', (e) => {
        const curVal = this.input ? this.input.value : '';
        const inputType = e && typeof /** @type {InputEvent} */ (e).inputType === 'string'
          ? /** @type {InputEvent} */ (e).inputType
          : '';
        const data = e && typeof /** @type {InputEvent} */ (e).data === 'string'
          ? /** @type {InputEvent} */ (e).data
          : null;
        const isNewlineInput =
          inputType === 'insertLineBreak' ||
          inputType === 'insertParagraph' ||
          (inputType === 'insertText' && data === '\n');
        const singleNewlineAdded =
          inputType !== 'insertFromPaste' &&
          curVal.length === lastValue.length + 1 &&
          (curVal.match(/\n/g) || []).length === (lastValue.match(/\n/g) || []).length + 1;

        if (!lastKeyShift && (isNewlineInput || singleNewlineAdded)) {
          if (this.input) {
            // Strip the newline that Gboard/IME inserted before calling submitForm().
            const caret = typeof this.input.selectionStart === 'number' ? this.input.selectionStart : curVal.length;
            if (caret > 0 && curVal[caret - 1] === '\n') {
              this.input.value = curVal.slice(0, caret - 1) + curVal.slice(caret);
            } else {
              this.input.value = curVal.replace(/\n$/, '');
            }
          }
          resizeInput();
          syncSendState();
          lastValue = this.input ? this.input.value : '';
          if (!submittedFromEnter) {
            submittedFromEnter = true;
            submitForm();
          }
          submittedFromEnter = false;
          lastValue = this.input ? this.input.value : '';
          return;
        }

        submittedFromEnter = false;
        resizeInput();
        syncSendState();
        lastValue = this.input ? this.input.value : '';
      });
      this.input.addEventListener('keydown', (e) => {
        submittedFromEnter = false;
        lastKeyShift = Boolean(e.shiftKey);
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          submitForm();
        }
      });
      this.input.addEventListener('keyup', () => {
        lastKeyShift = false;
      });
      this.input.addEventListener('blur', () => {
        lastKeyShift = false;
        submittedFromEnter = false;
      });
      this.input.addEventListener('beforeinput', (e) => {
        const ie = /** @type {InputEvent} */ (e);
        const isNewline =
          ie.inputType === 'insertLineBreak' ||
          ie.inputType === 'insertParagraph' ||
          (ie.inputType === 'insertText' && ie.data === '\n');
        if (isNewline && !lastKeyShift) {
          submittedFromEnter = true;
          if (ie.cancelable !== false) ie.preventDefault();
          submitForm();
        }
      });
    }

    if (this.sendBtn && typeof this.sendBtn.addEventListener === 'function') {
      // Prevent tapping/clicking Send from blurring #proximity-chat-input
      // first (on mobile keyboard-open, blur instantly drops the drawer to
      // 100dvh before click lands on the Send button).
      this.sendBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });
      this.sendBtn.addEventListener('touchend', (e) => {
        if (e.cancelable) e.preventDefault();
        submitForm();
      }, { passive: false });
    }

    if (this.form) {
      this.form.addEventListener('submit', (e) => {
        e.preventDefault();
        const wasFocused = Boolean(
          this.input && typeof document !== 'undefined' && document.activeElement === this.input
        );
        const text = this.input ? this.input.value.trim() : '';
        if (text) {
          if (typeof this.onSendMessage === 'function') {
            this.onSendMessage(text);
          }
          if (this.input) {
            this.input.value = '';
            lastValue = '';
            resizeInput();
            syncSendState();
            if (wasFocused) {
              this.input.focus();
            }
          }
        }
      });
    }

    if (this.container && typeof this.container !== 'string') {
      this.container.appendChild(widgetEl);
    }
  }

  /**
   * Mounts the widget into a DOM container if not mounted during construction.
   * @param {HTMLElement|string} container Parent container element or selector
   * @returns {void}
   */
  mount(container) {
    if (typeof document === 'undefined') return;
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    if (this.container && typeof this.container !== 'string' && this.element && !this.element.parentNode) {
      this.container.appendChild(this.element);
    }
  }

  /**
   * Retrieves or assigns a deterministic color from the palette for a given peer ID.
   * @param {string} [peerId='peer-01']
   * @returns {string} Hex color
   */
  getPeerColor(peerId = 'peer-01') {
    if (!this.peerColorMap.has(peerId)) {
      const color = PEER_COLOR_PALETTE[this.peerColorMap.size % PEER_COLOR_PALETTE.length];
      this.peerColorMap.set(peerId, color);
    }
    return /** @type {string} */ (this.peerColorMap.get(peerId));
  }

  /**
   * Appends a message bubble to the messages feed.
   * @param {ZeroChatAppendMessageOptions} [options] Message content and metadata
   * @returns {HTMLElement|ZeroChatMessageRecord} Created bubble element, or headless record
   */
  appendMessage(options = {}) {
    const isSelf = Boolean(options.isSelf !== undefined ? options.isSelf : options.isLocal);
    const senderId = options.senderId || (isSelf ? 'self' : 'peer');
    const name = options.name || options.senderName || (isSelf ? 'You' : 'Peer');
    const text = options.text !== undefined ? String(options.text) : '';
    const messageUuid = options.messageUuid || options.uuid || options.id || generateUuid();
    const timestamp = options.timestamp || Date.now();

    if (typeof document === 'undefined') {
      /** @type {ZeroChatMessageRecord} */
      const record = { senderId, name, text, isSelf, messageUuid, timestamp, element: null };
      this.messagesMap.set(messageUuid, record);
      return record;
    }

    const bubble = document.createElement('div');
    bubble.className = `message-bubble proximity-chat-msg ${isSelf ? 'message-outgoing' : 'message-incoming'}`;
    bubble.setAttribute('data-msg-uuid', messageUuid);
    bubble.setAttribute('data-message-id', messageUuid);
    bubble.setAttribute('data-peer-id', senderId);
    bubble.setAttribute('data-sender-id', senderId);

    const header = document.createElement('div');
    header.className = 'message-header';

    if (!isSelf) {
      const peerColor = this.getPeerColor(senderId);
      bubble.style.setProperty('--peer-color', peerColor);

      const peerDot = document.createElement('span');
      peerDot.className = 'peer-dot';
      peerDot.style.backgroundColor = peerColor;
      header.appendChild(peerDot);
    } else {
      const selfDot = document.createElement('span');
      selfDot.className = 'peer-dot self-dot';
      header.appendChild(selfDot);
    }

    const senderSpan = document.createElement('span');
    senderSpan.className = 'message-sender';
    senderSpan.textContent = name;
    header.appendChild(senderSpan);

    const burnBtn = document.createElement('button');
    burnBtn.type = 'button';
    burnBtn.className = 'btn-message-burn';
    burnBtn.setAttribute('title', 'Burn message');
    burnBtn.setAttribute('aria-label', 'Burn message');
    burnBtn.textContent = '🔥';
    let burned = false;
    const triggerBurn = () => {
      if (burned) return;
      burned = true;
      if (typeof this.onBurnMessage === 'function') {
        this.onBurnMessage(messageUuid);
      }
      this.dissolveMessageById(messageUuid);
    };
    // Prevent tapping/clicking burn from blurring #proximity-chat-input first
    // (on mobile keyboard-open, blur instantly drops the drawer to 100dvh
    // before click can land on the burn button).
    burnBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    burnBtn.addEventListener('touchend', (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      triggerBurn();
    }, { passive: false });
    burnBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerBurn();
    });
    header.appendChild(burnBtn);

    const body = document.createElement('div');
    body.className = 'message-text';
    body.textContent = text;

    bubble.appendChild(header);
    bubble.appendChild(body);

    if (this.messagesContainer) {
      this.messagesContainer.appendChild(bubble);
      this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    /** @type {ZeroChatMessageRecord} */
    const record = {
      senderId,
      name,
      text,
      isSelf,
      messageUuid,
      timestamp,
      element: bubble,
      agingTimer: null,
      dissolveTimer: null,
      isDissolving: false
    };

    if (this.agingMs > 0) {
      record.agingTimer = setTimeout(() => {
        if (bubble.parentNode) {
          bubble.classList.add('message-aging');
        }
      }, this.agingMs);
    }

    if (this.dissolveMs > 0) {
      record.dissolveTimer = setTimeout(() => {
        this.dissolveMessageById(messageUuid);
      }, this.dissolveMs);
    }

    this.messagesMap.set(messageUuid, record);
    return bubble;
  }

  /**
   * Applies the dissolve animation to a message bubble and purges it after 200ms.
   * @param {string} messageUuid
   * @returns {void}
   */
  dissolveMessageById(messageUuid) {
    if (!messageUuid) return;
    const record = this.messagesMap.get(messageUuid);
    /** @type {ZeroChatMessageElement|null} */
    let bubble = null;

    if (record) {
      if (record.isDissolving) return;
      record.isDissolving = true;
      if (record.agingTimer) {
        clearTimeout(record.agingTimer);
        record.agingTimer = null;
      }
      if (record.dissolveTimer) {
        clearTimeout(record.dissolveTimer);
        record.dissolveTimer = null;
      }
      bubble = record.element;
      this.messagesMap.delete(messageUuid);
    }

    if (!bubble && this.messagesContainer) {
      bubble = this.messagesContainer.querySelector(`[data-msg-uuid="${messageUuid}"], [data-message-id="${messageUuid}"]`);
    }

    if (bubble) {
      if (bubble._isDissolving) return;
      bubble._isDissolving = true;
      if (bubble._agingTimer) {
        clearTimeout(bubble._agingTimer);
        bubble._agingTimer = null;
      }
      if (bubble._dissolveTimer) {
        clearTimeout(bubble._dissolveTimer);
        bubble._dissolveTimer = null;
      }
      bubble.classList.add('message-dissolve');
      setTimeout(() => {
        if (bubble.parentNode) {
          bubble.remove();
        }
      }, 200);
    }
  }

  /**
   * Purges all message bubbles associated with a specific peer.
   * @param {string} peerId
   * @returns {void}
   */
  burnPeerMessages(peerId) {
    if (!peerId) return;
    const toDissolve = [];
    for (const [uuid, record] of this.messagesMap.entries()) {
      if (record.senderId === peerId) {
        toDissolve.push(uuid);
      }
    }
    for (const uuid of toDissolve) {
      this.dissolveMessageById(uuid);
    }
    if (this.messagesContainer) {
      const matching = this.messagesContainer.querySelectorAll(`[data-peer-id="${peerId}"], [data-sender-id="${peerId}"]`);
      matching.forEach(el => {
        const uuid = el.getAttribute('data-msg-uuid') || el.getAttribute('data-message-id');
        if (uuid) {
          this.dissolveMessageById(uuid);
        } else {
          el.classList.add('message-dissolve');
          setTimeout(() => {
            if (el.parentNode) el.remove();
          }, 200);
        }
      });
    }
  }

  /**
   * Purges all messages from DOM and state, and calls onBurnSession.
   * @returns {void}
   */
  /**
   * @param {{ silent?: boolean }} [opts]
   * @returns {void}
   */
  burnAllMessages(opts = {}) {
    if (!this.enableGlobalBurn && !(opts && opts.silent)) return;
    const uuids = Array.from(this.messagesMap.keys());
    for (const uuid of uuids) {
      this.dissolveMessageById(uuid);
    }
    if (this.messagesContainer) {
      const allBubbles = this.messagesContainer.querySelectorAll('.message-bubble, .proximity-chat-msg');
      allBubbles.forEach(b => {
        b.classList.add('message-dissolve');
        setTimeout(() => {
          if (b.parentNode) b.remove();
        }, 200);
      });
    }
    if (!opts?.silent && typeof this.onBurnSession === 'function') {
      this.onBurnSession();
    }
  }

  /**
   * Alias for burnAllMessages().
   * @param {{ silent?: boolean }} [opts]
   * @returns {void}
   */
  clearMessages(opts = {}) {
    this.burnAllMessages(opts);
  }

  /**
   * Sets the unread count and notifies listeners.
   * @param {number} count
   * @returns {void}
   */
  setUnreadCount(count) {
    this.unreadCount = Math.max(0, count || 0);
    if (typeof this.onUnreadCountChange === 'function') {
      this.onUnreadCountChange(this.unreadCount);
    }
  }

  /**
   * Increments unread count by 1 and notifies listeners.
   * @returns {void}
   */
  incrementUnread() {
    this.setUnreadCount(this.unreadCount + 1);
  }

  /**
   * Clears unread count to 0 and notifies listeners.
   * @returns {void}
   */
  clearUnread() {
    this.setUnreadCount(0);
  }

  /**
   * Updates peer membership and updates the padlock badge, nearby peer counter,
   * and renders participant name pills/peer dots when 2+ peers are present.
   * @param {Array<string>|Set<string>} peerIds Active nearby peer identifiers
   * @param {number} [peerCount] Explicit nearby peer count
   * @param {ZeroChatPeerMetaInput} [peerMeta] Map or object mapping peerId -> { name, color }
   * @returns {void}
   */
  setPeers(peerIds, peerCount, peerMeta) {
    let count = 0;
    if (typeof peerCount === 'number') {
      count = peerCount;
    } else if (Array.isArray(peerIds)) {
      count = peerIds.length;
    } else if (peerIds && typeof peerIds.size === 'number') {
      count = peerIds.size;
    }

    this.currentPeerCount = count;
    this.currentPeers = Array.isArray(peerIds) ? peerIds : (peerIds ? Array.from(peerIds) : []);

    if (peerMeta) {
      if (peerMeta instanceof Map) {
        for (const [id, meta] of peerMeta.entries()) {
          this.peerMetaMap.set(id, meta);
        }
      } else if (typeof peerMeta === 'object') {
        for (const [id, meta] of Object.entries(peerMeta)) {
          this.peerMetaMap.set(id, meta);
        }
      }
    }

    if (this.peerCountEl) {
      this.peerCountEl.textContent = `${count} nearby`;
    }
    if (this.statusEl) {
      this.statusEl.setAttribute('data-peer-count', String(count));
      if (count > 0) {
        this.statusEl.classList.add('active');
      } else {
        this.statusEl.classList.remove('active');
      }
    }

    this._renderPeerStrip();
  }

  /**
   * Renders colored dots and truncated name tags for nearby participants.
   * @private
   * @returns {void}
   */
  _renderPeerStrip() {
    if (!this.peerStripEl) return;

    if (typeof document === 'undefined') return;

    this.peerStripEl.innerHTML = '';

    if (this.currentPeerCount <= 0 || !this.currentPeers || this.currentPeers.length === 0) {
      return;
    }

    const maxPills = 4;
    const peersToRender = this.currentPeers.slice(0, maxPills);
    const overflowCount = this.currentPeers.length - maxPills;

    for (const peerId of peersToRender) {
      /** @type {ZeroChatPeerMeta} */
      const meta = this.peerMetaMap.get(peerId) || {};
      const name = meta.name || peerId;
      const color = meta.color || this.getPeerColor(peerId);

      const pill = document.createElement('span');
      pill.className = 'peer-chip';
      pill.setAttribute('data-peer-id', peerId);

      const dot = document.createElement('span');
      dot.className = 'peer-chip-dot';
      dot.style.backgroundColor = color;

      const label = document.createElement('span');
      label.className = 'peer-chip-label';
      label.textContent = name.length > 8 ? name.slice(0, 7) + '…' : name;

      pill.appendChild(dot);
      pill.appendChild(label);
      this.peerStripEl.appendChild(pill);
    }

    if (overflowCount > 0) {
      const overflowPill = document.createElement('span');
      overflowPill.className = 'peer-chip peer-chip-overflow';
      overflowPill.textContent = `+${overflowCount}`;
      this.peerStripEl.appendChild(overflowPill);
    }
  }

  /**
   * Programmatically submits a message via onSendMessage.
   * @param {string} text
   * @returns {void}
   */
  submitMessage(text) {
    const trimmed = String(text || '').trim();
    if (trimmed && typeof this.onSendMessage === 'function') {
      this.onSendMessage(trimmed);
    }
  }

  /**
   * Returns list of currently active messages.
   * @returns {Array<ZeroChatMessageRecord>}
   */
  getMessages() {
    return Array.from(this.messagesMap.values());
  }

  /**
   * Cleans up all timers and DOM nodes.
   * @returns {void}
   */
  destroy() {
    for (const [_uuid, record] of this.messagesMap.entries()) {
      if (record.agingTimer) clearTimeout(record.agingTimer);
      if (record.dissolveTimer) clearTimeout(record.dissolveTimer);
    }
    this.messagesMap.clear();
    if (this.element && this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
    this.element = null;
    this.header = null;
    this.messagesContainer = null;
    this.input = null;
    this.form = null;
    this.sendBtn = null;
    this.statusEl = null;
    this.peerCountEl = null;
    this.peerStripEl = null;
    this.burnHeaderBtn = null;
  }
}

export default ZeroChatWidget;
