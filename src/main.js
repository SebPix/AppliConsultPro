import { createApp } from 'vue'
import './style.css'
import './theme.css'
import './clavier.css'
import { initTheme } from './theme.js'
import { initClavier } from './clavier.js'
import App from './App.vue'

initTheme()
initClavier()
createApp(App).mount('#app')
