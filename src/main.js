import { createApp } from 'vue'
import App from './App.vue'
import { signaler } from './panne.js'
import './style.css'

const app = createApp(App)
app.config.errorHandler = signaler
app.mount('#app')
