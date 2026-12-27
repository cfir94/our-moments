import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource-variable/rubik'
import '@fontsource/david-libre/hebrew-500.css'
import '@fontsource/david-libre/hebrew-700.css'
import '@fontsource/david-libre/latin-500.css'
import '@fontsource/david-libre/latin-700.css'
import './styles.css'

createRoot(document.getElementById('root')).render(<App />)
