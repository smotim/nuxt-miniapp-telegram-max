<template>
  <main>
    <ClientOnly>
      <p data-test="sdk-missing">
        {{ miniApp.sdkMissing.value }}
      </p>
    </ClientOnly>
  </main>
</template>

<script setup lang="ts">
const miniApp = useMiniApp()

/** An app that puts the messenger's script on the page itself, as Telegram's guide tells it to. */
useHead({ script: [{ src: 'https://telegram.org/js/telegram-web-app.js?65', async: true }] })
</script>
