import { createApp } from 'vue'
import App from './App.vue'
import { normal } from '../../tests/fixtures/report'
import './styles/themes.css'
import './styles/base.css'

createApp(App, { report: normal, sample: true }).mount('#app')
