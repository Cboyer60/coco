<script setup>
defineProps({ nom: { type: String, required: true } })
const TRACES = {
  ticket: 'M6 3l2 1.5L10 3l2 1.5L14 3l2 1.5L18 3v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21zM9 9h6M9 13h6',
  prix: 'M4 17l5-5 4 3 7-8M15 7h5v5',
  liste: 'M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  reglages: 'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  photo: 'M4 8h3.5L9 5.5h6L16.500 8H20v11H4zM15.500 13a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0z',
  pdf: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  code: 'M4 6v12M8 6v12M11 6v12M15 6v12M17.500 6v12M20 6v12',
  images: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15 9h.01',
}
</script>

<template>
  <svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path :d="TRACES[nom]" /></svg>
</template>
