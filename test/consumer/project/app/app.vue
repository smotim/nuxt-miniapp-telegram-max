<template>
  <NuxtPage />
</template>

<script setup lang="ts">
const route = useRoute()
const router = useRouter()

useMiniAppBackButton(
  () => router.options.history.state.back ? router.back() : router.replace('/'),
  { enabled: () => route.path !== '/' },
)
</script>
