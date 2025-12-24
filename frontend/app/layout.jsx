import './globals.css'
import { Inter } from 'next/font/google'
import NotificationContainer from '@/components/notifications/NotificationContainer'
import { SidebarProvider } from '@/contexts/SidebarContext'

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
})

export const metadata = {
  title: 'Cesyum - Suivi du Temps Intelligent',
  description: 'Plateforme de suivi du temps et analytics pour cabinets comptables',
  icons: {
    icon: '/favicon.png',
  },
}

export default function RootLayout({ children }) {
  return (
    <html lang="fr">
      <body className={inter.className}>
        <SidebarProvider>
          {children}
          <NotificationContainer />
        </SidebarProvider>
      </body>
    </html>
  )
}
