<template>
  <main>
    <p data-test="event">
      {{ route.params.id }}
    </p>
    <p data-test="query">
      {{ query }}
    </p>
    <div style="height: 200vh" />
    <p id="details">
      Details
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
    <NuxtLink
      data-test="to-next"
      :to="`/events/${Number(route.params.id) + 1}`"
    >
      Next
    </NuxtLink>
    <FixtureModal
      v-if="modalOpen"
      @close="modalOpen = false"
    />
  </main>
</template>

<script setup lang="ts">
const route = useRoute()
const router = useRouter()
const miniApp = useMiniApp()
const query = computed(() => new URLSearchParams(route.query as Record<string, string>).toString())

/** `/events/5?modal=1`: the modal is there from the start, and mounts before the page around it. */
const modalOpen = ref(route.query.modal === '1')

useMiniAppBackButton(() => router.back())
</script>
