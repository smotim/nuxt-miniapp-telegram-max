# Changelog

## 0.2.1 (2026-12-23)

- The README's `frame-ancestors` header lets in every address of Telegram's web version. The one before named only `web.telegram.org`, and the app did not open at `webk.telegram.org` and `weba.telegram.org`. If you have copied it, [take the new one](https://github.com/smotim/nuxt-miniapp-telegram-max#setup).
- A `mailto:` link opens from a mini app before the messenger's script has come, too. `openLink()` sent the page itself to it then, and Telegram for Android does not open mail that way.

## 0.2.0 (2026-12-22)

### Security

Every earlier version has these holes, and `^0.1.0` does not take this one: ask for `^0.2.0`.

- **A link could sign whoever opened it in as somebody else.** Launch parameters worked in any browser, so somebody's init data in the address was enough. They now count only inside a messenger. A frame around the page still passes for one: [let only the messengers](https://github.com/smotim/nuxt-miniapp-telegram-max#setup) frame your app.
- **Init data got into the route**, and from there into analytics and error reports that send the address of the page. It now leaves the address before the router and your plugins start, and a tracker that follows `history`, as Sentry does, sees it neither leave nor come back for the messenger's script. A snippet in `<head>` runs earlier than that and still finds it there.
- **A `maxAge` of `NaN`**, say from an unset variable, let init data of any age through. It now throws.

### Breaking changes

- **Launch parameters count only inside a messenger.** A production build now looks for the messenger as well: its bridge in the webview, or a frame around the page. The browser Telegram opens links from chats in has that bridge too, and is told from a mini app. `nuxt dev` works as before.
  - End-to-end tests that open a production build with a launch in the address have to [define the bridge](https://github.com/smotim/nuxt-miniapp-telegram-max#without-a-messenger).
  - Code of yours that tells a mini app by the hash of the address, such as an inline script in `<head>`, should go by the `mini-app-*` class on `<html>`.
- **They leave the address before the router and your plugins start**, not after the app has mounted. If you read them from `location.hash` or `route.hash`, take them from `useMiniApp()`, or keep them in the address with `cleanLaunchHash: false`.
- **`showPopup()` may resolve to `null`**: the user closed the popup without a button. That used to be reported as `'ok'`. Buttons of the types `default` and `destructive` now need an `id`; `ok`, `close` and `cancel` answer with their type when they have none.
- **`ShareStatus` and `DownloadStatus` have a new value, `'failed'`**: the messenger could not do it, or never answered. That used to be `'cancelled'` or `'unsupported'`.
- **`requireMiniAppInitData()` answers 401 with the reason `unconfigured`** when there is no bot token for the messenger of the request. That used to be a 500.
- **A `maxAge` that is not a number of seconds throws.**
- **`colorSchemeAttribute: 'class'` is an error.** It wiped the `mini-app-*` class off `<html>`.
- **`useMiniApp().sdk` may change while the app runs**: the messenger's script can come late. Read it where you use it instead of keeping it in a variable.
- **`haptics.supported` is false** in MAX for desktop and for the web and in Telegram older than 6.1. Nothing happened there anyway.
- **Nuxt 4 only**, and package managers know it by the peer dependency on `nuxt`. The module no longer claims to work with Nuxt 5, which it has never been tried with.

### Added

- `startRoute`: the page a link with a start parameter stands for. The app opens there, once per launch, and it works with a server, without one and on prerendered pages. It replaces a middleware that redirects by `startParam`.
- A messenger's script that is late is connected when it comes, and one that has failed is asked for again. It then gets what the app has asked for meanwhile: `ready()`, `expand()`, the back button, the swipes and the closing confirmation.
- `colorSchemeAttribute` is on `<html>` before the first paint on the website, in MAX and at the first launch in Telegram as well.
- A `<script>` tag of your own for the messengers' scripts no longer leaves the back button and the popups dead. One in `app.head.script` is pointed out when Nuxt starts.
- Types `StartRoute` and `MiniAppRequestFailure`.

### Fixed

- A route in the address before the launch parameters, as an app with a hash router has it, is kept, and init data is no longer taken for a route.
- A reload inside the app keeps the launch where site data is blocked.
- Another launch in the same tab starts the app over.
- `mini-app-*` on `<html>` is set with `earlyDetect: false` too.
- The back button: a modal that is open from the start keeps it over the page around it, it no longer blinks between two pages, one press never runs two handlers, and it is hidden after a load of another page.
- Telegram's dialogs asked for at the same time open one after another, where the second used to be refused, and a request Telegram has ignored no longer blocks the next ones.
- `openLink()` takes `mailto:` and `tel:` in a mini app, and relative links in MAX.
- What MAX sends as `null` in `user` is just missing, as the types say.
- `requireMiniAppInitData()` could answer 500 in a project that has h3 2 next to Nuxt's own h3 1: the module did not declare which one it needs.
- With one name for both messengers in `initDataHeaders` everyone from MAX got a 401: their init data was checked with Telegram's token.
- TypeScript lets `initDataHeaders` have one name without the other.
- `engines` asks for Node.js 20.19 and up or 22.12 and up, as Nuxt 4.0 itself does. It used to say 20.

## 0.1.3 (2026-12-21)

- `chatJoinRequestQueryId` in parsed init data: the app was opened for a request to join a chat (Bot API 10.1).

## 0.1.2 (2026-11-29)

- Installs next to any Nuxt 4. It used to ask for `@nuxt/kit` 4.6.2 at least.

## 0.1.1 (2026-10-27)

- The README tells how to install the module by hand.

## 0.1.0 (2026-10-27)

- The first version.
