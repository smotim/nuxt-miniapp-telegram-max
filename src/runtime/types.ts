/** Where the app runs: inside a messenger's mini app, or as a plain website. */
export type MiniAppClient = 'telegram' | 'max' | 'web'

export type MessengerClient = Exclude<MiniAppClient, 'web'>

export type ColorScheme = 'light' | 'dark'

/** The user as the messenger signs it into init data (field names as sent). */
export interface MiniAppUser {
  id: number
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
  photo_url?: string
  is_premium?: boolean
  allows_write_to_pm?: boolean
}

export interface MiniAppChat {
  id: number
  type: string
  title?: string
  username?: string
  photo_url?: string
}

/** Parsed init data. The same shape on the client and on the server. */
export interface MiniAppInitData {
  /** Seconds since the epoch; null when the field is missing or not a number. */
  authDate: number | null
  hash: string | null
  queryId?: string
  /** Telegram, Bot API 10.1: the app was opened for a join request; the bot answers it with `answerChatJoinRequestQuery`. */
  chatJoinRequestQueryId?: string
  startParam?: string
  user?: MiniAppUser
  receiver?: MiniAppUser
  chat?: MiniAppChat
  chatType?: string
  chatInstance?: string
  /** Every field as signed, values decoded. */
  fields: Readonly<Record<string, string>>
}

/**
 * From the start parameter of a link (`?startapp=event_42`) to the page of the
 * app (`/events/42`), or nothing to open it as usual. The default export of the
 * file in the `startRoute` option.
 */
export type StartRoute = (startParam: string) => string | null | undefined

/**
 * What became of a request the messenger answers with a window of its own.
 * `cancelled` is the user's decision, and for a download also Telegram's own
 * refusal of the file: its app does not tell one from the other. After
 * `unsupported` (the client is too old) and `failed` (it could not do it, or
 * never answered) offer another way.
 */
export type ShareStatus = 'shared' | 'cancelled' | 'failed' | 'unsupported'
export type DownloadStatus = 'downloading' | 'cancelled' | 'failed' | 'unsupported'

export type HapticImpactStyle = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'
export type HapticNotificationType = 'error' | 'success' | 'warning'

export interface MiniAppHaptics {
  /** Whether calls reach the device. On the website and in old clients they do nothing. */
  readonly supported: boolean
  impact(style: HapticImpactStyle): void
  notification(type: HapticNotificationType): void
  selection(): void
}

/**
 * A popup button, by Telegram's rule: `default` and `destructive` need a text,
 * `ok`, `close` and `cancel` get the client's own (a text given to them is for
 * the dialog you draw where there is no native one). The `id` is the answer;
 * those three may go without it and then answer with their type.
 */
export type MiniAppPopupButton
  = | { id: string, type: 'default' | 'destructive', text: string }
    | { id?: string, type: 'ok' | 'close' | 'cancel', text?: string }

/** Telegram takes a title of up to 64 characters, a message of up to 256 and up to three buttons. */
export interface MiniAppPopupParams {
  title?: string
  message: string
  /** Default: one `ok` button. */
  buttons?: MiniAppPopupButton[]
}

/** A message the bot prepared for forwarding in MAX. */
export interface MaxPreparedMessage {
  mid: string
  chatType: 'DIALOG' | 'CHAT'
}

/**
 * What every client can do. A method the client lacks does nothing, or returns
 * `null` / `'unsupported'` where the caller has to show something else.
 */
interface MiniAppSdkBase {
  /** As the client reports it: `ios`, `android`, `tdesktop`, `desktop`, `web`…; `unknown` without one. */
  readonly platform: string
  readonly colorScheme: ColorScheme
  /** Called on every change of the color scheme; returns the unsubscribe. */
  onColorSchemeChange(callback: (scheme: ColorScheme) => void): () => void

  /** Tells the messenger the app is drawn: it hides its loader. */
  ready(): void
  close(): void
  /** Full height (Telegram). */
  expand(): void
  /** Swipe down to close the app. Turn it off when the page has its own vertical gestures. */
  setVerticalSwipes(enabled: boolean): void
  setClosingConfirmation(enabled: boolean): void

  /**
   * A web link: by the messenger's own `openLink` from a mini app, in a new tab
   * on the website. `mailto:` and `tel:` go to the system. Any other is ignored.
   */
  openLink(url: string): void
  /** A link of the messenger itself (t.me, max.ru) opens inside it; any other — like `openLink`. */
  openInternalLink(url: string): void

  readonly haptics: MiniAppHaptics

  /**
   * Adds a layer to the back button: shows it with this handler on top.
   * Returns the release; the button hides when no layers are left.
   */
  pushBackButton(handler: () => void): () => void

  /**
   * Native popup; `null` instead of a promise when the client has none or the
   * popup does not fit it — show your own. Resolves to the `id` of the pressed
   * button, or to null when the user closed the popup without any. One asked
   * for while another is open waits for its turn.
   */
  showPopup(params: MiniAppPopupParams): Promise<string | null> | null
  /** Native confirm; `null` like `showPopup`. Closing it is a refusal. */
  showConfirm(message: string): Promise<boolean> | null

  /** Asks the user and hands the file to the messenger; it takes only https. Call it on a tap. */
  downloadFile(url: string, fileName: string): Promise<DownloadStatus>
  canSharePreparedMessage(): boolean
  /** Asks the user to let the bot write first (Telegram only). */
  canRequestWriteAccess(): boolean
  requestWriteAccess(): Promise<boolean>
}

