export default defineNuxtConfig({
  modules: ['@nuxt/eslint'],
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  typescript: { strict: true },
  css: [
    '@fontsource/ibm-plex-sans/latin-400.css',
    '@fontsource/ibm-plex-sans/latin-500.css',
    '@fontsource/ibm-plex-sans/latin-600.css',
    '@fontsource/ibm-plex-mono/latin-400.css',
    '@fontsource/ibm-plex-mono/latin-500.css',
    '~/assets/main.css',
  ],
  runtimeConfig: {
    domainUrl: process.env.DOMAIN_URL || 'http://127.0.0.1:4000',
  },
  app: {
    head: {
      title: 'Registosom',
      htmlAttrs: { lang: 'pt' },
    },
  },
})
