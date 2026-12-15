import { createApp } from 'vue'
import App from './App.vue'
import { hasNativeSettingsOverlay } from './app/native-shell'
import { pinia } from './app/pinia'
import { router } from './router'
import './styles/base.css'

document.documentElement.classList.toggle('native-settings-overlay', hasNativeSettingsOverlay)
createApp(App).use(pinia).use(router).mount('#app')
