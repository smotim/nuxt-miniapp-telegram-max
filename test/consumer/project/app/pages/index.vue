<template>
  <button @click="remove">
    {{ removed ? 'Removed' : 'Remove' }}
  </button>
</template>

<script setup lang="ts">
const miniApp = useMiniApp()
const haptics = useMiniAppHaptics()
const removed = ref(false)
useMiniAppClosingConfirmation(() => !removed.value)

async function remove() {
  removed.value = await (miniApp.sdk.showConfirm('Remove?') ?? Promise.resolve(true))
  haptics.notification('success')
  const { sdk } = miniApp
  if (sdk.client === 'telegram') sdk.raw.setHeaderColor?.('#17212b')
}
</script>
