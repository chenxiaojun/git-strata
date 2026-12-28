import { createApp } from 'vue'
import App from './App.vue'
import { bootstrap } from './export/html'
import { normal } from '../../tests/fixtures/report'
import './styles/themes.css'
import './styles/base.css'

const { data, shell } = bootstrap()
createApp(App, {
  report: data ?? normal, sample: !data, preferences: data?.preferences,
  shell: import.meta.env.DEV ? undefined : shell
}).mount('#app')
