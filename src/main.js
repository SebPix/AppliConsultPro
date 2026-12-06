import { createApp } from 'vue'
import './style.css'
import './theme.css'
import { initTheme } from './theme.js'
import App from './App.vue'

initTheme()
createApp(App).mount('#app')