export interface TelegramMiniAppSdk extends MiniAppSdkBase {
  readonly client: 'telegram'
  readonly raw: TelegramWebApp
  /** Forwards a message prepared with `savePreparedInlineMessage`. Call it on a tap. */
  sharePreparedMessage(messageId: string): Promise<ShareStatus>
}

export interface MaxMiniAppSdk extends MiniAppSdkBase {
  readonly client: 'max'
  readonly raw: MaxWebApp
  /** Forwards a message the bot has sent. Call it on a tap. */
  sharePreparedMessage(message: MaxPreparedMessage): Promise<ShareStatus>
}

export interface WebMiniAppSdk extends MiniAppSdkBase {
  readonly client: 'web'
  readonly raw: null
}

/** Narrow by `client` to reach the raw SDK and the client's own methods. */
export type MiniAppSdk = TelegramMiniAppSdk | MaxMiniAppSdk | WebMiniAppSdk

/* ------------------------------------------------------------------------ */
/* The SDKs. Only what this module calls, every member optional where an old */
/* client may lack it: the module checks at runtime, not by these types.     */
/* ------------------------------------------------------------------------ */

interface BackButtonLike {
  show?(): void
  hide?(): void
  onClick?(callback: () => void): void
  offClick?(callback: () => void): void
}

interface HapticFeedbackLike {
  impactOccurred?(style: HapticImpactStyle): unknown
  notificationOccurred?(type: HapticNotificationType): unknown
  selectionChanged?(): unknown
}

interface ThemeParams {
  bg_color?: string
  text_color?: string
  hint_color?: string
  link_color?: string
  button_color?: string
  button_text_color?: string
  secondary_bg_color?: string
  [key: string]: string | undefined
}

interface MainButtonLike {
  show?(): void
  hide?(): void
  setParams?(params: { text?: string, color?: string, text_color?: string, is_visible?: boolean, is_active?: boolean }): void
  onClick?(callback: () => void): void
  offClick?(callback: () => void): void
}

/**
 * `window.Telegram.WebApp` from telegram-web-app.js: what this module uses,
 * plus the colors and the main button. For the whole API: `sdk.raw as unknown
 * as WebApp`, with `WebApp` of `@types/telegram-web-app`.
 */
export interface TelegramWebApp {
  initData: string
  initDataUnsafe?: { start_param?: string }
  platform?: string
  version?: string
  colorScheme?: ColorScheme
  themeParams?: ThemeParams
  /** Every method exists in every client; in one too old for it the method throws or does nothing. */
  isVersionAtLeast?(version: string): boolean
  ready?(): void
  close?(): void
  expand?(): void
  enableVerticalSwipes?(): void
  disableVerticalSwipes?(): void
  enableClosingConfirmation?(): void
  disableClosingConfirmation?(): void
  openLink?(url: string): void
  openTelegramLink?(url: string): void
  onEvent?(event: string, callback: (data: Record<string, unknown>) => void): void
  offEvent?(event: string, callback: (data: Record<string, unknown>) => void): void
  /** `buttonId` is null when the popup was closed without a button. */
  showPopup?(params: MiniAppPopupParams, callback?: (buttonId: string | null) => void): void
  showConfirm?(message: string, callback?: (confirmed: boolean) => void): void
  downloadFile?(params: { url: string, file_name: string }, callback?: (accepted: boolean) => void): void
  shareMessage?(messageId: string, callback?: (sent: boolean) => void): void
  requestWriteAccess?(callback?: (granted: boolean) => void): void
  /** `bg_color`, `secondary_bg_color` or `#rrggbb`. */
  setHeaderColor?(color: string): void
  setBackgroundColor?(color: string): void
  setBottomBarColor?(color: string): void
  BackButton?: BackButtonLike
  MainButton?: MainButtonLike
  HapticFeedback?: HapticFeedbackLike
  [key: string]: unknown
}

/**
 * `window.WebApp` from MAX's max-web-app.js. Most of its methods answer with
 * promises that reject with `{ error: { code } }` where the client lacks them.
 * It has no theme: no `colorScheme`, no `themeParams`, no theme event. For the
 * whole API: `sdk.raw as unknown as WebApp`, with `WebApp` of
 * `@maxhub/max-web-app-types`.
 */
export interface MaxWebApp {
  initData: string | null
  initDataUnsafe?: { start_param?: string }
  platform?: 'ios' | 'android' | 'desktop' | 'web' | null
  version?: string | null
  ready?(): void
  close?(): void
  enableVerticalSwipes?(): Promise<unknown>
  disableVerticalSwipes?(): Promise<unknown>
  enableClosingConfirmation?(): void
  disableClosingConfirmation?(): void
  openLink?(url: string): void
  openMaxLink?(url: string): void
  onEvent?(event: string, callback: () => void): unknown
  offEvent?(event: string, callback: () => void): void
  downloadFile?(url: string, fileName: string): Promise<{ status?: string } | undefined>
  shareMaxContent?(params: MaxPreparedMessage | { text?: string, link?: string }): Promise<{ status?: string } | undefined>
  BackButton?: BackButtonLike
  HapticFeedback?: HapticFeedbackLike
  [key: string]: unknown
}
