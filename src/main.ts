import { createApp } from 'vue'
// `createHead` de `/client` es el que además escribe los cambios en el DOM.
// Con `createUnhead` del core, `useHead` registra las etiquetas pero nadie las
// aplica, y el `<head>` se queda en el de la primera carga al navegar.
import { createHead } from '@unhead/vue/client'
import kilden from 'kilden'
import App from './App.vue'
import router from './router'
import './style.css'

kilden.init('wk_TAh2R6ZhOHjv1Brztzbo4pNj6d3OB4R0pq5tLeS2', {
  autocapture: true,
  sessionRecording: true,
})

const app = createApp(App)

app.use(router)
app.use(createHead())

app.mount('#app')
