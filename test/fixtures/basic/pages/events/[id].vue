<template>
  <main>
    <p data-test="event">
      {{ route.params.id }}
    </p>
    <ClientOnly>
      <p data-test="client">
        {{ miniApp.client.value }}
      </p>
    </ClientOnly>
    <NuxtLink
      data-test="to-home"
      to="/"
    >
      Home
    </NuxtLink>
  </main>
</template>

<script setup lang="ts">
const route = useRoute()
const miniApp = useMiniApp()
</script>
