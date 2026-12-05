import './globals.css';
import type { Metadata } from 'next';
import { HapticsFeedback } from '@/components/navigation/haptics-feedback';
export const metadata: Metadata = { title: 'RO TICKETS — La billetterie qui rassemble', description: 'Découvrez, créez et gérez vos événements en Afrique de l’Ouest.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr"><body><HapticsFeedback />{children}</body></html>;
}
