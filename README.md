# nuxt-miniapp-telegram-max

[![npm](https://img.shields.io/npm/v/nuxt-miniapp-telegram-max)](https://www.npmjs.com/package/nuxt-miniapp-telegram-max)
[![license](https://img.shields.io/npm/l/nuxt-miniapp-telegram-max)](./LICENSE)

Один Nuxt-проект работает как мини-приложение в **Telegram** и в **MAX** и как
обычный сайт. API общий для обоих мессенджеров, SSR не ломается, initData
проверяется на сервере.

*English below.*

## Зачем

У Telegram и MAX разные скрипты (`telegram-web-app.js` и `max-web-app.js`), разные
глобальные объекты и параметры запуска. Telegram отвечает колбэками, MAX —
промисами, и возможности у них разные. Когда поддерживаешь оба, условия «если
Telegram, иначе MAX» расползаются по всему коду.

Модуль даёт один `useMiniApp()` на Telegram, MAX и браузер. Если клиент чего-то не
умеет, вместо диалога вернётся `null`, а вместо отправки или загрузки файла —
`'unsupported'`, и вы покажете свой вариант. Остальные вызовы там ничего не делают.

## Что модуль берёт на себя

- **SSR без мигания.** Сервер всегда рисует сайт. До первой отрисовки `<html>`
  получает класс `mini-app-telegram` или `mini-app-max`, поэтому разметка «только для
  мессенджера» видна сразу и гидрация не ругается.
- **Целая initData.** Vue Router раскодирует хеш запуска, когда переписывает адрес, и
  скрипту Telegram достаются обрезанные данные. Модуль забирает параметры раньше
  роутера.
- **Перезагрузка.** После неё на любой странице мессенджер и initData на месте.
- **Чужие ссылки.** Параметры запуска в ссылке, которую открыли в браузере, не
  действуют, даже если это встроенный браузер Telegram. Иначе по такой ссылке человек
  вошёл бы под чужим аккаунтом.
- **Ссылка на нужную страницу.** Вы пишете одну функцию, которая превращает параметр
  в адрес, и `?startapp=event_42` сразу открывает `/events/42`. Переход срабатывает
  один раз за запуск: если уйти на главную или обновить страницу, обратно не вернёт.
- **Кнопка «Назад».** Окно поверх страницы забирает её себе и отдаёт, когда
  закроется.
- **Плохая сеть.** Без скрипта мессенджера приложение работает как сайт и подписывает
  запросы, а когда скрипт загрузится, подхватывает его на ходу.
- **Проверка подписи** на сервере, одна на оба мессенджера и без сторонних библиотек.

Это тонкая обёртка над официальными скриптами. Если нужен только Telegram со всеми
его возможностями, посмотрите [tma.js](https://github.com/Telegram-Mini-Apps/tma.js).

## Быстрый старт

```bash
npx nuxt module add nuxt-miniapp-telegram-max
```

Или вручную: поставьте пакет (`pnpm add nuxt-miniapp-telegram-max`,
`npm install nuxt-miniapp-telegram-max` или `yarn add nuxt-miniapp-telegram-max`) и
добавьте в `nuxt.config.ts` строку `modules: ['nuxt-miniapp-telegram-max']`. Нужен Nuxt 4.

Свои теги `<script>` для `telegram-web-app.js` и `max-web-app.js` уберите: модуль сам
загружает нужный скрипт, и только внутри мессенджера.

Укажите адрес приложения в настройках бота, он должен быть с https:

- Telegram: [@BotFather](https://t.me/BotFather) → `/mybots` → бот → Bot Settings →
  Configure Mini App. Ссылка на приложение: `https://t.me/<бот>?startapp`.
- MAX: [MAX для партнёров](https://business.max.ru/self) → Чат-боты → бот → ⋮ →
  Настройки. Ссылка: `https://max.ru/<бот>?startapp`.

Пример страницы:

```vue
<template>
  <!-- Только после гидрации: сервер рисует сайт. -->
  <ClientOnly>
    <p v-if="miniApp.launch.value?.user">
      Привет, {{ miniApp.launch.value.user.first_name }}
    </p>
  </ClientOnly>
  <button @click="remove">Удалить</button>
</template>

<script setup lang="ts">
const miniApp = useMiniApp()
const haptics = useMiniAppHaptics()

async function remove() {
  // Родной диалог есть только в Telegram. Где его нет, вернётся null, и откроется
  // ваш: myDialog — функция приложения, которая возвращает Promise<boolean>.
  const confirmed = await (miniApp.sdk.showConfirm('Удалить?') ?? myDialog('Удалить?'))
  if (confirmed) haptics.notification('success')
}
</script>
```

```ts
// server/api/me.get.ts — токены: NUXT_MINI_APPS_TELEGRAM_BOT_TOKEN, NUXT_MINI_APPS_MAX_BOT_TOKEN
export default defineEventHandler(async (event) => {
  const { client, data } = await requireMiniAppInitData(event)
  return { client, userId: data.user?.id }
})
```

```ts
// На клиенте, в обработчике или в onMounted: на сервере initData нет, и такой запрос получит 401.
await $fetch('/api/me', { headers: useMiniApp().initDataHeaders() })
```

Полный справочник ниже, по-английски. Изменения по версиям — в
[CHANGELOG](./CHANGELOG.md).

---

## English

One Nuxt project as a mini app in both **Telegram** and **MAX**, and the plain
website too. One SSR-safe API for both messengers, plus init data validation on
the server.

It is a thin layer over the official scripts
([telegram-web-app.js](https://core.telegram.org/bots/webapps),
[max-web-app.js](https://dev.max.ru/docs/webapps/bridge)). It loads the
messenger's script only inside that messenger and takes care of what the scripts
leave to the app: a router that decodes the launch hash and breaks init data in
it, a reload on a page whose address no longer tells the messenger, a link that
opens one page, a link with somebody else's launch in it, a script that comes late
or never.
For a Telegram-only app with every feature of the platform, see
[tma.js](https://github.com/Telegram-Mini-Apps/tma.js).

- [Setup](#setup)
- [Server-rendered markup](#server-rendered-markup)
- [`useMiniApp()`](#useminiapp) and its [`sdk`](#sdk)
- [Composables](#composables), [back button](#back-button)
- [Start parameter](#start-parameter)
- [Server](#server), [a server of your own](#a-server-of-your-own)
- [Color scheme](#color-scheme)
- [Without a messenger](#without-a-messenger)
- [Options](#options), [storage](#storage)

### Setup

```bash
npx nuxt module add nuxt-miniapp-telegram-max
```

Or by hand: install the package (`pnpm add nuxt-miniapp-telegram-max`,
`npm install nuxt-miniapp-telegram-max` or `yarn add nuxt-miniapp-telegram-max`) and add
`modules: ['nuxt-miniapp-telegram-max']` to `nuxt.config.ts`. Nuxt 4 is required.

Remove your own `<script>` tags for `telegram-web-app.js` and `max-web-app.js`: the
module loads the right one itself.

Give the bots the address of the app. It has to be https:

- Telegram: [@BotFather](https://t.me/BotFather) → `/mybots` → the bot → Bot
  Settings → Configure Mini App. The link to the app is `https://t.me/<bot>?startapp`.
- MAX: [MAX for partners](https://business.max.ru/self) → Чат-боты → the bot → ⋮ →
  Настройки. The link is `https://max.ru/<bot>?startapp`.

A page of such an app:

```vue
<script setup lang="ts">
const miniApp = useMiniApp()

async function remove() {
  // Only Telegram has a dialog of its own. Elsewhere this is null, and yours
  // opens: `myDialog` is a function of the app that returns Promise<boolean>.
  const confirmed = await (miniApp.sdk.showConfirm('Delete?') ?? myDialog('Delete?'))
  if (confirmed) miniApp.sdk.haptics.notification('success')
}
</script>

<template>
  <!-- After hydration only: the server renders the website. -->
  <ClientOnly>
    <p v-if="miniApp.launch.value?.user">Hi, {{ miniApp.launch.value.user.first_name }}</p>
  </ClientOnly>
  <button @click="remove">Delete</button>
</template>
```

The messengers' web versions show the app in a frame on their own site:

- Let them, and nobody else. In a frame the module takes the launch on trust, so
  another site that frames yours could sign its visitors in as somebody else.
  This header does it, and outweighs `X-Frame-Options` if something adds that:

  ```ts
  // nuxt.config.ts
  routeRules: {
    '/**': {
      headers: {
        // Telegram's web version is at webk.telegram.org and weba.telegram.org as well.
        'Content-Security-Policy': `frame-ancestors 'self' https://*.telegram.org https://*.max.ru https://*.oneme.ru`,
      },
    },
  }
  ```

- An ordinary session cookie is not kept there, so sign every request with init
  data. A cookie has to be `SameSite=None; Secure; Partitioned`. Safari before
  26.2 drops even that, and in MAX it is gone once the messenger's own page is
  reloaded: its frame is `credentialless`.

If you have a `script-src` policy, allow `https://telegram.org`,
`https://st.max.ru` and the module's inline script, or turn that one off with
`earlyDetect: false`. A policy with a nonce and `'strict-dynamic'`, as
`nuxt-security` makes it, needs nothing more.

### Server-rendered markup

The server cannot know the client, so it always renders the website. Don't put
`client`, `launch` or `colorScheme` into server-rendered markup: Vue would
report a hydration mismatch. Instead:

```css
/* Shown before the first paint, no mismatch. */
html:not(.mini-app-telegram):not(.mini-app-max) .in-messenger { display: none; }
html.mini-app-max .not-in-max { display: none; }
```

or wrap it in `<ClientOnly>`, or read the state in `onMounted`. In the browser
plugins, middleware and handlers read it as they like. On the server it is always
the website, so a middleware that goes by the client begins with
`if (import.meta.server) return`.

### `useMiniApp()`

| | |
| --- | --- |
| `client` | `Ref<'telegram' \| 'max' \| 'web'>`: where the app runs. On the server: `'web'`. |
| `isMiniApp` | `ComputedRef<boolean>` |
| `colorScheme` | `Ref<'light' \| 'dark'>`: Telegram's theme; the system scheme in MAX and on the website. |
| `initData` | `Ref<string>`: raw init data for your API. |
| `launch` | `Ref<MiniAppInitData \| null>`: the same, parsed: `user` (with `language_code`), `startParam`, `chat`, `authDate`… Not verified: trust what your server checked. |
| `startParam` | `Ref<string \| null>`: the start parameter to act on. Set once per launch: null after a reload. To open a page by it, see [below](#start-parameter). |
| `sdkMissing` | `Ref<boolean>`: opened in a messenger whose script has not loaded. The app runs as the website until it does. |
| `sdk` | What the client can do, [see below](#sdk). |
| `initDataHeaders()` | `{ 'X-Telegram-Init-Data': … }` or `{ 'X-Max-Init-Data': … }` for `$fetch`. |
| `ready()` | Hides the messenger's loader. Called for you unless `autoReady: false`. |

It reads module state, not the Nuxt instance: call it anywhere, in setup, in
route middleware, in a handler after `await`. In the browser the module's plugin
runs before your plugins and before the first navigation, so they all have the
client, the init data and the start parameter. Only `sdk` and `colorScheme` may
change later: when a late script comes and when the user switches the theme.

With `useFetch` the request has to wait for the browser, where init data is:

```ts
const { data } = await useFetch('/api/me', { server: false, headers: useMiniApp().initDataHeaders() })
```

### `sdk`

| | |
| --- | --- |
| `openLink(url)` | In the browser from a mini app, in a new tab from the website. |
| `openInternalLink(url)` | The same, but a link of the messenger itself (`t.me`, `max.ru`) opens inside it. |
| `showPopup(params)`, `showConfirm(text)` | Telegram's own dialogs. `null` instead of a promise where there are none, or when the text is too long for them: show yours. |
| `downloadFile(url, name)` | `'downloading'`, `'cancelled'`, `'failed'` or `'unsupported'`. Telegram says `'cancelled'` of a file it refuses, too. |
| `sharePreparedMessage(…)` | `'shared'`, `'cancelled'`, `'failed'` or `'unsupported'`; `canSharePreparedMessage()` tells beforehand. Each messenger has its own argument: narrow by `sdk.client`. |
| `requestWriteAccess()` | Whether the bot may write first. Telegram only; `canRequestWriteAccess()` tells beforehand. |
| `close()`, `expand()`, `setVerticalSwipes(on)`, `setClosingConfirmation(on)`, `pushBackButton(handler)` | Do nothing where the client cannot. |
| `haptics` | `impact()`, `notification()` and `selection()`; `supported` tells whether the client has them. |
| `client`, `platform` | The platform is as the messenger names it: `ios`, `android`, `tdesktop`… Both are `'web'` on the website and until the messenger's script has come. |
| `colorScheme`, `onColorSchemeChange(callback)` | For code outside Vue; in a component take `useMiniApp().colorScheme`. |
| `raw` | The messenger's own SDK; null on the website. |

- Read `miniApp.sdk` where you use it, not once and for all: on a bad network it
  is replaced when the script comes.
- Open links, share and download from a click handler. Some of the messengers'
  apps ignore such a request when there was no tap just before it.
- For a download Telegram asks the server of the file for two headers:
  `Content-Disposition: attachment; filename="…"` and
  `Access-Control-Allow-Origin: https://web.telegram.org`.
- `raw` is typed with what the module uses, plus the colors and the main button.
  For the rest there are `@types/telegram-web-app` and MAX's
  `@maxhub/max-web-app-types`:

```ts
import type { WebApp } from 'telegram-web-app'

function pay(invoiceUrl: string) {
  const { sdk } = useMiniApp()
  if (sdk.client !== 'telegram') return
  const webApp = sdk.raw as unknown as WebApp
  webApp.openInvoice(invoiceUrl, status => { /* … */ })
}
```

### Composables

```ts
// Ask before closing while true; stays on while any component asks.
useMiniAppClosingConfirmation(hasUnsavedChanges)

// Does nothing on the website.
useMiniAppHaptics().impact('light')
```

### Back button

For the whole app, in `app.vue`:

```ts
const route = useRoute()
const router = useRouter()

useMiniAppBackButton(
  // A link may have opened the app deep inside, with nothing to go back to.
  () => router.options.history.state.back ? router.back() : router.replace('/'),
  { enabled: () => route.path !== '/' },
)
```

A modal inside takes the button over while it is open and gives it back when it
closes: `useMiniAppBackButton(close, { enabled: isOpen })`. A page can take it the
same way.

### Start parameter

`https://t.me/<bot>?startapp=event_42` and `https://max.ru/<bot>?startapp=event_42`
open the app with a parameter. MAX's guide allows Latin letters, digits, `_` and
`-` in it, 512 characters at most. Tell the module which page it stands for:

```ts
// shared/startRoute.ts
export default function startRoute(param: string) {
  const [type, id] = param.split('_')
  if (type === 'event') return `/events/${id}`
}
```

```ts
// nuxt.config.ts
miniApps: { startRoute: '~~/shared/startRoute' }
```

The app starts on that page, once per launch: the user is free to go home, and a
reload does not take them back. (MAX's web version has a «Reload» of its own in
the menu of the app. That one is a new launch by the same link.) With SSR the
server redirects before it renders anything, without a server the router starts at
the right address, and a prerendered or cached page moves on as soon as it is
hydrated.

- The function runs on the server as well and gets nothing but the parameter. If
  only your API knows the page behind a short code, return a page that asks it:
  `/go/${param}`.
- Return a path without `app.baseURL`; it may have a query and an anchor. Other
  sites are ignored: anyone can make a link with any parameter.
- Return nothing for what is not a page. A referral code, say, is in
  `useMiniApp().startParam`, and on your server in the checked init data
  (`data.startParam`).

### Server

```ts
// server/api/me.get.ts
export default defineEventHandler(async (event) => {
  const { client, data } = await requireMiniAppInitData(event)
  return { client, userId: data.user?.id }
})
```

`requireMiniAppInitData(event)` reads the header `initDataHeaders()` sends and
checks the signature with the bot's token, `NUXT_MINI_APPS_TELEGRAM_BOT_TOKEN` or
`NUXT_MINI_APPS_MAX_BOT_TOKEN`. It also checks the age: a day by default,
`{ maxAge: seconds }` for another, `{ maxAge: false }` for any.

It answers 401 to everything else, with the reason in `data.reason`: `missing`,
`malformed` (a repeated key is that too), `signature`, `expired`, or `unconfigured`
when there is no token for this messenger. `missing` is also what an app opened by
a keyboard button or from inline mode gets: Telegram gives it no init data.

`validateInitData(raw, botToken)` and `parseInitData(raw)` are there for the
rest: several bots, init data in the body of a request.

### A server of your own

A backend that is not Nuxt gets the same init data in any header you like, for
instance the way tma.js does it:

```ts
$fetch('https://api.example.com/me', {
  headers: { Authorization: `tma ${useMiniApp().initData.value}` },
})
```

Check it by the messenger's guide, the same for both:
[Telegram](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app),
[MAX](https://dev.max.ru/docs/webapps/validation). On another domain, allow the
header in CORS.

### Color scheme

`colorSchemeAttribute: 'data-color-scheme'` puts the scheme on `<html>` before the
first paint: Telegram's in Telegram, the system's elsewhere. Telegram's is known
only once its script has run, so a launch starts with the one of the last time, and
the very first with the system's. For `dark:` in Tailwind 4:

```css
@custom-variant dark (&:where([data-color-scheme=dark], [data-color-scheme=dark] *));
```

Nuxt UI and `@nuxtjs/color-mode` have a color mode of their own. Give them the
messenger's:

```ts
// app/plugins/colorMode.client.ts
export default defineNuxtPlugin((nuxtApp) => {
  const { isMiniApp, colorScheme } = useMiniApp()
  if (!isMiniApp.value) return
  const colorMode = useColorMode()
  // After that module, which sets its own on the same hook.
  nuxtApp.hook('app:mounted', () => {
    watch(colorScheme, scheme => colorMode.preference = scheme, { immediate: true })
  })
})
```

Telegram's script also sets the theme as CSS variables (`--tg-theme-bg-color`…).
MAX's has no theme at all.

### Without a messenger

In development a launch in the address is enough. Open the app in a browser and
run this in the console:

```js
const user = JSON.stringify({ id: 1, first_name: 'Ann' })
const data = encodeURIComponent(new URLSearchParams({ user, auth_date: 1, hash: 'x' }))
location.href = `/#tgWebAppVersion=9.1&tgWebAppPlatform=ios&tgWebAppData=${data}`
// MAX: `/#WebAppVersion=26.2.0&WebAppPlatform=ios&WebAppData=${data}`
```

Your server refuses such data, as it should. For signed data take
`useMiniApp().initData.value` from the app in a messenger: it is good for a day.

Nobody answers such a launch: a dialog never opens, and there is no back button.
Try those in a messenger: give the bot an https address that leads to `nuxt dev`,
through a tunnel for example.

A production build also wants the messenger around it, or a link with somebody's
launch would sign a visitor in as them. In end-to-end tests define what the
messenger puts into its webview, before the page starts:

```ts
await page.addInitScript(() => {
  Object.assign(window, { TelegramWebviewProxy: { postEvent() {} } }) // MAX: WebViewHandler
})
```

### Options

```ts
export default defineNuxtConfig({
  miniApps: {
    telegram: { sdkUrl: 'https://telegram.org/js/telegram-web-app.js' },
    max: { sdkUrl: 'https://st.max.ru/js/max-web-app.js' },
    startRoute: '',
    sdkTimeout: 5000,
    earlyDetect: true,
    autoReady: true,
    cleanLaunchHash: true,
    expand: false,
    verticalSwipes: true,
    colorSchemeAttribute: '',
    initDataHeaders: { telegram: 'X-Telegram-Init-Data', max: 'X-Max-Init-Data' },
  },
})
```

| Option | |
| --- | --- |
| `telegram.sdkUrl`, `max.sdkUrl` | The messengers' scripts. Serve your own copy where telegram.org is slow to reach (mini apps do not go through the proxy set in Telegram). |
| `startRoute` | File with the function from the [start parameter](#start-parameter) to a page. |
| `sdkTimeout` | Inside a messenger the app waits for its script before hydrating, up to this long. A script that comes later is still connected, one that failed is asked for again. The website never waits. |
| `earlyDetect` | The inline `<head>` script that sets the `mini-app-*` class and the color scheme before the first paint and starts loading the messenger's script. Without it the plugin does all that, a little later. |
| `autoReady` | Call the messenger's `ready()` once the app is hydrated. The messengers also show the page when it has loaded, called or not. |
| `cleanLaunchHash` | Take the launch parameters out of the address before the router reads it. What runs in `<head>` before the app, such as an analytics snippet, still sees them. |
| `expand` | Open Telegram mini apps at full height. |
| `verticalSwipes` | `false` stops swipe-down-to-close, for pages with their own vertical gestures. |
| `colorSchemeAttribute` | [The color scheme](#color-scheme) as this attribute on `<html>`. Not `class`, which holds `mini-app-*`. |
| `initDataHeaders` | The names of the headers with init data, for `useMiniApp().initDataHeaders()` and `requireMiniAppInitData()` alike. One name for both messengers will do. |

All but `startRoute` and `earlyDetect` are in public runtime config:
`NUXT_PUBLIC_MINI_APPS_SDK_TIMEOUT` and so on. Set `sdkUrl` and
`colorSchemeAttribute` when you build, though: the inline script keeps the values
it was built with.

### Storage

The launch with its init data stays with the tab, so that a reload inside the app
still signs requests: in sessionStorage, or in the history entry where site data
is blocked. Init data is a credential your server accepts for `maxAge`;
Telegram's own script keeps it the same way. localStorage has only the last theme
of Telegram, and only with `colorSchemeAttribute`. The module makes no network
requests besides loading the messenger's script.

### Development

```bash
pnpm install
pnpm dev        # playground
pnpm test       # unit + end-to-end (Chromium: pnpm exec playwright-core install chromium)
pnpm lint
```

The end-to-end tests download the messengers' live scripts and play the
messenger's side of the bridge.

To release a version, describe it in [CHANGELOG](./CHANGELOG.md) and run
`npm version minor --sign-git-tag && git push --follow-tags`. The tag starts
`.github/workflows/release.yml`: it publishes the package to npm (trusted
publishing, with provenance) and its part of the changelog as a release on GitHub.

## License

[MIT](./LICENSE)
